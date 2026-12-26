import {
  createHmac,
  randomBytes,
  timingSafeEqual
} from 'node:crypto';

const SANDBOX_API_URL = 'https://checkout-sandbox.payway.com.kh';
const QR_ENDPOINT = '/api/payment-gateway/v1/payments/generate-qr';
const CHECK_ENDPOINT =
  '/api/payment-gateway/v1/payments/check-transaction-2';
const ABA_QR_LIFETIME_MAX_MINUTES = 120 * 24 * 60;

export class AbaPayWayError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'AbaPayWayError';
    this.code = code;
  }
}

export function resolveAbaPayWayCallbackUrl({
  callbackUrl = process.env.ABA_PAYWAY_CALLBACK_URL,
  renderExternalUrl = process.env.RENDER_EXTERNAL_URL
} = {}) {
  if (typeof callbackUrl === 'string' && callbackUrl.trim()) {
    return callbackUrl.trim();
  }
  if (typeof renderExternalUrl !== 'string' || !renderExternalUrl.trim()) {
    return undefined;
  }

  try {
    const externalUrl = new URL(renderExternalUrl);
    if (externalUrl.protocol !== 'https:') {
      return undefined;
    }
    return new URL(
      '/api/payments/aba-payway/webhook',
      externalUrl
    ).toString();
  } catch {
    return undefined;
  }
}

export function validateAbaPayWayAmount(amount) {
  const value = Number(amount);
  if (!Number.isInteger(value) || value <= 0) {
    throw new AbaPayWayError(
      'VALIDATION_ERROR',
      'Payment amount must be a positive integer'
    );
  }
  return value;
}

export function formatAbaPayWayAmount(amount, currency) {
  const value = validateAbaPayWayAmount(amount);
  if (currency === 'USD') {
    if (value < 1) {
      throw new AbaPayWayError(
        'VALIDATION_ERROR',
        'USD payments must be at least one cent'
      );
    }
    return (value / 100).toFixed(2);
  }
  if (currency === 'KHR') {
    if (value < 100) {
      throw new AbaPayWayError(
        'VALIDATION_ERROR',
        'KHR payments must be at least 100 riel'
      );
    }
    return String(value);
  }
  throw new AbaPayWayError(
    'VALIDATION_ERROR',
    'Invoice currency must be USD or KHR'
  );
}

function formatRequestTime(nowMs) {
  const date = new Date(nowMs);
  const part = (value) => String(value).padStart(2, '0');
  return [
    date.getUTCFullYear(),
    part(date.getUTCMonth() + 1),
    part(date.getUTCDate()),
    part(date.getUTCHours()),
    part(date.getUTCMinutes()),
    part(date.getUTCSeconds())
  ].join('');
}

function base64(value) {
  return Buffer.from(value, 'utf8').toString('base64');
}

export function createAbaPayWayProviderReference() {
  return randomBytes(10).toString('hex').toUpperCase();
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

  return createHmac('sha512', apiKey)
    .update(payload)
    .digest('base64');
}

function stringifyCallbackValue(value) {
  if (value === null || value === undefined || value === false) {
    return '';
  }
  if (value === true) {
    return '1';
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

export function createAbaPayWayCallbackSignature(payload, apiKey) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AbaPayWayError(
      'VALIDATION_ERROR',
      'ABA callback payload must be an object'
    );
  }
  const signingPayload = Object.keys(payload)
    .sort()
    .map((key) => stringifyCallbackValue(payload[key]))
    .join('');
  return createAbaPayWaySignature(signingPayload, apiKey);
}

export function verifyAbaPayWayCallbackSignature(
  payload,
  signature,
  apiKey
) {
  if (typeof signature !== 'string' || !signature) {
    return false;
  }
  let expected;
  try {
    expected = createAbaPayWayCallbackSignature(payload, apiKey);
  } catch {
    return false;
  }
  const expectedBytes = Buffer.from(expected, 'base64');
  const actualBytes = Buffer.from(signature, 'base64');
  return (
    actualBytes.toString('base64') === signature &&
    actualBytes.length === expectedBytes.length &&
    timingSafeEqual(actualBytes, expectedBytes)
  );
}

export function createAbaPayWayRequest({
  amount,
  currency,
  merchantId,
  apiKey,
  callbackUrl,
  invoiceId,
  providerReference = createAbaPayWayProviderReference(),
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
  if (
    typeof providerReference !== 'string' ||
    providerReference.length > 20 ||
    providerReference.length === 0
  ) {
    throw new AbaPayWayError(
      'VALIDATION_ERROR',
      'ABA transaction reference must contain 1 to 20 characters'
    );
  }
  if (!Number.isInteger(Number(invoiceId)) || Number(invoiceId) <= 0) {
    throw new AbaPayWayError(
      'VALIDATION_ERROR',
      'A valid invoice ID is required'
    );
  }
  if (
    typeof callbackUrl !== 'string' ||
    !callbackUrl.startsWith('https://')
  ) {
    throw new AbaPayWayError(
      'PAYWAY_CONFIGURATION_ERROR',
      'A public HTTPS ABA callback URL is required'
    );
  }

  const callback = base64(callbackUrl);
  const request = {
    req_time: formatRequestTime(nowMs),
    merchant_id: merchantId,
    tran_id: providerReference,
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    amount: formatAbaPayWayAmount(amount, currency),
    currency,
    purchase_type: 'purchase',
    payment_option: 'abapay_khqr',
    items: '',
    callback_url: callback,
    return_deeplink: '',
    custom_fields: '',
    return_params: JSON.stringify({
      invoice_id: Number(invoiceId)
    }),
    payout: '',
    lifetime: String(ABA_QR_LIFETIME_MAX_MINUTES),
    qr_image_template: 'template3_color',
    credit_narration: '',
    debit_narration: '',
    extra_response_fields: ['checkout_qr_url']
  };
  const signingPayload = [
    request.req_time,
    request.merchant_id,
    request.tran_id,
    request.amount,
    request.items,
    request.first_name,
    request.last_name,
    request.email,
    request.phone,
    request.purchase_type,
    request.payment_option,
    request.callback_url,
    request.return_deeplink,
    request.currency,
    request.custom_fields,
    request.return_params,
    request.payout,
    request.lifetime,
    request.qr_image_template,
    request.credit_narration,
    request.debit_narration,
    request.extra_response_fields.join(',')
  ].join('');

  return {
    provider: 'aba-payway',
    providerReference,
    amount: validateAbaPayWayAmount(amount),
    currency,
    payload: {
      ...request,
      hash: createAbaPayWaySignature(signingPayload, apiKey)
    }
  };
}

async function postJson(url, payload, fetchImplementation, operation) {
  let response;
  try {
    response = await fetchImplementation(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(15_000)
    });
  } catch (error) {
    throw new AbaPayWayError(
      'PAYWAY_NETWORK_ERROR',
      `ABA PayWay ${operation} request could not connect`,
      error
    );
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    const responseError = new AbaPayWayError(
      'PAYWAY_RESPONSE_ERROR',
      `ABA PayWay ${operation} returned invalid JSON`,
      error
    );
    responseError.upstreamStatus = response.status;
    responseError.upstreamContentType =
      response.headers?.get?.('content-type') || null;
    throw responseError;
  }
  const providerCode =
    result?.status?.code ??
    result?.code ??
    null;
  const providerMessage =
    result?.status?.message ??
    result?.message ??
    '';
  const normalizedProviderCode =
    typeof providerCode === 'string'
      ? providerCode.trim().toUpperCase()
      : providerCode;
  const normalizedProviderMessage =
    typeof providerMessage === 'string'
      ? providerMessage.trim().toUpperCase()
      : '';
  const providerSucceeded =
    normalizedProviderCode === '0' ||
    normalizedProviderCode === 0 ||
    normalizedProviderCode === 'SUCCESS' ||
    normalizedProviderCode === 'SUCCESS!' ||
    normalizedProviderCode === 'SUCCEEDED' ||
    normalizedProviderCode === 'APPROVED' ||
    normalizedProviderCode === 'PAID' ||
    normalizedProviderMessage === 'SUCCESS' ||
    normalizedProviderMessage === 'SUCCESS!' ||
    normalizedProviderMessage === 'SUCCEEDED';
  if (!response.ok || (providerCode !== null && !providerSucceeded)) {
    const error = new AbaPayWayError(
      'PAYWAY_REQUEST_FAILED',
      `ABA PayWay ${operation} was rejected: ${providerMessage}`,
    );
    error.providerCode = String(providerCode);
    error.providerMessage = String(providerMessage);
    throw error;
  }
  return result;
}

export function createAbaPayWayClient({
  merchantId = process.env.ABA_PAYWAY_MERCHANT_ID,
  apiKey = process.env.ABA_PAYWAY_API_KEY,
  apiUrl = process.env.ABA_PAYWAY_API_URL || SANDBOX_API_URL,
  callbackUrl = resolveAbaPayWayCallbackUrl(),
  fetchImplementation = fetch
} = {}) {
  let parsedApiUrl;
  try {
    parsedApiUrl = new URL(apiUrl);
  } catch (error) {
    throw new AbaPayWayError(
      'PAYWAY_CONFIGURATION_ERROR',
      'ABA_PAYWAY_API_URL must be a valid HTTPS URL',
      error
    );
  }
  if (parsedApiUrl.protocol !== 'https:') {
    throw new AbaPayWayError(
      'PAYWAY_CONFIGURATION_ERROR',
      'ABA_PAYWAY_API_URL must use HTTPS'
    );
  }
  if (
    !['checkout-sandbox.payway.com.kh', 'checkout.payway.com.kh']
      .includes(parsedApiUrl.hostname)
  ) {
    throw new AbaPayWayError(
      'PAYWAY_CONFIGURATION_ERROR',
      'ABA_PAYWAY_API_URL must use an official PayWay checkout host'
    );
  }

  return {
    async createQr({ invoiceId, amount, currency, providerReference }) {
      const request = createAbaPayWayRequest({
        invoiceId,
        amount,
        currency,
        merchantId,
        apiKey,
        callbackUrl,
        providerReference
      });
      const response = await postJson(
        new URL(QR_ENDPOINT, parsedApiUrl),
        request.payload,
        fetchImplementation,
        'QR creation'
      );
      if (
        typeof response.qrImage !== 'string' ||
        !/^data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/.test(
          response.qrImage
        ) ||
        typeof response.qrString !== 'string' ||
        !response.qrString
      ) {
        throw new AbaPayWayError(
          'PAYWAY_RESPONSE_ERROR',
          'ABA PayWay response did not contain a valid QR code'
        );
      }
      return {
        providerReference: request.providerReference,
        amount: request.amount,
        currency: request.currency,
        qrImage: response.qrImage,
        qrString: response.qrString,
        deeplink:
          typeof response.abapay_deeplink === 'string'
            ? response.abapay_deeplink
            : null,
        expiresAt: new Date(
          Date.now() + ABA_QR_LIFETIME_MAX_MINUTES * 60 * 1000
        )
      };
    },

    async checkTransaction(providerReference) {
      if (
        typeof merchantId !== 'string' ||
        !merchantId ||
        typeof apiKey !== 'string' ||
        !apiKey
      ) {
        throw new AbaPayWayError(
          'PAYWAY_CONFIGURATION_ERROR',
          'ABA PayWay merchant credentials are not configured'
        );
      }
      const requestTime = formatRequestTime(Date.now());
      const signingPayload =
        `${requestTime}${merchantId}${providerReference}`;
      const payload = {
        req_time: requestTime,
        merchant_id: merchantId,
        tran_id: providerReference,
        hash: createAbaPayWaySignature(signingPayload, apiKey)
      };
      return postJson(
        new URL(CHECK_ENDPOINT, parsedApiUrl),
        payload,
        fetchImplementation,
        'transaction check'
      );
    }
  }
}

export async function reconcilePendingAbaPayments({
  payments,
  abaPayWayClient,
  paymentTransitionService
}) {
  if (
    !Array.isArray(payments) ||
    !abaPayWayClient ||
    typeof abaPayWayClient.checkTransaction !== 'function' ||
    !paymentTransitionService
  ) {
    return payments || [];
  }

  const reconciled = [...payments];
  for (let index = 0; index < reconciled.length; index += 1) {
    const payment = reconciled[index];
    if (
      payment.provider !== 'aba-payway' ||
      !['pending', 'processing'].includes(payment.status) ||
      typeof payment.providerReference !== 'string' ||
      !payment.providerReference
    ) {
      continue;
    }

    try {
      const response =
        await abaPayWayClient.checkTransaction(
          payment.providerReference
        );
      const status = getVerifiedAbaPaymentStatus(response);
      if (status === 'paid') {
        reconciled[index] =
          await paymentTransitionService.applyVerifiedWebhook({
            status: 'paid',
            providerReference: payment.providerReference,
            amount: payment.amount
          });
      }
    } catch {
      // A provider outage or pending transaction must not block payment display.
    }
  }
  return reconciled;
}

export function getVerifiedAbaPaymentStatus(response) {
  const status =
    response?.data?.payment_status ??
    response?.data?.payment_status_code ??
    response?.payment_status ??
    response?.payment_status_code ??
    response?.status?.payment_status ??
    response?.status?.payment_status_code;
  const normalizedStatus =
    typeof status === 'string' ? status.toUpperCase() : status;
  if (
    normalizedStatus === 'APPROVED' ||
    normalizedStatus === 'PAID' ||
    normalizedStatus === 'SUCCESS' ||
    normalizedStatus === 'SUCCEEDED' ||
    normalizedStatus === '0' ||
    normalizedStatus === 0
  ) {
    return 'paid';
  }
  if (
    normalizedStatus === 'DECLINED' ||
    normalizedStatus === 'FAILED' ||
    normalizedStatus === '1' ||
    normalizedStatus === 1
  ) {
    return 'failed';
  }
  if (
    normalizedStatus === 'CANCELLED' ||
    normalizedStatus === 'CANCELED'
  ) {
    return 'cancelled';
  }
  return null;
}
