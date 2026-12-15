import { API_BASE_URL } from '../config.js';
import { getCsrfToken, AuthApiError } from './auth-api.js';

async function unitRequest(path, options = {}) {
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
      body?.error?.message || 'Unit request failed',
      response.status
    );
  }

  return body?.data ?? null;
}

export async function listUnits() {
  const data = await unitRequest('/api/units');
  return data.units;
}

export async function createUnit(input) {
  const data = await unitRequest('/api/units', {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return data.unit;
}

export async function updateUnit(unitId, input) {
  const data = await unitRequest(`/api/units/${unitId}`, {
    method: 'PATCH',
    body: JSON.stringify(input)
  });
  return data.unit;
}
