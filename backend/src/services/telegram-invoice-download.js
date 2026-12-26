import { createHmac, timingSafeEqual } from 'node:crypto';

const TOKEN_TTL_MS = 60 * 60 * 1000;

function sign(payload, secret) {
  return createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');
}

export function createTelegramInvoiceDownloadToken({
  invoiceId,
  telegramUserId,
  botToken,
  now = Date.now()
}) {
  if (
    !Number.isSafeInteger(Number(invoiceId)) ||
    Number(invoiceId) <= 0 ||
    !Number.isSafeInteger(Number(telegramUserId)) ||
    Number(telegramUserId) <= 0 ||
    typeof botToken !== 'string' ||
    !botToken
  ) {
    throw new Error('Valid invoice, Telegram user, and bot token are required');
  }

  const encodedPayload = Buffer.from(JSON.stringify({
    invoiceId: Number(invoiceId),
    telegramUserId: Number(telegramUserId),
    issuedAt: now,
    expiresAt: now + TOKEN_TTL_MS
  })).toString('base64url');

  return `${encodedPayload}.${sign(encodedPayload, botToken)}`;
}

export function verifyTelegramInvoiceDownloadToken({
  token,
  invoiceId,
  botToken,
  now = Date.now()
}) {
  if (
    typeof token !== 'string' ||
    token.length > 1024 ||
    typeof botToken !== 'string' ||
    !botToken
  ) {
    return null;
  }

  const [encodedPayload, providedSignature, ...extraParts] = token.split('.');
  if (!encodedPayload || !providedSignature || extraParts.length > 0) {
    return null;
  }

  const expectedSignature = Buffer.from(sign(encodedPayload, botToken));
  const actualSignature = Buffer.from(providedSignature);
  if (
    expectedSignature.length !== actualSignature.length ||
    !timingSafeEqual(expectedSignature, actualSignature)
  ) {
    return null;
  }

  let payload;
  try {
    payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    );
  } catch {
    return null;
  }

  if (
    !Number.isSafeInteger(payload.invoiceId) ||
    payload.invoiceId !== Number(invoiceId) ||
    !Number.isSafeInteger(payload.telegramUserId) ||
    payload.telegramUserId <= 0 ||
    !Number.isSafeInteger(payload.issuedAt) ||
    !Number.isSafeInteger(payload.expiresAt) ||
    payload.issuedAt > now ||
    payload.expiresAt <= now ||
    payload.expiresAt - payload.issuedAt > TOKEN_TTL_MS
  ) {
    return null;
  }

  return { telegramUserId: payload.telegramUserId };
}
