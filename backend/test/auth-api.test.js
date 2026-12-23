import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/services/password.js';
import {
  parseCookies,
  REMEMBERED_SESSION_MAX_AGE_MS,
  SESSION_COOKIE_NAME,
  verifySessionToken
} from '../src/services/session.js';

function createOwnerRepository(initialOwner = null) {
  let nextId = 1;
  const owners = initialOwner ? [initialOwner] : [];

  return {
    owners,
    async create({ name, email, passwordHash, phone }) {
      if (owners.some((owner) => owner.email === email)) {
        const error = new Error('Duplicate email');
        error.code = 'EMAIL_EXISTS';
        throw error;
      }

      const owner = {
        id: nextId++,
        name,
        email,
        passwordHash,
        phone,
        status: 'active'
      };
      owners.push(owner);
      return owner;
    },
    async findByEmail(email) {
      return owners.find((owner) => owner.email === email) ?? null;
    },
    async findById(id) {
      return owners.find((owner) => owner.id === Number(id)) ?? null;
    },
    async findByIdWithSignature(id) {
      return owners.find((owner) => owner.id === Number(id)) ?? null;
    }
  };
}

test('owner can register and receive a session', async () => {
  const repository = createOwnerRepository();
  const app = createApp({
    ownerRepository: repository,
    sessionSecret: 'auth-test-secret'
  });

  const response = await request(app)
    .post('/api/auth/register')
    .send({
      name: 'Owner One',
      email: 'owner@example.com',
      password: 'correct horse battery',
      phone: '012345678'
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.owner.email, 'owner@example.com');
  assert.equal(response.body.data.owner.passwordHash, undefined);
  assert.ok(response.body.data.csrfToken);

  const cookies = response.headers['set-cookie'];
  assert.equal(cookies.some((cookie) => cookie.startsWith('rental_owner_session=')), true);
  assert.equal(cookies.some((cookie) => cookie.includes('HttpOnly')), true);
  assert.equal(cookies.some((cookie) => cookie.startsWith('rental_owner_csrf=')), true);
});

test('owner can login and access /me', async () => {
  const passwordHash = await hashPassword('correct horse battery');
  const repository = createOwnerRepository({
    id: 1,
    name: 'Owner One',
    email: 'owner@example.com',
    passwordHash,
    phone: null,
    status: 'active'
  });
  const app = createApp({
    ownerRepository: repository,
    sessionSecret: 'auth-test-secret'
  });

  const login = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'owner@example.com',
      password: 'correct horse battery'
    });

  assert.equal(login.status, 200);
  const cookieHeader = login.headers['set-cookie']
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
  const me = await request(app)
    .get('/api/auth/me')
    .set('Cookie', cookieHeader);

  assert.equal(me.status, 200);
  assert.equal(me.body.data.owner.id, 1);
  assert.equal(
    me.body.data.csrfToken,
    cookieHeader.match(/rental_owner_csrf=([^;]+)/)?.[1]
  );
});

test('remember me creates a persistent 30-day session', async () => {
  const passwordHash = await hashPassword('correct horse battery');
  const repository = createOwnerRepository({
    id: 1,
    name: 'Owner One',
    email: 'owner@example.com',
    passwordHash,
    phone: null,
    status: 'active'
  });
  const app = createApp({
    ownerRepository: repository,
    sessionSecret: 'auth-test-secret'
  });
  const startedAt = Date.now();

  const response = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'owner@example.com',
      password: 'correct horse battery',
      rememberMe: true
    });

  const sessionCookie = response.headers['set-cookie']
    .find((cookie) => cookie.startsWith(`${SESSION_COOKIE_NAME}=`));
  const sessionToken = parseCookies(sessionCookie.split(';')[0])[
    SESSION_COOKIE_NAME
  ];
  const session = verifySessionToken(sessionToken, 'auth-test-secret');

  assert.equal(response.status, 200);
  assert.match(
    sessionCookie,
    new RegExp(`Max-Age=${REMEMBERED_SESSION_MAX_AGE_MS / 1000}`)
  );
  assert.ok(session.expiresAt >= startedAt + REMEMBERED_SESSION_MAX_AGE_MS);
});

test('me restores a CSRF cookie when only the session cookie remains', async () => {
  const passwordHash = await hashPassword('correct horse battery');
  const repository = createOwnerRepository({
    id: 1,
    name: 'Owner One',
    email: 'owner@example.com',
    passwordHash,
    phone: null,
    status: 'active'
  });
  const app = createApp({
    ownerRepository: repository,
    sessionSecret: 'auth-test-secret'
  });
  const login = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'owner@example.com',
      password: 'correct horse battery'
    });
  const sessionCookie = login.headers['set-cookie']
    .find((cookie) => cookie.startsWith('rental_owner_session='))
    .split(';')[0];

  const me = await request(app)
    .get('/api/auth/me')
    .set('Cookie', sessionCookie);

  assert.equal(me.status, 200);
  assert.ok(me.body.data.csrfToken);
  assert.equal(
    me.headers['set-cookie'].some((cookie) =>
      cookie.startsWith('rental_owner_csrf=')
    ),
    true
  );
});

test('invalid login returns AUTH_REQUIRED', async () => {
  const passwordHash = await hashPassword('correct horse battery');
  const repository = createOwnerRepository({
    id: 1,
    name: 'Owner One',
    email: 'owner@example.com',
    passwordHash,
    phone: null,
    status: 'active'
  });
  const app = createApp({
    ownerRepository: repository,
    sessionSecret: 'auth-test-secret'
  });

  const response = await request(app)
    .post('/api/auth/login')
    .send({
      email: 'owner@example.com',
      password: 'wrong password'
    });

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('logout expires auth cookies', async () => {
  const app = createApp({
    ownerRepository: createOwnerRepository(),
    sessionSecret: 'auth-test-secret'
  });

  const response = await request(app).post('/api/auth/logout');

  assert.equal(response.status, 200);
  assert.equal(response.body.data.loggedOut, true);
  assert.equal(response.headers['set-cookie'].some((cookie) => cookie.includes('Max-Age=0')), true);
});

test('me rejects missing session', async () => {
  const app = createApp({
    ownerRepository: createOwnerRepository(),
    sessionSecret: 'auth-test-secret'
  });

  const response = await request(app).get('/api/auth/me');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('duplicate registration returns EMAIL_EXISTS', async () => {
  const repository = createOwnerRepository();
  const app = createApp({
    ownerRepository: repository,
    sessionSecret: 'auth-test-secret'
  });

  await request(app).post('/api/auth/register').send({
    name: 'Owner One',
    email: 'owner@example.com',
    password: 'correct horse battery'
  });
  const duplicate = await request(app).post('/api/auth/register').send({
    name: 'Owner Two',
    email: 'owner@example.com',
    password: 'another strong password'
  });

  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, 'EMAIL_EXISTS');
});
