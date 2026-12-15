export class TenantRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'TenantRepositoryError';
    this.code = code;
  }
}

export function createTenantRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalizeTenant(row) {
    if (!row) {
      return null;
    }

    return {
      id: Number(row.id),
      ownerId: Number(row.owner_id),
      fullName: row.full_name,
      phone: row.phone,
      email: row.email,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  function validateTenantInput(input) {
    if (
      typeof input.fullName !== 'string' ||
      input.fullName.trim().length < 2
    ) {
      throw new TenantRepositoryError(
        'VALIDATION_ERROR',
        'Tenant full name must be at least 2 characters'
      );
    }

    if (
      input.email !== undefined &&
      input.email !== null &&
      input.email !== '' &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)
    ) {
      throw new TenantRepositoryError(
        'VALIDATION_ERROR',
        'Tenant email is invalid'
      );
    }

    if (
      input.phone !== undefined &&
      input.phone !== null &&
      input.phone !== '' &&
      !/^[0-9+\s()-]{6,30}$/.test(input.phone)
    ) {
      throw new TenantRepositoryError(
        'VALIDATION_ERROR',
        'Tenant phone is invalid'
      );
    }

    if (
      input.status !== undefined &&
      !['active', 'inactive'].includes(input.status)
    ) {
      throw new TenantRepositoryError(
        'VALIDATION_ERROR',
        'Tenant status must be active or inactive'
      );
    }
  }

  return {
    async listByOwner(ownerId) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        return [];
      }

      const [rows] = await pool.query(
        `SELECT id, owner_id, full_name, phone, email, status,
                created_at, updated_at
         FROM tenants
         WHERE owner_id = ? AND deleted_at IS NULL
         ORDER BY id DESC`,
        [Number(ownerId)]
      );

      return rows.map(normalizeTenant);
    },

    async create(ownerId, input) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        throw new TenantRepositoryError(
          'FORBIDDEN',
          'Valid owner ID is required'
        );
      }

      validateTenantInput(input);

      const [result] = await pool.query(
        `INSERT INTO tenants
         (owner_id, full_name, phone, email, status)
         VALUES (?, ?, ?, ?, ?)`,
        [
          Number(ownerId),
          input.fullName.trim(),
          input.phone ?? null,
          input.email ?? null,
          input.status ?? 'active'
        ]
      );

      return this.findByOwner(ownerId, result.insertId);
    },

    async findByOwner(ownerId, tenantId) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        !Number.isInteger(Number(tenantId))
      ) {
        return null;
      }

      const [rows] = await pool.query(
        `SELECT id, owner_id, full_name, phone, email, status,
                created_at, updated_at
         FROM tenants
         WHERE id = ? AND owner_id = ? AND deleted_at IS NULL
         LIMIT 1`,
        [Number(tenantId), Number(ownerId)]
      );

      return normalizeTenant(rows[0]);
    },

    async update(ownerId, tenantId, input) {
      const existing = await this.findByOwner(ownerId, tenantId);
      if (!existing) {
        return null;
      }

      const updatedInput = {
        fullName: input.fullName ?? existing.fullName,
        phone: input.phone === undefined ? existing.phone : input.phone,
        email: input.email === undefined ? existing.email : input.email,
        status: input.status ?? existing.status
      };
      validateTenantInput(updatedInput);

      await pool.query(
        `UPDATE tenants
         SET full_name = ?, phone = ?, email = ?, status = ?
         WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
        [
          updatedInput.fullName.trim(),
          updatedInput.phone,
          updatedInput.email,
          updatedInput.status,
          Number(tenantId),
          Number(ownerId)
        ]
      );

      return this.findByOwner(ownerId, tenantId);
    }
  };
}
