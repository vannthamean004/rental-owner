import {
  createHash,
  randomBytes,
  timingSafeEqual
} from 'node:crypto';

export const TELEGRAM_LINK_EXPIRY_MS = 15 * 60 * 1000;

export class TelegramLinkError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TelegramLinkError';
    this.code = code;
  }
}

export function generateTelegramLinkCode() {
  return randomBytes(16)
    .toString('base64')
    .replaceAll('+', '')
    .replaceAll('/', '')
    .replaceAll('=', '')
    .slice(0, 12)
    .toUpperCase();
}

export function hashTelegramLinkCode(code) {
  if (typeof code !== 'string' || code.trim().length === 0) {
    throw new TelegramLinkError(
      'INVALID_LINK_CODE',
      'Link code is invalid'
    );
  }

  return createHash('sha256')
    .update(code.trim().toUpperCase())
    .digest('hex');
}

export function getTelegramLinkExpiry(nowMs = Date.now()) {
  return new Date(nowMs + TELEGRAM_LINK_EXPIRY_MS);
}

export function validateTelegramLinkCodeFormat(code) {
  if (
    typeof code !== 'string' ||
    !/^[A-Z0-9]{12}$/.test(code.trim().toUpperCase())
  ) {
    throw new TelegramLinkError(
      'INVALID_LINK_CODE',
      'Link code format is invalid'
    );
  }
  return code.trim().toUpperCase();
}

export function getTelegramLinkStatus({
  status,
  expiresAt,
  usedAt,
  nowMs = Date.now()
}) {
  if (status === 'used' || usedAt) {
    return 'used';
  }
  if (status === 'revoked') {
    return 'revoked';
  }
  if (
    status === 'expired' ||
    !expiresAt ||
    new Date(expiresAt).getTime() <= nowMs
  ) {
    return 'expired';
  }
  if (status === 'pending') {
    return 'pending';
  }
  return 'invalid';
}

export function validateTelegramLinkRecord({
  record,
  nowMs = Date.now()
}) {
  if (!record) {
    throw new TelegramLinkError(
      'INVALID_LINK_CODE',
      'Link code is invalid'
    );
  }

  const status = getTelegramLinkStatus({
    status: record.status,
    expiresAt: record.expiresAt ?? record.expires_at,
    usedAt: record.usedAt ?? record.used_at,
    nowMs
  });

  if (status === 'used') {
    throw new TelegramLinkError(
      'LINK_CODE_REUSED',
      'Link code has already been used'
    );
  }
  if (status === 'expired') {
    throw new TelegramLinkError(
      'LINK_CODE_EXPIRED',
      'Link code has expired'
    );
  }
  if (status === 'revoked') {
    throw new TelegramLinkError(
      'LINK_CODE_REVOKED',
      'Link code has been revoked'
    );
  }
  if (status !== 'pending') {
    throw new TelegramLinkError(
      'INVALID_LINK_CODE',
      'Link code is invalid'
    );
  }

  return status;
}

export function ensureTelegramUserUnlinked({
  existingLink,
  telegramUserId
}) {
  if (
    existingLink &&
    String(existingLink.telegramUserId ?? existingLink.telegram_user_id) !==
      String(telegramUserId)
  ) {
    throw new TelegramLinkError(
      'TELEGRAM_ACCOUNT_LINKED',
      'Telegram account is already linked to another tenant'
    );
  }
  return true;
}

export function verifyTelegramLinkHash(code, storedHash) {
  if (
    typeof code !== 'string' ||
    typeof storedHash !== 'string'
  ) {
    return false;
  }

  const actualHash = Buffer.from(hashTelegramLinkCode(code), 'hex');
  const expectedHash = Buffer.from(storedHash, 'hex');

  return (
    actualHash.length === expectedHash.length &&
    timingSafeEqual(actualHash, expectedHash)
  );
}
