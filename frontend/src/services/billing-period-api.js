import { API_BASE_URL } from '../config.js';
import { getCsrfToken, AuthApiError } from './auth-api.js';

async function billingPeriodRequest(path, options = {}) {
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
      body?.error?.message || 'Billing period request failed',
      response.status
    );
  }

  return body?.data ?? null;
}

export async function listBillingPeriods() {
  const data =
    await billingPeriodRequest('/api/billing-periods');
  return data.billingPeriods;
}

export async function createBillingPeriod(input) {
  const data =
    await billingPeriodRequest('/api/billing-periods', {
      method: 'POST',
      body: JSON.stringify(input)
    });
  return data.billingPeriod;
}

export async function updateBillingPeriod(periodId, input) {
  const data = await billingPeriodRequest(
    `/api/billing-periods/${periodId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input)
    }
  );
  return data.billingPeriod;
}
