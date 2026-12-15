export class TelegramBotApiError extends Error {
  constructor(method, status) {
    super(`Telegram ${method} request failed with status ${status}`);
    this.name = 'TelegramBotApiError';
    this.code = 'TELEGRAM_BOT_API_ERROR';
    this.method = method;
    this.status = status;
  }
}

async function callTelegramApi(token, method, parameters, fetchImplementation) {
  if (typeof token !== 'string' || !token.trim()) {
    throw new Error('TELEGRAM_BOT_TOKEN is required');
  }

  const response = await fetchImplementation(
    `https://api.telegram.org/bot${token}/${method}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(parameters),
      signal: AbortSignal.timeout(10_000)
    }
  );
  const result = await response.json().catch(() => null);

  if (!response.ok || !result?.ok) {
    throw new TelegramBotApiError(method, response.status);
  }

  return result.result;
}

export async function configureTelegramWebhook({
  token,
  webhookUrl,
  secretToken,
  fetchImplementation = fetch
}) {
  let url;
  try {
    url = new URL(webhookUrl);
  } catch {
    throw new Error('A valid TELEGRAM webhook URL is required');
  }
  if (url.protocol !== 'https:') {
    throw new Error('Telegram webhook URL must use HTTPS');
  }

  const webhookParameters = {
    url: url.toString(),
    allowed_updates: ['message']
  };
  if (secretToken) {
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(secretToken)) {
      throw new Error(
        'TELEGRAM_WEBHOOK_SECRET must contain only letters, numbers, underscores, or hyphens'
      );
    }
    webhookParameters.secret_token = secretToken;
  }

  const bot = await callTelegramApi(
    token,
    'getMe',
    {},
    fetchImplementation
  );
  await callTelegramApi(
    token,
    'setWebhook',
    webhookParameters,
    fetchImplementation
  );

  return {
    username: bot.username
  };
}

export function sendTelegramMessage({
  token,
  chatId,
  text,
  fetchImplementation = fetch
}) {
  if (
    (typeof chatId !== 'number' && typeof chatId !== 'string') ||
    String(chatId).length === 0
  ) {
    throw new Error('A valid Telegram chat ID is required');
  }
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Telegram message text is required');
  }

  return callTelegramApi(
    token,
    'sendMessage',
    {
      chat_id: chatId,
      text
    },
    fetchImplementation
  );
}
