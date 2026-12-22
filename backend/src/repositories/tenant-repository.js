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
      unitNumber: row.unit_number ?? null,
      telegramLinked: Boolean(row.telegram_linked),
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
        `SELECT t.id, t.owner_id, t.full_name, t.phone, t.email, t.status,
                t.created_at, t.updated_at,
                (
                  SELECT u.unit_number
                  FROM leases l
                  INNER JOIN units u ON u.id = l.unit_id
                  INNER JOIN buildings b ON b.id = u.building_id
                  INNER JOIN properties p ON p.id = b.property_id
                  WHERE l.tenant_id = t.id AND l.status = 'active'
                    AND l.deleted_at IS NULL AND u.deleted_at IS NULL
                    AND b.deleted_at IS NULL AND p.deleted_at IS NULL
                    AND p.owner_id = t.owner_id
                  ORDER BY l.id DESC
                  LIMIT 1
                ) AS unit_number,
                EXISTS (
                  SELECT 1
                  FROM telegram_links tl
                  WHERE tl.tenant_id = t.id AND tl.status = 'used'
                    AND tl.telegram_user_id IS NOT NULL
                ) AS telegram_linked
         FROM tenants t
         WHERE t.owner_id = ? AND t.deleted_at IS NULL
         ORDER BY t.id DESC`,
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
