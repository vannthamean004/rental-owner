export class PaymentWebhookRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'PaymentWebhookRepositoryError';
    this.code = code;
  }
}

export function createPaymentWebhookRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalizeEvent(row) {
    if (!row) return null;
    return {
      id: Number(row.id),
      provider: row.provider,
      eventKey: row.event_key,
      payloadHash: row.payload_hash,
      status: row.status,
      receivedAt: row.received_at,
      processedAt: row.processed_at
    };
  }

  return {
    async find(provider, eventKey) {
      const [rows] = await pool.query(
        `SELECT id, provider, event_key, payload_hash, status,
                received_at, processed_at
         FROM payment_webhook_events
         WHERE provider = ? AND event_key = ?
         LIMIT 1`,
        [String(provider), String(eventKey)]
      );
      return normalizeEvent(rows[0]);
    },

    async register({ provider, eventKey, payloadHash }) {
      if (
        typeof provider !== 'string' ||
        provider.trim().length === 0 ||
        typeof eventKey !== 'string' ||
        eventKey.trim().length === 0 ||
        typeof payloadHash !== 'string' ||
        payloadHash.trim().length === 0
      ) {
        throw new PaymentWebhookRepositoryError(
          'VALIDATION_ERROR',
          'Provider, event key and payload hash are required'
        );
      }

      try {
        const [result] = await pool.query(
          `INSERT INTO payment_webhook_events
           (provider, event_key, payload_hash, status)
           VALUES (?, ?, ?, 'received')`,
          [provider, eventKey, payloadHash]
        );
        const [rows] = await pool.query(
          `SELECT id, provider, event_key, payload_hash, status,
                  received_at, processed_at
           FROM payment_webhook_events
           WHERE id = ?`,
          [Number(result.insertId)]
        );
        return { duplicate: false, event: normalizeEvent(rows[0]) };
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          const existing = await this.find(provider, eventKey);
          return { duplicate: true, event: existing };
        }
        throw error;
      }
    },

    async markProcessing(provider, eventKey) {
      await pool.query(
        `UPDATE payment_webhook_events
         SET status = 'processing'
         WHERE provider = ? AND event_key = ?`,
        [String(provider), String(eventKey)]
      );
      return this.find(provider, eventKey);
    },

    async markProcessed(provider, eventKey) {
      await pool.query(
        `UPDATE payment_webhook_events
         SET status = 'processed', processed_at = CURRENT_TIMESTAMP
         WHERE provider = ? AND event_key = ?`,
        [String(provider), String(eventKey)]
      );
      return this.find(provider, eventKey);
    },

    async markFailed(provider, eventKey) {
      await pool.query(
        `UPDATE payment_webhook_events
         SET status = 'failed'
         WHERE provider = ? AND event_key = ?`,
        [String(provider), String(eventKey)]
      );
      return this.find(provider, eventKey);
    }
  };
}
