import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  createSessionToken,
  SESSION_COOKIE_NAME
} from '../src/services/session.js';

const sessionSecret = 'owner-account-test-secret';
const owner = {
  id: 1,
  name: 'Owner One',
  email: 'owner@example.com',
  phone: null,
  bankName: '',
  bankAccountName: '',
  bankAccountNumber: '',
  bankCurrency: 'USD',
  exchangeRateKhrPerUsd: null,
  signatureDataUrl: '',
  paymentQrDataUrl: '',
  status: 'active'
};

function createOwnerAccountApp() {
  const ownerRepository = {
    async findById(id) {
      return Number(id) === owner.id ? owner : null;
    },
    async findByIdWithSignature(id) {
      return Number(id) === owner.id ? owner : null;
    },
    async findByEmail() {
      return owner;
    },
    async updateBankDetails(id, details) {
      if (Number(id) !== owner.id) return null;
      Object.assign(owner, details);
      return owner;
    },
    async updateExchangeRate(id, exchangeRateKhrPerUsd) {
      if (Number(id) !== owner.id) return null;
      owner.exchangeRateKhrPerUsd = exchangeRateKhrPerUsd === null
        ? null
        : Number(exchangeRateKhrPerUsd);
      return owner;
    },
    async updateSignatureDataUrl(id, signatureDataUrl) {
      if (Number(id) !== owner.id) return null;
      owner.signatureDataUrl = signatureDataUrl || '';
      return owner;
    },
    async updateInvoiceImages(id, signatureDataUrl, paymentQrDataUrl) {
      if (Number(id) !== owner.id) return null;
      owner.signatureDataUrl = signatureDataUrl || '';
      owner.paymentQrDataUrl = paymentQrDataUrl || '';
      return owner;
    }
  };
  return createApp({
    ownerRepository,
    sessionSecret
  });
}

function ownerCookie() {
  const token = createSessionToken(
    owner.id,
    sessionSecret,
    Date.now() + 60_000
  );
  return `${SESSION_COOKIE_NAME}=${token}`;
}

test('owner can save bank details for printed invoices', async () => {
  const app = createOwnerAccountApp();
  const response = await request(app)
    .patch('/api/owner-account/bank-details')
    .set('Cookie', ownerCookie())
    .send({
      bankName: 'ABA Bank',
      bankAccountName: 'Owner One',
      bankAccountNumber: '000 387 094',
      bankCurrency: 'USD'
    });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data.owner, {
    bankName: 'ABA Bank',
    bankAccountName: 'Owner One',
    bankAccountNumber: '000 387 094',
    bankCurrency: 'USD'
  });

  const profile = await request(app)
    .get('/api/auth/me')
    .set('Cookie', ownerCookie());
  assert.equal(profile.body.data.owner.bankAccountNumber, '000 387 094');
});

test('owner bank details require an authenticated session', async () => {
  const app = createOwnerAccountApp();
  const response = await request(app)
    .patch('/api/owner-account/bank-details')
    .send({
      bankName: 'ABA Bank',
      bankAccountName: 'Owner One',
      bankAccountNumber: '000 387 094',
      bankCurrency: 'USD'
    });

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('owner bank details reject unsupported currencies', async () => {
  const app = createOwnerAccountApp();
  const response = await request(app)
    .patch('/api/owner-account/bank-details')
    .set('Cookie', ownerCookie())
    .send({
      bankName: 'ABA Bank',
      bankAccountName: 'Owner One',
      bankAccountNumber: '000 387 094',
      bankCurrency: 'EUR'
    });

    test('owner can save and clear the currency exchange rate', async () => {
      const app = createOwnerAccountApp();
      const saved = await request(app)
        .patch('/api/owner-account/exchange-rate')
        .set('Cookie', ownerCookie())
        .send({ exchangeRateKhrPerUsd: '4100.5' });

      assert.equal(saved.status, 200);
      assert.equal(saved.body.data.owner.exchangeRateKhrPerUsd, 4100.5);

      const profile = await request(app)
        .get('/api/auth/me')
        .set('Cookie', ownerCookie());
      assert.equal(profile.body.data.owner.exchangeRateKhrPerUsd, 4100.5);

      const cleared = await request(app)
        .patch('/api/owner-account/exchange-rate')
        .set('Cookie', ownerCookie())
        .send({ exchangeRateKhrPerUsd: null });
      assert.equal(cleared.status, 200);
      assert.equal(cleared.body.data.owner.exchangeRateKhrPerUsd, null);
    });

    test('owner exchange rate rejects invalid values', async () => {
      const app = createOwnerAccountApp();
      const response = await request(app)
        .patch('/api/owner-account/exchange-rate')
        .set('Cookie', ownerCookie())
        .send({ exchangeRateKhrPerUsd: '0' });

      assert.equal(response.status, 400);
      assert.equal(response.body.error.code, 'VALIDATION_ERROR');
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('owner can save a private signature for printed invoices', async () => {
  const app = createOwnerAccountApp();
  const signatureDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const response = await request(app)
    .patch('/api/owner-account/signature')
    .set('Cookie', ownerCookie())
    .send({ signatureDataUrl });

  assert.equal(response.status, 200);
  assert.equal(
    response.body.data.owner.signatureDataUrl,
    signatureDataUrl
  );

  const profile = await request(app)
    .get('/api/auth/me')
    .set('Cookie', ownerCookie());
  assert.equal(
    profile.body.data.owner.signatureDataUrl,
    signatureDataUrl
  );

  const cleared = await request(app)
    .patch('/api/owner-account/signature')
    .set('Cookie', ownerCookie())
    .send({ signatureDataUrl: null });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.data.owner.signatureDataUrl, '');
});

test('owner signature requires authentication and valid raster image data', async () => {
  const app = createOwnerAccountApp();
  const unauthorized = await request(app)
    .patch('/api/owner-account/signature')
    .send({ signatureDataUrl: 'data:image/png;base64,iVBORw0KGgo=' });
  assert.equal(unauthorized.status, 401);

  const invalid = await request(app)
    .patch('/api/owner-account/signature')
    .set('Cookie', ownerCookie())
    .send({ signatureDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
});

test('owner can save a private signature and payment QR for printed invoices', async () => {
  const app = createOwnerAccountApp();
  const signatureDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const paymentQrDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const response = await request(app)
    .patch('/api/owner-account/invoice-images')
    .set('Cookie', ownerCookie())
    .send({ signatureDataUrl, paymentQrDataUrl });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data.owner, {
    signatureDataUrl,
    paymentQrDataUrl
  });

  const profile = await request(app)
    .get('/api/auth/me')
    .set('Cookie', ownerCookie());
  assert.equal(profile.body.data.owner.paymentQrDataUrl, paymentQrDataUrl);

  const cleared = await request(app)
    .patch('/api/owner-account/invoice-images')
    .set('Cookie', ownerCookie())
    .send({ signatureDataUrl: null, paymentQrDataUrl: null });
  assert.equal(cleared.status, 200);
  assert.deepEqual(cleared.body.data.owner, {
    signatureDataUrl: '',
    paymentQrDataUrl: ''
  });
});

test('invoice images require authentication and valid raster data', async () => {
  const app = createOwnerAccountApp();
  const unauthorized = await request(app)
    .patch('/api/owner-account/invoice-images')
    .send({
      signatureDataUrl: null,
      paymentQrDataUrl: 'data:image/png;base64,iVBORw0KGgo='
    });
  assert.equal(unauthorized.status, 401);

  const invalid = await request(app)
    .patch('/api/owner-account/invoice-images')
    .set('Cookie', ownerCookie())
    .send({
      signatureDataUrl: null,
      paymentQrDataUrl: 'data:image/svg+xml;base64,PHN2Zz4='
    });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
});
