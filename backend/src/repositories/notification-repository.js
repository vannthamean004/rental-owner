export function createNotificationRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }
  function normalize(row) {
    if (!row) return null;
    return {
      id: Number(row.id),
      tenantId: row.tenant_id === null
        ? null
        : Number(row.tenant_id),
      ownerId: Number(row.owner_id),
      type: row.type,
      channel: row.channel,
      payload: row.payload,
      status: row.status,
      sentAt: row.sent_at,
      createdAt: row.created_at
    };
  }
  return {
    async queue({ ownerId, tenantId = null, type, channel = 'telegram', payload }) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        typeof payload !== 'string'
      ) {
        throw new Error('Valid notification owner and payload are required');
      }
      const [result] = await pool.query(
        `INSERT INTO notifications
         (tenant_id, owner_id, type, channel, payload, status)
         VALUES (?, ?, ?, ?, ?, 'queued')`,
        [
          tenantId === null ? null : Number(tenantId),
          Number(ownerId),
          String(type),
          String(channel),
          payload
        ]
      );
      const [rows] = await pool.query(
        `SELECT id, tenant_id, owner_id, type, channel, payload,
                status, sent_at, created_at
         FROM notifications
         WHERE id = ?`,
        [Number(result.insertId)]
      );
      return normalize(rows[0]);
    },

    async listByOwner(ownerId) {
      const [rows] = await pool.query(
        `SELECT id, tenant_id, owner_id, type, channel, payload,
                status, sent_at, created_at
         FROM notifications
         WHERE owner_id = ?
         ORDER BY id DESC
         LIMIT 50`,
        [Number(ownerId)]
      );
      return rows.map(normalize);
    },

    async markSent(notificationId) {
      await pool.query(
        `UPDATE notifications
         SET status = 'sent', sent_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [Number(notificationId)]
      );
      const [rows] = await pool.query(
        `SELECT id, tenant_id, owner_id, type, channel, payload,
                status, sent_at, created_at
         FROM notifications
         WHERE id = ?`,
        [Number(notificationId)]
      );
      return normalize(rows[0]);
    }
  };
}
