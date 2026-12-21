import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { createChatRouter } from '../src/routes/chat.js';

function createApp({
  telegramMessageSender = async () => {},
  repository = {}
} = {}) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.ownerId = 22;
    next();
  });
  app.use('/api/chat', createChatRouter({
    chatMessageRepository: {
      async listConversationsByOwner() {
        return [];
      },
      async listMessagesByOwner() {
        return [];
      },
      async createOwnerMessage() {
        return {
          telegramUserId: 551,
          message: {
            id: 8,
            tenantId: 7,
            senderRole: 'owner',
            channel: 'dashboard',
            body: 'Hello tenant',
            telegramDeliveryStatus: 'queued'
          }
        };
      },
      async markTelegramDelivery() {},
      ...repository
    },
    telegramBotToken: 'telegram-test-token',
    telegramMessageSender
  }));
  app.use((error, req, res, next) => {
    res.status(500).json({
      success: false,
      error: { code: error.code || 'INTERNAL_ERROR' }
    });
  });
  return app;
}

test('owner can load the linked-tenant inbox and a conversation history', async () => {
  const ownerRequests = [];
  const app = createApp({
    repository: {
      async listConversationsByOwner(ownerId) {
        ownerRequests.push({ operation: 'list', ownerId });
        return [{ tenantId: 7, tenantName: 'Thida' }];
      },
      async listMessagesByOwner(ownerId, tenantId) {
        ownerRequests.push({ operation: 'messages', ownerId, tenantId });
        return [{
          id: 3,
          tenantId,
          senderRole: 'tenant',
          body: 'Hello'
        }];
      }
    }
  });

  const conversations = await request(app)
    .get('/api/chat/conversations');
  const messages = await request(app)
    .get('/api/chat/conversations/7/messages');

  assert.equal(conversations.status, 200);
  assert.equal(conversations.body.data.conversations[0].tenantName, 'Thida');
  assert.equal(messages.status, 200);
  assert.equal(messages.body.data.messages[0].body, 'Hello');
  assert.deepEqual(ownerRequests, [
    { operation: 'list', ownerId: 22 },
    { operation: 'messages', ownerId: 22, tenantId: 7 }
  ]);
});

test('owner replies are sent to the linked Telegram tenant', async () => {
  const sent = [];
  const deliveryStatuses = [];
  const app = createApp({
    telegramMessageSender: async (message) => sent.push(message),
    repository: {
      async markTelegramDelivery(messageId, status) {
        deliveryStatuses.push({ messageId, status });
      }
    }
  });

  const response = await request(app)
    .post('/api/chat/conversations/7/messages')
    .send({ body: 'Hello tenant' });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.message.telegramDeliveryStatus, 'sent');
  assert.equal(sent[0].chatId, 551);
  assert.equal(sent[0].text, '🏠 សារពីម្ចាស់ផ្ទះ៖\nHello tenant');
  assert.deepEqual(deliveryStatuses, [{ messageId: 8, status: 'sent' }]);
});

test('owner sees failed Telegram delivery even though the message is saved', async () => {
  const deliveryStatuses = [];
  const app = createApp({
    telegramMessageSender: async () => {
      throw new Error('Telegram unavailable');
    },
    repository: {
      async markTelegramDelivery(messageId, status) {
        deliveryStatuses.push({ messageId, status });
      }
    }
  });

  const response = await request(app)
    .post('/api/chat/conversations/7/messages')
    .send({ body: 'Hello tenant' });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.message.telegramDeliveryStatus, 'failed');
  assert.deepEqual(deliveryStatuses, [{ messageId: 8, status: 'failed' }]);
});

test('rejects blank messages before saving or sending', async () => {
  let created = false;
  const app = createApp({
    repository: {
      async createOwnerMessage() {
        created = true;
      }
    }
  });

  const response = await request(app)
    .post('/api/chat/conversations/7/messages')
    .send({ body: '   ' });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'INVALID_CHAT_MESSAGE');
  assert.equal(created, false);
});
