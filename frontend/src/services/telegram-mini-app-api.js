import { API_BASE_URL } from '../config.js';

async function miniAppRequest(path, payload) {
  const response = await fetch(
    `${API_BASE_URL}/api/telegram/mini-app${path}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      credentials: 'omit',
      body: JSON.stringify(payload)
    }
  );
  const body = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      body?.error?.message || 'សេវាកម្មមិនអាចដំណើរការបានទេ។'
    );
  }
  if (!body?.success || !body.data) {
    throw new Error('ទទួលបានទិន្នន័យមិនត្រឹមត្រូវពីម៉ាស៊ីនមេ។');
  }

  return body.data;
}

export function loadTelegramTenantData(initData) {
  return miniAppRequest('/session', { initData });
}

export function createTelegramInvoiceQr(initData, invoiceId) {
  return miniAppRequest(
    `/invoices/${encodeURIComponent(invoiceId)}/pay`,
    { initData }
  );
}

export function confirmTelegramDemoPayment(initData, invoiceId) {
  return miniAppRequest(
    `/invoices/${encodeURIComponent(invoiceId)}/confirm-demo`,
    { initData }
  );
}

export function submitTelegramMaintenanceRequest(initData, description) {
  return miniAppRequest('/maintenance-requests', {
    initData,
    description
  });
}

export async function loadTelegramChatMessages(initData) {
  return miniAppRequest('/chat/messages', { initData });
}

export async function sendTelegramChatMessage(initData, body) {
  return miniAppRequest('/chat/messages/send', { initData, body });
}
