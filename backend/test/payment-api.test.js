import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { PaymentRepositoryError } from '../src/repositories/payment-repository.js';

const secret = 'payment-api-secret';

function authCookie(ownerId) {
  const token = createSessionToken(ownerId, secret, Date.now() + 60_000);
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

function createInvoiceRepository() {
  return {
    async findByOwner(ownerId, invoiceId) {
      if (ownerId !== 1) {
        return null;
      }
      if (Number(invoiceId) === 1) {
        return {
          id: 1,
          invoiceNumber: 'INV-1',
          totalAmount: 300000,
          currency: 'USD',
          status: 'pending',
          dueDate: '2026-12-20'
        };
      }
      if (Number(invoiceId) === 2) {
        return {
          id: 2,
          totalAmount: 300000,
          currency: 'USD',
          status: 'paid'
        };
      }
      if (Number(invoiceId) === 3) {
        return {
          id: 3,
          totalAmount: 300000,
          currency: null,
          status: 'pending'
        };
      }
      return null;
    }
  };
}

function createPaymentRepository() {
  const payments = [];

  return {
    async listByOwner(ownerId) {
      return ownerId === 1 ? payments : [];
    },
    async findByOwner(ownerId, paymentId) {
      if (ownerId !== 1) {
        return null;
      }
      return payments.find((payment) =>
        payment.id === Number(paymentId)
      ) ?? null;
    },
    async create(ownerId, input) {
      if (payments.some((payment) =>
        payment.invoiceId === input.invoiceId &&
        ['pending', 'processing', 'paid'].includes(payment.status)
      )) {
        throw new PaymentRepositoryError(
          'DUPLICATE_PAYMENT',
          'An active or paid payment already exists'
        );
      }
      const payment = {
        id: payments.length + 1,
        invoiceId: input.invoiceId,
        amount: input.amount,
        currency: 'USD',
        method: input.method,
        status: 'pending',
        provider: input.provider,
        providerReference: input.providerReference,
        qrImage: null,
        qrExpiresAt: null,
        qrSentAt: null,
        confirmedBy: null,
        confirmedAt: null
      };
      payments.push(payment);
      return payment;
    },
    async updateQrData(paymentId, qrData) {
      const payment = payments.find((item) =>
        item.id === Number(paymentId)
      );
      Object.assign(payment, {
        qrImage: qrData.qrImage,
        qrString: qrData.qrString,
        deeplink: qrData.deeplink,
        qrExpiresAt: qrData.expiresAt
      });
      return payment;
    },
    async markQrSent(paymentId) {
      const payment = payments.find((item) =>
        item.id === Number(paymentId)
      );
      if (!payment || payment.status !== 'pending' || !payment.qrImage) {
        return null;
      }
      payment.qrSentAt = new Date();
      return payment;
    },
    async updateStatus(paymentId, status) {
      const payment = payments.find((item) =>
        item.id === Number(paymentId)
      );
      payment.status = status;
      return payment;
    }
  };
}

function createAppForTest({
  telegramLinkRepository,
  telegramPhotoSender,
  abaPayWayClient
} = {}) {
  process.env.ABA_PAYWAY_MERCHANT_ID = 'merchant-123';
  process.env.ABA_PAYWAY_API_KEY = 'test-api-key';
  process.env.ABA_PAYWAY_CALLBACK_URL =
    'https://example.com/api/payments/aba-payway/webhook';
  return createApp({
    ownerRepository: createOwnerRepository(),
    invoiceRepository: createInvoiceRepository(),
    paymentRepository: createPaymentRepository(),
    telegramLinkRepository,
    telegramBotToken: telegramLinkRepository ? 'telegram-test-token' : undefined,
    telegramPhotoSender,
    abaPayWayClient: abaPayWayClient || {
      async createQr({ providerReference, amount, currency }) {
        return {
          providerReference,
          amount,
          currency,
          qrImage: 'data:image/png;base64,aGVsbG8=',
          qrString: '000201',
          deeplink: 'abamobilebank://payment',
          expiresAt: new Date(Date.now() + 1_800_000)
        };
      },
      async checkTransaction() {
        return { data: { payment_status: 'PENDING' } };
      }
    },
    sessionSecret: secret
  });
}

test('payment routes reject missing session', async () => {
  const response = await request(createAppForTest())
    .get('/api/payments');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('listing payments does not wait for PayWay status checks', async () => {
  let statusChecks = 0;
  const app = createAppForTest({
    abaPayWayClient: {
      async createQr({ providerReference, amount, currency }) {
        return {
          providerReference,
          amount,
          currency,
          qrImage: 'data:image/png;base64,aGVsbG8=',
          qrString: '000201',
          deeplink: 'abamobilebank://payment',
          expiresAt: new Date(Date.now() + 1_800_000)
        };
      },
      async checkTransaction() {
        statusChecks += 1;
        return { data: { payment_status: 'PENDING' } };
      }
    }
  });
  await request(app)
    .post('/api/payments/create')
    .set('Cookie', authCookie(1))
    .send({ invoiceId: 1, amount: 300000 });

  const response = await request(app)
    .get('/api/payments')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 200);
  assert.equal(response.body.data.payments.length, 1);
  assert.equal(response.body.data.payments[0].status, 'pending');
  assert.equal(statusChecks, 0);
});

test('owner can create PayWay payment request', async () => {
  const response = await request(createAppForTest())
    .post('/api/payments/create')
    .set('Cookie', authCookie(1))
    .send({
      invoiceId: 1,
      amount: 300000
    });

    test('owner can send an active payment QR to the linked tenant', async () => {
      const photoRequests = [];
      const app = createAppForTest({
        telegramLinkRepository: {
          async findLinkedByInvoice(ownerId, invoiceId) {
            assert.equal(ownerId, 1);
            assert.equal(invoiceId, 1);
            return { tenantId: 7, telegramUserId: 123456 };
          }
        },
        async telegramPhotoSender(input) {
          photoRequests.push(input);
        }
      });
      await request(app)
        .post('/api/payments/create')
        .set('Cookie', authCookie(1))
        .send({ invoiceId: 1, amount: 300000 });

      const response = await request(app)
        .post('/api/payments/1/send-qr')
        .set('Cookie', authCookie(1));

      assert.equal(response.status, 200);
      assert.equal(response.body.data.payment.id, 1);
      assert.ok(response.body.data.payment.qrSentAt);
      assert.equal(photoRequests.length, 1);
      assert.equal(photoRequests[0].chatId, 123456);
      assert.equal(
        photoRequests[0].photoData,
        'data:image/png;base64,aGVsbG8='
      );
      assert.match(photoRequests[0].caption, /INV-1/);
      assert.match(photoRequests[0].caption, /USD/);
    });

    test('owner cannot send a payment QR if the tenant has not linked Telegram', async () => {
      let photoSent = false;
      const app = createAppForTest({
        telegramLinkRepository: {
          async findLinkedByInvoice() {
            return null;
          }
        },
        async telegramPhotoSender() {
          photoSent = true;
        }
      });
      await request(app)
        .post('/api/payments/create')
        .set('Cookie', authCookie(1))
        .send({ invoiceId: 1, amount: 300000 });

      const response = await request(app)
        .post('/api/payments/1/send-qr')
        .set('Cookie', authCookie(1));

      assert.equal(response.status, 409);
      assert.equal(response.body.error.code, 'TELEGRAM_ACCOUNT_NOT_LINKED');
      assert.equal(photoSent, false);
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.payment.invoiceId, 1);
  assert.equal(response.body.data.payment.amount, 300000);
  assert.match(response.body.data.providerReference, /^[A-F0-9]{20}$/);
  assert.equal(response.body.data.qrImage, 'data:image/png;base64,aGVsbG8=');
  assert.equal(response.body.data.qrString, '000201');
});

test('owner can check a pending PayWay payment status', async () => {
  const app = createAppForTest();
  await request(app)
    .post('/api/payments/create')
    .set('Cookie', authCookie(1))
    .send({
      invoiceId: 1,
      amount: 300000
    });

  const response = await request(app)
    .post('/api/payments/1/check-status')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 200);
  assert.equal(response.body.data.providerStatus, 'PENDING');
  assert.equal(response.body.data.payment.status, 'pending');
});

test('payment amount mismatch returns 400', async () => {
  const response = await request(createAppForTest())
    .post('/api/payments/create')
    .set('Cookie', authCookie(1))
    .send({
      invoiceId: 1,
      amount: 299999
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'PAYMENT_AMOUNT_MISMATCH');
});

test('paid invoice cannot create another payment', async () => {
  const response = await request(createAppForTest())
    .post('/api/payments/create')
    .set('Cookie', authCookie(1))
    .send({
      invoiceId: 2,
      amount: 300000
    });

    test('legacy invoice without currency cannot create a payment QR', async () => {
      const response = await request(createAppForTest())
        .post('/api/payments/create')
        .set('Cookie', authCookie(1))
        .send({
          invoiceId: 3,
          amount: 300000
        });

      assert.equal(response.status, 400);
      assert.equal(response.body.error.code, 'INVOICE_CURRENCY_REQUIRED');
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'INVOICE_ALREADY_PAID');
});

test('cross-owner payment view returns NOT_FOUND', async () => {
  const app = createAppForTest();
  await request(app)
    .post('/api/payments/create')
    .set('Cookie', authCookie(1))
    .send({
      invoiceId: 1,
      amount: 300000
    });

  const response = await request(app)
    .get('/api/payments/1')
    .set('Cookie', authCookie(2));

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});
