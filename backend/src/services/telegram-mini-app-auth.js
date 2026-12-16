import { createHmac, timingSafeEqual } from 'node:crypto';

const MAX_INIT_DATA_LENGTH = 8192;
const MAX_AUTH_AGE_SECONDS = 24 * 60 * 60;

export class TelegramMiniAppAuthError extends Error {
  constructor(code = 'INVALID_TELEGRAM_INIT_DATA') {
    super('Telegram Mini App authorization data is invalid or expired');
    this.name = 'TelegramMiniAppAuthError';
    this.code = code;
  }
}

export function verifyTelegramMiniAppInitData(
  initData,
  botToken,
  { now = Date.now() } = {}
) {
  if (
    typeof initData !== 'string' ||
    initData.length === 0 ||
    initData.length > MAX_INIT_DATA_LENGTH ||
    typeof botToken !== 'string' ||
    !botToken
  ) {
    throw new TelegramMiniAppAuthError();
  }

  const entries = Array.from(new URLSearchParams(initData).entries());
  const keys = new Set();
  for (const [key] of entries) {
    if (keys.has(key)) {
      throw new TelegramMiniAppAuthError();
    }
    keys.add(key);
  }

  const providedHash = new URLSearchParams(initData).get('hash');
  if (!providedHash || !/^[a-f0-9]{64}$/i.test(providedHash)) {
    throw new TelegramMiniAppAuthError();
  }

  const dataCheckString = entries
    .filter(([key]) => key !== 'hash')
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secretKey = createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();
  const expectedHash = createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest();
  const actualHash = Buffer.from(providedHash, 'hex');

  if (
    actualHash.length !== expectedHash.length ||
    !timingSafeEqual(actualHash, expectedHash)
  ) {
    throw new TelegramMiniAppAuthError();
  }

  const authDate = Number(new URLSearchParams(initData).get('auth_date'));
  const nowSeconds = Math.floor(now / 1000);
  if (
    !Number.isSafeInteger(authDate) ||
    authDate > nowSeconds + 60 ||
    nowSeconds - authDate > MAX_AUTH_AGE_SECONDS
  ) {
    throw new TelegramMiniAppAuthError();
  }

  let user;
  try {
    user = JSON.parse(new URLSearchParams(initData).get('user') || '');
  } catch {
    throw new TelegramMiniAppAuthError();
  }
  if (
    !user ||
    typeof user !== 'object' ||
    !Number.isSafeInteger(user.id) ||
    user.id <= 0
  ) {
    throw new TelegramMiniAppAuthError();
  }

  return {
    userId: user.id,
    user,
    authDate
  };
}
