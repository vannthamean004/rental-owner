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

export function formatTelegramLeaseDetail(detail) {
  if (!detail) {
    return 'No lease information is available.';
  }

  return [
    `Unit: ${detail.unitNumber}`,
    `Lease: ${detail.startDate} to ${detail.endDate}`,
    `Monthly rent: ${detail.monthlyRent} cents`,
    `Deposit: ${detail.depositAmount} cents`,
    `Status: ${detail.status}`
  ].join('\n');
}
