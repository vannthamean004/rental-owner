export class ReceiptRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'ReceiptRepositoryError';
    this.code = code;
  }
}

export function createReceiptRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalizeReceipt(row) {
    if (!row) return null;
    return {
      id: Number(row.id),
      paymentId: Number(row.payment_id),
      receiptNumber: row.receipt_number,
      rentAmount: Number(row.rent_amount),
      waterAmount: Number(row.water_amount),
      electricityAmount: Number(row.electricity_amount),
      otherAmount: Number(row.other_amount),
      totalAmount: Number(row.total_amount),
      telegramDeliveredAt: row.telegram_delivered_at,
      createdAt: row.created_at
    };
  }

  return {
    async findByPayment(paymentId) {
      const [rows] = await pool.query(
        `SELECT id, payment_id, receipt_number, rent_amount,
                water_amount, electricity_amount, other_amount,
                total_amount, telegram_delivered_at, created_at
         FROM receipts
         WHERE payment_id = ?
         LIMIT 1`,
        [Number(paymentId)]
      );
      return normalizeReceipt(rows[0]);
    },

    async createForPaidPayment(paymentId, receiptNumber) {
      const existing = await this.findByPayment(paymentId);
      if (existing) return existing;

      const [paymentRows] = await pool.query(
        `SELECT p.id, p.invoice_id, p.amount, p.status,
                i.rent_amount, i.water_amount, i.electricity_amount,
                i.other_amount, i.total_amount
         FROM payments p
         INNER JOIN invoices i ON i.id = p.invoice_id
         WHERE p.id = ? AND p.status = 'paid' AND p.deleted_at IS NULL
           AND i.deleted_at IS NULL
         LIMIT 1`,
        [Number(paymentId)]
      );
      const row = paymentRows[0];
      if (!row) {
        throw new ReceiptRepositoryError(
          'NOT_FOUND',
          'Paid payment not found'
        );
      }
      if (Number(row.amount) !== Number(row.total_amount)) {
        throw new ReceiptRepositoryError(
          'PAYMENT_AMOUNT_MISMATCH',
          'Receipt total must match paid payment amount'
        );
      }

      try {
        const [result] = await pool.query(
          `INSERT INTO receipts
           (payment_id, receipt_number, rent_amount, water_amount,
            electricity_amount, other_amount, total_amount)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            Number(paymentId),
            receiptNumber,
            Number(row.rent_amount),
            Number(row.water_amount),
            Number(row.electricity_amount),
            Number(row.other_amount),
            Number(row.total_amount)
          ]
        );
        const [rows] = await pool.query(
          `SELECT id, payment_id, receipt_number, rent_amount,
                  water_amount, electricity_amount, other_amount,
                  total_amount, telegram_delivered_at, created_at
           FROM receipts
           WHERE id = ?`,
          [Number(result.insertId)]
        );
        return normalizeReceipt(rows[0]);
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          return this.findByPayment(paymentId);
        }
        throw error;
      }
    },

    async markTelegramDelivered(paymentId) {
      await pool.query(
        `UPDATE receipts
         SET telegram_delivered_at = CURRENT_TIMESTAMP
         WHERE payment_id = ?`,
        [Number(paymentId)]
      );
      return this.findByPayment(paymentId);
    }
  };
}
