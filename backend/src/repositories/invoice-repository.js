export class InvoiceRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'InvoiceRepositoryError';
    this.code = code;
  }
}

export function createInvoiceRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalizeInvoice(row) {
    if (!row) {
      return null;
    }

    return {
      async markPaid(invoiceId) {
        await pool.query(
          `UPDATE invoices
           SET status = 'paid'
           WHERE id = ? AND status IN ('pending', 'overdue')
             AND deleted_at IS NULL`,
          [Number(invoiceId)]
        );
        const [rows] = await pool.query(
          `SELECT i.id, i.lease_id, i.billing_period_id,
                  i.invoice_number, i.rent_amount, i.water_amount,
                  i.electricity_amount, i.other_amount, i.total_amount,
                  i.status, i.due_date, i.created_at, i.updated_at
           FROM invoices i
           WHERE i.id = ? AND i.deleted_at IS NULL
           LIMIT 1`,
          [Number(invoiceId)]
        );
        return normalizeInvoice(rows[0]);
      },

      id: Number(row.id),
      leaseId: Number(row.lease_id),
      billingPeriodId: Number(row.billing_period_id),
      invoiceNumber: row.invoice_number,
      rentAmount: Number(row.rent_amount),
      waterAmount: Number(row.water_amount),
      electricityAmount: Number(row.electricity_amount),
      otherAmount: Number(row.other_amount),
      totalAmount: Number(row.total_amount),
      status: row.status,
      dueDate: row.due_date,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  async function findOwnedLeaseAndBillingPeriod(
    ownerId,
    leaseId,
    billingPeriodId
  ) {
    const [leaseRows] = await pool.query(
      `SELECT l.id
       FROM leases l
       INNER JOIN tenants t ON t.id = l.tenant_id
       INNER JOIN units u ON u.id = l.unit_id
       INNER JOIN buildings b ON b.id = u.building_id
       INNER JOIN properties p ON p.id = b.property_id
       WHERE l.id = ? AND t.owner_id = ? AND p.owner_id = ?
         AND l.deleted_at IS NULL AND t.deleted_at IS NULL
         AND u.deleted_at IS NULL AND b.deleted_at IS NULL
         AND p.deleted_at IS NULL
       LIMIT 1`,
      [Number(leaseId), Number(ownerId), Number(ownerId)]
    );
    if (!leaseRows[0]) {
      throw new InvoiceRepositoryError(
        'FORBIDDEN',
        'Lease is not owned by this owner'
      );
    }

    const [periodRows] = await pool.query(
      `SELECT bp.id, bp.lease_id
       FROM billing_periods bp
       WHERE bp.id = ? AND bp.lease_id = ? AND bp.deleted_at IS NULL
       LIMIT 1`,
      [Number(billingPeriodId), Number(leaseId)]
    );
    if (!periodRows[0]) {
      throw new InvoiceRepositoryError(
        'NOT_FOUND',
        'Billing period not found for this lease'
      );
    }
  }

  async function calculate(ownerId, input) {
    const calculationModule =
      await import('../services/invoice-calculation.js');

    const invoiceNumber =
      calculationModule.validateInvoiceNumber(input.invoiceNumber);
    calculationModule.validateInvoiceDueDate(input.dueDate);
    calculationModule.validateInvoiceStatus(input.status);

    const amounts =
      calculationModule.calculateInvoiceTotal({
        rentAmount: input.rentAmount,
        waterAmount: input.waterAmount,
        electricityAmount: input.electricityAmount,
        otherAmount: input.otherAmount
      });

    return {
      invoiceNumber,
      dueDate: input.dueDate,
      status: input.status ?? 'pending',
      ...amounts
    };
  }

  return {
    async listByOwner(ownerId) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        return [];
      }

      const [rows] = await pool.query(
        `SELECT i.id, i.lease_id, i.billing_period_id,
                i.invoice_number, i.rent_amount, i.water_amount,
                i.electricity_amount, i.other_amount, i.total_amount,
                i.status, i.due_date, i.created_at, i.updated_at
         FROM invoices i
         INNER JOIN leases l ON l.id = i.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         INNER JOIN units u ON u.id = l.unit_id
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties p ON p.id = b.property_id
         WHERE t.owner_id = ? AND p.owner_id = ? AND i.deleted_at IS NULL
           AND l.deleted_at IS NULL AND t.deleted_at IS NULL
           AND u.deleted_at IS NULL AND b.deleted_at IS NULL
           AND p.deleted_at IS NULL
         ORDER BY i.due_date DESC, i.id DESC`,
        [Number(ownerId), Number(ownerId)]
      );

      return rows.map(normalizeInvoice);
    },

    async findByOwner(ownerId, invoiceId) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        !Number.isInteger(Number(invoiceId))
      ) {
        return null;
      }

      const [rows] = await pool.query(
        `SELECT i.id, i.lease_id, i.billing_period_id,
                i.invoice_number, i.rent_amount, i.water_amount,
                i.electricity_amount, i.other_amount, i.total_amount,
                i.status, i.due_date, i.created_at, i.updated_at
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

      return normalizeInvoice(rows[0]);
    },

    async create(ownerId, input) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        throw new InvoiceRepositoryError(
          'FORBIDDEN',
          'Valid owner ID is required'
        );
      }

      const leaseId = Number(input.leaseId);
      const billingPeriodId = Number(input.billingPeriodId);
      if (!Number.isInteger(leaseId) || leaseId <= 0) {
        throw new InvoiceRepositoryError(
          'VALIDATION_ERROR',
          'A valid lease ID is required'
        );
      }
      if (!Number.isInteger(billingPeriodId) || billingPeriodId <= 0) {
        throw new InvoiceRepositoryError(
          'VALIDATION_ERROR',
          'A valid billing period ID is required'
        );
      }

      await findOwnedLeaseAndBillingPeriod(
        ownerId,
        leaseId,
        billingPeriodId
      );
      const calculated = await calculate(ownerId, input);

      try {
        const [result] = await pool.query(
          `INSERT INTO invoices
           (lease_id, billing_period_id, invoice_number,
            rent_amount, water_amount, electricity_amount,
            other_amount, total_amount, status, due_date)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            leaseId,
            billingPeriodId,
            calculated.invoiceNumber,
            calculated.rentAmount,
            calculated.waterAmount,
            calculated.electricityAmount,
            calculated.otherAmount,
            calculated.totalAmount,
            calculated.status,
            calculated.dueDate
          ]
        );

        return this.findByOwner(ownerId, result.insertId);
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          throw new InvoiceRepositoryError(
            'INVOICE_EXISTS',
            'Invoice number or billing period invoice already exists',
            error
          );
        }
        throw error;
      }
    }
  };
}
