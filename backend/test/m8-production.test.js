import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  serializeSessionCookie,
  serializeCsrfCookie,
  verifyCsrfToken
} from '../src/services/session.js';

test('API adds security headers and request ID', async () => {
  const app = createApp({ allowedOrigin: 'https://app.example.com' });
  const response = await request(app)
    .get('/api/health')
    .set('Origin', 'https://app.example.com');

  assert.equal(response.status, 200);
  assert.ok(response.headers['x-request-id']);
  assert.equal(
    response.headers['x-content-type-options'],
    'nosniff'
  );
  assert.equal(
    response.headers['x-frame-options'],
    'DENY'
  );
  assert.match(
    response.headers['content-security-policy'],
    /frame-ancestors/
  );
});

test('production cookies use Secure and cross-origin SameSite', () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const session =
      serializeSessionCookie('signed-session', 3600000);
    const csrf =
      serializeCsrfCookie('csrf-token');
    assert.match(session, /Secure/);
    assert.match(session, /SameSite=None/);
    assert.match(session, /HttpOnly/);
    assert.match(csrf, /Secure/);
    assert.match(csrf, /SameSite=None/);
  } finally {
    if (previous === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previous;
    }
  }
});

test('CSRF verification requires matching token and cookie', () => {
  assert.equal(
    verifyCsrfToken('same-token', 'same-token'),
    true
  );
  assert.equal(
    verifyCsrfToken('different', 'same-token'),
    false
  );
  assert.equal(
    verifyCsrfToken(undefined, 'same-token'),
    false
  );
});

test('disallowed origin is rejected', async () => {
  const app =
    createApp({ allowedOrigin: 'https://app.example.com' });
  const response = await request(app)
    .get('/api/health')
    .set('Origin', 'https://evil.example.com');
  assert.equal(response.status, 403);
  assert.equal(
    response.body.error?.code ||
      response.body.error,
    'FORBIDDEN_ORIGIN'
  );
});
