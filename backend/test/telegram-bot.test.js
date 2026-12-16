import test from 'node:test';
import assert from 'node:assert/strict';
import {
  configureTelegramWebhook,
  createTelegramWebhookSecretToken,
  sendTelegramMessage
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
    fetchImplementation: async (url, options) => {
      request = { url, options };
      return telegramResponse({ message_id: 1 });
    }
  });

  assert.deepEqual(JSON.parse(request.options.body), {
    chat_id: 123456,
    text: 'Choose an option',
    reply_markup: replyMarkup
  });
});
