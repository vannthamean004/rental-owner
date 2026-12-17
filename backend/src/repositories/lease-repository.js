export class LeaseRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'LeaseRepositoryError';
    this.code = code;
  }
}

export function createLeaseRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalizeLease(row) {
    if (!row) {
      return null;
    }

    return {
      id: Number(row.id),
      tenantId: Number(row.tenant_id),
      unitId: Number(row.unit_id),
      startDate: row.start_date,
      endDate: row.end_date,
      monthlyRent: Number(row.monthly_rent),
      depositAmount: Number(row.deposit_amount),
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  function validateLeaseInput(input) {
    const startDate = input.startDate;
    const endDate = input.endDate === '' ? null : input.endDate;
    const isValidDate = (value) => {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
      }
      const date = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
    };

    if (
      !isValidDate(startDate) ||
      (endDate != null && !isValidDate(endDate))
    ) {
      throw new LeaseRepositoryError(
        'VALIDATION_ERROR',
        'A valid start date and optional end date are required'
      );
    }

    if (endDate != null && endDate <= startDate) {
      throw new LeaseRepositoryError(
        'VALIDATION_ERROR',
        'End date must be after start date'
      );
    }

    for (const [field, value] of [
      ['monthlyRent', input.monthlyRent],
      ['depositAmount', input.depositAmount]
    ]) {
      if (
        value !== undefined &&
        value !== null &&
        (!Number.isInteger(Number(value)) || Number(value) < 0)
      ) {
        throw new LeaseRepositoryError(
          'VALIDATION_ERROR',
          `${field} must be a non-negative integer in cents`
        );
      }
    }

    if (
      input.status !== undefined &&
      !['draft', 'active', 'terminated', 'expired'].includes(input.status)
    ) {
      throw new LeaseRepositoryError(
        'VALIDATION_ERROR',
        'Lease status is invalid'
      );
    }
  }

  async function findOwnedTenant(ownerId, tenantId) {
    const [rows] = await pool.query(
      `SELECT id
       FROM tenants
       WHERE id = ? AND owner_id = ? AND deleted_at IS NULL
       LIMIT 1`,
      [Number(tenantId), Number(ownerId)]
    );
    return Boolean(rows[0]);
  }

  async function findOwnedUnit(ownerId, unitId) {
    const [rows] = await pool.query(
      `SELECT u.id
       FROM units u
       INNER JOIN buildings b ON b.id = u.building_id
       INNER JOIN properties p ON p.id = b.property_id
       WHERE u.id = ? AND p.owner_id = ? AND u.deleted_at IS NULL
         AND b.deleted_at IS NULL AND p.deleted_at IS NULL
       LIMIT 1`,
      [Number(unitId), Number(ownerId)]
    );
    return Boolean(rows[0]);
  }

  return {
    async listByOwner(ownerId) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        return [];
      }

      const [rows] = await pool.query(
        `SELECT l.id, l.tenant_id, l.unit_id, l.start_date, l.end_date,
                l.monthly_rent, l.deposit_amount, l.status,
                l.created_at, l.updated_at
         FROM leases l
         INNER JOIN tenants t ON t.id = l.tenant_id
         INNER JOIN units u ON u.id = l.unit_id
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties p ON p.id = b.property_id
         WHERE t.owner_id = ? AND p.owner_id = ? AND l.deleted_at IS NULL
           AND t.deleted_at IS NULL AND u.deleted_at IS NULL
           AND b.deleted_at IS NULL AND p.deleted_at IS NULL
         ORDER BY l.id DESC`,
        [Number(ownerId), Number(ownerId)]
      );

      return rows.map(normalizeLease);
    },

    async create(ownerId, input) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        throw new LeaseRepositoryError(
          'FORBIDDEN',
          'Valid owner ID is required'
        );
      }

      validateLeaseInput(input);

      const tenantId = Number(input.tenantId);
      const unitId = Number(input.unitId);
      if (!Number.isInteger(tenantId) || tenantId <= 0) {
        throw new LeaseRepositoryError('VALIDATION_ERROR', 'A valid tenant ID is required');
      }
      if (!Number.isInteger(unitId) || unitId <= 0) {
        throw new LeaseRepositoryError('VALIDATION_ERROR', 'A valid unit ID is required');
      }

      if (!(await findOwnedTenant(ownerId, tenantId))) {
        throw new LeaseRepositoryError(
          'FORBIDDEN',
          'Tenant is not owned by this owner'
        );
      }
      if (!(await findOwnedUnit(ownerId, unitId))) {
        throw new LeaseRepositoryError(
          'FORBIDDEN',
          'Unit is not owned by this owner'
        );
      }

      const [result] = await pool.query(
        `INSERT INTO leases
         (tenant_id, unit_id, start_date, end_date,
          monthly_rent, deposit_amount, status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          tenantId,
          unitId,
          input.startDate,
          input.endDate || null,
          Number(input.monthlyRent ?? 0),
          Number(input.depositAmount ?? 0),
          input.status ?? 'draft'
        ]
      );

      return this.findByOwner(ownerId, result.insertId);
    },

    async findByOwner(ownerId, leaseId) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        !Number.isInteger(Number(leaseId))
      ) {
        return null;
      }

      const [rows] = await pool.query(
        `SELECT l.id, l.tenant_id, l.unit_id, l.start_date, l.end_date,
                l.monthly_rent, l.deposit_amount, l.status,
                l.created_at, l.updated_at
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

      return normalizeLease(rows[0]);
    },

    async update(ownerId, leaseId, input) {
      const existing = await this.findByOwner(ownerId, leaseId);
      if (!existing) {
        return null;
      }

      const updatedInput = {
        tenantId: input.tenantId === undefined ? existing.tenantId : Number(input.tenantId),
        unitId: input.unitId === undefined ? existing.unitId : Number(input.unitId),
        startDate: input.startDate ?? existing.startDate,
        endDate: input.endDate === undefined
          ? existing.endDate
          : input.endDate || null,
        monthlyRent:
          input.monthlyRent === undefined
            ? existing.monthlyRent
            : input.monthlyRent,
        depositAmount:
          input.depositAmount === undefined
            ? existing.depositAmount
            : input.depositAmount,
        status: input.status ?? existing.status
      };
      validateLeaseInput(updatedInput);

      if (!(await findOwnedTenant(ownerId, updatedInput.tenantId))) {
        throw new LeaseRepositoryError(
          'FORBIDDEN',
          'Tenant is not owned by this owner'
        );
      }
      if (!(await findOwnedUnit(ownerId, updatedInput.unitId))) {
        throw new LeaseRepositoryError(
          'FORBIDDEN',
          'Unit is not owned by this owner'
        );
      }

      await pool.query(
        `UPDATE leases
         SET tenant_id = ?, unit_id = ?, start_date = ?, end_date = ?,
             monthly_rent = ?, deposit_amount = ?, status = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [
          updatedInput.tenantId,
          updatedInput.unitId,
          updatedInput.startDate,
          updatedInput.endDate,
          Number(updatedInput.monthlyRent),
          Number(updatedInput.depositAmount),
          updatedInput.status,
          Number(leaseId)
        ]
      );

      return this.findByOwner(ownerId, leaseId);
    },

    async terminate(ownerId, leaseId) {
      const existing = await this.findByOwner(ownerId, leaseId);
      if (!existing) {
        return null;
      }

      await pool.query(
        `UPDATE leases
         SET status = 'terminated'
         WHERE id = ? AND deleted_at IS NULL`,
        [Number(leaseId)]
      );

      return this.findByOwner(ownerId, leaseId);
    }
  };
}
