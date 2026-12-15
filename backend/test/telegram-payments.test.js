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
});

test('Telegram payments formats status and receipt safely', () => {
  const text = formatTelegramPaymentsDetail({
    payments: [{
      id: 1,
      amount: 300000,
      status: 'paid',
      receiptNumber: 'RCT-1-001'
    }]
  });
  assert.match(text, /Payment 1 \(paid\)/);
  assert.match(text, /RCT-1-001/);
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
    pool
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
