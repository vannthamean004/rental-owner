import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { TelegramLinkRepositoryError } from '../src/repositories/telegram-link-repository.js';
import {
  parseTelegramCommand,
  TELEGRAM_MAINTENANCE_PROMPT,
  TELEGRAM_MENU_BUTTONS,
  telegramMiniAppInlineKeyboard,
  telegramReplyKeyboard,
  verifyTelegramWebhookSecret
} from '../src/services/telegram-api.js';
import { createTelegramWebhookSecretToken } from '../src/services/telegram-bot.js';

const webhookSecret = 'telegram-webhook-test-secret';

function createTelegramLinkRepository() {
  return {
    async consume(ownerId, code, telegramUserId) {
      if (code === 'USED12345678') {
        throw new TelegramLinkRepositoryError(
          'LINK_CODE_REUSED',
          'Link code has already been used'
        );
      }
      if (code === 'EXPIRED12345') {
        throw new TelegramLinkRepositoryError(
          'LINK_CODE_EXPIRED',
          'Link code has expired'
        );
      }
      if (!/^[A-Z0-9]{12}$/.test(code)) {
        throw new TelegramLinkRepositoryError(
          'INVALID_LINK_CODE',
          'Link code is invalid'
        );
      }
      return {
        tenantId: 1,
        telegramUserId
      };
    }
  };
}

function createAppForTest(options = {}) {
  return createApp({
    telegramLinkRepository: createTelegramLinkRepository(),
    telegramWebhookSecret: webhookSecret,
    allowedOrigin: 'http://localhost:5173',
    ...options
  });
}

test('Telegram Mini App uses an inline launch button and keeps the command keyboard', () => {
  assert.deepEqual(
    telegramMiniAppInlineKeyboard('https://rental.example/telegram'),
    {
      inline_keyboard: [[{
        text: '📱 បើកកម្មវិធី Rental Owner',
        web_app: { url: 'https://rental.example/telegram' }
      }]]
    }
  );
  assert.equal(telegramMiniAppInlineKeyboard('http://rental.example/telegram'), null);
  const replyKeyboard = telegramReplyKeyboard();
  assert.equal(
    replyKeyboard.keyboard.flat().some((button) => button.web_app),
    false
  );
  assert.equal(
    replyKeyboard.keyboard[0][0].text,
    TELEGRAM_MENU_BUTTONS.lease
  );
});

test('parseTelegramCommand parses start and link commands', () => {
  assert.equal(parseTelegramCommand({
    message: {
      text: '/start',
      from: { id: 123456 }
    }
  }).command, 'start');

  assert.deepEqual(
    parseTelegramCommand({
      message: {
        text: '/link abc123def456',
        from: { id: 123456 }
      }
    }),
    {
      telegramUserId: 123456,
      command: 'link',
      argument: 'abc123def456',
      text: '/link abc123def456'
    }
  );
});

test('parseTelegramCommand maps tenant menu buttons and maintenance replies', () => {
  assert.equal(parseTelegramCommand({
    message: {
      text: TELEGRAM_MENU_BUTTONS.bills,
      from: { id: 123456 }
    }
  }).command, 'bills');

  assert.deepEqual(
    parseTelegramCommand({
      message: {
        text: 'Kitchen tap is leaking',
        from: { id: 123456 },
        reply_to_message: {
          from: { is_bot: true },
          text: TELEGRAM_MAINTENANCE_PROMPT
        }
      }
    }),
    {
      telegramUserId: 123456,
      command: 'maintenance',
      argument: 'Kitchen tap is leaking',
      text: 'Kitchen tap is leaking'
    }
  );
});

test('webhook secret verifier uses exact secret', () => {
  assert.equal(
    verifyTelegramWebhookSecret(
      webhookSecret,
      webhookSecret
    ),
    true
  );
  assert.equal(
    verifyTelegramWebhookSecret(
      'wrong-secret',
      webhookSecret
    ),
    false
  );
});

test('/start returns linking instructions', async () => {
  const response = await request(createAppForTest())
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/start',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.match(response.body.data.replyText, /\/link/);
});

test('bot sends a tenant menu to the Telegram private chat on /start', async () => {
  const sentMessages = [];
  const response = await request(createAppForTest({
    telegramBotToken: '123456:test-token',
    allowedOrigin: 'https://rental.example',
    telegramMessageSender: async (message) => {
      sentMessages.push(message);
    }
  }))
    .post('/api/telegram/webhook')
    .set(
      'X-Telegram-Bot-Api-Secret-Token',
      createTelegramWebhookSecretToken(webhookSecret)
    )
    .send({
      message: {
        text: '/start',
        from: { id: 123456 },
        chat: { id: 123456, type: 'private' }
      }
    });

  assert.equal(response.status, 200);
  assert.deepEqual(sentMessages, [
    {
      token: '123456:test-token',
      chatId: 123456,
      text: 'សូមចុចប៊ូតុងខាងក្រោមដើម្បីជ្រើសរើសមុខងារ។ បើគណនីមិនទាន់ភ្ជាប់ សូមផ្ញើ /link <12-character-code>។',
      replyMarkup: telegramReplyKeyboard()
    },
    {
      token: '123456:test-token',
      chatId: 123456,
      text: '📱 ចុចប៊ូតុងខាងក្រោមដើម្បីបើកកម្មវិធី Rental Owner។',
      replyMarkup: telegramMiniAppInlineKeyboard(
        'https://rental.example/telegram'
      )
    }
  ]);
});

test('tenant can request maintenance with a button and reply with a description', async () => {
  const sentMessages = [];
  const app = createAppForTest({
    telegramBotToken: '123456:test-token',
    telegramMessageSender: async (message) => {
      sentMessages.push(message);
    },
    pool: {
      async query(sql) {
        assert.match(sql, /FROM telegram_links/);
        return [[{ tenant_id: 1 }]];
      }
    },
    maintenanceRequestRepository: {
      async createForTenant(tenantId, input) {
        assert.equal(tenantId, 1);
        assert.equal(input.description, 'Kitchen tap is leaking');
        return { id: 42, status: 'open' };
      }
    }
  });
  const headers = {
    'X-Telegram-Bot-Api-Secret-Token':
      createTelegramWebhookSecretToken(webhookSecret)
  };

  const prompt = await request(app)
    .post('/api/telegram/webhook')
    .set(headers)
    .send({
      message: {
        text: TELEGRAM_MENU_BUTTONS.maintenance,
        from: { id: 123456 },
        chat: { id: 123456, type: 'private' }
      }
    });

  assert.equal(prompt.status, 200);
  assert.deepEqual(sentMessages[0].replyMarkup, telegramReplyKeyboard());

  const result = await request(app)
    .post('/api/telegram/webhook')
    .set(headers)
    .send({
      message: {
        text: 'Kitchen tap is leaking',
        from: { id: 123456 },
        chat: { id: 123456, type: 'private' },
        reply_to_message: {
          from: { is_bot: true },
          text: TELEGRAM_MAINTENANCE_PROMPT
        }
      }
    });

  assert.equal(result.status, 200);
  assert.equal(result.body.success, true);
  assert.match(sentMessages[1].text, /Maintenance request 42 created/);
  assert.deepEqual(sentMessages[1].replyMarkup, telegramReplyKeyboard());
});

test('bot acknowledges invalid link codes without asking Telegram to retry', async () => {
  const sentMessages = [];
  const response = await request(createAppForTest({
    telegramBotToken: '123456:test-token',
    telegramMessageSender: async (message) => {
      sentMessages.push(message);
    }
  }))
    .post('/api/telegram/webhook')
    .set(
      'X-Telegram-Bot-Api-Secret-Token',
      createTelegramWebhookSecretToken(webhookSecret)
    )
    .send({
      message: {
        text: '/link EXPIRED12345',
        from: { id: 123456 },
        chat: { id: 123456, type: 'private' }
      }
    });

  assert.equal(response.status, 200);
  assert.equal(sentMessages[0].text, 'Link code has expired.');
});

test('bot ignores group messages to keep tenant data private', async () => {
  const sentMessages = [];
  const app = createAppForTest({
    telegramBotToken: '123456:test-token',
    telegramMessageSender: async (message) => {
      sentMessages.push(message);
    },
    pool: {
      async query() {
        throw new Error('group messages must not query tenant data');
      }
    }
  });

  const response = await request(app)
    .post('/api/telegram/webhook')
    .set(
      'X-Telegram-Bot-Api-Secret-Token',
      createTelegramWebhookSecretToken(webhookSecret)
    )
    .send({
      message: {
        text: '/lease',
        from: { id: 123456 },
        chat: { id: -987654, type: 'supergroup' }
      }
    });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data, { ignored: true });
  assert.deepEqual(sentMessages, []);
});

test('/link with valid code consumes link', async () => {
  const response = await request(createAppForTest())
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/link ABC123DEF456',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.tenantId, 1);
  assert.match(response.body.data.replyText, /linked successfully/i);
});

test('plain text from a linked tenant is saved to shared chat', async () => {
  const saved = [];
  const sentMessages = [];
  const response = await request(createAppForTest({
    telegramBotToken: '123456:test-token',
    telegramLinkRepository: createTelegramLinkRepository(),
    chatMessageRepository: {
      async createTenantMessage(telegramUserId, body, channel) {
        saved.push({ telegramUserId, body, channel });
        return {
          tenantId: 7,
          message: { id: 3, body }
        };
      }
    },
    telegramMessageSender: async (message) => {
      sentMessages.push(message);
    }
  }))
    .post('/api/telegram/webhook')
    .set(
      'X-Telegram-Bot-Api-Secret-Token',
      createTelegramWebhookSecretToken(webhookSecret)
    )
    .send({
      message: {
        text: 'The kitchen tap is leaking',
        from: { id: 123456 },
        chat: { id: 123456, type: 'private' }
      }
    });

  assert.equal(response.status, 200);
  assert.deepEqual(saved, [{
    telegramUserId: 123456,
    body: 'The kitchen tap is leaking',
    channel: 'telegram'
  }]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(sentMessages[0].text, /ផ្ញើសារទៅម្ចាស់ផ្ទះ/);
});

test('/link database errors are not reported as invalid codes', async () => {
  const repositoryError = new Error('Database connection lost');
  repositoryError.code = 'ECONNRESET';
  const response = await request(createAppForTest({
    telegramLinkRepository: {
      async consume() {
        throw repositoryError;
      }
    }
  }))
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/link ABC123DEF456',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 500);
  assert.equal(response.body.error.code, 'INTERNAL_ERROR');
});

test('/link with expired code returns LINK_CODE_EXPIRED', async () => {
  const response = await request(createAppForTest())
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/link EXPIRED12345',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'LINK_CODE_EXPIRED');
});

test('/link with reused code returns LINK_CODE_REUSED', async () => {
  const response = await request(createAppForTest())
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/link USED12345678',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'LINK_CODE_REUSED');
});

test('webhook rejects missing or wrong secret', async () => {
  const app = createAppForTest();

  const missing = await request(app)
    .post('/api/telegram/webhook')
    .send({
      message: {
        text: '/start',
        from: { id: 123456 }
      }
    });
  const wrong = await request(app)
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', 'wrong-secret')
    .send({
      message: {
        text: '/start',
        from: { id: 123456 }
      }
    });

  assert.equal(missing.status, 401);
  assert.equal(missing.body.error.code, 'INVALID_TELEGRAM_WEBHOOK_SECRET');
  assert.equal(wrong.status, 401);
});

test('/lease returns linked lease detail', async () => {
  const pool = {
    async query(sql) {
      if (sql.includes('FROM telegram_links tl')) {
        return [[{ tenant_id: 1 }]];
      }
      if (sql.includes('FROM leases l')) {
        return [[{
          tenant_id: 1,
          unit_id: 1,
          unit_number: 'A-101',
          start_date: '2026-01-01',
          end_date: '2026-12-31',
          monthly_rent: 250000,
          deposit_amount: 500000,
          status: 'active'
        }]];
      }
      return [[]];
    }
  };
  const app = createApp({
    telegramLinkRepository: createTelegramLinkRepository(),
    telegramWebhookSecret: webhookSecret,
    pool
  });

  const response = await request(app)
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/lease',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.tenantId, 1);
  assert.equal(response.body.data.unitId, 1);
  assert.match(response.body.data.replyText, /A-101/);
});

test('/lease rejects unlinked Telegram account', async () => {
  const pool = {
    async query(sql) {
      if (sql.includes('FROM telegram_links tl')) {
        return [[]];
      }
      return [[]];
    }
  };
  const app = createApp({
    telegramLinkRepository: createTelegramLinkRepository(),
    telegramWebhookSecret: webhookSecret,
    pool
  });

  const response = await request(app)
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/lease',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'UNLINKED_TELEGRAM_ACCOUNT');
  assert.equal(response.body.data, null);
});
