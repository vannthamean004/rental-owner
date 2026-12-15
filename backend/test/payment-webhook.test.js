import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  createAbaPayWayPayloadHash,
  createAbaPayWaySignature
} from '../src/services/aba-payway.js';

const apiKey = 'payment-webhook-api-key';

function createWebhookRepository() {
  const events = new Map();
  return {
    events,
    async register({ provider, eventKey, payloadHash }) {
      const existing = events.get(`${provider}:${eventKey}`);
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
      events.set(`${provider}:${eventKey}`, event);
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

function signPayload(payload) {
  const text = JSON.stringify(payload);
  return {
    text,
    signature: createAbaPayWaySignature(text, apiKey),
    hash: createAbaPayWayPayloadHash(text)
  };
}

test('ABA webhook verifies signature and registers event', async () => {
  const repository = createWebhookRepository();
  const app = createApp({
    paymentWebhookRepository: repository,
    abaPayWayWebhookSecret: apiKey
  });
  const payload = {
    eventId: 'EVT-001',
    providerReference: 'ABA-1-001',
    status: 'paid',
    amount: 300000
  };
  const signed = signPayload(payload);

  const response = await request(app)
    .post('/api/payments/aba-payway/webhook')
    .set('X-ABA-Signature', signed.signature)
    .send(payload);

  assert.equal(response.status, 200);
  assert.equal(response.body.data.eventKey, 'EVT-001');
  assert.equal(response.body.data.duplicate, false);
  assert.equal(repository.events.size, 1);
  assert.equal(
    repository.events.get('aba-payway:EVT-001').status,
    'processed'
  );
});

test('duplicate ABA webhook is idempotent', async () => {
  const repository = createWebhookRepository();
  const app = createApp({
    paymentWebhookRepository: repository,
    abaPayWayWebhookSecret: apiKey
  });
  const payload = {
    eventId: 'EVT-002',
    status: 'paid'
  };
  const signed = signPayload(payload);

  const first = await request(app)
    .post('/api/payments/aba-payway/webhook')
    .set('X-ABA-Signature', signed.signature)
    .send(payload);
  const second = await request(app)
    .post('/api/payments/aba-payway/webhook')
    .set('X-ABA-Signature', signed.signature)
    .send(payload);

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(second.body.data.duplicate, true);
  assert.equal(repository.events.size, 1);
});

test('invalid ABA webhook signature does not register event', async () => {
  const repository = createWebhookRepository();
  const app = createApp({
    paymentWebhookRepository: repository,
    abaPayWayWebhookSecret: apiKey
  });

  const response = await request(app)
    .post('/api/payments/aba-payway/webhook')
    .set('X-ABA-Signature', 'invalid')
    .send({ eventId: 'EVT-003', status: 'paid' });

  assert.equal(response.status, 401);
  assert.equal(
    response.body.error.code,
    'INVALID_PAYMENT_WEBHOOK_SIGNATURE'
  );
  assert.equal(repository.events.size, 0);
});

test('same event key with changed payload is rejected and failed', async () => {
  const repository = createWebhookRepository();
  const app = createApp({
    paymentWebhookRepository: repository,
    abaPayWayWebhookSecret: apiKey
  });

  const firstPayload = { eventId: 'EVT-004', status: 'paid', amount: 100 };
  const secondPayload = { eventId: 'EVT-004', status: 'paid', amount: 200 };
  const firstSigned = signPayload(firstPayload);
  const secondSigned = signPayload(secondPayload);

  await request(app)
    .post('/api/payments/aba-payway/webhook')
    .set('X-ABA-Signature', firstSigned.signature)
    .send(firstPayload);
  const second = await request(app)
    .post('/api/payments/aba-payway/webhook')
    .set('X-ABA-Signature', secondSigned.signature)
    .send(secondPayload);

  assert.equal(second.status, 409);
  assert.equal(
    second.body.error.code,
    'PAYMENT_WEBHOOK_PAYLOAD_MISMATCH'
  );
  assert.equal(
    repository.events.get('aba-payway:EVT-004').status,
    'failed'
  );
});
