import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCsrfToken,
  createSessionToken,
  parseCookies,
  serializeExpiredCookie,
  serializeCsrfCookie,
  serializeSessionCookie,
  verifyCsrfToken,
  verifySessionToken
} from '../src/services/session.js';

const secret = 'test-session-secret';

test('session token contains a valid owner and expires', () => {
  const expiresAt = Date.now() + 60_000;
  const token = createSessionToken(42, secret, expiresAt);

  assert.deepEqual(verifySessionToken(token, secret), {
    ownerId: 42,
    expiresAt
  });
});

test('tampered session token is rejected', () => {
  const token = createSessionToken(42, secret, Date.now() + 60_000);
  const tampered = `${token.slice(0, -1)}${token.at(-1) === 'a' ? 'b' : 'a'}`;

  assert.equal(verifySessionToken(tampered, secret), null);
});

test('expired session token is rejected', () => {
  const token = createSessionToken(42, secret, Date.now() - 1);

  assert.equal(verifySessionToken(token, secret), null);
});

test('session cookie is HTTP-only and supports production secure mode', () => {
  const token = createSessionToken(42, secret, Date.now() + 60_000);
  const originalEnvironment = process.env.NODE_ENV;

  process.env.NODE_ENV = 'production';
  const cookie = serializeSessionCookie(token, 60_000);

  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=None/);
  assert.match(cookie, /Max-Age=60/);

  process.env.NODE_ENV = originalEnvironment;
});

test('CSRF token verifies only a matching token', () => {
  const csrfToken = createCsrfToken();
  const secondToken = createCsrfToken();

  assert.equal(verifyCsrfToken(csrfToken, csrfToken), true);
  assert.equal(verifyCsrfToken('wrong-token', csrfToken), false);
  assert.notEqual(csrfToken, secondToken);
  assert.equal(serializeCsrfCookie(csrfToken).includes('HttpOnly'), false);
});

test('expired and parsed cookies serialize safely', () => {
  const expired = serializeExpiredCookie('rental_owner_session');
  const cookies = parseCookies(
    'rental_owner_session=abc%2Edef; rental_owner_csrf=csrf-token'
  );

  assert.match(expired, /Max-Age=0/);
  assert.equal(cookies.rental_owner_session, 'abc.def');
  assert.equal(cookies.rental_owner_csrf, 'csrf-token');
});
