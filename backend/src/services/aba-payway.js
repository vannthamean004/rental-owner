import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual
} from 'node:crypto';

export class AbaPayWayError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AbaPayWayError';
    this.code = code;
  }
}

export function validateAbaPayWayAmount(amount) {
  const cents = Number(amount);
  if (!Number.isInteger(cents) || cents <= 0) {
    throw new AbaPayWayError(
      'VALIDATION_ERROR',
      'Payment amount must be a positive integer in cents'
    );
  }
  return cents;
}

export function createAbaPayWayProviderReference(invoiceId, nowMs = Date.now()) {
  if (!Number.isInteger(Number(invoiceId)) || Number(invoiceId) <= 0) {
    throw new AbaPayWayError(
      'VALIDATION_ERROR',
      'A valid invoice ID is required'
    );
  }

  const randomPart =
    randomBytes(8).toString('hex').toUpperCase();
  return `ABA-${Number(invoiceId)}-${nowMs}-${randomPart}`;
}

export function createAbaPayWaySignature(payload, apiKey) {
  if (
    typeof payload !== 'string' ||
    typeof apiKey !== 'string' ||
    apiKey.length === 0
  ) {
    throw new AbaPayWayError(
      'PAYWAY_CONFIGURATION_ERROR',
      'ABA PayWay API key is not configured'
    );
  }

  return createHmac('sha256', apiKey)
    .update(payload)
    .digest('hex');
}

export function verifyAbaPayWaySignature(payload, signature, apiKey) {
  if (
    typeof payload !== 'string' ||
    typeof signature !== 'string' ||
    typeof apiKey !== 'string' ||
    apiKey.length === 0
  ) {
    return false;
  }

  const expected = createAbaPayWaySignature(payload, apiKey);
  const actualBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);

  return (
    actualBytes.length === expectedBytes.length &&
    timingSafeEqual(actualBytes, expectedBytes)
  );
}

export function createAbaPayWayPayloadHash(payload) {
  if (typeof payload !== 'string') {
    throw new AbaPayWayError(
      'VALIDATION_ERROR',
      'Webhook payload must be valid JSON'
    );
  }
  return createHash('sha256').update(payload).digest('hex');
}

export function createAbaPayWayRequest({
  invoiceId,
  amount,
  merchantId,
  apiKey,
  callbackUrl,
  returnUrl,
  nowMs = Date.now()
}) {
  if (
    typeof merchantId !== 'string' ||
    merchantId.length === 0 ||
    typeof apiKey !== 'string' ||
    apiKey.length === 0
  ) {
    throw new AbaPayWayError(
      'PAYWAY_CONFIGURATION_ERROR',
      'ABA PayWay merchant credentials are not configured'
    );
  }

  const cents = validateAbaPayWayAmount(amount);
  const providerReference =
    createAbaPayWayProviderReference(invoiceId, nowMs);
  const payload = JSON.stringify({
    merchantId,
    invoiceId: Number(invoiceId),
    amount: cents,
    providerReference,
    callbackUrl:
      typeof callbackUrl === 'string'
        ? callbackUrl
        : '',
    returnUrl:
      typeof returnUrl === 'string'
        ? returnUrl
        : ''
  });
  const signature =
    createAbaPayWaySignature(payload, apiKey);

  return {
    provider: 'aba-payway',
    providerReference,
    amount: cents,
    redirectUrl:
      typeof callbackUrl === 'string' &&
      callbackUrl.length > 0
        ? callbackUrl
        : null,
    payload,
    signature
  };
}
