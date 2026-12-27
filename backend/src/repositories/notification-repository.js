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
      failureReason: row.failure_reason || null,
      attempts: Number(row.attempts || 0),
      createdAt: row.created_at
    };
  }
  return {
    async queue({
      ownerId,
      tenantId = null,
      type,
      channel = 'telegram',
      payload,
      dedupeKey = null
    }) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        typeof payload !== 'string' ||
        (dedupeKey !== null && typeof dedupeKey !== 'string')
      ) {
        throw new Error('Valid notification owner and payload are required');
      }
      const [result] = await pool.query(
        `INSERT INTO notifications
         (tenant_id, owner_id, type, channel, payload, dedupe_key, status)
         VALUES (?, ?, ?, ?, ?, ?, 'queued')
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
        [
          tenantId === null ? null : Number(tenantId),
          Number(ownerId),
          String(type),
          String(channel),
          payload,
          dedupeKey
        ]
      );
      const [rows] = await pool.query(
        `SELECT id, tenant_id, owner_id, type, channel, payload,
                status, sent_at, failure_reason, attempts, created_at
         FROM notifications
         WHERE id = ?`,
        [Number(result.insertId)]
      );
      return normalize(rows[0]);
    },

    async listByOwner(ownerId) {
      const [rows] = await pool.query(
        `SELECT id, tenant_id, owner_id, type, channel, payload,
               status, sent_at, failure_reason, attempts, created_at
         FROM notifications
         WHERE owner_id = ?
         ORDER BY id DESC
         LIMIT 50`,
        [Number(ownerId)]
      );
      return rows.map(normalize);
    },

    async claimQueued(limit = 100) {
      const [rows] = await pool.query(
        `SELECT id
         FROM notifications
         WHERE status = 'queued' AND channel = 'telegram'
         ORDER BY id ASC
         LIMIT ?`,
        [Math.max(1, Math.min(Number(limit) || 100, 500))]
      );
      const claimed = [];
      for (const row of rows) {
        const [result] = await pool.query(
          `UPDATE notifications
           SET status = 'sending',
               attempts = attempts + 1,
               last_attempt_at = CURRENT_TIMESTAMP,
               failure_reason = NULL
           WHERE id = ? AND status = 'queued'`,
          [Number(row.id)]
        );
        if (result.affectedRows !== 1) {
          continue;
        }
        const [details] = await pool.query(
          `SELECT n.id, n.tenant_id, n.owner_id, n.type, n.channel,
                  n.payload, n.status, n.sent_at, n.failure_reason,
                  n.attempts, n.created_at,
                  (
                    SELECT tl.telegram_user_id
                    FROM telegram_links tl
                    WHERE tl.tenant_id = n.tenant_id
                      AND tl.status = 'used'
                      AND tl.telegram_user_id IS NOT NULL
                    ORDER BY tl.id DESC
                    LIMIT 1
                  ) AS telegram_user_id
           FROM notifications n
           WHERE n.id = ?`,
          [Number(row.id)]
        );
        if (details[0]) {
          claimed.push({
            ...normalize(details[0]),
            telegramUserId: details[0].telegram_user_id == null
              ? null
              : Number(details[0].telegram_user_id)
          });
        }
      }
      return claimed;
    },

    async markFailed(notificationId, reason) {
      await pool.query(
        `UPDATE notifications
         SET status = 'failed', failure_reason = ?
         WHERE id = ? AND status = 'sending'`,
        [String(reason).slice(0, 500), Number(notificationId)]
      );
    },

    async markSent(notificationId) {
      await pool.query(
        `UPDATE notifications
         SET status = 'sent', sent_at = CURRENT_TIMESTAMP,
             failure_reason = NULL
         WHERE id = ? AND status = 'sending'`,
        [Number(notificationId)]
      );
      const [rows] = await pool.query(
        `SELECT id, tenant_id, owner_id, type, channel, payload,
                status, sent_at, failure_reason, attempts, created_at
         FROM notifications
         WHERE id = ?`,
        [Number(notificationId)]
      );
      return normalize(rows[0]);
    }
  };
}
