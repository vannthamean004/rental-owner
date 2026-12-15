import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { TelegramLinkRepositoryError } from '../src/repositories/telegram-link-repository.js';

const secret = 'telegram-links-api-secret';

function authCookie(ownerId) {
  const token = createSessionToken(ownerId, secret, Date.now() + 60_000);
  return `${SESSION_COOKIE_NAME}=${token}`;
}

function createOwnerRepository() {
  return {
    async findById(id) {
      if (Number(id) === 1 || Number(id) === 2) {
        return {
          id: Number(id),
          name: `Owner ${id}`,
          status: 'active'
        };
      }
      return null;
    }
  };
}

function createTelegramLinkRepository() {
  const links = new Map();

  return {
    async create(ownerId, tenantId) {
      if (ownerId === 1 && tenantId === 2) {
        throw new TelegramLinkRepositoryError(
          'FORBIDDEN',
          'Tenant is not owned by this owner'
        );
      }
      if (!Number.isInteger(tenantId) || tenantId <= 0) {
        throw new TelegramLinkRepositoryError(
          'VALIDATION_ERROR',
          'A valid tenant ID is required'
        );
      }
      const link = {
        id: tenantId,
        tenantId,
        code: 'ABC123DEF456',
        expiresAt: new Date(Date.now() + 15 * 60 * 1000)
      };
      links.set(tenantId, link);
      return link;
    },
    async findByTenant(ownerId, tenantId) {
      if (ownerId === 1 && tenantId === 2) {
        return null;
      }
      const link = links.get(tenantId);
      if (!link) {
        return null;
      }
      return {
        tenantId,
        expiresAt: link.expiresAt,
        status: 'pending'
      };
    }
  };
}

function createAppForTest() {
  return createApp({
    ownerRepository: createOwnerRepository(),
    telegramLinkRepository: createTelegramLinkRepository(),
    sessionSecret: secret
  });
}

test('Telegram link routes reject missing owner session', async () => {
  const response = await request(createAppForTest())
    .post('/api/telegram/tenants/1/code');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('owner generates Telegram link code for owned tenant', async () => {
  const response = await request(createAppForTest())
    .post('/api/telegram/tenants/1/code')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 201);
  assert.equal(response.body.data.tenantId, 1);
  assert.match(response.body.data.code, /^[A-Z0-9]{12}$/);
  assert.ok(response.body.data.expiresAt);
  assert.equal(response.body.data.linkCodeHash, undefined);
});

test('owner cannot generate Telegram link code for cross-owner tenant', async () => {
  const response = await request(createAppForTest())
    .post('/api/telegram/tenants/2/code')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'FORBIDDEN');
  assert.equal(response.body.data, null);
});

test('owner gets pending link metadata without stored hash', async () => {
  const app = createAppForTest();
  await request(app)
    .post('/api/telegram/tenants/1/code')
    .set('Cookie', authCookie(1));

  const response = await request(app)
    .get('/api/telegram/tenants/1/code')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, 'pending');
  assert.ok(response.body.data.expiresAt);
  assert.equal(response.body.data.linkCodeHash, undefined);
});

test('missing pending link returns NOT_FOUND', async () => {
  const response = await request(createAppForTest())
    .get('/api/telegram/tenants/3/code')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});
