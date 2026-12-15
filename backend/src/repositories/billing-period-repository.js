export class BillingPeriodRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'BillingPeriodRepositoryError';
    this.code = code;
  }
}

export function createBillingPeriodRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalizeBillingPeriod(row) {
    if (!row) {
      return null;
    }

    return {
      id: Number(row.id),
      leaseId: Number(row.lease_id),
      periodStart: row.period_start,
      periodEnd: row.period_end,
      dueDate: row.due_date,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  async function findOwnedLease(ownerId, leaseId) {
    const [rows] = await pool.query(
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
    return Boolean(rows[0]);
  }

  async function findPeriodsForLease(leaseId, excludedPeriodId = null) {
    let sql =
      `SELECT id, lease_id, period_start, period_end, due_date, status
       FROM billing_periods
       WHERE lease_id = ? AND deleted_at IS NULL`;
    const values = [Number(leaseId)];

    if (excludedPeriodId !== null) {
      sql += ' AND id <> ?';
      values.push(Number(excludedPeriodId));
    }

    const [rows] = await pool.query(sql, values);
    return rows.map((row) => ({
      id: row.id,
      leaseId: row.lease_id,
      periodStart: row.period_start,
      periodEnd: row.period_end,
      dueDate: row.due_date,
      status: row.status
    }));
  }

  function validateStatus(status) {
    if (
      status !== undefined &&
      !['draft', 'open', 'closed', 'cancelled'].includes(status)
    ) {
      throw new BillingPeriodRepositoryError(
        'VALIDATION_ERROR',
        'Billing period status is invalid'
      );
    }
  }

  return {
    async listByOwner(ownerId) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        return [];
      }

      const [rows] = await pool.query(
        `SELECT bp.id, bp.lease_id, bp.period_start, bp.period_end,
                bp.due_date, bp.status, bp.created_at, bp.updated_at
         FROM billing_periods bp
         INNER JOIN leases l ON l.id = bp.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         INNER JOIN units u ON u.id = l.unit_id
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties p ON p.id = b.property_id
         WHERE t.owner_id = ? AND p.owner_id = ? AND bp.deleted_at IS NULL
           AND l.deleted_at IS NULL AND t.deleted_at IS NULL
           AND u.deleted_at IS NULL AND b.deleted_at IS NULL
           AND p.deleted_at IS NULL
         ORDER BY bp.period_start DESC`,
        [Number(ownerId), Number(ownerId)]
      );

      return rows.map(normalizeBillingPeriod);
    },

    async findByOwner(ownerId, billingPeriodId) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        !Number.isInteger(Number(billingPeriodId))
      ) {
        return null;
      }

      const [rows] = await pool.query(
        `SELECT bp.id, bp.lease_id, bp.period_start, bp.period_end,
                bp.due_date, bp.status, bp.created_at, bp.updated_at
         FROM billing_periods bp
         INNER JOIN leases l ON l.id = bp.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         INNER JOIN units u ON u.id = l.unit_id
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties p ON p.id = b.property_id
         WHERE bp.id = ? AND t.owner_id = ? AND p.owner_id = ?
           AND bp.deleted_at IS NULL AND l.deleted_at IS NULL
           AND t.deleted_at IS NULL AND u.deleted_at IS NULL
           AND b.deleted_at IS NULL AND p.deleted_at IS NULL
         LIMIT 1`,
        [Number(billingPeriodId), Number(ownerId), Number(ownerId)]
      );

      return normalizeBillingPeriod(rows[0]);
    },

    async create(ownerId, input) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        throw new BillingPeriodRepositoryError(
          'FORBIDDEN',
          'Valid owner ID is required'
        );
      }

      const leaseId = Number(input.leaseId);
      if (!Number.isInteger(leaseId) || leaseId <= 0) {
        throw new BillingPeriodRepositoryError(
          'VALIDATION_ERROR',
          'A valid lease ID is required'
        );
      }
      if (!(await findOwnedLease(ownerId, leaseId))) {
        throw new BillingPeriodRepositoryError(
          'FORBIDDEN',
          'Lease is not owned by this owner'
        );
      }

      const billingService =
        await import('../services/billing-period.js');
      billingService.validateBillingPeriodDates({
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        dueDate: input.dueDate
      });

      const periods =
        await findPeriodsForLease(leaseId);
      billingService.validateBillingPeriodOverlap({
        periods,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd
      });
      validateStatus(input.status);

      const [result] = await pool.query(
        `INSERT INTO billing_periods
         (lease_id, period_start, period_end, due_date, status)
         VALUES (?, ?, ?, ?, ?)`,
        [
          leaseId,
          input.periodStart,
          input.periodEnd,
          input.dueDate,
          input.status ?? 'draft'
        ]
      );

      return this.findByOwner(ownerId, result.insertId);
    },

    async update(ownerId, billingPeriodId, input) {
      const existing =
        await this.findByOwner(ownerId, billingPeriodId);
      if (!existing) {
        return null;
      }

      const updated = {
        periodStart: input.periodStart ?? existing.periodStart,
        periodEnd: input.periodEnd ?? existing.periodEnd,
        dueDate: input.dueDate ?? existing.dueDate,
        status: input.status ?? existing.status
      };

      const billingService =
        await import('../services/billing-period.js');
      billingService.validateBillingPeriodDates(updated);
      const periods =
        await findPeriodsForLease(existing.leaseId, existing.id);
      billingService.validateBillingPeriodOverlap({
        periods,
        periodStart: updated.periodStart,
        periodEnd: updated.periodEnd,
        excludedPeriodId: existing.id
      });
      validateStatus(updated.status);

      await pool.query(
        `UPDATE billing_periods
         SET period_start = ?, period_end = ?, due_date = ?, status = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [
          updated.periodStart,
          updated.periodEnd,
          updated.dueDate,
          updated.status,
          Number(billingPeriodId)
        ]
      );

      return this.findByOwner(ownerId, billingPeriodId);
    }
  };
}
