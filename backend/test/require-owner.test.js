import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { createRequireOwner } from '../src/middleware/require-owner.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';

function createTestApp(requireOwner) {
  const app = express();
  app.get('/protected', requireOwner, (req, res) => {
    res.status(200).json({
      success: true,
      data: {
        ownerId: req.ownerId,
        ownerStatus: req.owner?.status
      },
      error: null
    });
  });
  return app;
}

const secret = 'owner-middleware-secret';

test('missing session is rejected with AUTH_REQUIRED', async () => {
  const requireOwner = createRequireOwner({ sessionSecret: secret });
  const response = await request(createTestApp(requireOwner))
    .get('/protected');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('tampered session is rejected with AUTH_REQUIRED', async () => {
  const requireOwner = createRequireOwner({ sessionSecret: secret });
  const token = createSessionToken(42, secret, Date.now() + 60_000);
  const replacement = token.at(-1) === 'a' ? 'b' : 'a';
  const tampered = `${token.slice(0, -1)}${replacement}`;

  const response = await request(createTestApp(requireOwner))
    .get('/protected')
    .set('Cookie', `${SESSION_COOKIE_NAME}=${tampered}`);

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('valid session attaches ownerId to protected request', async () => {
  const requireOwner = createRequireOwner({ sessionSecret: secret });
  const token = createSessionToken(42, secret, Date.now() + 60_000);

  const response = await request(createTestApp(requireOwner))
    .get('/protected')
    .set('Cookie', `${SESSION_COOKIE_NAME}=${token}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.data.ownerId, 42);
});

test('inactive or missing owner is rejected', async () => {
  const ownerRepository = {
    async findById() {
      return {
        id: 42,
        status: 'inactive'
      };
    }
  };
  const requireOwner = createRequireOwner({
    sessionSecret: secret,
    ownerRepository
  });
  const token = createSessionToken(42, secret, Date.now() + 60_000);

  const response = await request(createTestApp(requireOwner))
    .get('/protected')
    .set('Cookie', `${SESSION_COOKIE_NAME}=${token}`);

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('active owner is attached to protected request', async () => {
  const ownerRepository = {
    async findById() {
      return {
        id: 42,
        name: 'Owner One',
        status: 'active'
      };
    }
  };
  const requireOwner = createRequireOwner({
    sessionSecret: secret,
    ownerRepository
  });
  const token = createSessionToken(42, secret, Date.now() + 60_000);

  const response = await request(createTestApp(requireOwner))
    .get('/protected')
    .set('Cookie', `${SESSION_COOKIE_NAME}=${token}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.data.ownerId, 42);
  assert.equal(response.body.data.ownerStatus, 'active');
});
