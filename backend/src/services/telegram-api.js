import { timingSafeEqual } from 'node:crypto';

export const TELEGRAM_MENU_BUTTONS = Object.freeze({
  lease: '📄 ព័ត៌មានកិច្ចសន្យា',
  bills: '🧾 វិក្កយបត្រ',
  payments: '💳 ការបង់ប្រាក់',
  pay: '💸 បង់វិក្កយបត្រ',
  maintenance: '🛠 ស្នើសុំជួសជុល',
  maintenanceStatus: '🔧 ស្ថានភាពជួសជុល',
  menu: '🏠 ម៉ឺនុយ'
});

export const TELEGRAM_MAINTENANCE_PROMPT =
  'សូមឆ្លើយតបសារនេះ ដោយពិពណ៌នាបញ្ហាដែលត្រូវជួសជុល។';

const TELEGRAM_BUTTON_COMMANDS = new Map([
  [TELEGRAM_MENU_BUTTONS.lease, 'lease'],
  [TELEGRAM_MENU_BUTTONS.bills, 'bills'],
  [TELEGRAM_MENU_BUTTONS.payments, 'payments'],
  [TELEGRAM_MENU_BUTTONS.pay, 'pay'],
  [TELEGRAM_MENU_BUTTONS.maintenance, 'maintenance_prompt'],
  [TELEGRAM_MENU_BUTTONS.maintenanceStatus, 'maintenance_status'],
  [TELEGRAM_MENU_BUTTONS.menu, 'start']
]);

export function telegramReplyKeyboard() {
  return {
    keyboard: [
      [
        { text: TELEGRAM_MENU_BUTTONS.lease },
        { text: TELEGRAM_MENU_BUTTONS.bills }
      ],
      [
        { text: TELEGRAM_MENU_BUTTONS.payments },
        { text: TELEGRAM_MENU_BUTTONS.maintenance }
      ],
      [
        { text: TELEGRAM_MENU_BUTTONS.pay },
        { text: TELEGRAM_MENU_BUTTONS.maintenanceStatus }
      ],
      [
        { text: TELEGRAM_MENU_BUTTONS.menu }
      ]
    ],
    resize_keyboard: true,
    is_persistent: true
  };
}

export function telegramMaintenanceForceReplyKeyboard() {
  return {
    force_reply: true,
    input_field_placeholder: 'ពិពណ៌នាបញ្ហាដែលត្រូវជួសជុល'
  };
}

export function telegramMiniAppInlineKeyboard(webAppUrl) {
  if (typeof webAppUrl !== 'string') return null;

  let url;
  try {
    url = new URL(webAppUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    return null;
  }

  return {
    inline_keyboard: [[{
      text: '📱 បើកកម្មវិធី Rental Owner',
      web_app: { url: url.toString() }
    }]]
  };
}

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

  const maintenanceReply = message?.reply_to_message;
  if (
    text &&
    maintenanceReply?.from?.is_bot === true &&
    maintenanceReply.text === TELEGRAM_MAINTENANCE_PROMPT
  ) {
    return {
      telegramUserId,
      command: 'maintenance',
      argument: text,
      text
    };
  }

  const buttonCommand = TELEGRAM_BUTTON_COMMANDS.get(text);
  if (buttonCommand) {
    return {
      telegramUserId,
      command: buttonCommand,
      argument: null,
      text
    };
  }

  const payButtonMatch = /^💸 បង់ (.+)$/.exec(text);
  if (payButtonMatch) {
    return {
      telegramUserId,
      command: 'pay',
      argument: payButtonMatch[1].trim(),
      text
    };
  }

  if (/^\/start(?:@[\w]+)?$/i.test(text)) {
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

  const payMatch = /^\/pay(?:@[\w]+)?(?:\s+(.+))?$/i.exec(text);
  if (payMatch) {
    return {
      telegramUserId,
      command: 'pay',
      argument: payMatch[1]?.trim() || null,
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
  return 'សូមចុចប៊ូតុងខាងក្រោមដើម្បីជ្រើសរើសមុខងារ។ បើគណនីមិនទាន់ភ្ជាប់ សូមផ្ញើ /link <12-character-code>។';
}

export function telegramLinkPromptResponse() {
  return 'សូមផ្ញើ /link <12-character-code>។ លេខកូដផុតកំណត់ក្នុងរយៈពេល 15 នាទី។';
}
