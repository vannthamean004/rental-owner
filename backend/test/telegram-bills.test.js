import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  TelegramBillsError,
  findTelegramInvoices,
  formatTelegramBillsDetail,
  normalizeTelegramInvoice
} from '../src/services/telegram-bills.js';

const webhookSecret = 'telegram-bills-test-secret';

function createTelegramLinkRepository() {
  return {
    async consume() {
      throw new Error('Not used');
    }
  };
}

function createLinkedPool() {
  return {
    async query(sql) {
      if (sql.includes('FROM telegram_links tl')) {
        return [[{ tenant_id: 1 }]];
      }
      if (sql.includes('FROM invoices i')) {
        return [[{
          id: 1,
          tenant_id: 1,
          lease_id: 1,
          invoice_number: 'INV-2026-001',
          rent_amount: 250000,
          water_amount: 15000,
          electricity_amount: 30000,
          other_amount: 5000,
          total_amount: 300000,
          currency: 'USD',
          status: 'pending',
          due_date: '2026-02-05'
        }]];
      }
      return [[]];
    }
  };
}

test('normalizeTelegramInvoice exposes only tenant-safe invoice fields', () => {
  const invoice = normalizeTelegramInvoice({
    id: 1,
    tenant_id: 1,
    lease_id: 1,
    invoice_number: 'INV-2026-001',
    rent_amount: 250000,
    water_amount: 15000,
    electricity_amount: 30000,
    other_amount: 5000,
    total_amount: 300000,
    currency: 'USD',
    status: 'pending',
    due_date: '2026-02-05'
  });

  assert.equal(invoice.tenantId, 1);
  assert.equal(invoice.totalAmount, 300000);
  assert.equal(
    'ownerId' in invoice,
    false
  );
});

test('findTelegramInvoices returns only linked tenant invoices', async () => {
  const result =
    await findTelegramInvoices(createLinkedPool(), 123456);

  assert.equal(result.tenantId, 1);
  assert.equal(result.invoices.length, 1);
  assert.equal(result.invoices[0].invoiceNumber, 'INV-2026-001');
});

test('unlinked Telegram account is rejected', async () => {
  const pool = {
    async query(sql) {
      if (sql.includes('FROM telegram_links tl')) {
        return [[]];
      }
      return [[]];
    }
  };

  await assert.rejects(
    findTelegramInvoices(pool, 123456),
    (error) =>
      error instanceof TelegramBillsError &&
      error.code === 'UNLINKED_TELEGRAM_ACCOUNT'
  );
});

test('formatTelegramBillsDetail includes itemized amounts and total', () => {
  const text = formatTelegramBillsDetail({
    tenantId: 1,
    invoices: [{
      invoiceNumber: 'INV-2026-001',
      status: 'pending',
      rentAmount: 250000,
      waterAmount: 15000,
      electricityAmount: 30000,
      otherAmount: 5000,
      totalAmount: 300000,
      currency: 'USD',
      dueDate: '2026-02-05'
    }]
  });

  assert.match(text, /🧾 <b>វិក្កយបត្រជួលរបស់អ្នក<\/b>/);
  assert.match(text, /ស្ថានភាពបង់ប្រាក់៖ មិនទាន់បង់/);
  assert.match(text, /ថ្លៃជួល៖ USD \$2,500\.00/);
  assert.match(text, /ទឹក៖ USD \$150\.00/);
  assert.match(text, /ភ្លើង៖ USD \$300\.00/);
  assert.match(text, /សរុប៖ USD \$3,000\.00/);
});

test('/bills returns itemized linked tenant invoice', async () => {
  const app = createApp({
    telegramLinkRepository: createTelegramLinkRepository(),
    telegramWebhookSecret: webhookSecret,
    pool: createLinkedPool()
  });

  const response = await request(app)
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/bills',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.tenantId, 1);
  assert.equal(response.body.data.invoices.length, 1);
  assert.match(response.body.data.replyText, /USD \$3,000\.00/);
});

test('/bills rejects unlinked Telegram account', async () => {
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
        text: '/bills',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'UNLINKED_TELEGRAM_ACCOUNT');
  assert.equal(response.body.data, null);
});
