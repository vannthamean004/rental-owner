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

export async function findTelegramInvoiceForDownload(
  pool,
  telegramUserId,
  invoiceId
) {
  const [rows] = await pool.query(
    `SELECT i.id, i.invoice_number, i.rent_amount, i.water_amount,
            i.electricity_amount, i.other_amount, i.total_amount,
            i.currency, i.status, i.due_date, i.created_at,
            bp.period_start, bp.period_end, u.id AS unit_id,
            u.unit_number, t.id AS tenant_id,
            t.full_name AS tenant_name,
            p.name AS property_name, p.address AS property_address,
            o.name AS owner_name, o.phone AS owner_phone,
            o.email AS owner_email, o.bank_name, o.bank_account_name,
            o.bank_account_number, o.bank_currency,
            o.signature_data_url, o.payment_qr_data_url,
            payment.qr_image AS active_payment_qr
     FROM invoices i
     INNER JOIN leases l ON l.id = i.lease_id
     INNER JOIN billing_periods bp
       ON bp.id = i.billing_period_id AND bp.lease_id = l.id
     INNER JOIN tenants t ON t.id = l.tenant_id
     INNER JOIN telegram_links tl
       ON tl.tenant_id = t.id AND tl.telegram_user_id = ?
          AND tl.status = 'used'
     INNER JOIN units u ON u.id = l.unit_id
     INNER JOIN buildings b ON b.id = u.building_id
     INNER JOIN properties p ON p.id = b.property_id
     INNER JOIN owners o ON o.id = p.owner_id
     LEFT JOIN payments payment ON payment.id = (
       SELECT p2.id
       FROM payments p2
       WHERE p2.invoice_id = i.id AND p2.status = 'pending'
         AND p2.qr_image IS NOT NULL AND p2.qr_sent_at IS NOT NULL
         AND (p2.qr_expires_at IS NULL OR p2.qr_expires_at > CURRENT_TIMESTAMP)
         AND p2.deleted_at IS NULL
       ORDER BY p2.id DESC
       LIMIT 1
     )
     WHERE i.id = ? AND i.deleted_at IS NULL
       AND bp.deleted_at IS NULL
       AND l.deleted_at IS NULL AND t.deleted_at IS NULL
       AND u.deleted_at IS NULL AND b.deleted_at IS NULL
       AND p.deleted_at IS NULL AND o.deleted_at IS NULL
       AND t.owner_id = p.owner_id
     LIMIT 1`,
    [Number(telegramUserId), Number(invoiceId)]
  );
  const row = rows[0];
  if (!row) {
    return null;
  }

  const [readingRows] = await pool.query(
    `SELECT utility_type, previous_reading, current_reading,
            usage_amount, flat_rate, amount
     FROM meter_readings
     WHERE unit_id = ? AND period_start = ? AND period_end = ?
       AND deleted_at IS NULL`,
    [Number(row.unit_id), row.period_start, row.period_end]
  );

  return {
    id: Number(row.id),
    invoiceNumber: row.invoice_number,
    rentAmount: Number(row.rent_amount),
    waterAmount: Number(row.water_amount),
    electricityAmount: Number(row.electricity_amount),
    otherAmount: Number(row.other_amount),
    totalAmount: Number(row.total_amount),
    currency: row.currency || null,
    status: row.status,
    dueDate: row.due_date,
    createdAt: row.created_at,
    billingPeriod: {
      periodStart: row.period_start,
      periodEnd: row.period_end
    },
    tenantName: row.tenant_name,
    tenantId: Number(row.tenant_id),
    unitId: Number(row.unit_id),
    unitNumber: row.unit_number,
    propertyName: row.property_name,
    propertyAddress: row.property_address,
    owner: {
      name: row.owner_name,
      phone: row.owner_phone,
      email: row.owner_email,
      bankName: row.bank_name || '',
      bankAccountName: row.bank_account_name || '',
      bankAccountNumber: row.bank_account_number || '',
      bankCurrency: row.bank_currency || 'USD',
      signatureDataUrl: row.signature_data_url || '',
      paymentQrDataUrl: row.payment_qr_data_url || ''
    },
    activePaymentQr: row.active_payment_qr || null,
    meterReadings: readingRows.map((reading) => ({
      utilityType: reading.utility_type,
      previousReading: Number(reading.previous_reading),
      currentReading: Number(reading.current_reading),
      usage: Number(reading.usage_amount),
      flatRate: Number(reading.flat_rate),
      amount: Number(reading.amount)
    }))
  };
}

export function formatTelegramBillsDetail({ invoices }) {
  if (!invoices || invoices.length === 0) {
    return 'មិនមានវិក្កយបត្រជួលសម្រាប់គណនីអ្នកទេ។';
  }

  const visibleInvoices = invoices.slice(0, 8);
  const lines = ['🧾 <b>វិក្កយបត្រជួលរបស់អ្នក</b>', '━━━━━━━━━━━━━━━━'];
  if (invoices.length > visibleInvoices.length) {
    lines.push(`បង្ហាញ ${visibleInvoices.length} វិក្កយបត្រចុងក្រោយ`);
  }
  for (const invoice of visibleInvoices) {
    lines.push(
      [
        `🧾 <b>${escapeTelegramHtml(invoice.invoiceNumber)}</b>`,
        `├ ស្ថានភាពបង់ប្រាក់៖ ${formatTelegramStatus(invoice.status)}`,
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
