import {
  escapeTelegramHtml,
  formatTelegramCurrency,
  formatTelegramDate,
  formatTelegramStatus
} from './telegram-format.js';

export class TelegramBillsError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TelegramBillsError';
    this.code = code;
  }
}

export function normalizeTelegramInvoice(row) {
  if (!row) {
    return null;
  }

  return {
    invoiceId: Number(row.id),
    invoiceNumber: row.invoice_number,
    tenantId: Number(row.tenant_id),
    leaseId: Number(row.lease_id),
    rentAmount: Number(row.rent_amount),
    waterAmount: Number(row.water_amount),
    electricityAmount: Number(row.electricity_amount),
    otherAmount: Number(row.other_amount),
    totalAmount: Number(row.total_amount),
    currency: row.currency || null,
    status: row.status,
    dueDate: row.due_date
  };
}

export async function findTelegramInvoices(pool, telegramUserId) {
  if (!Number.isInteger(Number(telegramUserId)) || Number(telegramUserId) <= 0) {
    throw new TelegramBillsError(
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
    throw new TelegramBillsError(
      'UNLINKED_TELEGRAM_ACCOUNT',
      'Telegram account is not linked'
    );
  }

  const tenantId = Number(linkRows[0].tenant_id);
  const [invoiceRows] = await pool.query(
    `SELECT i.id, i.lease_id, i.invoice_number,
            i.rent_amount, i.water_amount, i.electricity_amount,
            i.other_amount, i.total_amount, i.currency,
            i.status, i.due_date,
            l.tenant_id
     FROM invoices i
     INNER JOIN leases l ON l.id = i.lease_id
     INNER JOIN tenants t ON t.id = l.tenant_id
     WHERE l.tenant_id = ? AND t.deleted_at IS NULL
       AND l.deleted_at IS NULL AND i.deleted_at IS NULL
     ORDER BY i.due_date DESC, i.id DESC
     LIMIT 20`,
    [tenantId]
  );

  return {
    tenantId,
    invoices: invoiceRows.map(normalizeTelegramInvoice)
  };
}

export function formatTelegramBillsDetail({ invoices }) {
  if (!invoices || invoices.length === 0) {
    return 'មិនមានវិក្កយបត្រសម្រាប់គណនីអ្នកទេ។';
  }

  const visibleInvoices = invoices.slice(0, 8);
  const lines = ['🧾 <b>វិក្កយបត្ររបស់អ្នក</b>', '━━━━━━━━━━━━━━━━'];
  if (invoices.length > visibleInvoices.length) {
    lines.push(`បង្ហាញ ${visibleInvoices.length} វិក្កយបត្រចុងក្រោយ`);
  }
  for (const invoice of visibleInvoices) {
    lines.push(
      [
        `🧾 <b>${escapeTelegramHtml(invoice.invoiceNumber)}</b> · ${formatTelegramStatus(invoice.status)}`,
        `├ ថ្លៃជួល៖ ${formatTelegramCurrency(invoice.rentAmount, invoice.currency)}`,
        `├ ទឹក៖ ${formatTelegramCurrency(invoice.waterAmount, invoice.currency)}`,
        `├ ភ្លើង៖ ${formatTelegramCurrency(invoice.electricityAmount, invoice.currency)}`,
        `├ ផ្សេងៗ៖ ${formatTelegramCurrency(invoice.otherAmount, invoice.currency)}`,
        `├ កាលកំណត់៖ ${formatTelegramDate(invoice.dueDate)}`,
        `└ <b>សរុប៖ ${formatTelegramCurrency(invoice.totalAmount, invoice.currency)}</b>`
      ].join('\n')
    );
  }
  return lines.join('\n\n');
}
