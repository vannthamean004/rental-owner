import { API_BASE_URL } from '../config.js';
import { getCsrfToken, AuthApiError } from './auth-api.js';

async function invoiceRequest(path, options = {}) {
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
      body?.error?.message || 'Invoice request failed',
      response.status
    );
  }

  return body?.data ?? null;
}

export async function listInvoices() {
  const data = await invoiceRequest('/api/invoices');
  return data.invoices;
}

export async function createInvoice(input) {
  const data = await invoiceRequest('/api/invoices', {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return data.invoice;
}

export async function updateInvoiceCurrency(invoiceId, currency) {
  const data = await invoiceRequest(
    `/api/invoices/${invoiceId}/currency`,
    {
      method: 'PATCH',
      body: JSON.stringify({ currency })
    }
  );
  return data.invoice;
}

export async function getInvoice(invoiceId) {
  const data =
    await invoiceRequest(`/api/invoices/${invoiceId}`);
  return data.invoice;
}
