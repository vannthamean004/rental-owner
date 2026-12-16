import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createAbaPayWayCallbackSignature } from
  '../src/services/aba-payway.js';

const webhookSecret = 'test-aba-api-key';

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

function createPaymentRepository() {
  const payment = {
    id: 1,
    invoiceId: 7,
    amount: 1250,
    currency: 'USD',
    status: 'pending',
    provider: 'aba-payway',
    providerReference: 'ABCDEF0123456789ABCD'
  };
  return {
    payment,
    async findByProviderReference(provider, reference) {
      return provider === 'aba-payway' &&
        reference === payment.providerReference
        ? payment
        : null;
    },
    async updateStatus(id, status) {
      assert.equal(id, 1);
      payment.status = status;
      return payment;
    }
  };
}

function createWebhookApp(paymentStatus) {
  const paymentWebhookRepository = createWebhookRepository();
  const paymentRepository = createPaymentRepository();
  const checks = [];
  const app = createApp({
    paymentWebhookRepository,
    paymentRepository,
    abaPayWayWebhookSecret: webhookSecret,
    abaPayWayClient: {
      async checkTransaction(reference) {
        checks.push(reference);
        return {
          status: { code: '0' },
          data: { payment_status: paymentStatus }
        };
      }
    }
  });
  return {
    app,
    paymentWebhookRepository,
    paymentRepository,
    checks
  };
}

test('ABA callback is verified with Check Transaction before marking paid', async () => {
  const context = createWebhookApp('APPROVED');
  const response = await request(context.app)
    .post('/api/payments/aba-payway/webhook')
    .set(
      'X-PayWay-Hmac-Sha512',
      createAbaPayWayCallbackSignature(
        {
          tran_id: 'ABCDEF0123456789ABCD',
          status: '0',
          original_amount: 12.5,
          original_currency: 'USD'
        },
        webhookSecret
      )
    )
    .send({
      tran_id: 'ABCDEF0123456789ABCD',
      status: '0',
      original_amount: 12.5,
      original_currency: 'USD'
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, 'paid');
  assert.deepEqual(context.checks, ['ABCDEF0123456789ABCD']);
  assert.equal(context.paymentRepository.payment.status, 'paid');
});

test('unverified callback status cannot mark payment paid', async () => {
  const context = createWebhookApp('PENDING');
  const response = await request(context.app)
    .post('/api/payments/aba-payway/webhook')
    .set(
      'X-PayWay-Hmac-Sha512',
      createAbaPayWayCallbackSignature({
        tran_id: 'ABCDEF0123456789ABCD',
        status: '0'
      }, webhookSecret)
    )
    .send({
      tran_id: 'ABCDEF0123456789ABCD',
      status: '0'
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, 'pending');
  assert.equal(context.paymentRepository.payment.status, 'pending');
});

test('repeated ABA callbacks re-check provider status idempotently', async () => {
  const context = createWebhookApp('APPROVED');
  const callback = {
    tran_id: 'ABCDEF0123456789ABCD',
    status: '0'
  };
  const signature =
    createAbaPayWayCallbackSignature(callback, webhookSecret);
  await request(context.app)
    .post('/api/payments/aba-payway/webhook')
    .set('X-PayWay-Hmac-Sha512', signature)
    .send(callback);
  const duplicate = await request(context.app)
    .post('/api/payments/aba-payway/webhook')
    .set('X-PayWay-Hmac-Sha512', signature)
    .send(callback);

  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.data.duplicate, true);
  assert.equal(context.checks.length, 1);
  assert.equal(context.paymentRepository.payment.status, 'paid');
});

test('unknown ABA transaction reference is not checked or applied', async () => {
  const context = createWebhookApp('APPROVED');
  const response = await request(context.app)
    .post('/api/payments/aba-payway/webhook')
    .set(
      'X-PayWay-Hmac-Sha512',
      createAbaPayWayCallbackSignature({
        tran_id: 'UNKNOWN0123456789012',
        status: '0'
      }, webhookSecret)
    )
    .send({ tran_id: 'UNKNOWN0123456789012', status: '0' });

  assert.equal(response.status, 404);
  assert.equal(context.checks.length, 0);
});

test('unsigned ABA callbacks are rejected before lookup or provider check', async () => {
  const context = createWebhookApp('APPROVED');
  const response = await request(context.app)
    .post('/api/payments/aba-payway/webhook')
    .send({
      tran_id: 'ABCDEF0123456789ABCD',
      status: '0'
    });

  assert.equal(response.status, 401);
  assert.equal(
    response.body.error.code,
    'INVALID_PAYMENT_WEBHOOK_SIGNATURE'
  );
  assert.equal(context.checks.length, 0);
  assert.equal(context.paymentWebhookRepository.events.size, 0);
});
