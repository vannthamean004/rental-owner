import { API_BASE_URL } from '../config.js';
import { AuthApiError, getCsrfToken } from './auth-api.js';

async function updateOwnerAccount(path, input, errorMessage) {
  const csrfToken = getCsrfToken();
  const headers = {
    'Content-Type': 'application/json'
  };
  if (csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  const response = await fetch(
    `${API_BASE_URL}/api/owner-account${path}`,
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
      body?.error?.message || errorMessage,
      response.status
    );
  }

  return body?.data?.owner ?? null;
}

export function updateOwnerBankDetails(input) {
  return updateOwnerAccount(
    '/bank-details',
    input,
    'Unable to update bank details'
  );
}

export function updateOwnerExchangeRate(exchangeRateKhrPerUsd) {
  return updateOwnerAccount(
    '/exchange-rate',
    { exchangeRateKhrPerUsd },
    'Unable to update the exchange rate'
  );
}

export async function updateOwnerSignature(signatureDataUrl) {
  return updateOwnerAccount(
    '/signature',
    { signatureDataUrl },
    'Unable to update owner signature'
  );
}

export function updateOwnerInvoiceImages(input) {
  return updateOwnerAccount(
    '/invoice-images',
    input,
    'Unable to update invoice images'
  );
}
