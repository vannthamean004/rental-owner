import test from 'node:test';
import assert from 'node:assert/strict';
import {
  configureTelegramWebhook,
  createTelegramWebhookSecretToken,
  sendTelegramMessage,
  sendTelegramPhoto
} from '../src/services/telegram-bot.js';

function telegramResponse(result) {
  return {
    ok: true,
    status: 200,
    async json() {
      return {
        ok: true,
        result
      };
    }
  };
}

test('configures the Telegram webhook with the secret and returns bot username', async () => {
  const calls = [];
  const username = 'rental_owner_test_bot';
  const bot = await configureTelegramWebhook({
    token: '123456:test-token',
    webhookUrl: 'https://rental-owner.onrender.com/api/telegram/webhook',
    secretToken: 'safe_test-secret',
    fetchImplementation: async (url, options) => {
      calls.push({ url, options });
      return telegramResponse(
        url.endsWith('/getMe')
          ? { username }
          : true
      );
    }
  });

  assert.equal(bot.username, username);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url.endsWith('/setWebhook'), true);
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    url: 'https://rental-owner.onrender.com/api/telegram/webhook',
    allowed_updates: ['message'],
    secret_token: 'safe_test-secret'
  });
});

test('does not configure an insecure or invalid webhook secret', async () => {
  const fetchImplementation = async () => {
    throw new Error('fetch should not be called');
  };

  await assert.rejects(
    configureTelegramWebhook({
      token: '123456:test-token',
      webhookUrl: 'http://rental-owner.onrender.com/api/telegram/webhook',
      fetchImplementation
    }),
    /must use HTTPS/
  );
  await assert.rejects(
    configureTelegramWebhook({
      token: '123456:test-token',
      webhookUrl: 'https://rental-owner.onrender.com/api/telegram/webhook',
      secretToken: 'invalid secret',
      fetchImplementation
    }),
    /only letters, numbers, underscores, or hyphens/
  );
});

test('derives a Telegram-compatible webhook secret from configured secret', () => {
  const token = createTelegramWebhookSecretToken('secret with punctuation !');

  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
});

test('sends a Telegram message to the supplied chat', async () => {
  let request;
  await sendTelegramMessage({
    token: '123456:test-token',
    chatId: 123456,
    text: 'Hello',
    fetchImplementation: async (url, options) => {
      request = { url, options };
      return telegramResponse({ message_id: 1 });
    }
  });

  assert.equal(request.url.endsWith('/sendMessage'), true);
  assert.deepEqual(JSON.parse(request.options.body), {
    chat_id: 123456,
    text: 'Hello'
  });
});

test('sends a Telegram message with a reply keyboard when provided', async () => {
  let request;
  const replyMarkup = {
    keyboard: [[{ text: 'Bills' }]],
    resize_keyboard: true
  };
  await sendTelegramMessage({
    token: '123456:test-token',
    chatId: 123456,
    text: 'Choose an option',
    replyMarkup,
    parseMode: 'HTML',
    fetchImplementation: async (url, options) => {
      request = { url, options };
      return telegramResponse({ message_id: 1 });
    }
  });

  assert.deepEqual(JSON.parse(request.options.body), {
    chat_id: 123456,
    text: 'Choose an option',
    reply_markup: replyMarkup,
    parse_mode: 'HTML'
  });
});

test('uploads a payment QR image with the persistent reply keyboard', async () => {
  let request;
  const replyMarkup = {
    keyboard: [[{ text: 'Payments' }]],
    resize_keyboard: true
  };
  await sendTelegramPhoto({
    token: '123456:test-token',
    chatId: 123456,
    photoData: 'data:image/png;base64,aGVsbG8=',
    caption: 'Scan to pay',
    replyMarkup,
    parseMode: 'HTML',
    fetchImplementation: async (url, options) => {
      request = { url, options };
      return telegramResponse({ message_id: 2 });
    }
  });

  assert.equal(request.url.endsWith('/sendPhoto'), true);
  assert.ok(request.options.body instanceof FormData);
  assert.equal(request.options.body.get('chat_id'), '123456');
  assert.equal(request.options.body.get('caption'), 'Scan to pay');
  assert.equal(request.options.body.get('parse_mode'), 'HTML');
  assert.deepEqual(
    JSON.parse(request.options.body.get('reply_markup')),
    replyMarkup
  );
  assert.equal(
    request.options.body.get('photo').type,
    'image/png'
  );
});
