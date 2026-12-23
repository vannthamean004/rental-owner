import {
  escapeTelegramHtml,
  formatTelegramDate,
  formatTelegramLeaseCurrency,
  formatTelegramStatus
} from './telegram-format.js';

export class TelegramLeaseError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TelegramLeaseError';
    this.code = code;
  }
}

export function normalizeTelegramLeaseDetail(row) {
  if (!row) {
    return null;
  }

  return {
    tenantId: Number(row.tenant_id),
    tenantName: String(row.tenant_name || '').trim(),
    unitId: Number(row.unit_id),
    unitNumber: row.unit_number,
    startDate: row.start_date,
    endDate: row.end_date,
    monthlyRent: Number(row.monthly_rent),
    depositAmount: Number(row.deposit_amount),
    status: row.status
  };
}

export async function findTelegramLease(pool, telegramUserId) {
  if (!Number.isInteger(Number(telegramUserId)) || Number(telegramUserId) <= 0) {
    throw new TelegramLeaseError(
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
    throw new TelegramLeaseError(
      'UNLINKED_TELEGRAM_ACCOUNT',
      'Telegram account is not linked'
    );
  }

  const tenantId = Number(linkRows[0].tenant_id);
  const [leaseRows] = await pool.query(
    `SELECT l.tenant_id, l.unit_id, u.unit_number,
           t.full_name AS tenant_name,
            l.start_date, l.end_date, l.monthly_rent,
            l.deposit_amount, l.status
     FROM leases l
     INNER JOIN units u ON u.id = l.unit_id
     INNER JOIN tenants t ON t.id = l.tenant_id
     WHERE l.tenant_id = ? AND t.deleted_at IS NULL
       AND u.deleted_at IS NULL AND l.deleted_at IS NULL
       AND l.status IN ('draft', 'active')
     ORDER BY l.start_date DESC
     LIMIT 1`,
    [tenantId]
  );

  if (!leaseRows[0]) {
    throw new TelegramLeaseError(
      'LEASE_NOT_FOUND',
      'No lease is available for this Telegram account'
    );
  }

  return normalizeTelegramLeaseDetail(leaseRows[0]);
}

export async function findTelegramTenantName(pool, telegramUserId) {
  if (!Number.isInteger(Number(telegramUserId)) || Number(telegramUserId) <= 0) {
    throw new TelegramLeaseError(
      'UNLINKED_TELEGRAM_ACCOUNT',
      'Telegram account is not linked'
    );
  }

  const [rows] = await pool.query(
    `SELECT t.full_name
     FROM telegram_links tl
     INNER JOIN tenants t ON t.id = tl.tenant_id
     WHERE tl.telegram_user_id = ? AND tl.status = 'used'
       AND t.deleted_at IS NULL
     ORDER BY tl.id DESC
     LIMIT 1`,
    [Number(telegramUserId)]
  );

  return rows[0]?.full_name
    ? String(rows[0].full_name).trim()
    : null;
}

export function formatTelegramLeaseDetail(detail) {
  if (!detail) {
    return 'មិនមានព័ត៌មានកិច្ចសន្យាជួលទេ។';
  }

  return [
    '🏠 <b>ព័ត៌មានកិច្ចសន្យាជួល</b>',
    '━━━━━━━━━━━━━━━━',
    `🚪 បន្ទប់៖ <b>${escapeTelegramHtml(detail.unitNumber)}</b>`,
    `📅 ចាប់ពី៖ <b>${formatTelegramDate(detail.startDate)}</b>`,
    `📅 ដល់៖ <b>${detail.endDate
      ? formatTelegramDate(detail.endDate)
      : 'មិនកំណត់ — កំពុងជួល'}</b>`,
    `💵 ថ្លៃជួលប្រចាំខែ៖ <b>${formatTelegramLeaseCurrency(detail.monthlyRent)}</b>`,
    `💰 ប្រាក់កក់៖ <b>${formatTelegramLeaseCurrency(detail.depositAmount)}</b>`,
    `📌 ស្ថានភាព៖ <b>${formatTelegramStatus(detail.status)}</b>`
  ].join('\n');
}
