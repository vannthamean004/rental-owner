import { API_BASE_URL } from '../config.js';
import { getCsrfToken, AuthApiError } from './auth-api.js';

async function propertyRequest(path, options = {}) {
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
      body?.error?.message || 'Property request failed',
      response.status
    );
  }

  return body?.data ?? null;
}

export async function listProperties() {
  const data = await propertyRequest('/api/properties');
  return data.properties;
}

export async function createProperty(input) {
  const data = await propertyRequest('/api/properties', {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return data.property;
}

export async function updateProperty(propertyId, input) {
  const data = await propertyRequest(`/api/properties/${propertyId}`, {
    method: 'PATCH',
    body: JSON.stringify(input)
  });
  return data.property;
}
