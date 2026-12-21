import { API_BASE_URL } from '../config.js';
import { getCsrfToken, AuthApiError } from './auth-api.js';

async function chatRequest(path, options = {}) {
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
      body?.error?.message || 'Chat request failed',
      response.status
    );
  }
  return body?.data ?? null;
}

export async function listChatConversations() {
  const data = await chatRequest('/api/chat/conversations');
  return data.conversations;
}

export async function listChatMessages(tenantId) {
  const data = await chatRequest(
    `/api/chat/conversations/${encodeURIComponent(tenantId)}/messages`
  );
  return data.messages;
}

export async function sendChatMessage(tenantId, body) {
  const data = await chatRequest(
    `/api/chat/conversations/${encodeURIComponent(tenantId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({ body })
    }
  );
  return data.message;
}
