import { API_BASE_URL } from '../config.js';
import { getCsrfToken, AuthApiError } from './auth-api.js';

async function buildingRequest(path, options = {}) {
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
      body?.error?.message || 'Building request failed',
      response.status
    );
  }

  return body?.data ?? null;
}

export async function listBuildings() {
  const data = await buildingRequest('/api/buildings');
  return data.buildings;
}

export async function createBuilding(input) {
  const data = await buildingRequest('/api/buildings', {
    method: 'POST',
    body: JSON.stringify(input)
  });
  return data.building;
}

export async function updateBuilding(buildingId, input) {
  const data = await buildingRequest(`/api/buildings/${buildingId}`, {
    method: 'PATCH',
    body: JSON.stringify(input)
  });
  return data.building;
}
