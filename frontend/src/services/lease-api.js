import { API_BASE_URL } from '../config.js';
import { getCsrfToken, AuthApiError } from './auth-api.js';

async function leaseRequest(path, options = {}) {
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
      body?.error?.message || 'Lease request failed',
      response.status
    );
  }

  return body?.data ?? null;
}

export async function listLeases() {
  const data = await leaseRequest('/api/leases');
  return data.leases;
}

export async function createLease(input) {
  const data = await leaseRequest('/api/leases', {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return data.lease;
}

export async function updateLease(leaseId, input) {
  const data = await leaseRequest(`/api/leases/${leaseId}`, {
    method: 'PATCH',
    body: JSON.stringify(input)
  });
  return data.lease;
}

export async function terminateLease(leaseId) {
  const data = await leaseRequest(`/api/leases/${leaseId}/terminate`, {
    method: 'POST'
  });
  return data.lease;
}
