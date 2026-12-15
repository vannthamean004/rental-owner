import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AbaPayWayError,
  validateAbaPayWayAmount,
  createAbaPayWayProviderReference,
  createAbaPayWaySignature,
  verifyAbaPayWaySignature,
  createAbaPayWayRequest
} from '../src/services/aba-payway.js';

test('ABA PayWay amount must be positive integer cents', () => {
  assert.equal(validateAbaPayWayAmount(300000), 300000);
  assert.throws(
    () => validateAbaPayWayAmount(10.5),
    (error) =>
      error instanceof AbaPayWayError &&
      error.code === 'VALIDATION_ERROR'
  );
  assert.throws(
    () => validateAbaPayWayAmount(0),
    (error) =>
      error instanceof AbaPayWayError &&
      error.code === 'VALIDATION_ERROR'
  );
});

test('ABA PayWay provider reference identifies invoice and time', () => {
  const reference =
    createAbaPayWayProviderReference(
      42,
      Date.parse('2026-01-01T00:00:00Z')
    );

  assert.match(reference, /^ABA-42-1767225600000-[A-F0-9]{16}$/);
});

test('ABA PayWay signature verifies exact payload', () => {
  const payload =
    '{"merchantId":"merchant","amount":300000}';
  const signature =
    createAbaPayWaySignature(payload, 'test-api-key');

  assert.equal(
    verifyAbaPayWaySignature(
      payload,
      signature,
      'test-api-key'
    ),
    true
  );
  assert.equal(
    verifyAbaPayWaySignature(
      `${payload} `,
      signature,
      'test-api-key'
    ),
    false
  );
});

test('missing merchant credentials return safe configuration error', () => {
  assert.throws(
    () =>
      createAbaPayWayRequest({
        invoiceId: 1,
        amount: 300000,
        merchantId: '',
        apiKey: '',
        nowMs: Date.parse('2026-01-01T00:00:00Z')
      }),
    (error) =>
      error instanceof AbaPayWayError &&
      error.code === 'PAYWAY_CONFIGURATION_ERROR'
  );
});

test('ABA PayWay request includes provider reference and signature', () => {
  const request = createAbaPayWayRequest({
    invoiceId: 42,
    amount: 300000,
    merchantId: 'merchant-123',
    apiKey: 'test-api-key',
    callbackUrl: 'https://example.com/api/payments/aba-payway/webhook',
    returnUrl: 'https://example.com/payments/complete',
    nowMs: Date.parse('2026-01-01T00:00:00Z')
  });

  assert.equal(request.provider, 'aba-payway');
  assert.equal(request.amount, 300000);
  assert.match(
    request.providerReference,
    /^ABA-42-/
  );
  assert.match(request.signature, /^[a-f0-9]{64}$/);
  assert.equal(request.redirectUrl, 'https://example.com/api/payments/aba-payway/webhook');
  assert.equal(
    JSON.parse(request.payload).returnUrl,
    'https://example.com/payments/complete'
  );
});
