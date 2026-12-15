import { API_BASE_URL } from '../config.js';
import { getCsrfToken, AuthApiError } from './auth-api.js';

async function tenantRequest(path, options = {}) {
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
      body?.error?.message || 'Tenant request failed',
      response.status
    );
  }

  return body?.data ?? null;
}

export async function listTenants() {
  const data = await tenantRequest('/api/tenants');
  return data.tenants;
}

export async function createTenant(input) {
  const data = await tenantRequest('/api/tenants', {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return data.tenant;
}

export async function updateTenant(tenantId, input) {
  const data = await tenantRequest(`/api/tenants/${tenantId}`, {
    method: 'PATCH',
    body: JSON.stringify(input)
  });
  return data.tenant;
}

export async function generateTelegramLinkCode(tenantId) {
  const data = await tenantRequest(
    `/api/telegram/tenants/${tenantId}/code`,
    {
      method: 'POST'
    }
  );
  return data;
}

export async function getPendingTelegramLinkCode(tenantId) {
  const data = await tenantRequest(
    `/api/telegram/tenants/${tenantId}/code`
  );
  return data;
}
