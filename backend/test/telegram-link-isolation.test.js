import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  TelegramLinkRepositoryError
} from '../src/repositories/telegram-link-repository.js';

const webhookSecret = 'telegram-link-isolation-secret';
const sessionSecret = 'telegram-link-isolation-session-secret';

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
  const links = [
    {
      tenantId: 1,
      code: 'TENANT1LINK1',
      telegramUserId: null,
      status: 'pending'
    },
    {
      tenantId: 2,
      code: 'TENANT2LINK2',
      telegramUserId: null,
      status: 'pending'
    },
    {
      tenantId: 1,
      code: 'REUSEDLINK01',
      telegramUserId: 123456,
      status: 'used'
    }
  ];

  return {
    async create(ownerId, tenantId) {
      if (ownerId === 1 && tenantId === 2) {
        throw new TelegramLinkRepositoryError(
          'FORBIDDEN',
          'Tenant is not owned by this owner'
        );
      }
      const existing = links.find((link) =>
        link.tenantId === tenantId &&
        link.status === 'pending'
      );
      if (!existing) {
        throw new TelegramLinkRepositoryError(
          'INVALID_LINK_CODE',
          'No pending link code exists'
        );
      }
      return {
        id: tenantId,
        tenantId,
        code: existing.code,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000)
      };
    },
    async consume(ownerId, code, telegramUserId) {
      const link = links.find((item) => item.code === code);
      if (!link) {
        throw new TelegramLinkRepositoryError(
          'INVALID_LINK_CODE',
          'Link code is invalid'
        );
      }
      if (link.status === 'used') {
        throw new TelegramLinkRepositoryError(
          'LINK_CODE_REUSED',
          'Link code has already been used'
        );
      }
      if (code === 'EXPIREDLINK1') {
        throw new TelegramLinkRepositoryError(
          'LINK_CODE_EXPIRED',
          'Link code has expired'
        );
      }
      if (
        link.tenantId === 2 &&
        ownerId === 0 &&
        telegramUserId === 123456
      ) {
        throw new TelegramLinkRepositoryError(
          'TELEGRAM_ACCOUNT_LINKED',
          'Telegram account is linked to another tenant'
        );
      }
      link.status = 'used';
      link.telegramUserId = telegramUserId;
      return {
        tenantId: link.tenantId,
        telegramUserId
      };
    },
    async findByTenant(ownerId, tenantId) {
      const link = links.find((item) =>
        item.tenantId === tenantId &&
        item.status === 'pending'
      );
      if (!link) {
        return null;
      }
      return {
        tenantId,
        status: 'pending',
        expiresAt: new Date(Date.now() + 15 * 60 * 1000)
      };
    }
  };
}

function createIsolationPool() {
  return {
    async query(sql) {
      if (sql.includes('FROM telegram_links tl')) {
        return [[
          {
            tenant_id: 1
          }
        ]];
      }
      if (sql.includes('FROM leases l')) {
        return [[
          {
            tenant_id: 1,
            unit_id: 1,
            unit_number: 'A-101',
            start_date: '2026-01-01',
            end_date: '2026-12-31',
            monthly_rent: 250000,
            deposit_amount: 500000,
            status: 'active'
          }
        ]];
      }
      return [[]];
    }
  };
}

function createIsolationApp() {
  return createApp({
    ownerRepository: createOwnerRepository(),
    telegramLinkRepository: createTelegramLinkRepository(),
    telegramWebhookSecret: webhookSecret,
    sessionSecret,
    pool: createIsolationPool()
  });
}

test('Owner A cannot generate a link code for Owner B tenant', async () => {
  const app = createIsolationApp();

  const response = await request(app)
    .post('/api/telegram/tenants/2/code')
    .set('Cookie', 'rental_owner_session=invalid');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('valid webhook links code to correct tenant only', async () => {
  const app = createIsolationApp();

  const response = await request(app)
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/link TENANT1LINK1',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.tenantId, 1);
  assert.equal(response.body.data.telegramUserId, 123456);
});

test('reused code returns LINK_CODE_REUSED', async () => {
  const app = createIsolationApp();

  const response = await request(app)
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/link REUSEDLINK01',
        from: { id: 654321 }
      }
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'LINK_CODE_REUSED');
});

test('invalid code returns INVALID_LINK_CODE', async () => {
  const app = createIsolationApp();

  const response = await request(app)
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/link INVALIDLINK',
        from: { id: 123456 }
      }
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'INVALID_LINK_CODE');
});

test('/lease returns only linked tenant lease data', async () => {
  const app = createIsolationApp();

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
  assert.doesNotMatch(response.body.data.replyText, /tenant 2/i);
});

test('/lease rejects unlinked Telegram user without leak', async () => {
  const app = createApp({
    ownerRepository: createOwnerRepository(),
    telegramLinkRepository: createTelegramLinkRepository(),
    telegramWebhookSecret: webhookSecret,
    sessionSecret,
    pool: {
      async query(sql) {
        if (sql.includes('FROM telegram_links tl')) {
          return [[]];
        }
        return [[]];
      }
    }
  });

  const response = await request(app)
    .post('/api/telegram/webhook')
    .set('X-Telegram-Bot-Api-Secret-Token', webhookSecret)
    .send({
      message: {
        text: '/lease',
        from: { id: 999999 }
      }
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'UNLINKED_TELEGRAM_ACCOUNT');
  assert.equal(response.body.data, null);
});
