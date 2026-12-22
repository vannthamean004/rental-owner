import {
  createHmac,
  randomBytes,
  timingSafeEqual
} from 'node:crypto';

export const SESSION_COOKIE_NAME = 'rental_owner_session';
export const CSRF_COOKIE_NAME = 'rental_owner_csrf';
export const REMEMBERED_SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function getSecret(secret) {
  const resolvedSecret =
    secret || process.env.SESSION_SECRET || process.env.JWT_SECRET;

  if (!resolvedSecret) {
    throw new Error('SESSION_SECRET is required');
  }

  return resolvedSecret;
}

function signPayload(payload, secret) {
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', getSecret(secret))
    .update(encodedPayload)
    .digest('base64url');

  return `${encodedPayload}.${signature}`;
}

function verifySignature(encodedPayload, signature, secret) {
  const expectedSignature = createHmac('sha256', getSecret(secret))
    .update(encodedPayload)
    .digest('base64url');
  const actual = Buffer.from(signature);
  const expected = Buffer.from(expectedSignature);

  return (
    actual.length === expected.length &&
    timingSafeEqual(actual, expected)
  );
}

export function createSessionToken(ownerId, secret, expiresAtMs) {
  if (!Number.isInteger(ownerId) || ownerId <= 0) {
    throw new Error('Valid ownerId is required');
  }

  const expiresAt =
    expiresAtMs ??
    Date.now() +
      Number(process.env.SESSION_MAX_AGE_MS || 60 * 60 * 1000);

  return signPayload(
    {
      ownerId,
      expiresAt
    },
    secret
  );
}

export function verifySessionToken(token, secret) {
  if (typeof token !== 'string') {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }

  const [encodedPayload, signature] = parts;
  if (!verifySignature(encodedPayload, signature, secret)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    );

    if (
      !Number.isInteger(payload.ownerId) ||
      payload.ownerId <= 0 ||
      !Number.isInteger(payload.expiresAt) ||
      payload.expiresAt <= Date.now()
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

export function createCsrfToken() {
  return randomBytes(32).toString('base64url');
}

export function verifyCsrfToken(token, signedCookieToken) {
  if (
    typeof token !== 'string' ||
    typeof signedCookieToken !== 'string'
  ) {
    return false;
  }

  const tokenBytes = Buffer.from(token);
  const cookieBytes = Buffer.from(signedCookieToken);

  return (
    tokenBytes.length === cookieBytes.length &&
    timingSafeEqual(tokenBytes, cookieBytes)
  );
}

export function serializeSessionCookie(token, maxAgeMs) {
  const secure =
    process.env.NODE_ENV === 'production';
  const maxAge =
    maxAgeMs ??
    Number(process.env.SESSION_MAX_AGE_MS || 60 * 60 * 1000);

  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    `Max-Age=${Math.floor(maxAge / 1000)}`,
    'Path=/'
  ];

  if (secure) {
    parts.push('Secure');
  }

  return parts.join('; ');
}

export function serializeCsrfCookie(token) {
  const secure =
    process.env.NODE_ENV === 'production';
  const parts = [
    `${CSRF_COOKIE_NAME}=${encodeURIComponent(token)}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=3600',
    'Path=/'
  ];

  if (secure) {
    parts.push('Secure');
  }

  return parts.join('; ');
}

export function serializeExpiredCookie(name) {
  const secure =
    process.env.NODE_ENV === 'production';
  const parts = [
    `${name}=`,
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
    'Path=/'
  ];

  if (secure) {
    parts.push('Secure');
  }

  return parts.join('; ');
}

export function parseCookies(cookieHeader) {
  if (typeof cookieHeader !== 'string') {
    return {};
  }

  return Object.fromEntries(
    cookieHeader.split(';').map((entry) => {
      const separator = entry.indexOf('=');
      const name =
        separator === -1
          ? entry.trim()
          : entry.slice(0, separator).trim();
      const value =
        separator === -1
          ? ''
          : entry.slice(separator + 1).trim();
      return [name, decodeURIComponent(value)];
    })
  );
}
