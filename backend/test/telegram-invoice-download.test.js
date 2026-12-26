import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTelegramInvoiceDownloadToken,
  verifyTelegramInvoiceDownloadToken
} from '../src/services/telegram-invoice-download.js';

const botToken = 'test-bot-token';

test('invoice download tokens bind the user, invoice, and expiration', () => {
  const now = 1_800_000_000_000;
  const token = createTelegramInvoiceDownloadToken({
    invoiceId: 10,
    telegramUserId: 123,
    botToken,
    now
  });

  assert.deepEqual(
    verifyTelegramInvoiceDownloadToken({
      token,
      invoiceId: 10,
      botToken,
      now: now + 1
    }),
    { telegramUserId: 123 }
  );
  assert.equal(
    verifyTelegramInvoiceDownloadToken({
      token,
      invoiceId: 11,
      botToken,
      now: now + 1
    }),
    null
  );
  assert.equal(
    verifyTelegramInvoiceDownloadToken({
      token: `${token}x`,
      invoiceId: 10,
      botToken,
      now: now + 1
    }),
    null
  );
  assert.equal(
    verifyTelegramInvoiceDownloadToken({
      token,
      invoiceId: 10,
      botToken,
      now: now + 60 * 60 * 1000
    }),
    null
  );
});
