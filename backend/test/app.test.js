import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

test('unknown routes return a safe 404 response', async () => {
  const response = await request(createApp()).get('/api/missing');

  assert.equal(response.status, 404);
  assert.deepEqual(response.body, {
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Route not found'
    }
  });
});

test('chat inbox routes require an authenticated owner session', async () => {
  let listedConversations = false;
  const app = createApp({
    ownerRepository: {},
    sessionSecret: 'test-session-secret',
    chatMessageRepository: {
      async listConversationsByOwner() {
        listedConversations = true;
        return [];
      }
    }
  });

  const response = await request(app).get('/api/chat/conversations');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
  assert.equal(listedConversations, false);
});

