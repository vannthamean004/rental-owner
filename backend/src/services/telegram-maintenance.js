import {
  escapeTelegramHtml,
  formatTelegramCurrency,
  formatTelegramDate,
  formatTelegramStatus
} from './telegram-format.js';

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
    return 'មិនមានសំណើជួសជុលសម្រាប់គណនីអ្នកទេ។';
  }
  return [
    '🛠️ <b>សំណើជួសជុលរបស់អ្នក</b>',
    '━━━━━━━━━━━━━━━━',
    ...requests.slice(0, 5).map((request) =>
      [
        `🔧 <b>សំណើ #${request.id}</b> · ${formatTelegramStatus(request.status)}`,
        `🚪 បន្ទប់៖ ${request.unitId}`,
        `📝 ព័ត៌មាន៖ ${escapeTelegramHtml(String(request.description || '').slice(0, 250))}`,
        `💵 ចំណាយ៖ ${formatTelegramCurrency(request.expense, 'USD')}`,
        `📅 ថ្ងៃស្នើ៖ ${formatTelegramDate(request.createdAt)}`
      ].join('\n')
    ),
    ...(requests.length > 5
      ? [`បង្ហាញតែសំណើជួសជុលថ្មីៗចំនួន 5 ប៉ុណ្ណោះ។`]
      : [])
  ].join('\n\n');
}
