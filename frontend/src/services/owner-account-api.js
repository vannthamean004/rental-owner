import { API_BASE_URL } from '../config.js';
import { AuthApiError, getCsrfToken } from './auth-api.js';

export async function updateOwnerBankDetails(input) {
  const csrfToken = getCsrfToken();
  const headers = {
    'Content-Type': 'application/json'
  };
  if (csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  const response = await fetch(
    `${API_BASE_URL}/api/owner-account/bank-details`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify(input),
      credentials: 'include'
    }
  );
  const body = await response.json().catch(() => null);

  if (!response.ok) {
    throw new AuthApiError(
      body?.error?.code || 'REQUEST_FAILED',
      body?.error?.message || 'Unable to update bank details',
      response.status
    );
  }

  return body?.data?.owner ?? null;
}
