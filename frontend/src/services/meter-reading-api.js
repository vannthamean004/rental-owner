import { API_BASE_URL } from '../config.js';
import { getCsrfToken, AuthApiError } from './auth-api.js';

async function meterReadingRequest(path, options = {}) {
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
      body?.error?.message || 'Meter reading request failed',
      response.status
    );
  }

  return body?.data ?? null;
}

export async function listMeterReadings() {
  const data =
    await meterReadingRequest('/api/meter-readings');
  return data.meterReadings;
}

export async function createMeterReading(input) {
  const data =
    await meterReadingRequest('/api/meter-readings', {
      method: 'POST',
      body: JSON.stringify(input)
    });
  return data.meterReading;
}

export async function updateMeterReading(readingId, input) {
  const data =
    await meterReadingRequest(
      `/api/meter-readings/${readingId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input)
      }
    );
  return data.meterReading;
}
