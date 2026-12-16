import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { TelegramLinkRepositoryError } from
  '../src/repositories/telegram-link-repository.js';
import {
  createTelegramPaymentQr,
  findTelegramUnpaidInvoices,
  findTelegramPayments,
  formatTelegramPayableInvoices,
  formatTelegramPayQrCaption,
  formatTelegramPaymentsDetail,
  telegramPayableInvoiceKeyboard
} from '../src/services/telegram-payments.js';
import {
  TELEGRAM_MENU_BUTTONS,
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

test('parseTelegramCommand recognizes pay and per-invoice menu buttons', () => {
  assert.deepEqual(
    parseTelegramCommand({
      message: {
        text: TELEGRAM_MENU_BUTTONS.pay,
        from: { id: 123 }
      }
    }),
    {
      telegramUserId: 123,
      command: 'pay',
      argument: null,
      text: TELEGRAM_MENU_BUTTONS.pay
    }
  );
  assert.equal(parseTelegramCommand({
    message: {
      text: '💸 បង់ INV-2026-001',
      from: { id: 123 }
    }
  }).argument, 'INV-2026-001');
});

test('payable invoices are limited to the linked tenant', async () => {
  const pool = {
    async query(sql, values) {
      if (sql.includes('FROM telegram_links tl')) {
        assert.equal(Number(values[0]), 123);
        return [[{ tenant_id: 7, owner_id: 2 }]];
      }
      assert.match(sql, /WHERE l\.tenant_id = \?/);
      assert.deepEqual(values, [7]);
      return [[{
        id: 10,
        invoice_number: 'INV-2026-001',
        total_amount: 258000,
        currency: null,
        status: 'pending',
        due_date: '2027-01-15'
      }]];
    }
  };
  const result = await findTelegramUnpaidInvoices(pool, 123);
  assert.equal(result.tenantId, 7);
  assert.equal(result.ownerId, 2);
  assert.equal(result.invoices[0].currency, null);
  assert.match(formatTelegramPayableInvoices(result.invoices), /កំណត់រូបិយប័ណ្ណ/);
  assert.equal(telegramPayableInvoiceKeyboard(result.invoices), null);
});

test('createTelegramPaymentQr creates a tenant-scoped ABA QR', async (t) => {
  const previousEnvironment = {
    merchantId: process.env.ABA_PAYWAY_MERCHANT_ID,
    apiKey: process.env.ABA_PAYWAY_API_KEY,
    callbackUrl: process.env.ABA_PAYWAY_CALLBACK_URL
  };
  process.env.ABA_PAYWAY_MERCHANT_ID = 'merchant-test';
  process.env.ABA_PAYWAY_API_KEY = 'test-key';
  process.env.ABA_PAYWAY_CALLBACK_URL =
    'https://example.com/api/payments/aba-payway/webhook';
  t.after(() => {
    if (previousEnvironment.merchantId === undefined) {
      delete process.env.ABA_PAYWAY_MERCHANT_ID;
    } else {
      process.env.ABA_PAYWAY_MERCHANT_ID = previousEnvironment.merchantId;
    }
    if (previousEnvironment.apiKey === undefined) {
      delete process.env.ABA_PAYWAY_API_KEY;
    } else {
      process.env.ABA_PAYWAY_API_KEY = previousEnvironment.apiKey;
    }
    if (previousEnvironment.callbackUrl === undefined) {
      delete process.env.ABA_PAYWAY_CALLBACK_URL;
    } else {
      process.env.ABA_PAYWAY_CALLBACK_URL = previousEnvironment.callbackUrl;
    }
  });

  const calls = [];
  const payment = {
    id: 22,
    invoiceId: 10,
    amount: 258000,
    currency: 'KHR',
    status: 'pending'
  };
  const result = await createTelegramPaymentQr({
    tenantId: 7,
    ownerId: 2,
    invoice: {
      id: 10,
      amount: 258000,
      currency: 'KHR'
    },
    paymentRepository: {
      async create(ownerId, input, tenantId) {
        calls.push({ ownerId, input, tenantId });
        return payment;
      },
      async updateQrData(paymentId, qrData) {
        calls.push({ paymentId, qrData });
        return { ...payment, qrImage: qrData.qrImage };
      },
      async updateStatus() {
        assert.fail('successful QR creation must not fail the payment');
      }
    },
    abaPayWayClient: {
      async createQr(input) {
        calls.push(input);
        return {
          qrImage: 'data:image/png;base64,aGVsbG8=',
          qrString: '000201',
          expiresAt: new Date(Date.now() + 60_000)
        };
      }
    }
  });

  assert.equal(calls[0].ownerId, 2);
  assert.equal(calls[0].tenantId, 7);
  assert.equal(calls[0].input.invoiceId, 10);
  assert.equal(calls[1].currency, 'KHR');
  assert.equal(result.qrImage, 'data:image/png;base64,aGVsbG8=');
  assert.match(formatTelegramPayQrCaption({
    invoice: {
      invoiceNumber: 'INV-2026-001',
      amount: 258000,
      currency: 'KHR'
    },
    payment: result
  }), /KHR 258,000៛/);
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
  assert.match(text, /ការបង់ប្រាក់ #1<\/b> · បានបង់រួច/);
  assert.match(text, /RCT-1-001/);
  assert.match(text, /USD \$3,000\.00/);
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
  assert.match(sentPhotos[0].caption, /USD \$3,000\.00/);
  assert.equal(sentPhotos[0].parseMode, 'HTML');
});

test('Telegram pay button lists invoices and sends the selected ABA QR', async (t) => {
  const previousEnvironment = {
    merchantId: process.env.ABA_PAYWAY_MERCHANT_ID,
    apiKey: process.env.ABA_PAYWAY_API_KEY,
    callbackUrl: process.env.ABA_PAYWAY_CALLBACK_URL
  };
  process.env.ABA_PAYWAY_MERCHANT_ID = 'merchant-test';
  process.env.ABA_PAYWAY_API_KEY = 'test-key';
  process.env.ABA_PAYWAY_CALLBACK_URL =
    'https://example.com/api/payments/aba-payway/webhook';
  t.after(() => {
    if (previousEnvironment.merchantId === undefined) {
      delete process.env.ABA_PAYWAY_MERCHANT_ID;
    } else {
      process.env.ABA_PAYWAY_MERCHANT_ID = previousEnvironment.merchantId;
    }
    if (previousEnvironment.apiKey === undefined) {
      delete process.env.ABA_PAYWAY_API_KEY;
    } else {
      process.env.ABA_PAYWAY_API_KEY = previousEnvironment.apiKey;
    }
    if (previousEnvironment.callbackUrl === undefined) {
      delete process.env.ABA_PAYWAY_CALLBACK_URL;
    } else {
      process.env.ABA_PAYWAY_CALLBACK_URL = previousEnvironment.callbackUrl;
    }
  });

  const sentMessages = [];
  const sentPhotos = [];
  const payment = {
    id: 22,
    invoiceId: 10,
    amount: 258000,
    currency: 'KHR',
    status: 'pending',
    provider: 'aba-payway',
    qrImage: 'data:image/png;base64,aGVsbG8=',
    qrExpiresAt: new Date(Date.now() + 60_000)
  };
  const pool = {
    async query(sql) {
      if (sql.includes('FROM telegram_links tl')) {
        return [[{ tenant_id: 7, owner_id: 2 }]];
      }
      if (sql.includes('FROM invoices i')) {
        return [[{
          id: 10,
          invoice_number: 'INV-2026-001',
          total_amount: 258000,
          currency: 'KHR',
          status: 'pending',
          due_date: '2027-01-15'
        }]];
      }
      if (sql.includes('FROM payments p')) {
        return [[]];
      }
      return [[]];
    }
  };
  const app = createApp({
    telegramLinkRepository: { async consume() {} },
    telegramWebhookSecret: 'telegram-secret',
    telegramBotToken: '123456:test-token',
    telegramMessageSender: async (message) => sentMessages.push(message),
    telegramPhotoSender: async (photo) => sentPhotos.push(photo),
    pool,
    paymentRepository: {
      async create(ownerId, input, tenantId) {
        assert.equal(ownerId, 2);
        assert.equal(tenantId, 7);
        assert.equal(input.invoiceId, 10);
        return payment;
      },
      async updateQrData(paymentId, qrData) {
        assert.equal(paymentId, payment.id);
        return { ...payment, ...qrData };
      },
      async updateStatus() {
        assert.fail('successful QR creation must not fail the payment');
      }
    },
    abaPayWayClient: {
      async createQr(input) {
        assert.equal(input.invoiceId, 10);
        assert.equal(input.currency, 'KHR');
        return {
          qrImage: payment.qrImage,
          qrString: '000201',
          expiresAt: payment.qrExpiresAt
        };
      }
    }
  });
  const headers = {
    'X-Telegram-Bot-Api-Secret-Token':
      createTelegramWebhookSecretToken('telegram-secret')
  };
  const sendCommand = (text) => request(app)
    .post('/api/telegram/webhook')
    .set(headers)
    .send({
      message: {
        text,
        from: { id: 123 },
        chat: { id: 123, type: 'private' }
      }
    });

  const listResponse = await sendCommand(TELEGRAM_MENU_BUTTONS.pay);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(listResponse.status, 200);
  assert.match(sentMessages[0].text, /INV-2026-001/);
  assert.equal(sentMessages[0].parseMode, 'HTML');
  assert.equal(
    sentMessages[0].replyMarkup.keyboard[0][0].text,
    '💸 បង់ INV-2026-001'
  );

  const qrResponse = await sendCommand('💸 បង់ INV-2026-001');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(qrResponse.status, 200);
  assert.equal(sentPhotos.length, 1);
  assert.equal(sentPhotos[0].chatId, 123);
  assert.equal(sentPhotos[0].photoData, payment.qrImage);
  assert.match(sentPhotos[0].caption, /KHR 258,000៛/);
  assert.equal(sentPhotos[0].parseMode, 'HTML');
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
