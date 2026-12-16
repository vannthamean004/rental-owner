import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { createAbaPayWayCallbackSignature } from
  '../src/services/aba-payway.js';

const secret = 'm5-isolation-secret';
const apiKey = 'm5-isolation-api-key';

function authCookie(ownerId) {
  const token =
    createSessionToken(ownerId, secret, Date.now() + 60_000);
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

function createPaymentRepository() {
  const payments = [
    {
      id: 1,
      invoiceId: 10,
      amount: 300000,
      status: 'pending',
      provider: 'aba-payway',
      providerReference: 'ABA-10-A',
      confirmedBy: null,
      confirmedAt: null,
      receiptNumber: null
    },
    {
      id: 2,
      invoiceId: 20,
      amount: 350000,
      status: 'pending',
      provider: 'aba-payway',
      providerReference: 'ABA-20-B',
      confirmedBy: null,
      confirmedAt: null,
      receiptNumber: null
    }
  ];

  return {
    payments,
    async listByOwner(ownerId) {
      return payments.filter((payment) =>
        ownerId === 1
          ? payment.id === 1
          : payment.id === 2
      );
    },
    async findByOwner(ownerId, paymentId) {
      return payments.find((payment) =>
        payment.id === Number(paymentId) &&
        (ownerId === 1 ? payment.id === 1 : payment.id === 2)
      ) || null;
    },
    async findByProviderReference(provider, reference) {
      return payments.find((payment) =>
        payment.provider === provider &&
        payment.providerReference === reference
      ) || null;
    },
    async create(ownerId, input) {
      if (ownerId !== 1 && ownerId !== 2) {
        return null;
      }
      const id = payments.length + 1;
      const payment = {
        id,
        invoiceId: Number(input.invoiceId),
        amount: Number(input.amount),
        status: 'pending',
        provider: input.provider,
        providerReference: input.providerReference,
        confirmedBy: null,
        confirmedAt: null,
        receiptNumber: null
      };
      payments.push(payment);
      return payment;
    },
    async updateStatus(paymentId, status, options = {}) {
      const payment = payments.find((item) =>
        item.id === Number(paymentId)
      );
      if (!payment) return null;
      payment.status = status;
      if (status === 'paid') {
        payment.confirmedBy = options.confirmedBy || null;
        payment.confirmedAt = new Date();
        payment.receiptNumber = `RCT-${payment.id}-001`;
      }
      return payment;
    }
  };
}

function createInvoiceRepository() {
  return {
    async findByOwner(ownerId, invoiceId) {
      if (ownerId === 1 && Number(invoiceId) === 10) {
        return {
          id: 10,
          totalAmount: 300000,
          status: 'pending'
        };
      }
      if (ownerId === 2 && Number(invoiceId) === 20) {
        return {
          id: 20,
          totalAmount: 350000,
          status: 'pending'
        };
      }
      return null;
    },
    async markPaid(invoiceId) {
      return { id: Number(invoiceId), status: 'paid' };
    }
  };
}

function createWebhookRepository() {
  const events = new Map();
  return {
    events,
    async register({ provider, eventKey, payloadHash }) {
      const key = `${provider}:${eventKey}`;
      const existing = events.get(key);
      if (existing) {
        return { duplicate: true, event: existing };
      }
      const event = {
        id: events.size + 1,
        provider,
        eventKey,
        payloadHash,
        status: 'received'
      };
      events.set(key, event);
      return { duplicate: false, event };
    },
    async find(provider, eventKey) {
      return events.get(`${provider}:${eventKey}`) || null;
    },
    async markProcessing(provider, eventKey) {
      const event = events.get(`${provider}:${eventKey}`);
      if (event) event.status = 'processing';
      return event;
    },
    async markProcessed(provider, eventKey) {
      const event = events.get(`${provider}:${eventKey}`);
      if (event) event.status = 'processed';
      return event;
    },
    async markFailed(provider, eventKey) {
      const event = events.get(`${provider}:${eventKey}`);
      if (event) event.status = 'failed';
      return event;
    }
  };
}

test('owner cannot list or view another owner payment', async () => {
  const paymentRepository = createPaymentRepository();
  const app = createApp({
    ownerRepository: createOwnerRepository(),
    paymentRepository,
    invoiceRepository: createInvoiceRepository(),
    sessionSecret: secret
  });

  const ownerOneList = await request(app)
    .get('/api/payments')
    .set('Cookie', authCookie(1));
  const ownerTwoView = await request(app)
    .get('/api/payments/1')
    .set('Cookie', authCookie(2));

  assert.equal(ownerOneList.status, 200);
  assert.deepEqual(
    ownerOneList.body.data.payments.map((payment) => payment.id),
    [1]
  );
  assert.equal(ownerTwoView.status, 404);
  assert.equal(ownerTwoView.body.error.code, 'NOT_FOUND');
});

test('owner cannot manually confirm another owner payment', async () => {
  const app = createApp({
    ownerRepository: createOwnerRepository(),
    paymentRepository: createPaymentRepository(),
    invoiceRepository: createInvoiceRepository(),
    sessionSecret: secret
  });

  const response = await request(app)
    .post('/api/payments/1/confirm')
    .set('Cookie', authCookie(2))
    .send({ evidence: 'Cross-owner evidence' });

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});

test('duplicate ABA callback does not double-update a verified payment', async () => {
  const paymentRepository = createPaymentRepository();
  const webhookRepository = createWebhookRepository();
  const app = createApp({
    ownerRepository: createOwnerRepository(),
    paymentRepository,
    invoiceRepository: createInvoiceRepository(),
    paymentWebhookRepository: webhookRepository,
    abaPayWayWebhookSecret: apiKey,
    abaPayWayClient: {
      async checkTransaction() {
        return { data: { payment_status: 'APPROVED' } };
      }
    },
    sessionSecret: secret
  });
  const payload = {
    tran_id: 'ABA-10-A',
    status: '0'
  };
  const signature =
    createAbaPayWayCallbackSignature(payload, apiKey);

  const first = await request(app)
    .post('/api/payments/aba-payway/webhook')
    .set('X-PayWay-Hmac-Sha512', signature)
    .send(payload);
  const second = await request(app)
    .post('/api/payments/aba-payway/webhook')
    .set('X-PayWay-Hmac-Sha512', signature)
    .send(payload);

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(second.body.data.duplicate, true);
  assert.equal(paymentRepository.payments[0].status, 'paid');
  assert.equal(webhookRepository.events.size, 1);
});

test('callback status cannot bypass PayWay transaction verification', async () => {
  const paymentRepository = createPaymentRepository();
  const webhookRepository = createWebhookRepository();
  const app = createApp({
    paymentRepository,
    invoiceRepository: createInvoiceRepository(),
    paymentWebhookRepository: webhookRepository,
    abaPayWayWebhookSecret: apiKey,
    abaPayWayClient: {
      async checkTransaction() {
        return { data: { payment_status: 'PENDING' } };
      }
    }
  });

  const payload = {
    tran_id: 'ABA-10-A',
    status: '0'
  };
  const response = await request(app)
    .post('/api/payments/aba-payway/webhook')
    .set(
      'X-PayWay-Hmac-Sha512',
      createAbaPayWayCallbackSignature(payload, apiKey)
    )
    .send(payload);

  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, 'pending');
  assert.equal(paymentRepository.payments[0].status, 'pending');
  assert.equal(webhookRepository.events.size, 1);
});

test('Telegram tenant cannot see another tenant payment', async () => {
  const pool = {
    async query(sql, values) {
      if (sql.includes('FROM telegram_links tl')) {
        return Number(values[0]) === 111
          ? [[{ tenant_id: 1 }]]
          : [[]];
      }
      if (sql.includes('FROM payments p')) {
        return [[{
          id: 1,
          invoice_id: 10,
          amount: 300000,
          status: 'paid',
          provider: 'aba-payway',
          provider_reference: 'ABA-10-A',
          confirmed_at: new Date(),
          receipt_number: 'RCT-1-001',
          receipt_total: 300000
        }]];
      }
      return [[]];
    }
  };

  const response = await import(
    '../src/services/telegram-payments.js'
  ).then(({ findTelegramPayments, TelegramPaymentsError }) =>
    findTelegramPayments(pool, 111).then((result) => ({
      result,
      TelegramPaymentsError
    })).catch((error) => ({ error }))
  );

  assert.equal(response.result.tenantId, 1);
  assert.equal(response.result.payments[0].id, 1);

  await assert.rejects(
    import('../src/services/telegram-payments.js').then(
      ({ findTelegramPayments }) =>
        findTelegramPayments(pool, 222)
    ),
    (error) => error.code === 'UNLINKED_TELEGRAM_ACCOUNT'
  );
});
