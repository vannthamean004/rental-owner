export class PaymentRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'PaymentRepositoryError';
    this.code = code;
  }
}

export function createPaymentRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalizePayment(row) {
    if (!row) {
      return null;
    }

    return {
      id: Number(row.id),
      invoiceId: Number(row.invoice_id),
      amount: Number(row.amount),
      currency: row.currency || null,
      method: row.method,
      status: row.status,
      provider: row.provider,
      providerReference: row.provider_reference,
      qrImage: row.qr_image || null,
      qrString: row.qr_string || null,
      deeplink: row.payment_deeplink || null,
      qrExpiresAt: row.qr_expires_at || null,
      qrSentAt: row.qr_sent_at || null,
      confirmedBy: row.confirmed_by === null
        ? null
        : Number(row.confirmed_by),
      confirmedAt: row.confirmed_at,
      receiptNumber: row.receipt_number || null,
      receiptDeliveredAt: row.telegram_delivered_at || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  async function findOwnedInvoice(ownerId, invoiceId) {
    const [rows] = await pool.query(
      `SELECT i.id, i.total_amount, i.currency, i.status
       FROM invoices i
       INNER JOIN leases l ON l.id = i.lease_id
       INNER JOIN tenants t ON t.id = l.tenant_id
       INNER JOIN units u ON u.id = l.unit_id
       INNER JOIN buildings b ON b.id = u.building_id
       INNER JOIN properties p ON p.id = b.property_id
       WHERE i.id = ? AND t.owner_id = ? AND p.owner_id = ?
         AND i.deleted_at IS NULL AND l.deleted_at IS NULL
         AND t.deleted_at IS NULL AND u.deleted_at IS NULL
         AND b.deleted_at IS NULL AND p.deleted_at IS NULL
       LIMIT 1`,
      [Number(invoiceId), Number(ownerId), Number(ownerId)]
    );
    return rows[0]
      ? {
          id: Number(rows[0].id),
          totalAmount: Number(rows[0].total_amount),
          currency: rows[0].currency || null,
          status: rows[0].status
        }
      : null;
  }

  async function findOwnedTenantInvoice(tenantId, invoiceId) {
    const [rows] = await pool.query(
      `SELECT i.id, i.total_amount, i.currency, i.status, l.tenant_id
       FROM invoices i
       INNER JOIN leases l ON l.id = i.lease_id
       WHERE i.id = ? AND l.tenant_id = ? AND i.deleted_at IS NULL
         AND l.deleted_at IS NULL
       LIMIT 1`,
      [Number(invoiceId), Number(tenantId)]
    );
    return rows[0]
      ? {
          id: Number(rows[0].id),
          tenantId: Number(rows[0].tenant_id),
          totalAmount: Number(rows[0].total_amount),
          currency: rows[0].currency || null,
          status: rows[0].status
        }
      : null;
  }

  async function findDuplicatePayment(invoiceId) {
    const [rows] = await pool.query(
      `SELECT id
       FROM payments
       WHERE invoice_id = ?
         AND (
           status IN ('processing', 'paid')
           OR (
             status = 'pending' AND qr_image IS NOT NULL
             AND (qr_expires_at IS NULL OR qr_expires_at > CURRENT_TIMESTAMP)
           )
           OR (
             status = 'pending' AND qr_image IS NULL
             AND created_at > DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 30 SECOND)
           )
         )
         AND deleted_at IS NULL
       LIMIT 1`,
      [Number(invoiceId)]
    );
    return Boolean(rows[0]);
  }

  async function calculate(
    ownerId,
    invoiceId,
    amount,
    tenantId = null
  ) {
    const invoice =
      tenantId === null
        ? await findOwnedInvoice(ownerId, invoiceId)
        : await findOwnedTenantInvoice(tenantId, invoiceId);

    if (!invoice) {
      throw new PaymentRepositoryError(
        'NOT_FOUND',
        'Invoice not found'
      );
    }
    if (invoice.status === 'paid') {
      throw new PaymentRepositoryError(
        'INVOICE_ALREADY_PAID',
        'Invoice is already paid'
      );
    }
    if (Number(amount) !== invoice.totalAmount) {
      throw new PaymentRepositoryError(
        'PAYMENT_AMOUNT_MISMATCH',
        'Payment amount must match invoice total'
      );
    }
    if (await findDuplicatePayment(invoiceId)) {
      throw new PaymentRepositoryError(
        'DUPLICATE_PAYMENT',
        'An active or paid payment already exists for this invoice'
      );
    }

    return invoice;
  }

  return {
    async hasPaidPaymentForInvoice(invoiceId, excludePaymentId = null) {
      const params = [Number(invoiceId)];
      let excludeSql = '';
      if (
        Number.isInteger(Number(excludePaymentId)) &&
        Number(excludePaymentId) > 0
      ) {
        excludeSql = ' AND id != ?';
        params.push(Number(excludePaymentId));
      }
      const [rows] = await pool.query(
        `SELECT id
         FROM payments
         WHERE invoice_id = ? AND status = 'paid'
           AND deleted_at IS NULL${excludeSql}
         LIMIT 1`,
        params
      );
      return Boolean(rows[0]);
    },

    async findByTenant(tenantId, paymentId) {
      if (
        !Number.isInteger(Number(tenantId)) ||
        !Number.isInteger(Number(paymentId))
      ) {
        return null;
      }
      const [rows] = await pool.query(
        `SELECT p.id, p.invoice_id, p.amount, p.currency, p.method, p.status,
                p.provider, p.provider_reference, p.qr_image, p.qr_string,
                p.payment_deeplink, p.qr_expires_at, p.qr_sent_at, p.confirmed_by,
                p.confirmed_at, p.created_at, p.updated_at
         FROM payments p
         INNER JOIN invoices i ON i.id = p.invoice_id
         INNER JOIN leases l ON l.id = i.lease_id
         WHERE p.id = ? AND l.tenant_id = ?
           AND p.deleted_at IS NULL AND i.deleted_at IS NULL
           AND l.deleted_at IS NULL
         LIMIT 1`,
        [Number(paymentId), Number(tenantId)]
      );
      return normalizePayment(rows[0]);
    },

    async findByProviderReference(provider, providerReference) {
      const [rows] = await pool.query(
        `SELECT p.id, p.invoice_id, p.amount, p.currency, p.method, p.status,
                p.provider, p.provider_reference, p.qr_image, p.qr_string,
                p.payment_deeplink, p.qr_expires_at, p.qr_sent_at, p.confirmed_by,
                p.confirmed_at, p.created_at, p.updated_at
         FROM payments p
         WHERE p.provider = ? AND p.provider_reference = ?
           AND p.deleted_at IS NULL
         LIMIT 1`,
        [String(provider), String(providerReference)]
      );
      return normalizePayment(rows[0]);
    },

    async updateStatus(paymentId, status, options = {}) {
      if (!['pending', 'processing', 'paid', 'failed', 'cancelled', 'refunded'].includes(status)) {
        throw new PaymentRepositoryError(
          'VALIDATION_ERROR',
          'Payment status is invalid'
        );
      }
      const confirmedBy =
        status === 'paid' &&
        Number.isInteger(Number(options.confirmedBy)) &&
        Number(options.confirmedBy) > 0
          ? Number(options.confirmedBy)
          : null;
      await pool.query(
        `UPDATE payments
         SET status = ?,
             confirmed_by = ?,
             confirmed_at = CASE WHEN ? = 'paid' THEN CURRENT_TIMESTAMP ELSE confirmed_at END
         WHERE id = ? AND deleted_at IS NULL`,
        [status, confirmedBy, status, Number(paymentId)]
      );
      if (
        status === 'paid' &&
        confirmedBy &&
        typeof options.evidence === 'string' &&
        options.evidence.trim().length > 0
      ) {
        await pool.query(
          `INSERT INTO payment_confirmation_audit
           (payment_id, confirmed_by, evidence)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE
             confirmed_by = VALUES(confirmed_by),
             evidence = VALUES(evidence),
             confirmed_at = CURRENT_TIMESTAMP`,
          [Number(paymentId), confirmedBy, options.evidence.trim()]
        );
      }
      const [rows] = await pool.query(
        `SELECT id, invoice_id, amount, currency, method, status, provider,
                provider_reference, qr_image, qr_string, payment_deeplink,
                qr_expires_at, qr_sent_at, confirmed_by, confirmed_at,
                created_at, updated_at
         FROM payments
         WHERE id = ? AND deleted_at IS NULL
         LIMIT 1`,
        [Number(paymentId)]
      );
      return normalizePayment(rows[0]);
    },

    async updateQrData(paymentId, qrData) {
      await pool.query(
        `UPDATE payments
         SET qr_image = ?, qr_string = ?, payment_deeplink = ?,
             qr_expires_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [
          qrData.qrImage,
          qrData.qrString,
          qrData.deeplink,
          qrData.expiresAt,
          Number(paymentId)
        ]
      );
      const [rows] = await pool.query(
        `SELECT id, invoice_id, amount, currency, method, status, provider,
                provider_reference, qr_image, qr_string, payment_deeplink,
                qr_expires_at, qr_sent_at, confirmed_by, confirmed_at,
                created_at, updated_at
         FROM payments
         WHERE id = ? AND deleted_at IS NULL
         LIMIT 1`,
        [Number(paymentId)]
      );
      return normalizePayment(rows[0]);
    },

    async markQrSent(paymentId) {
      await pool.query(
        `UPDATE payments
         SET qr_sent_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'pending' AND qr_image IS NOT NULL
           AND (qr_expires_at IS NULL OR qr_expires_at > CURRENT_TIMESTAMP)
           AND deleted_at IS NULL`,
        [Number(paymentId)]
      );
      const [rows] = await pool.query(
        `SELECT id, invoice_id, amount, currency, method, status, provider,
                provider_reference, qr_image, qr_string, payment_deeplink,
                qr_expires_at, qr_sent_at, confirmed_by, confirmed_at,
                created_at, updated_at
         FROM payments
         WHERE id = ? AND status = 'pending' AND qr_image IS NOT NULL
           AND (qr_expires_at IS NULL OR qr_expires_at > CURRENT_TIMESTAMP)
           AND deleted_at IS NULL
         LIMIT 1`,
        [Number(paymentId)]
      );
      return normalizePayment(rows[0]);
    },

    async listByOwner(ownerId) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        return [];
      }

      const [rows] = await pool.query(
        `SELECT p.id, p.invoice_id, p.amount, p.currency, p.method, p.status,
                p.provider, p.provider_reference, p.qr_image, p.qr_string,
                p.payment_deeplink, p.qr_expires_at, p.qr_sent_at, p.confirmed_by,
                p.confirmed_at, r.receipt_number,
                r.telegram_delivered_at, p.created_at, p.updated_at
         FROM payments p
         INNER JOIN invoices i ON i.id = p.invoice_id
         INNER JOIN leases l ON l.id = i.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         INNER JOIN units u ON u.id = l.unit_id
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties pr ON pr.id = b.property_id
         LEFT JOIN receipts r ON r.payment_id = p.id
         WHERE t.owner_id = ? AND pr.owner_id = ? AND p.deleted_at IS NULL
           AND i.deleted_at IS NULL AND l.deleted_at IS NULL
           AND t.deleted_at IS NULL AND u.deleted_at IS NULL
           AND b.deleted_at IS NULL AND pr.deleted_at IS NULL
         ORDER BY p.id DESC`,
        [Number(ownerId), Number(ownerId)]
      );

      return rows.map(normalizePayment);
    },

    async findByOwner(ownerId, paymentId) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        !Number.isInteger(Number(paymentId))
      ) {
        return null;
      }

      const [rows] = await pool.query(
        `SELECT p.id, p.invoice_id, p.amount, p.currency, p.method, p.status,
                p.provider, p.provider_reference, p.qr_image, p.qr_string,
                p.payment_deeplink, p.qr_expires_at, p.qr_sent_at, p.confirmed_by,
                p.confirmed_at, r.receipt_number,
                r.telegram_delivered_at, p.created_at, p.updated_at
         FROM payments p
         INNER JOIN invoices i ON i.id = p.invoice_id
         INNER JOIN leases l ON l.id = i.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         INNER JOIN units u ON u.id = l.unit_id
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties pr ON pr.id = b.property_id
         LEFT JOIN receipts r ON r.payment_id = p.id
         WHERE p.id = ? AND t.owner_id = ? AND pr.owner_id = ?
           AND p.deleted_at IS NULL AND i.deleted_at IS NULL
           AND l.deleted_at IS NULL AND t.deleted_at IS NULL
           AND u.deleted_at IS NULL AND b.deleted_at IS NULL
           AND pr.deleted_at IS NULL
         LIMIT 1`,
        [Number(paymentId), Number(ownerId), Number(ownerId)]
      );

      return normalizePayment(rows[0]);
    },

    async create(ownerId, input, tenantId = null) {
      const invoice = await calculate(
        ownerId,
        input.invoiceId,
        input.amount,
        tenantId
      );

      const method =
        typeof input.method === 'string' &&
        input.method.trim().length > 0
          ? input.method.trim()
          : 'aba-payway';
      const provider =
        typeof input.provider === 'string' &&
        input.provider.trim().length > 0
          ? input.provider.trim()
          : 'aba-payway';

      try {
        const [result] = await pool.query(
          `INSERT INTO payments
           (invoice_id, amount, currency, method, status, provider,
            provider_reference, confirmed_by, confirmed_at)
           VALUES (?, ?, ?, ?, 'pending', ?, ?, NULL, NULL)`,
          [
            Number(input.invoiceId),
            Number(input.amount),
            invoice.currency,
            method,
            provider,
            input.providerReference ?? null
          ]
        );

        const [rows] = await pool.query(
          `SELECT id, invoice_id, amount, currency, method, status, provider,
                  provider_reference, qr_image, qr_string, payment_deeplink,
                  qr_expires_at, qr_sent_at, confirmed_by, confirmed_at,
                  created_at, updated_at
           FROM payments
           WHERE id = ?`,
          [Number(result.insertId)]
        );

        return normalizePayment(rows[0]);
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          throw new PaymentRepositoryError(
            'DUPLICATE_PAYMENT',
            'A duplicate payment or provider reference already exists',
            error
          );
        }
        throw error;
      }
    }
  };
}
