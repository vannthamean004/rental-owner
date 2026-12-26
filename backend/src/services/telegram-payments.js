import {
  createAbaPayWayProviderReference,
  createAbaPayWayRequest,
  resolveAbaPayWayCallbackUrl
} from './aba-payway.js';
import {
  escapeTelegramHtml,
  formatTelegramCurrency,
  formatTelegramDate,
  formatTelegramDateTime,
  formatTelegramStatus
} from './telegram-format.js';

export class TelegramPaymentsError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TelegramPaymentsError';
    this.code = code;
  }
}

export async function findTelegramUnpaidInvoices(pool, telegramUserId) {
  if (!Number.isInteger(Number(telegramUserId)) || Number(telegramUserId) <= 0) {
    throw new TelegramPaymentsError(
      'UNLINKED_TELEGRAM_ACCOUNT',
      'Telegram account is not linked'
    );
  }

  const [linkRows] = await pool.query(
    `SELECT tl.tenant_id, t.owner_id
     FROM telegram_links tl
     INNER JOIN tenants t ON t.id = tl.tenant_id
     WHERE tl.telegram_user_id = ? AND tl.status = 'used'
       AND t.deleted_at IS NULL
     LIMIT 1`,
    [Number(telegramUserId)]
  );
  if (!linkRows[0]) {
    throw new TelegramPaymentsError(
      'UNLINKED_TELEGRAM_ACCOUNT',
      'Telegram account is not linked'
    );
  }

  const tenantId = Number(linkRows[0].tenant_id);
  const [invoiceRows] = await pool.query(
    `SELECT i.id, i.invoice_number, i.total_amount, i.currency,
            i.status, i.due_date
     FROM invoices i
     INNER JOIN leases l ON l.id = i.lease_id
     WHERE l.tenant_id = ? AND i.status IN ('pending', 'overdue')
       AND i.deleted_at IS NULL AND l.deleted_at IS NULL
     ORDER BY i.due_date ASC, i.id ASC
     LIMIT 10`,
    [tenantId]
  );

  return {
    tenantId,
    ownerId: Number(linkRows[0].owner_id),
    invoices: invoiceRows.map((row) => ({
      id: Number(row.id),
      invoiceNumber: row.invoice_number,
      amount: Number(row.total_amount),
      currency: row.currency || null,
      status: row.status,
      dueDate: row.due_date
    }))
  };
}

export async function createTelegramPaymentQr({
  tenantId,
  ownerId,
  invoice,
  paymentRepository,
  abaPayWayClient
}) {
  if (!invoice.currency) {
    throw new TelegramPaymentsError(
      'INVOICE_CURRENCY_REQUIRED',
      'The invoice currency must be set before creating a QR code'
    );
  }

  const providerReference = createAbaPayWayProviderReference();
  createAbaPayWayRequest({
    invoiceId: invoice.id,
    amount: invoice.amount,
    currency: invoice.currency,
    merchantId: process.env.ABA_PAYWAY_MERCHANT_ID,
    apiKey: process.env.ABA_PAYWAY_API_KEY,
    callbackUrl: resolveAbaPayWayCallbackUrl(),
    providerReference
  });

  const pendingPayment = await paymentRepository.create(
    ownerId,
    {
      invoiceId: invoice.id,
      amount: invoice.amount,
      method: 'aba-payway',
      provider: 'aba-payway',
      providerReference
    },
    tenantId
  );

  let qrData;
  try {
    qrData = await abaPayWayClient.createQr({
      invoiceId: invoice.id,
      amount: invoice.amount,
      currency: invoice.currency,
      providerReference
    });
  } catch (error) {
    await paymentRepository.updateStatus(pendingPayment.id, 'failed');
    throw error;
  }

  return paymentRepository.updateQrData(pendingPayment.id, qrData);
}

export function formatTelegramPayableInvoices(invoices) {
  if (!invoices.length) {
    return 'មិនមានវិក្កយបត្រជួលដែលត្រូវបង់ទេ។';
  }

  const lines = [
    '💳 <b>វិក្កយបត្រជួលដែលត្រូវបង់</b>',
    '━━━━━━━━━━━━━━━━'
  ];
  for (const invoice of invoices.slice(0, 10)) {
    lines.push(
      [
        `🧾 <b>${escapeTelegramHtml(invoice.invoiceNumber)}</b>`,
        `💵 ចំនួនទឹកប្រាក់៖ <b>${formatTelegramCurrency(invoice.amount, invoice.currency)}</b>`,
        `📅 កាលកំណត់៖ ${formatTelegramDate(invoice.dueDate)}`
      ].join('\n')
    );
  }
  lines.push(
    invoices.some((invoice) => ['USD', 'KHR'].includes(invoice.currency))
      ? 'ជ្រើសប៊ូតុងវិក្កយបត្រជួលខាងក្រោម ដើម្បីបង្កើត QR ABA។'
      : 'សូមម្ចាស់ផ្ទះកំណត់រូបិយប័ណ្ណ USD ឬ KHR លើវិក្កយបត្រជួល មុនពេលបង្កើត QR។'
  );
  return lines.join('\n\n');
}

export function telegramPayableInvoiceKeyboard(invoices) {
  const payableInvoices = invoices.filter((invoice) =>
    ['USD', 'KHR'].includes(invoice.currency)
  );
  if (!payableInvoices.length) {
    return null;
  }

  return {
    keyboard: payableInvoices.map((invoice) => [{
      text: `💸 បង់ ${invoice.invoiceNumber}`
    }]).concat([[
      { text: '💳 ការបង់ប្រាក់' },
      { text: '🏠 ម៉ឺនុយ' }
    ]]),
    resize_keyboard: true,
    is_persistent: true
  };
}

export function formatTelegramPayQrCaption({
  invoice,
  payment
}) {
  return [
    `✅ <b>QR បង់ប្រាក់សម្រាប់វិក្កយបត្រជួល ${escapeTelegramHtml(invoice.invoiceNumber)}</b>`,
    '━━━━━━━━━━━━━━━━',
    `💵 ចំនួនទឹកប្រាក់៖ <b>${formatTelegramCurrency(invoice.amount, invoice.currency)}</b>`,
    `⏳ ផុតកំណត់៖ ${formatTelegramDateTime(payment.qrExpiresAt)}`,
    'សូមពិនិត្យចំនួនទឹកប្រាក់មុនពេលបង់។'
  ].join('\n');
}

export async function findTelegramPayments(pool, telegramUserId) {
  if (!Number.isInteger(Number(telegramUserId)) || Number(telegramUserId) <= 0) {
    throw new TelegramPaymentsError(
      'UNLINKED_TELEGRAM_ACCOUNT',
      'Telegram account is not linked'
    );
  }
  const [linkRows] = await pool.query(
    `SELECT tl.tenant_id
     FROM telegram_links tl
     WHERE tl.telegram_user_id = ? AND tl.status = 'used'
     LIMIT 1`,
    [Number(telegramUserId)]
  );
  if (!linkRows[0]) {
    throw new TelegramPaymentsError(
      'UNLINKED_TELEGRAM_ACCOUNT',
      'Telegram account is not linked'
    );
  }

  const tenantId = Number(linkRows[0].tenant_id);
  const [paymentRows] = await pool.query(
    `SELECT p.id, p.invoice_id, p.amount, p.currency, p.status,
            p.provider, p.provider_reference, p.qr_image,
            p.payment_deeplink, p.qr_expires_at, p.qr_sent_at,
            p.confirmed_at, p.created_at,
            r.receipt_number, r.total_amount AS receipt_total
     FROM payments p
     INNER JOIN invoices i ON i.id = p.invoice_id
     INNER JOIN leases l ON l.id = i.lease_id
     LEFT JOIN receipts r ON r.payment_id = p.id
     WHERE l.tenant_id = ? AND p.deleted_at IS NULL
       AND i.deleted_at IS NULL AND l.deleted_at IS NULL
     ORDER BY p.id DESC
     LIMIT 20`,
    [tenantId]
  );
  return {
    tenantId,
    payments: paymentRows.map((row) => ({
      id: Number(row.id),
      invoiceId: Number(row.invoice_id),
      amount: Number(row.amount),
      currency: row.currency || null,
      status: row.status,
      provider: row.provider,
      providerReference: row.provider_reference,
      qrImage: row.qr_image || null,
      deeplink: row.payment_deeplink || null,
      qrExpiresAt: row.qr_expires_at || null,
      qrSentAt: row.qr_sent_at || null,
      confirmedAt: row.confirmed_at,
      createdAt: row.created_at,
      receiptNumber: row.receipt_number,
      receiptTotal: row.receipt_total === null
        ? null
        : Number(row.receipt_total)
    }))
  };
}

export function formatTelegramPaymentsDetail({ payments }) {
  if (!payments || payments.length === 0) {
    return 'មិនទាន់មានប្រវត្តិការបង់ប្រាក់ទេ។';
  }
  return [
    '💳 <b>ប្រវត្តិការបង់ប្រាក់</b>',
    '━━━━━━━━━━━━━━━━',
    ...payments.slice(0, 15).map((payment) =>
      [
        `💳 <b>ការបង់ប្រាក់ #${payment.id}</b> · ${formatTelegramStatus(payment.status)}`,
        `💵 ចំនួន៖ ${formatTelegramCurrency(payment.amount, payment.currency)}`,
        `🧾 បង្កាន់ដៃ៖ ${escapeTelegramHtml(payment.receiptNumber || 'មិនទាន់ចេញ')}`
      ].join('\n')
    )
  ].join('\n\n');
}
