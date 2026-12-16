import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { TelegramLinkRepositoryError } from
  '../src/repositories/telegram-link-repository.js';
import {
  findTelegramPayments,
  formatTelegramPaymentsDetail
} from '../src/services/telegram-payments.js';
import {
  parseTelegramCommand
} from '../src/services/telegram-api.js';
import { createTelegramWebhookSecretToken } from
  '../src/services/telegram-bot.js';

test('parseTelegramCommand recognizes payments', () => {
  assert.deepEqual(
    parseTelegramCommand({
      message: {
        text: '/payments',
        from: { id: 123 }
      }
    }),
    {
      telegramUserId: 123,
      command: 'payments',
      argument: null,
      text: '/payments'
    }
  );
});

test('findTelegramPayments exposes only linked tenant payments', async () => {
  const pool = {
    async query(sql, values) {
      if (sql.includes('FROM telegram_links tl')) {
        if (Number(values[0]) === 123) {
          return [[{ tenant_id: 7 }]];
        }
        return [[]];
      }
      return [[{
        id: 1,
        invoice_id: 10,
        amount: 300000,
        currency: 'USD',
        status: 'paid',
        provider: 'aba-payway',
        provider_reference: 'ABA-10-001',
        confirmed_at: new Date(),
        receipt_number: 'RCT-1-001',
        receipt_total: 300000
      }]];
    }
  };
  const result = await findTelegramPayments(pool, 123);
  assert.equal(result.tenantId, 7);
  assert.equal(result.payments[0].receiptNumber, 'RCT-1-001');
  assert.equal(result.payments[0].currency, 'USD');
});

test('Telegram payments formats status and receipt safely', () => {
  const text = formatTelegramPaymentsDetail({
    payments: [{
      id: 1,
      amount: 300000,
      currency: 'USD',
      status: 'paid',
      receiptNumber: 'RCT-1-001'
    }]
  });
  assert.match(text, /Payment 1 \(paid\)/);
  assert.match(text, /RCT-1-001/);
  assert.match(text, /USD \$3000\.00/);
});

test('Telegram payments menu sends the pending ABA QR as a photo', async () => {
  const photoData = 'data:image/png;base64,aGVsbG8=';
  const sentPhotos = [];
  const pool = {
    async query(sql) {
      if (sql.includes('FROM telegram_links tl')) {
        return [[{ tenant_id: 7 }]];
      }
      return [[{
        id: 1,
        invoice_id: 10,
        amount: 300000,
        currency: 'USD',
        status: 'pending',
        provider: 'aba-payway',
        provider_reference: 'ABCDEF0123456789ABCD',
        qr_image: photoData,
        qr_expires_at: new Date(Date.now() + 60_000)
      }]];
    }
  };
  const app = createApp({
    telegramLinkRepository: { async consume() {} },
    telegramWebhookSecret: 'telegram-secret',
    telegramBotToken: '123456:test-token',
    telegramPhotoSender: async (photo) => sentPhotos.push(photo),
    pool
  });
  const response = await request(app)
    .post('/api/telegram/webhook')
    .set(
      'X-Telegram-Bot-Api-Secret-Token',
      createTelegramWebhookSecretToken('telegram-secret')
    )
    .send({
      message: {
        text: '/payments',
        from: { id: 123 },
        chat: { id: 123, type: 'private' }
      }
    });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(response.status, 200);
  assert.equal(sentPhotos.length, 1);
  assert.equal(sentPhotos[0].photoData, photoData);
  assert.match(sentPhotos[0].caption, /USD \$3000\.00/);
});

test('/payments rejects unlinked Telegram account', async () => {
  const pool = {
    async query() {
      return [[]];
    }
  };
  const telegramLinkRepository = {
    async consume() {
      throw new TelegramLinkRepositoryError(
        'INVALID_LINK_CODE',
        'Invalid'
      );
    }
  };
  const app = createApp({
    telegramLinkRepository,
    pool,
    telegramWebhookSecret: null,
    telegramBotToken: null
  });
  const response = await request(app)
    .post('/api/telegram/webhook')
    .send({
      message: {
        text: '/payments',
        from: { id: 999 }
      }
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'UNLINKED_TELEGRAM_ACCOUNT');
});
