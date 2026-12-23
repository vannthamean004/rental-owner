import { API_BASE_URL } from '../config.js';
import { getCsrfToken, AuthApiError } from './auth-api.js';

async function paymentRequest(path, options = {}) {
  const method = options.method || 'GET';
  const headers = {
    ...(options.headers || {})
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (method !== 'GET' && method !== 'HEAD') {
    const csrfToken = getCsrfToken();
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include'
  });
  const body = await response.json().catch(() => null);

  if (!response.ok) {
    throw new AuthApiError(
      body?.error?.code || 'REQUEST_FAILED',
      body?.error?.message || 'Payment request failed',
      response.status
    );
  }

  return body?.data ?? null;
}

export async function listPayments() {
  const data = await paymentRequest('/api/payments');
  return data.payments;
}

export async function createPayment(input) {
  const data = await paymentRequest('/api/payments/create', {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return data;
}

export async function getPayment(paymentId) {
  const data =
    await paymentRequest(`/api/payments/${paymentId}`);
  return data.payment;
}

export async function confirmPayment(paymentId, evidence) {
  const data = await paymentRequest(
    `/api/payments/${paymentId}/confirm`,
    {
      method: 'POST',
      body: JSON.stringify({ evidence })
    }
  );
  return data.payment;
}

export async function refundPayment(paymentId, evidence) {
  const data = await paymentRequest(
    `/api/payments/${paymentId}/refund`,
    {
      method: 'POST',
      body: JSON.stringify({ evidence })
    }
  );
  return data.payment;
}

export async function checkPaymentStatus(paymentId) {
  const data = await paymentRequest(
    `/api/payments/${paymentId}/check-status`,
    {
      method: 'POST'
    }
  );
  return data;
}

export async function sendPaymentQrToTenant(paymentId) {
  const data = await paymentRequest(
    `/api/payments/${paymentId}/send-qr`,
    {
      method: 'POST'
    }
  );
  return data.payment;
}
