import { createHash } from 'node:crypto';

export class TelegramBotApiError extends Error {
  constructor(method, status) {
    super(`Telegram ${method} request failed with status ${status}`);
    this.name = 'TelegramBotApiError';
    this.code = 'TELEGRAM_BOT_API_ERROR';
    this.method = method;
    this.status = status;
  }
}

export function createTelegramWebhookSecretToken(secret) {
  if (typeof secret !== 'string' || !secret) {
    throw new Error('TELEGRAM_WEBHOOK_SECRET is required');
  }

  return createHash('sha256')
    .update(secret)
    .digest('base64url');
}

async function callTelegramApi(token, method, parameters, fetchImplementation) {
  if (typeof token !== 'string' || !token.trim()) {
    throw new Error('TELEGRAM_BOT_TOKEN is required');
  }

  let response;
  try {
    response = await fetchImplementation(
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
  } catch {
    const error = new Error(`Telegram ${method} request could not connect`);
    error.code = 'TELEGRAM_API_NETWORK_ERROR';
    error.method = method;
    throw error;
  }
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
    const error = new Error('A valid Telegram webhook URL is required');
    error.code = 'INVALID_TELEGRAM_WEBHOOK_URL';
    throw error;
  }
  if (url.protocol !== 'https:') {
    const error = new Error('Telegram webhook URL must use HTTPS');
    error.code = 'INVALID_TELEGRAM_WEBHOOK_URL';
    throw error;
  }

  const webhookParameters = {
    url: url.toString(),
    allowed_updates: ['message']
  };
  if (secretToken) {
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(secretToken)) {
      const error = new Error(
        'TELEGRAM_WEBHOOK_SECRET must contain only letters, numbers, underscores, or hyphens'
      );
      error.code = 'INVALID_TELEGRAM_WEBHOOK_SECRET';
      throw error;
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
  replyMarkup,
  parseMode,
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

  const parameters = {
    chat_id: chatId,
    text
  };
  if (replyMarkup !== undefined) {
    parameters.reply_markup = replyMarkup;
  }
  if (parseMode !== undefined) {
    parameters.parse_mode = parseMode;
  }

  return callTelegramApi(token, 'sendMessage', parameters, fetchImplementation);
}

export async function sendTelegramPhoto({
  token,
  chatId,
  photoData,
  caption,
  replyMarkup,
  parseMode,
  fetchImplementation = fetch
}) {
  if (
    (typeof chatId !== 'number' && typeof chatId !== 'string') ||
    String(chatId).length === 0
  ) {
    throw new Error('A valid Telegram chat ID is required');
  }
  const image = typeof photoData === 'string'
    ? photoData.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/)
    : null;
  if (!image) {
    throw new Error('Telegram photo must be a PNG or JPEG data URI');
  }
  if (typeof token !== 'string' || !token.trim()) {
    throw new Error('TELEGRAM_BOT_TOKEN is required');
  }

  const form = new FormData();
  form.set('chat_id', String(chatId));
  form.set(
    'photo',
    new Blob(
      [Buffer.from(image[2], 'base64')],
      { type: `image/${image[1]}` }
    ),
    `payment-qr.${image[1] === 'jpeg' ? 'jpg' : 'png'}`
  );
  if (typeof caption === 'string' && caption.trim()) {
    form.set('caption', caption);
  }
  if (parseMode !== undefined) {
    form.set('parse_mode', parseMode);
  }
  if (replyMarkup !== undefined) {
    form.set('reply_markup', JSON.stringify(replyMarkup));
  }

  let response;
  try {
    response = await fetchImplementation(
      `https://api.telegram.org/bot${token}/sendPhoto`,
      {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(10_000)
      }
    );
  } catch (error) {
    const failure = new Error('Telegram sendPhoto request could not connect', {
      cause: error
    });
    failure.code = 'TELEGRAM_API_NETWORK_ERROR';
    failure.method = 'sendPhoto';
    throw failure;
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) {
    throw new TelegramBotApiError('sendPhoto', response.status);
  }
  return result.result;
}
