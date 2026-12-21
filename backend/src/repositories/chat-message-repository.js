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
        `SELECT t.id AS tenant_id, t.full_name, t.phone,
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
         WHERE t.owner_id = ? AND t.deleted_at IS NULL
         GROUP BY t.id, t.full_name, t.phone
         ORDER BY last_message_at DESC, t.id DESC`,
        [Number(ownerId)]
      );
      return rows.map((row) => ({
        tenantId: Number(row.tenant_id),
        tenantName: row.full_name,
        phone: row.phone,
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
      if (!['mini_app', 'telegram'].includes(channel)) {
        throw new ChatMessageRepositoryError(
          'INVALID_CHAT_CHANNEL',
          'Chat message channel is invalid'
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
