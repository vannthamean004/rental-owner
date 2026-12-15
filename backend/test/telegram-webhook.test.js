import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { TelegramLinkRepositoryError } from '../src/repositories/telegram-link-repository.js';
import {
  parseTelegramCommand,
  verifyTelegramWebhookSecret
} from '../src/services/telegram-api.js';

const webhookSecret = 'telegram-webhook-test-secret';

function createTelegramLinkRepository() {
  return {
    async consume(ownerId, code, telegramUserId) {
      if (code === 'USED12345678') {
        throw new TelegramLinkRepositoryError(
          'LINK_CODE_REUSED',
          'Link code has already been used'
        );
      }
      if (code === 'EXPIRED12345') {
        throw new TelegramLinkRepositoryError(
          'LINK_CODE_EXPIRED',
          'Link code has expired'
        );
      }
      if (!/^[A-Z0-9]{12}$/.test(code)) {
        throw new TelegramLinkRepositoryError(
          'INVALID_LINK_CODE',
          'Link code is invalid'
        );
      }
      return {
        tenantId: 1,
        telegramUserId
      };
    }
  };
}

function createAppForTest() {
  return createApp({
    telegramLinkRepository: createTelegramLinkRepository(),
    telegramWebhookSecret: webhookSecret
  });
}

test('parseTelegramCommand parses start and link commands', () => {
  assert.equal(parseTelegramCommand({
    message: {
      text: '/start',
      from: { id: 123456 }
    }
  }).command, 'start');

  assert.deepEqual(
    parseTelegramCommand({
      message: {
        text: '/link abc123def456',
        from: { id: 123456 }
      }
    }),
    {
      telegramUserId: 123456,
      command: 'link',
      argument: 'abc123def456',
      text: '/link abc123def456'
    }
  );
});

test('webhook secret verifier uses exact secret', () => {
  assert.equal(
    verifyTelegramWebhookSecret(
      webhookSecret,
      webhookSecret
    ),
    true
  );
  assert.equal(
    verifyTelegramWebhookSecret(
      'wrong-secret',
      webhookSecret
    ),
    false
  );
});

test('/start returns linking instructions', async () => {
  const response = await request(createAppForTest())
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/start',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.match(response.body.data.replyText, /\/link/);
});

test('/link with valid code consumes link', async () => {
  const response = await request(createAppForTest())
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/link ABC123DEF456',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.tenantId, 1);
  assert.match(response.body.data.replyText, /linked successfully/i);
});

test('/link with expired code returns LINK_CODE_EXPIRED', async () => {
  const response = await request(createAppForTest())
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/link EXPIRED12345',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'LINK_CODE_EXPIRED');
});

test('/link with reused code returns LINK_CODE_REUSED', async () => {
  const response = await request(createAppForTest())
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/link USED12345678',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'LINK_CODE_REUSED');
});

test('webhook rejects missing or wrong secret', async () => {
  const app = createAppForTest();

  const missing = await request(app)
    .post('/api/telegram/webhook')
    .send({
      message: {
        text: '/start',
        from: { id: 123456 }
      }
    });
  const wrong = await request(app)
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', 'wrong-secret')
    .send({
      message: {
        text: '/start',
        from: { id: 123456 }
      }
    });

  assert.equal(missing.status, 401);
  assert.equal(missing.body.error.code, 'INVALID_TELEGRAM_WEBHOOK_SECRET');
  assert.equal(wrong.status, 401);
});

test('/lease returns linked lease detail', async () => {
  const pool = {
    async query(sql) {
      if (sql.includes('FROM telegram_links tl')) {
        return [[{ tenant_id: 1 }]];
      }
      if (sql.includes('FROM leases l')) {
        return [[{
          tenant_id: 1,
          unit_id: 1,
          unit_number: 'A-101',
          start_date: '2026-01-01',
          end_date: '2026-12-31',
          monthly_rent: 250000,
          deposit_amount: 500000,
          status: 'active'
        }]];
      }
      return [[]];
    }
  };
  const app = createApp({
    telegramLinkRepository: createTelegramLinkRepository(),
    telegramWebhookSecret: webhookSecret,
    pool
  });

  const response = await request(app)
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/lease',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.tenantId, 1);
  assert.equal(response.body.data.unitId, 1);
  assert.match(response.body.data.replyText, /A-101/);
});

test('/lease rejects unlinked Telegram account', async () => {
  const pool = {
    async query(sql) {
      if (sql.includes('FROM telegram_links tl')) {
        return [[]];
      }
      return [[]];
    }
  };
  const app = createApp({
    telegramLinkRepository: createTelegramLinkRepository(),
    telegramWebhookSecret: webhookSecret,
    pool
  });

  const response = await request(app)
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/lease',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'UNLINKED_TELEGRAM_ACCOUNT');
  assert.equal(response.body.data, null);
});
