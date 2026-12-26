import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  AbaPayWayError,
  createAbaPayWayCallbackSignature,
  createAbaPayWayClient,
  createAbaPayWayRequest,
  formatAbaPayWayAmount,
  getVerifiedAbaPaymentStatus,
  reconcilePendingAbaPayments,
  resolveAbaPayWayCallbackUrl
} from '../src/services/aba-payway.js';

test('ABA callback URL uses Render external URL when explicit URL is unset', () => {
  assert.equal(
    resolveAbaPayWayCallbackUrl({
      callbackUrl: '',
      renderExternalUrl: 'https://rental-owner.onrender.com/'
    }),
    'https://rental-owner.onrender.com/api/payments/aba-payway/webhook'
  );
});

test('ABA callback URL prefers configured URL and rejects non-HTTPS Render URLs', () => {
  assert.equal(
    resolveAbaPayWayCallbackUrl({
      callbackUrl: 'https://payments.example.com/callback',
      renderExternalUrl: 'https://rental-owner.onrender.com'
    }),
    'https://payments.example.com/callback'
  );
  assert.equal(
    resolveAbaPayWayCallbackUrl({
      callbackUrl: '',
      renderExternalUrl: 'http://localhost:3000'
    }),
    undefined
  );
});

test('ABA amounts convert USD cents and preserve KHR riel', () => {
  assert.equal(formatAbaPayWayAmount(1250, 'USD'), '12.50');
  assert.equal(formatAbaPayWayAmount(25000, 'KHR'), '25000');
  assert.throws(
    () => formatAbaPayWayAmount(99, 'KHR'),
    (error) =>
      error instanceof AbaPayWayError &&
      error.code === 'VALIDATION_ERROR'
  );
});

test('ABA QR request signs the documented ordered fields with HMAC-SHA512', () => {
  const request = createAbaPayWayRequest({
    amount: 1250,
    currency: 'USD',
    merchantId: 'merchant-123',
    apiKey: 'sandbox-secret',
    callbackUrl: 'https://example.com/api/payments/aba-payway/webhook',
    invoiceId: 42,
    providerReference: 'ABCDEF0123456789ABCD',
    nowMs: Date.parse('2026-01-01T00:00:00Z')
  });
  const body = request.payload;
  const signingInput = [
    body.req_time,
    body.merchant_id,
    body.tran_id,
    body.amount,
    body.items,
    body.first_name,
    body.last_name,
    body.email,
    body.phone,
    body.purchase_type,
    body.payment_option,
    body.callback_url,
    body.return_deeplink,
    body.currency,
    body.custom_fields,
    body.return_params,
    body.payout,
    body.lifetime,
    body.qr_image_template,
    body.credit_narration,
    body.debit_narration,
    body.extra_response_fields.join(',')
  ].join('');
  const expectedHash = createHmac('sha512', 'sandbox-secret')
    .update(signingInput)
    .digest('base64');

  assert.equal(body.amount, '12.50');
  assert.equal(body.req_time, '20260101000000');
  assert.equal(body.payment_option, 'abapay_khqr');
  assert.equal(body.lifetime, String(120 * 24 * 60));
  assert.equal(body.hash, expectedHash);
  assert.equal(request.providerReference, body.tran_id);
});

test('ABA QR client sends request to Sandbox and validates QR response', async () => {
  const calls = [];
  const client = createAbaPayWayClient({
    merchantId: 'merchant-123',
    apiKey: 'sandbox-secret',
    callbackUrl: 'https://example.com/payments/callback',
    fetchImplementation: async (url, options) => {
      calls.push({ url: String(url), options });
      return {
        ok: true,
        async json() {
          return {
            status: { code: '0' },
            qrImage: 'data:image/png;base64,aGVsbG8=',
            qrString: '000201',
            abapay_deeplink: 'abamobilebank://payment'
          };
        }
      };
    }
  });

  const qr = await client.createQr({
    invoiceId: 42,
    amount: 1250,
    currency: 'USD',
    providerReference: 'ABCDEF0123456789ABCD'
  });
  const sentBody = JSON.parse(calls[0].options.body);
  const expectedLifetimeMs = 120 * 24 * 60 * 60 * 1000;
  const checkedAt = Date.now();

  assert.match(calls[0].url, /checkout-sandbox\.payway\.com\.kh/);
  assert.match(calls[0].url, /payments\/generate-qr$/);
  assert.equal(sentBody.amount, '12.50');
  assert.equal(sentBody.lifetime, String(120 * 24 * 60));
  assert.equal(qr.qrString, '000201');
  assert.equal(qr.deeplink, 'abamobilebank://payment');
  assert.ok(
    qr.expiresAt.getTime() >=
      checkedAt + expectedLifetimeMs - 5000
  );
  assert.ok(
    qr.expiresAt.getTime() <= checkedAt + expectedLifetimeMs
  );
});

test('ABA client rejects malformed QR responses', async () => {
  const client = createAbaPayWayClient({
    merchantId: 'merchant-123',
    apiKey: 'sandbox-secret',
    callbackUrl: 'https://example.com/payments/callback',
    fetchImplementation: async () => ({
      ok: true,
      async json() {
        return {
          status: { code: '0' },
          qrImage: 'not-an-image',
          qrString: '000201'
        };
      }
    })
  });

  await assert.rejects(
    client.createQr({
      invoiceId: 42,
      amount: 1250,
      currency: 'USD',
      providerReference: 'ABCDEF0123456789ABCD'
    }),
    (error) =>
      error instanceof AbaPayWayError &&
      error.code === 'PAYWAY_RESPONSE_ERROR'
  );
});

test('ABA invalid JSON errors retain safe upstream response metadata', async () => {
  const client = createAbaPayWayClient({
    merchantId: 'merchant-123',
    apiKey: 'sandbox-secret',
    fetchImplementation: async () => ({
      ok: false,
      status: 502,
      headers: new Headers({ 'content-type': 'text/html' }),
      async json() {
        throw new SyntaxError('Unexpected token <');
      }
    })
  });

  await assert.rejects(
    client.checkTransaction('ABA-1'),
    (error) =>
      error instanceof AbaPayWayError &&
      error.code === 'PAYWAY_RESPONSE_ERROR' &&
      error.upstreamStatus === 502 &&
      error.upstreamContentType === 'text/html'
  );
});

test('ABA transaction response maps only recognized payment states', () => {
  assert.equal(
    getVerifiedAbaPaymentStatus({
      data: { payment_status: 'APPROVED' }
    }),
    'paid'
  );
  assert.equal(
    getVerifiedAbaPaymentStatus({
      data: { payment_status: 'PENDING' }
    }),
    null
  );
});

test('ABA Check Transaction rejection exposes provider code and message', async () => {
  const client = createAbaPayWayClient({
    merchantId: 'merchant-123',
    apiKey: 'sandbox-secret',
    callbackUrl: 'https://example.com/payments/callback',
    fetchImplementation: async () => ({
      ok: false,
      status: 400,
      async json() {
        return {
          status: {
            code: '6',
            message: 'wrong domain'
          }
        };
      }
    })
  });

  await assert.rejects(
    client.checkTransaction('ABCDEF0123456789ABCD'),
    (error) =>
      error instanceof AbaPayWayError &&
      error.code === 'PAYWAY_REQUEST_FAILED' &&
      error.providerCode === '6' &&
      error.providerMessage === 'wrong domain'
  );
});

test('ABA Check Transaction accepts a Success status message', async () => {
  const client = createAbaPayWayClient({
    merchantId: 'merchant-123',
    apiKey: 'sandbox-secret',
    callbackUrl: 'https://example.com/payments/callback',
    fetchImplementation: async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          status: {
            code: '6',
            message: 'Success!'
          },
          data: {
            payment_status: 'PENDING'
          }
        };
      }
    })
  });

  const response =
    await client.checkTransaction('ABCDEF0123456789ABCD');
  assert.equal(response.status.code, '6');
  assert.equal(getVerifiedAbaPaymentStatus(response), null);
});

test('pending ABA payment reconciles with approved Check Transaction', async () => {
  let checkedReference = null;
  let transitionPayload = null;
  const payments = [{
    id: 1,
    provider: 'aba-payway',
    providerReference: 'ABCDEF0123456789ABCD',
    amount: 6750,
    status: 'pending'
  }];

  const reconciled = await reconcilePendingAbaPayments({
    payments,
    abaPayWayClient: {
      async checkTransaction(reference) {
        checkedReference = reference;
        return {
          data: { payment_status: 'APPROVED' }
        };
      }
    },
    paymentTransitionService: {
      async applyVerifiedWebhook(payload) {
        transitionPayload = payload;
        return { ...payments[0], status: 'paid' };
      }
    }
  });

  assert.equal(checkedReference, 'ABCDEF0123456789ABCD');
  assert.deepEqual(transitionPayload, {
    status: 'paid',
    providerReference: 'ABCDEF0123456789ABCD',
    amount: 6750
  });
  assert.equal(reconciled[0].status, 'paid');
});

test('ABA callback signature is stable regardless of JSON property order', () => {
  const first = createAbaPayWayCallbackSignature({
    status: '0',
    tran_id: 'ABC123',
    amount: 12.5
  }, 'sandbox-secret');
  const second = createAbaPayWayCallbackSignature({
    amount: 12.5,
    tran_id: 'ABC123',
    status: '0'
  }, 'sandbox-secret');

  assert.equal(first, second);
});
