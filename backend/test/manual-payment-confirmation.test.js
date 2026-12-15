import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';

const secret = 'manual-payment-confirmation-secret';

function authCookie(ownerId) {
  const token =
    createSessionToken(ownerId, secret, Date.now() + 60_000);
  return `${SESSION_COOKIE_NAME}=${token}`;
}

function createOwnerRepository() {
  return {
    async findById(id) {
      if (Number(id) === 1) {
        return { id: 1, name: 'Owner', status: 'active' };
      }
      return null;
    }
  };
}

function createRepositories() {
  const payments = [{
    id: 1,
    invoiceId: 10,
    amount: 300000,
    status: 'processing',
    provider: 'aba-payway',
    providerReference: 'ABA-10-001',
    confirmedBy: null,
    confirmedAt: null
  }];
  const invoices = [{ id: 10, status: 'pending' }];

  const paymentRepository = {
    async listByOwner(ownerId) {
      return ownerId === 1 ? payments : [];
    },
    async findByOwner(ownerId, paymentId) {
      return ownerId === 1 &&
        Number(paymentId) === 1
        ? payments[0]
        : null;
    },
    async findByProviderReference(provider, reference) {
      return payments.find((payment) =>
        payment.providerReference === reference
      ) || null;
    },
    async create(ownerId, input) {
      return null;
    },
    async updateStatus(paymentId, status, options = {}) {
      const payment = payments.find((item) =>
        item.id === Number(paymentId)
      );
      if (!payment) return null;
      payment.status = status;
      if (status === 'paid') {
        payment.confirmedBy = options.confirmedBy;
        payment.confirmedAt = new Date();
      }
      return payment;
    }
  };
  const invoiceRepository = {
    async findByOwner(ownerId, invoiceId) {
      return ownerId === 1 &&
        Number(invoiceId) === 10
        ? invoices[0]
        : null;
    },
    async markPaid(invoiceId) {
      const invoice = invoices.find((item) =>
        item.id === Number(invoiceId)
      );
      if (invoice) invoice.status = 'paid';
      return invoice;
    }
  };
  return { paymentRepository, invoiceRepository };
}

test('owner can manually confirm owned payment', async () => {
  const context = createRepositories();
  const app = createApp({
    ownerRepository: createOwnerRepository(),
    paymentRepository: context.paymentRepository,
    invoiceRepository: context.invoiceRepository,
    sessionSecret: secret
  });

  const response = await request(app)
    .post('/api/payments/1/confirm')
    .set('Cookie', authCookie(1))
    .send({ evidence: 'ABA transfer receipt 12345' });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.payment.status, 'paid');
  assert.equal(response.body.data.payment.confirmedBy, 1);
  assert.ok(response.body.data.payment.confirmedAt);
});

test('manual confirmation requires evidence', async () => {
  const context = createRepositories();
  const app = createApp({
    ownerRepository: createOwnerRepository(),
    paymentRepository: context.paymentRepository,
    invoiceRepository: context.invoiceRepository,
    sessionSecret: secret
  });

  const response = await request(app)
    .post('/api/payments/1/confirm')
    .set('Cookie', authCookie(1))
    .send({});

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});
