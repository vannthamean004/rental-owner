import { API_BASE_URL } from '../config.js';
import { getCsrfToken, AuthApiError } from './auth-api.js';

async function maintenanceRequest(path, options = {}) {
  const method = options.method || 'GET';
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (method !== 'GET' && method !== 'HEAD') {
    const csrfToken = getCsrfToken();
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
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
      body?.error?.message || 'Maintenance request failed',
      response.status
    );
  }
  return body?.data ?? null;
}

export async function listMaintenanceRequests() {
  const data =
    await maintenanceRequest('/api/maintenance-requests');
  return data.requests;
}

export async function createMaintenanceRequest(input) {
  const data = await maintenanceRequest('/api/maintenance-requests', {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return data.request;
}

export async function updateMaintenanceRequest(requestId, input) {
  const data =
    await maintenanceRequest(
      `/api/maintenance-requests/${requestId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input)
      }
    );
  return data.request;
}
