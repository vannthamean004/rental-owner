import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { InvoiceRepositoryError } from '../src/repositories/invoice-repository.js';
import { InvoiceCalculationError } from '../src/services/invoice-calculation.js';

const secret = 'invoice-api-secret';

function authCookie(ownerId) {
  const token = createSessionToken(ownerId, secret, Date.now() + 60_000);
  return `${SESSION_COOKIE_NAME}=${token}`;
}

function createOwnerRepository() {
  return {
    async findById(id) {
      if (Number(id) === 1 || Number(id) === 2) {
        return {
          id: Number(id),
          name: `Owner ${id}`,
          status: 'active'
        };
      }
      return null;
    }
  };
}

function createInvoiceRepository() {
  const invoices = [
    {
      id: 1,
      leaseId: 1,
      billingPeriodId: 10,
      invoiceNumber: 'INV-2026-001',
      rentAmount: 250000,
      waterAmount: 15000,
      electricityAmount: 30000,
      otherAmount: 5000,
      totalAmount: 300000,
      currency: null,
      status: 'pending',
      dueDate: '2026-02-05'
    }
  ];

  return {
    async listByOwner(ownerId) {
      return ownerId === 1 ? invoices : [];
    },
    async findByOwner(ownerId, invoiceId) {
      if (ownerId !== 1) {
        return null;
      }
      return invoices.find((invoice) =>
        invoice.id === Number(invoiceId)
      ) ?? null;
    },
    async create(ownerId, input) {
      if (ownerId === 1 && Number(input.leaseId) === 2) {
        throw new InvoiceRepositoryError(
          'FORBIDDEN',
          'Lease is not owned by this owner'
        );
      }
      if (!input.invoiceNumber) {
        throw new InvoiceCalculationError(
          'VALIDATION_ERROR',
          'Invoice number is required'
        );
      }
      if (
        invoices.some((invoice) =>
          invoice.invoiceNumber === input.invoiceNumber ||
          invoice.billingPeriodId === Number(input.billingPeriodId)
        )
      ) {
        throw new InvoiceRepositoryError(
          'INVOICE_EXISTS',
          'Invoice number or billing period invoice already exists'
        );
      }
      const total =
        Number(input.rentAmount || 0) +
        Number(input.waterAmount || 0) +
        Number(input.electricityAmount || 0) +
        Number(input.otherAmount || 0);
      const invoice = {
        id: invoices.length + 1,
        leaseId: Number(input.leaseId),
        billingPeriodId: Number(input.billingPeriodId),
        invoiceNumber: input.invoiceNumber,
        rentAmount: Number(input.rentAmount || 0),
        waterAmount: Number(input.waterAmount || 0),
        electricityAmount: Number(input.electricityAmount || 0),
        otherAmount: Number(input.otherAmount || 0),
        currency: input.currency,
        totalAmount: total,
        status: input.status || 'pending',
        dueDate: input.dueDate
      };
      invoices.push(invoice);
      return invoice;
    },
    async updateCurrency(ownerId, invoiceId, currency) {
      if (!['USD', 'KHR'].includes(currency)) {
        throw new InvoiceRepositoryError(
          'VALIDATION_ERROR',
          'Invoice currency must be USD or KHR'
        );
      }
      const invoice = await this.findByOwner(ownerId, invoiceId);
      if (!invoice) return null;
      if (invoice.currency && invoice.currency !== currency) {
        throw new InvoiceRepositoryError(
          'CURRENCY_IMMUTABLE',
          'Invoice currency cannot be changed after it is set'
        );
      }
      invoice.currency = currency;
      return invoice;
    }
  };
}

function createAppForTest(options = {}) {
  return createApp({
    ownerRepository: createOwnerRepository(),
    invoiceRepository: createInvoiceRepository(),
    ...options,
    sessionSecret: secret
  });
}

test('invoice routes reject missing session', async () => {
  const response = await request(createAppForTest())
    .get('/api/invoices');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('owner can list only own invoices', async () => {
  const response = await request(createAppForTest())
    .get('/api/invoices')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 200);
  assert.equal(response.body.data.invoices.length, 1);
  assert.equal(response.body.data.invoices[0].totalAmount, 300000);
});

test('owner can create invoice with server-calculated total', async () => {
  const response = await request(createAppForTest())
    .post('/api/invoices')
    .set('Cookie', authCookie(1))
    .send({
      leaseId: 1,
      billingPeriodId: 11,
      invoiceNumber: 'INV-2026-002',
      currency: 'KHR',
      rentAmount: 250000,
      waterAmount: 15000,
      electricityAmount: 30000,
      otherAmount: 5000,
      status: 'pending',
      dueDate: '2026-03-05'
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.invoice.totalAmount, 300000);
  assert.equal(response.body.data.invoice.currency, 'KHR');
});

test('invoice creation queues a tenant Telegram notification without failing the invoice', async () => {
  const notifications = [];
  const errors = [];
  const response = await request(createAppForTest({
    telegramNotificationService: {
      async notifyInvoiceCreated(ownerId, invoice) {
        notifications.push({ ownerId, invoice });
        throw new Error('Telegram delivery unavailable');
      }
    },
    logger: {
      info() {},
      error(message, fields) {
        errors.push({ message, fields });
      }
    }
  }))
    .post('/api/invoices')
    .set('Cookie', authCookie(1))
    .send({
      leaseId: 1,
      billingPeriodId: 11,
      invoiceNumber: 'INV-2026-002',
      currency: 'KHR',
      rentAmount: 250000,
      dueDate: '2026-03-05'
    });

  assert.equal(response.status, 201);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].ownerId, 1);
  assert.equal(notifications[0].invoice.invoiceNumber, 'INV-2026-002');
  assert.equal(errors[0].message, 'telegram_invoice_notification_failed');
});

test('owner can assign currency to an existing invoice without one', async () => {
  const app = createAppForTest();
  const invoiceResponse = await request(app)
    .patch('/api/invoices/1/currency')
    .set('Cookie', authCookie(1))
    .send({ currency: 'KHR' });

  assert.equal(invoiceResponse.status, 200);
  assert.equal(invoiceResponse.body.data.invoice.currency, 'KHR');
  const currencyChange = await request(app)
    .patch('/api/invoices/1/currency')
    .set('Cookie', authCookie(1))
    .send({ currency: 'USD' });

  assert.equal(currencyChange.status, 409);
  assert.equal(currencyChange.body.error.code, 'CURRENCY_IMMUTABLE');
});

test('invalid invoice number returns VALIDATION_ERROR', async () => {
  const response = await request(createAppForTest())
    .post('/api/invoices')
    .set('Cookie', authCookie(1))
    .send({
      leaseId: 1,
      billingPeriodId: 12,
      invoiceNumber: '',
      rentAmount: 250000,
      dueDate: '2026-03-05'
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('duplicate invoice returns INVOICE_EXISTS', async () => {
  const response = await request(createAppForTest())
    .post('/api/invoices')
    .set('Cookie', authCookie(1))
    .send({
      leaseId: 1,
      billingPeriodId: 10,
      invoiceNumber: 'INV-2026-001',
      rentAmount: 250000,
      dueDate: '2026-03-05'
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'INVOICE_EXISTS');
});

test('cross-owner invoice returns FORBIDDEN', async () => {
  const response = await request(createAppForTest())
    .post('/api/invoices')
    .set('Cookie', authCookie(1))
    .send({
      leaseId: 2,
      billingPeriodId: 20,
      invoiceNumber: 'INV-2026-003',
      rentAmount: 250000,
      dueDate: '2026-03-05'
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'FORBIDDEN');
});

test('owner cannot view another owner invoice', async () => {
  const response = await request(createAppForTest())
    .get('/api/invoices/99')
    .set('Cookie', authCookie(2));

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});
