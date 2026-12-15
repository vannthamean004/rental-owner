export class PropertyRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'PropertyRepositoryError';
    this.code = code;
  }
}

export function createPropertyRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalizeProperty(row) {
    if (!row) {
      return null;
    }

    return {
      id: Number(row.id),
      ownerId: Number(row.owner_id),
      name: row.name,
      address: row.address,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  function validatePropertyInput({ name, address, status = 'active' }) {
    if (typeof name !== 'string' || name.trim().length < 2) {
      throw new PropertyRepositoryError(
        'VALIDATION_ERROR',
        'Property name must be at least 2 characters'
      );
    }
    if (typeof address !== 'string' || address.trim().length < 2) {
      throw new PropertyRepositoryError(
        'VALIDATION_ERROR',
        'Property address must be at least 2 characters'
      );
    }
    if (!['active', 'inactive'].includes(status)) {
      throw new PropertyRepositoryError(
        'VALIDATION_ERROR',
        'Property status must be active or inactive'
      );
    }
  }

  return {
    async listByOwner(ownerId) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        return [];
      }

      const [rows] = await pool.query(
        `SELECT id, owner_id, name, address, status, created_at, updated_at
         FROM properties
         WHERE owner_id = ? AND deleted_at IS NULL
         ORDER BY id DESC`,
        [Number(ownerId)]
      );

      return rows.map(normalizeProperty);
    },

    async create(ownerId, input) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        throw new PropertyRepositoryError(
          'FORBIDDEN',
          'Valid owner ID is required'
        );
      }

      validatePropertyInput(input);

      const [result] = await pool.query(
        `INSERT INTO properties
         (owner_id, name, address, status)
         VALUES (?, ?, ?, ?)`,
        [
          Number(ownerId),
          input.name.trim(),
          input.address.trim(),
          input.status ?? 'active'
        ]
      );

      return this.findByOwner(ownerId, result.insertId);
    },

    async findByOwner(ownerId, propertyId) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        !Number.isInteger(Number(propertyId))
      ) {
        return null;
      }

      const [rows] = await pool.query(
        `SELECT id, owner_id, name, address, status, created_at, updated_at
         FROM properties
         WHERE id = ? AND owner_id = ? AND deleted_at IS NULL
         LIMIT 1`,
        [Number(propertyId), Number(ownerId)]
      );

      return normalizeProperty(rows[0]);
    },

    async update(ownerId, propertyId, input) {
      const existing = await this.findByOwner(ownerId, propertyId);
      if (!existing) {
        return null;
      }

      const updatedInput = {
        name: input.name ?? existing.name,
        address: input.address ?? existing.address,
        status: input.status ?? existing.status
      };
      validatePropertyInput(updatedInput);

      await pool.query(
        `UPDATE properties
         SET name = ?, address = ?, status = ?
         WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
        [
          updatedInput.name.trim(),
          updatedInput.address.trim(),
          updatedInput.status,
          Number(propertyId),
          Number(ownerId)
        ]
      );

      return this.findByOwner(ownerId, propertyId);
    }
  };
}
