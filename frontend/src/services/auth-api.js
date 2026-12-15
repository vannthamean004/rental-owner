import { API_BASE_URL } from '../config.js';

let csrfToken = '';

export function setCsrfToken(token) {
  csrfToken =
    typeof token === 'string'
      ? token
      : '';
}

export function getCsrfToken() {
  return csrfToken;
}

export class AuthApiError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'AuthApiError';
    this.code = code;
    this.status = status;
  }
}

async function authRequest(path, options = {}) {
  const method = options.method || 'GET';
  const headers = {
    ...(options.headers || {})
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (method !== 'GET' && method !== 'HEAD' && csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  if (import.meta.env.PROD && !API_BASE_URL) {
    throw new AuthApiError(
      'API_URL_NOT_CONFIGURED',
      'Backend API URL is not configured. Set VITE_API_BASE_URL to the deployed backend URL.',
      503
    );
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
      body?.error?.message || 'Authentication request failed',
      response.status
    );
  }

  if (body?.data?.csrfToken) {
    setCsrfToken(body.data.csrfToken);
  }

  return body?.data ?? null;
}

export async function registerOwner(input) {
  return authRequest('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export async function loginOwner(input) {
  return authRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export async function logoutOwner() {
  const data = await authRequest('/api/auth/logout', {
    method: 'POST'
  });
  setCsrfToken('');
  return data;
}

export async function getCurrentOwner() {
  return authRequest('/api/auth/me');
}
