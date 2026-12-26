import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  TelegramMiniAppAuthError,
  verifyTelegramMiniAppInitData
} from '../src/services/telegram-mini-app-auth.js';

const botToken = '123456:test-token';

function createInitData({
  user = { id: 123456, first_name: 'Tenant' },
  authDate = Math.floor(Date.now() / 1000),
  extra = {}
} = {}) {
  const fields = {
    auth_date: String(authDate),
    user: JSON.stringify(user),
    ...extra
  };
  const dataCheckString = Object.entries(fields)
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secretKey = createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();
  const hash = createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

function miniAppPool({
  linked = true,
  leaseAvailable = true,
  payment = {}
} = {}) {
  return {
    async query(sql) {
      if (sql.includes('FROM telegram_links')) {
        return [linked ? [{
          tenant_id: 7,
          owner_id: 2,
          full_name: 'Correct Tenant Name'
        }] : []];
      }
      if (sql.includes('FROM leases l')) {
        return [leaseAvailable ? [{
          tenant_id: 7,
          tenant_name: 'Correct Tenant Name',
          unit_id: 5,
          unit_number: 'B-05',
          start_date: '2026-01-01',
          end_date: '2026-12-31',
          monthly_rent: 250000,
          deposit_amount: 500000,
          status: 'active'
        }] : []];
      }
      if (sql.includes('FROM invoices i')) {
        return [[{
          id: 10,
          lease_id: 20,
          invoice_number: 'INV-10',
          rent_amount: 250000,
          water_amount: 10000,
          electricity_amount: 15000,
          other_amount: 0,
          total_amount: 275000,
          currency: 'USD',
          status: 'pending',
          due_date: '2026-12-20',
          tenant_id: 7,
          tenant_name: 'Correct Tenant Name',
          unit_id: 5,
          unit_number: 'B-05',
          property_name: 'Correct Property',
          property_address: 'Street 1',
          created_at: '2026-12-01',
          period_start: '2026-12-01',
          period_end: '2026-12-31',
          owner_name: 'Owner',
          owner_phone: '012345678',
          owner_email: 'owner@example.com',
          bank_name: 'ABA',
          bank_account_name: 'Owner Account',
          bank_account_number: '123456',
          bank_currency: 'USD',
          signature_data_url: '',
          payment_qr_data_url: '',
          active_payment_qr: 'data:image/png;base64,cXItZGF0YQ=='
        }]];
      }
      if (sql.includes('FROM meter_readings')) {
        return [[
          {
            utility_type: 'water',
            previous_reading: '120.000',
            current_reading: '125.000',
            usage_amount: '5.000',
            flat_rate: 40,
            amount: 200
          },
          {
            utility_type: 'electricity',
            previous_reading: '900.000',
            current_reading: '950.000',
            usage_amount: '50.000',
            flat_rate: 110,
            amount: 5500
          }
        ]];
      }
      if (sql.includes('FROM payments p')) {
        return [[{
          id: 30,
          invoice_id: 10,
          amount: 275000,
          currency: 'USD',
          status: 'paid',
          provider: 'aba-payway',
          provider_reference: 'private-provider-reference',
          qr_image: 'private-qr-data',
          payment_deeplink: null,
          qr_expires_at: null,
          qr_sent_at: null,
          confirmed_at: '2026-12-01',
          receipt_number: 'RCT-30',
          receipt_total: 275000,
          ...payment
        }]];
      }
      if (sql.includes('FROM maintenance_requests')) {
        return [[{
          id: 40,
          tenant_id: 7,
          unit_id: 5,
          description: 'Water tap leak',
          status: 'open',
          resolution: null,
          expense: 0,
          created_at: '2026-12-10',
          updated_at: '2026-12-10'
        }]];
      }
      return [[]];
    }
  };
}

test('Telegram Mini App validates signed, fresh initData', () => {
  const initData = createInitData({
    user: { id: 123456, first_name: 'Tenant' }
  });

  assert.deepEqual(
    verifyTelegramMiniAppInitData(initData, botToken).user,
    { id: 123456, first_name: 'Tenant' }
  );
});

test('Telegram Mini App rejects tampered, duplicated, stale, and future initData', () => {
  const valid = createInitData();
  const stale = createInitData({
    authDate: Math.floor(Date.now() / 1000) - 25 * 60 * 60
  });
  const future = createInitData({
    authDate: Math.floor(Date.now() / 1000) + 120
  });

  assert.throws(
    () => verifyTelegramMiniAppInitData(`${valid}&user=forged`, botToken),
    TelegramMiniAppAuthError
  );
  assert.throws(
    () => verifyTelegramMiniAppInitData(valid, 'different-token'),
    TelegramMiniAppAuthError
  );
  assert.throws(
    () => verifyTelegramMiniAppInitData(stale, botToken),
    TelegramMiniAppAuthError
  );
  assert.throws(
    () => verifyTelegramMiniAppInitData(future, botToken),
    TelegramMiniAppAuthError
  );
});

test('Mini App data is scoped to the signed Telegram user and omits payment secrets', async () => {
  const pool = miniAppPool({
    payment: {
      status: 'pending',
      qr_image: 'private-qr-data',
      qr_sent_at: null
    }
  });
  const app = createApp({
    telegramLinkRepository: {},
    telegramBotToken: botToken,
    pool
  });
  const response = await request(app)
    .post('/api/telegram/mini-app/session')
    .send({
      initData: createInitData({
        user: { id: 123456, first_name: 'Tenant' }
      }),
      telegramUserId: 999999
    });

  assert.equal(response.status, 200);
  assert.equal(
    response.body.data.user.displayName,
    'Correct Tenant Name'
  );
  assert.equal(response.body.data.lease.unitNumber, 'B-05');
  assert.equal(response.body.data.invoices[0].invoiceNumber, 'INV-10');
  assert.equal(response.body.data.payments[0].receiptNumber, 'RCT-30');
  assert.equal(
    Object.hasOwn(response.body.data.payments[0], 'providerReference'),
    false
  );
  assert.equal(
    Object.hasOwn(response.body.data.payments[0], 'qrImage'),
    false
  );
});

test('Mini App downloads an invoice PDF using an invoice-scoped signed link', async () => {
  const generated = [];
  const pdf = Buffer.from('%PDF-1.7\ninvoice pdf');
  const app = createApp({
    telegramLinkRepository: {},
    telegramBotToken: botToken,
    pool: miniAppPool(),
    telegramInvoicePdfRenderer: async (invoice) => {
      generated.push(invoice);
      return pdf;
    }
  });
  const session = await request(app)
    .post('/api/telegram/mini-app/session')
    .send({ initData: createInitData() });
  const token = session.body.data.invoices[0].pdfToken;
  const response = await request(app)
    .get('/api/telegram/mini-app/invoices/10/pdf')
    .query({ token });
  const wrongInvoice = await request(app)
    .get('/api/telegram/mini-app/invoices/11/pdf')
    .query({ token });

  assert.equal(session.status, 200);
  assert.equal(response.status, 200);
  assert.match(response.headers['content-type'], /application\/pdf/);
  assert.match(
    response.headers['content-disposition'],
    /attachment; filename="INV-10\.pdf"/
  );
  assert.equal(response.body.toString(), pdf.toString());
  assert.equal(generated.length, 1);
  assert.equal(generated[0].tenantName, 'Correct Tenant Name');
  assert.equal(generated[0].unitNumber, 'B-05');
  assert.deepEqual(generated[0].billingPeriod, {
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31'
  });
  assert.equal(generated[0].meterReadings[0].usage, 5);
  assert.equal(
    generated[0].activePaymentQr,
    'data:image/png;base64,cXItZGF0YQ=='
  );
  assert.equal(wrongInvoice.status, 404);
});

test('Mini App uses the linked tenant name even when there is no lease', async () => {
  const app = createApp({
    telegramLinkRepository: {},
    telegramBotToken: botToken,
    pool: miniAppPool({ leaseAvailable: false })
  });
  const response = await request(app)
    .post('/api/telegram/mini-app/session')
    .send({
      initData: createInitData({
        user: { id: 123456, first_name: 'Telegram Profile Name' }
      })
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.lease, null);
  assert.equal(response.body.data.user.displayName, 'Correct Tenant Name');
});

test('Mini App chat reads and sends messages for the signed Telegram user', async () => {
  const calls = [];
  const chatMessageRepository = {
    async listMessagesForTelegramUser(telegramUserId) {
      calls.push({ operation: 'list', telegramUserId });
      return {
        tenantId: 7,
        messages: [{
          id: 1,
          tenantId: 7,
          senderRole: 'owner',
          body: 'Welcome',
          createdAt: '2026-12-20T10:00:00Z'
        }]
      };
    },
    async createTenantMessage(telegramUserId, body, channel) {
      calls.push({ operation: 'send', telegramUserId, body, channel });
      return {
        tenantId: 7,
        message: {
          id: 2,
          tenantId: 7,
          senderRole: 'tenant',
          channel,
          body,
          createdAt: '2026-12-20T10:01:00Z'
        }
      };
    }
  };
  const app = createApp({
    telegramLinkRepository: {},
    telegramBotToken: botToken,
    pool: miniAppPool(),
    chatMessageRepository
  });
  const initData = createInitData({
    user: { id: 123456, first_name: 'Tenant' }
  });

  const historyResponse = await request(app)
    .post('/api/telegram/mini-app/chat/messages')
    .send({ initData, telegramUserId: 999999 });
  const sendResponse = await request(app)
    .post('/api/telegram/mini-app/chat/messages/send')
    .send({
      initData,
      telegramUserId: 999999,
      tenantId: 99,
      body: 'Please call me'
    });

  assert.equal(historyResponse.status, 200);
  assert.equal(historyResponse.body.data.messages[0].body, 'Welcome');
  assert.equal(sendResponse.status, 201);
  assert.equal(sendResponse.body.data.message.body, 'Please call me');
  assert.equal(sendResponse.body.data.tenantId, 7);
  assert.deepEqual(calls, [
    { operation: 'list', telegramUserId: 123456 },
    {
      operation: 'send',
      telegramUserId: 123456,
      body: 'Please call me',
      channel: 'mini_app'
    }
  ]);
});

test('Mini App exposes the active QR and amount after the owner sends it', async () => {
  const pool = miniAppPool({
    payment: {
      status: 'pending',
      qr_image: 'data:image/png;base64,cXItZGF0YQ==',
      payment_deeplink: 'https://pay.example/30',
      qr_expires_at: new Date(Date.now() + 60_000),
      qr_sent_at: new Date()
    }
  });
  const app = createApp({
    telegramLinkRepository: {},
    telegramBotToken: botToken,
    pool
  });

  const response = await request(app)
    .post('/api/telegram/mini-app/session')
    .send({ initData: createInitData() });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.payments[0].amount, 275000);
  assert.equal(
    response.body.data.payments[0].qrImage,
    'data:image/png;base64,cXItZGF0YQ=='
  );
  assert.equal(
    response.body.data.payments[0].deeplink,
    'https://pay.example/30'
  );
});

test('Mini App rejects invalid authorization and unlinked Telegram users', async () => {
  const app = createApp({
    telegramLinkRepository: {},
    telegramBotToken: botToken,
    pool: miniAppPool({ linked: false })
  });
  const invalid = await request(app)
    .post('/api/telegram/mini-app/session')
    .send({ initData: 'user=forged' });
  const unlinked = await request(app)
    .post('/api/telegram/mini-app/session')
    .send({ initData: createInitData() });

  assert.equal(invalid.status, 401);
  assert.equal(invalid.body.error.code, 'INVALID_TELEGRAM_AUTH');
  assert.equal(unlinked.status, 403);
  assert.equal(unlinked.body.error.code, 'TELEGRAM_ACCOUNT_NOT_LINKED');
});

test('Mini App can create maintenance requests for the linked tenant only', async () => {
  const pool = miniAppPool();
  let createdTenantId;
  let queuedNotification;
  const app = createApp({
    telegramLinkRepository: {},
    telegramBotToken: botToken,
    pool,
    maintenanceRequestRepository: {
      async createForTenant(tenantId, input) {
        createdTenantId = tenantId;
        return {
          id: 41,
          unitId: 5,
          description: input.description,
          status: 'open',
          createdAt: '2026-12-16'
        };
      }
    },
    maintenanceNotificationRepository: {
      async queue(input) {
        queuedNotification = input;
        return input;
      }
    }
  });
  const response = await request(app)
    .post('/api/telegram/mini-app/maintenance-requests')
    .send({
      initData: createInitData(),
      description: 'The kitchen tap is leaking'
    });

  assert.equal(response.status, 201);
  assert.equal(createdTenantId, 7);
  assert.equal(response.body.data.request.id, 41);
  assert.equal(queuedNotification.maintenanceRequestId, 41);
  assert.equal(queuedNotification.tenantId, 7);
});

test('Mini App creates a QR only for an unpaid invoice belonging to the linked tenant', async (t) => {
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

  const payment = {
    id: 50,
    status: 'pending',
    qrImage: 'data:image/png;base64,cXItZGF0YQ==',
    paymentDeeplink: 'https://pay.example/50',
    qrExpiresAt: new Date(Date.now() + 60_000)
  };
  const app = createApp({
    telegramLinkRepository: {},
    telegramBotToken: botToken,
    pool: miniAppPool(),
    paymentRepository: {
      async create(ownerId, input, tenantId) {
        assert.equal(ownerId, 2);
        assert.equal(tenantId, 7);
        assert.equal(input.invoiceId, 10);
        return { id: payment.id, ...input, status: 'pending' };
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
        return {
          qrImage: payment.qrImage,
          qrString: '000201',
          paymentDeeplink: payment.paymentDeeplink,
          expiresAt: payment.qrExpiresAt
        };
      }
    }
  });

  const unavailableInvoice = await request(app)
    .post('/api/telegram/mini-app/invoices/999/pay')
    .send({ initData: createInitData() });
  const response = await request(app)
    .post('/api/telegram/mini-app/invoices/10/pay')
    .send({ initData: createInitData() });

  assert.equal(unavailableInvoice.status, 404);
  assert.equal(response.status, 201);
  assert.equal(response.body.data.invoice.id, 10);
  assert.equal(response.body.data.payment.qrImage, payment.qrImage);
  assert.equal(
    response.body.data.payment.deeplink,
    payment.paymentDeeplink
  );
});
