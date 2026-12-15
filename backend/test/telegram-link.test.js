import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TELEGRAM_LINK_EXPIRY_MS,
  TelegramLinkError,
  generateTelegramLinkCode,
  hashTelegramLinkCode,
  getTelegramLinkExpiry,
  validateTelegramLinkCodeFormat,
  getTelegramLinkStatus,
  validateTelegramLinkRecord,
  ensureTelegramUserUnlinked,
  verifyTelegramLinkHash
} from '../src/services/telegram-link.js';

test('link code generation returns secure-format code', () => {
  const code = generateTelegramLinkCode();

  assert.match(code, /^[A-Z0-9]{12}$/);
  assert.notEqual(code, generateTelegramLinkCode());
});

test('link code hash does not expose the original code', () => {
  const code = 'ABC123DEF456';
  const hash = hashTelegramLinkCode(code);

  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(hash.includes(code), false);
  assert.equal(verifyTelegramLinkHash(code, hash), true);
  assert.equal(verifyTelegramLinkHash('XYZ123DEF456', hash), false);
});

test('link code expiry is exactly 15 minutes', () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  const expiresAt = getTelegramLinkExpiry(now);

  assert.equal(expiresAt.getTime(), now + TELEGRAM_LINK_EXPIRY_MS);
  assert.equal(expiresAt.toISOString(), '2026-01-01T00:15:00.000Z');
});

test('link code format rejects invalid codes', () => {
  assert.equal(
    validateTelegramLinkCodeFormat('abc123def456'),
    'ABC123DEF456'
  );
  assert.throws(
    () => validateTelegramLinkCodeFormat('bad-code'),
    (error) =>
      error instanceof TelegramLinkError &&
      error.code === 'INVALID_LINK_CODE'
  );
});

test('link record status identifies pending, expired and used records', () => {
  const now = Date.parse('2026-01-01T00:10:00Z');

  assert.equal(getTelegramLinkStatus({
    status: 'pending',
    expiresAt: '2026-01-01T00:15:00Z',
    usedAt: null,
    nowMs: now
  }), 'pending');
  assert.equal(getTelegramLinkStatus({
    status: 'pending',
    expiresAt: '2026-01-01T00:09:59Z',
    usedAt: null,
    nowMs: now
  }), 'expired');
  assert.equal(getTelegramLinkStatus({
    status: 'used',
    expiresAt: '2026-01-01T00:15:00Z',
    usedAt: '2026-01-01T00:05:00Z',
    nowMs: now
  }), 'used');
});

test('record validation rejects expired, reused and revoked codes', () => {
  const now = Date.parse('2026-01-01T00:10:00Z');

  assert.throws(
    () =>
      validateTelegramLinkRecord({
        record: {
          status: 'pending',
          expiresAt: '2026-01-01T00:09:59Z'
        },
        nowMs: now
      }),
    (error) =>
      error instanceof TelegramLinkError &&
      error.code === 'LINK_CODE_EXPIRED'
  );
  assert.throws(
    () =>
      validateTelegramLinkRecord({
        record: {
          status: 'used',
          expiresAt: '2026-01-01T00:15:00Z',
          usedAt: '2026-01-01T00:05:00Z'
        },
        nowMs: now
      }),
    (error) =>
      error instanceof TelegramLinkError &&
      error.code === 'LINK_CODE_REUSED'
  );
  assert.throws(
    () =>
      validateTelegramLinkRecord({
        record: {
          status: 'revoked',
          expiresAt: '2026-01-01T00:15:00Z'
        },
        nowMs: now
      }),
    (error) =>
      error instanceof TelegramLinkError &&
      error.code === 'LINK_CODE_REVOKED'
  );
});

test('invalid and missing records return INVALID_LINK_CODE', () => {
  assert.throws(
    () => validateTelegramLinkRecord({ record: null }),
    (error) =>
      error instanceof TelegramLinkError &&
      error.code === 'INVALID_LINK_CODE'
  );
});

test('Telegram account cannot be linked to another tenant', () => {
  assert.doesNotThrow(() =>
    ensureTelegramUserUnlinked({
      existingLink: { telegramUserId: 123456 },
      telegramUserId: 123456
    })
  );
  assert.throws(
    () =>
      ensureTelegramUserUnlinked({
        existingLink: { telegramUserId: 123456 },
        telegramUserId: 654321
      }),
    (error) =>
      error instanceof TelegramLinkError &&
      error.code === 'TELEGRAM_ACCOUNT_LINKED'
  );
});
