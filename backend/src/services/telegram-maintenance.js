export class TelegramMaintenanceError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TelegramMaintenanceError';
    this.code = code;
  }
}

export async function findTelegramMaintenanceRequests(
  pool,
  telegramUserId
) {
  if (!Number.isInteger(Number(telegramUserId)) || Number(telegramUserId) <= 0) {
    throw new TelegramMaintenanceError(
      'UNLINKED_TELEGRAM_ACCOUNT',
      'Telegram account is not linked'
    );
  }
  const [linkRows] = await pool.query(
    `SELECT tenant_id
     FROM telegram_links
     WHERE telegram_user_id = ? AND status = 'used'
     LIMIT 1`,
    [Number(telegramUserId)]
  );
  if (!linkRows[0]) {
    throw new TelegramMaintenanceError(
      'UNLINKED_TELEGRAM_ACCOUNT',
      'Telegram account is not linked'
    );
  }
  const tenantId = Number(linkRows[0].tenant_id);
  const [rows] = await pool.query(
    `SELECT id, tenant_id, unit_id, description, image_url,
            status, assigned_to, resolution, expense,
            created_at, updated_at
     FROM maintenance_requests
     WHERE tenant_id = ? AND deleted_at IS NULL
     ORDER BY id DESC
     LIMIT 20`,
    [tenantId]
  );
  return {
    tenantId,
    requests: rows.map((row) => ({
      id: Number(row.id),
      tenantId: Number(row.tenant_id),
      unitId: Number(row.unit_id),
      description: row.description,
      imageUrl: row.image_url,
      status: row.status,
      assignedTo: row.assigned_to === null
        ? null
        : Number(row.assigned_to),
      resolution: row.resolution,
      expense: Number(row.expense),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }))
  };
}

export function formatTelegramMaintenanceDetail({ requests }) {
  if (!requests || requests.length === 0) {
    return 'No maintenance requests are available for your tenant account.';
  }
  return [
    'Tenant maintenance requests:',
    ...requests.map((request) =>
      [
        `Request ${request.id} (${request.status})`,
        `Unit: ${request.unitId}`,
        `Description: ${request.description}`,
        `Expense: ${request.expense} cents`
      ].join(' | ')
    )
  ].join('\n');
}
