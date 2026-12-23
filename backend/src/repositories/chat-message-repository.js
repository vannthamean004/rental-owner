const MAX_MESSAGE_LENGTH = 4000;
const MESSAGE_HISTORY_LIMIT = 100;

export class ChatMessageRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'ChatMessageRepositoryError';
    this.code = code;
  }
}

function normalizeMessage(row) {
  return {
    id: Number(row.id),
    tenantId: Number(row.tenant_id),
    senderRole: row.sender_role,
    channel: row.channel,
    body: row.body,
    ownerReadAt: row.owner_read_at,
    tenantReadAt: row.tenant_read_at,
    telegramDeliveryStatus: row.telegram_delivery_status,
    createdAt: row.created_at
  };
}

function nullableNumber(value) {
  return value === null || value === undefined ? null : Number(value);
}

function validateMessage(body) {
  if (
    typeof body !== 'string' ||
    body.trim().length === 0 ||
    body.trim().length > MAX_MESSAGE_LENGTH
  ) {
    throw new ChatMessageRepositoryError(
      'INVALID_CHAT_MESSAGE',
      `Chat message must contain 1 to ${MAX_MESSAGE_LENGTH} characters`
    );
  }
  return body.trim();
}

export function createChatMessageRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  async function findTenantForTelegramUser(telegramUserId) {
    const [rows] = await pool.query(
      `SELECT t.id AS tenant_id, t.owner_id
       FROM telegram_links tl
       INNER JOIN tenants t ON t.id = tl.tenant_id
       WHERE tl.telegram_user_id = ? AND tl.status = 'used'
         AND t.deleted_at IS NULL
       LIMIT 1`,
      [Number(telegramUserId)]
    );
    return rows[0] || null;
  }

  async function insertMessage({
    tenantId,
    senderRole,
    channel,
    body
  }) {
    const normalizedBody = validateMessage(body);
    const [result] = await pool.query(
      `INSERT INTO chat_messages
       (tenant_id, sender_role, channel, body, owner_read_at,
        tenant_read_at, telegram_delivery_status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(tenantId),
        senderRole,
        channel,
        normalizedBody,
        senderRole === 'owner' ? new Date() : null,
        senderRole === 'tenant' ? new Date() : null,
        senderRole === 'owner' ? 'queued' : 'not_applicable'
      ]
    );
    const [rows] = await pool.query(
      `SELECT id, tenant_id, sender_role, channel, body,
              owner_read_at, tenant_read_at,
              telegram_delivery_status, created_at
       FROM chat_messages
       WHERE id = ?`,
      [Number(result.insertId)]
    );
    return normalizeMessage(rows[0]);
  }

  async function listMessages(tenantId, readerRole) {
    if (readerRole === 'owner') {
      await pool.query(
        `UPDATE chat_messages
         SET owner_read_at = CURRENT_TIMESTAMP
         WHERE tenant_id = ? AND sender_role = 'tenant'
           AND owner_read_at IS NULL`,
        [Number(tenantId)]
      );
    } else {
      await pool.query(
        `UPDATE chat_messages
         SET tenant_read_at = CURRENT_TIMESTAMP
         WHERE tenant_id = ? AND sender_role = 'owner'
           AND tenant_read_at IS NULL`,
        [Number(tenantId)]
      );
    }

    const [rows] = await pool.query(
      `SELECT id, tenant_id, sender_role, channel, body,
              owner_read_at, tenant_read_at,
              telegram_delivery_status, created_at
       FROM (
         SELECT id, tenant_id, sender_role, channel, body,
                owner_read_at, tenant_read_at,
                telegram_delivery_status, created_at
         FROM chat_messages
         WHERE tenant_id = ?
         ORDER BY id DESC
         LIMIT ${MESSAGE_HISTORY_LIMIT}
       ) recent_messages
       ORDER BY id ASC`,
      [Number(tenantId)]
    );
    return rows.map(normalizeMessage);
  }

  return {
    async listConversationsByOwner(ownerId) {
      const [rows] = await pool.query(
        `SELECT DISTINCT t.id AS tenant_id, t.full_name, t.phone,
                p.name AS property_name, b.name AS building_name,
                u.unit_number, l.status AS lease_status,
                l.start_date AS lease_start_date,
                l.end_date AS lease_end_date,
                l.monthly_rent, l.deposit_amount,
                (SELECT COUNT(*)
                 FROM invoices i
                 WHERE i.lease_id = l.id AND i.status = 'pending'
                   AND i.deleted_at IS NULL) AS pending_invoice_count,
                (SELECT COUNT(*)
                 FROM invoices i
                 WHERE i.lease_id = l.id AND i.status = 'overdue'
                   AND i.deleted_at IS NULL) AS overdue_invoice_count,
                (SELECT cm.body
                 FROM chat_messages cm
                 WHERE cm.tenant_id = t.id
                 ORDER BY cm.id DESC
                 LIMIT 1) AS last_message,
                (SELECT cm.sender_role
                 FROM chat_messages cm
                 WHERE cm.tenant_id = t.id
                 ORDER BY cm.id DESC
                 LIMIT 1) AS last_sender_role,
                (SELECT cm.created_at
                 FROM chat_messages cm
                 WHERE cm.tenant_id = t.id
                 ORDER BY cm.id DESC
                 LIMIT 1) AS last_message_at,
                (SELECT COUNT(*)
                 FROM chat_messages cm
                 WHERE cm.tenant_id = t.id
                   AND cm.sender_role = 'tenant'
                   AND cm.owner_read_at IS NULL) AS unread_count
         FROM tenants t
         INNER JOIN telegram_links tl
           ON tl.tenant_id = t.id AND tl.status = 'used'
         LEFT JOIN leases l
           ON l.id = (
             SELECT candidate.id
             FROM leases candidate
             WHERE candidate.tenant_id = t.id
               AND candidate.deleted_at IS NULL
               AND candidate.status IN ('draft', 'active')
             ORDER BY (candidate.status = 'active') DESC,
                      candidate.start_date DESC, candidate.id DESC
             LIMIT 1
           )
         LEFT JOIN units u
           ON u.id = l.unit_id AND u.deleted_at IS NULL
         LEFT JOIN buildings b
           ON b.id = u.building_id AND b.deleted_at IS NULL
         LEFT JOIN properties p
           ON p.id = b.property_id AND p.deleted_at IS NULL
         WHERE t.owner_id = ? AND t.deleted_at IS NULL
         ORDER BY last_message_at DESC, t.id DESC`,
        [Number(ownerId)]
      );
      return rows.map((row) => ({
        tenantId: Number(row.tenant_id),
        tenantName: row.full_name,
        phone: row.phone,
        propertyName: row.property_name,
        buildingName: row.building_name,
        unitNumber: row.unit_number,
        leaseStatus: row.lease_status,
        leaseStartDate: row.lease_start_date,
        leaseEndDate: row.lease_end_date,
        monthlyRent: nullableNumber(row.monthly_rent),
        depositAmount: nullableNumber(row.deposit_amount),
        pendingInvoiceCount: Number(row.pending_invoice_count || 0),
        overdueInvoiceCount: Number(row.overdue_invoice_count || 0),
        lastMessage: row.last_message,
        lastSenderRole: row.last_sender_role,
        lastMessageAt: row.last_message_at,
        unreadCount: Number(row.unread_count)
      }));
    },

    async listMessagesByOwner(ownerId, tenantId) {
      const [tenantRows] = await pool.query(
        `SELECT t.id
         FROM tenants t
         INNER JOIN telegram_links tl
           ON tl.tenant_id = t.id AND tl.status = 'used'
         WHERE t.id = ? AND t.owner_id = ? AND t.deleted_at IS NULL
         LIMIT 1`,
        [Number(tenantId), Number(ownerId)]
      );
      if (!tenantRows[0]) return null;
      return listMessages(tenantId, 'owner');
    },

    async createOwnerMessage(ownerId, tenantId, body) {
      const [rows] = await pool.query(
        `SELECT t.id AS tenant_id, tl.telegram_user_id
         FROM tenants t
         INNER JOIN telegram_links tl
           ON tl.tenant_id = t.id AND tl.status = 'used'
         WHERE t.id = ? AND t.owner_id = ? AND t.deleted_at IS NULL
         LIMIT 1`,
        [Number(tenantId), Number(ownerId)]
      );
      if (!rows[0]) return null;
      const message = await insertMessage({
        tenantId: rows[0].tenant_id,
        senderRole: 'owner',
        channel: 'dashboard',
        body
      });
      return {
        message,
        telegramUserId: Number(rows[0].telegram_user_id)
      };
    },

    async createTenantMessage(telegramUserId, body, channel) {
      if (channel !== 'mini_app') {
        throw new ChatMessageRepositoryError(
          'INVALID_CHAT_CHANNEL',
          'General chat is available only in the tenant Mini App'
        );
      }
      const tenant = await findTenantForTelegramUser(telegramUserId);
      if (!tenant) return null;
      const message = await insertMessage({
        tenantId: tenant.tenant_id,
        senderRole: 'tenant',
        channel,
        body
      });
      return {
        message,
        tenantId: Number(tenant.tenant_id),
        ownerId: Number(tenant.owner_id)
      };
    },

    async listMessagesForTelegramUser(telegramUserId) {
      const tenant = await findTenantForTelegramUser(telegramUserId);
      if (!tenant) return null;
      const messages = await listMessages(tenant.tenant_id, 'tenant');
      return {
        tenantId: Number(tenant.tenant_id),
        messages
      };
    },

    async markTelegramDelivery(messageId, status) {
      if (!['sent', 'failed'].includes(status)) {
        throw new ChatMessageRepositoryError(
          'INVALID_TELEGRAM_DELIVERY_STATUS',
          'Telegram delivery status is invalid'
        );
      }
      await pool.query(
        `UPDATE chat_messages
         SET telegram_delivery_status = ?
         WHERE id = ? AND sender_role = 'owner'`,
        [status, Number(messageId)]
      );
    }
  };
}
