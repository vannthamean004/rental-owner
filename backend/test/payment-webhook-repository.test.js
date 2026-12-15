import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPaymentWebhookRepository,
  PaymentWebhookRepositoryError
} from '../src/repositories/payment-webhook-repository.js';

function createFakeWebhookPool() {
  let nextId = 1;
  const events = [];
  return {
    events,
    async query(sql, values = []) {
      if (sql.includes('INSERT INTO payment_webhook_events')) {
        const [provider, eventKey, payloadHash] = values;
        const duplicate = events.find((event) =>
          event.provider === provider &&
          event.event_key === eventKey
        );
        if (duplicate) {
          const error = new Error('duplicate');
          error.code = 'ER_DUP_ENTRY';
          throw error;
        }
        const event = {
          id: nextId++,
          provider,
          event_key: eventKey,
          payload_hash: payloadHash,
          status: 'received',
          received_at: new Date(),
          processed_at: null
        };
        events.push(event);
        return [{ insertId: event.id }];
      }
      if (sql.includes('FROM payment_webhook_events') &&
          sql.includes('WHERE id = ?')) {
        const event = events.find((item) =>
          item.id === Number(values[0])
        );
        return [[event].filter(Boolean)];
      }
      if (sql.includes('FROM payment_webhook_events') &&
          sql.includes('WHERE provider = ?')) {
        const event = events.find((item) =>
          item.provider === values[0] &&
          item.event_key === values[1]
        );
        return [[event].filter(Boolean)];
      }
      if (sql.includes("SET status = 'processing'")) {
        const event = events.find((item) =>
          item.provider === values[0] &&
          item.event_key === values[1]
        );
        if (event) event.status = 'processing';
        return [{ affectedRows: event ? 1 : 0 }];
      }
      if (sql.includes("SET status = 'processed'")) {
        const event = events.find((item) =>
          item.provider === values[0] &&
          item.event_key === values[1]
        );
        if (event) {
          event.status = 'processed';
          event.processed_at = new Date();
        }
        return [{ affectedRows: event ? 1 : 0 }];
      }
      if (sql.includes("SET status = 'failed'")) {
        const event = events.find((item) =>
          item.provider === values[0] &&
          item.event_key === values[1]
        );
        if (event) event.status = 'failed';
        return [{ affectedRows: event ? 1 : 0 }];
      }
      return [[]];
    }
  };
}

test('payment webhook repository registers event once', async () => {
  const pool = createFakeWebhookPool();
  const repository =
    createPaymentWebhookRepository(pool);

  const first = await repository.register({
    provider: 'aba-payway',
    eventKey: 'EVT-001',
    payloadHash: 'a'.repeat(64)
  });
  const second = await repository.register({
    provider: 'aba-payway',
    eventKey: 'EVT-001',
    payloadHash: 'a'.repeat(64)
  });

  assert.equal(first.duplicate, false);
  assert.equal(second.duplicate, true);
  assert.equal(pool.events.length, 1);
});

test('payment webhook repository marks event lifecycle', async () => {
  const pool = createFakeWebhookPool();
  const repository =
    createPaymentWebhookRepository(pool);
  await repository.register({
    provider: 'aba-payway',
    eventKey: 'EVT-002',
    payloadHash: 'b'.repeat(64)
  });

  assert.equal(
    (await repository.markProcessing(
      'aba-payway',
      'EVT-002'
    ))?.status,
    'processing'
  );
  assert.equal(
    (await repository.markProcessed(
      'aba-payway',
      'EVT-002'
    ))?.status,
    'processed'
  );
});

test('payment webhook repository rejects incomplete event', async () => {
  const repository =
    createPaymentWebhookRepository(createFakeWebhookPool());
  await assert.rejects(
    repository.register({
      provider: 'aba-payway',
      eventKey: '',
      payloadHash: ''
    }),
    (error) =>
      error instanceof PaymentWebhookRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );
});
