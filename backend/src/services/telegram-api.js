import { timingSafeEqual } from 'node:crypto';

export function verifyTelegramWebhookSecret(requestSecret, configuredSecret) {
  if (
    typeof requestSecret !== 'string' ||
    typeof configuredSecret !== 'string' ||
    configuredSecret.length === 0
  ) {
    return false;
  }

  const requestBytes = Buffer.from(requestSecret);
  const configuredBytes = Buffer.from(configuredSecret);

  return (
    requestBytes.length === configuredBytes.length &&
    timingSafeEqual(requestBytes, configuredBytes)
  );
}

export function parseTelegramCommand(update) {
  const message = update?.message;
  const text =
    typeof message?.text === 'string'
      ? message.text.trim()
      : '';
  const telegramUserId = Number(message?.from?.id);

  if (!Number.isInteger(telegramUserId) || telegramUserId <= 0) {
    return {
      telegramUserId: null,
      command: null,
      argument: null,
      text
    };
  }

  if (text === '/start') {
    return {
      telegramUserId,
      command: 'start',
      argument: null,
      text
    };
  }

  if (text === '/lease') {
    return {
      telegramUserId,
      command: 'lease',
      argument: null,
      text
    };
  }

  if (text === '/bills') {
    return {
      telegramUserId,
      command: 'bills',
      argument: null,
      text
    };
  }

  if (text === '/payments') {
    return {
      telegramUserId,
      command: 'payments',
      argument: null,
      text
    };
  }

  if (/^\/maintenance_status(?:@[\w]+)?$/i.test(text)) {
    return {
      telegramUserId,
      command: 'maintenance_status',
      argument: null,
      text
    };
  }

  const maintenanceMatch =
    /^\/maintenance(?:@[\w]+)?(?:\s+(.+))?$/i.exec(text);
  if (maintenanceMatch) {
    return {
      telegramUserId,
      command: 'maintenance',
      argument: maintenanceMatch[1]?.trim() || null,
      text
    };
  }

  const linkMatch = /^\/link(?:@[\w]+)?(?:\s+(.+))?$/i.exec(text);
  if (linkMatch) {
    return {
      telegramUserId,
      command: 'link',
      argument: linkMatch[1]?.trim() || null,
      text
    };
  }

  return {
    telegramUserId,
    command: null,
    argument: null,
    text
  };
}

export function telegramStartResponse() {
  return 'Welcome. Send /link <12-character-code> to link your Telegram account.';
}

export function telegramLinkPromptResponse() {
  return 'Send /link <12-character-code>. The code expires in 15 minutes.';
}
