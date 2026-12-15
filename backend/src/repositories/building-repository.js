export class BuildingRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'BuildingRepositoryError';
    this.code = code;
  }
}

export function createBuildingRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalizeBuilding(row) {
    if (!row) {
      return null;
    }

    return {
      id: Number(row.id),
      propertyId: Number(row.property_id),
      name: row.name,
      floorCount: row.floor_count === null ? null : Number(row.floor_count),
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  function validateBuildingInput(input) {
    if (typeof input.name !== 'string' || input.name.trim().length < 2) {
      throw new BuildingRepositoryError(
        'VALIDATION_ERROR',
        'Building name must be at least 2 characters'
      );
    }

    if (
      input.floorCount !== undefined &&
      input.floorCount !== null &&
      (!Number.isInteger(Number(input.floorCount)) ||
        Number(input.floorCount) < 0)
    ) {
      throw new BuildingRepositoryError(
        'VALIDATION_ERROR',
        'Floor count must be a non-negative integer'
      );
    }

    if (
      input.status !== undefined &&
      !['active', 'inactive'].includes(input.status)
    ) {
      throw new BuildingRepositoryError(
        'VALIDATION_ERROR',
        'Building status must be active or inactive'
      );
    }
  }

  async function findOwnedProperty(ownerId, propertyId) {
    const [rows] = await pool.query(
      `SELECT id
       FROM properties
       WHERE id = ? AND owner_id = ? AND deleted_at IS NULL
       LIMIT 1`,
      [Number(propertyId), Number(ownerId)]
    );
    return Boolean(rows[0]);
  }

  return {
    async listByOwner(ownerId) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        return [];
      }

      const [rows] = await pool.query(
        `SELECT b.id, b.property_id, b.name, b.floor_count, b.status,
                b.created_at, b.updated_at
         FROM buildings b
         INNER JOIN properties p ON p.id = b.property_id
         WHERE p.owner_id = ? AND b.deleted_at IS NULL
           AND p.deleted_at IS NULL
         ORDER BY b.id DESC`,
        [Number(ownerId)]
      );

      return rows.map(normalizeBuilding);
    },

    async create(ownerId, input) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        throw new BuildingRepositoryError(
          'FORBIDDEN',
          'Valid owner ID is required'
        );
      }

      validateBuildingInput(input);

      const propertyId = Number(input.propertyId);
      if (!Number.isInteger(propertyId) || propertyId <= 0) {
        throw new BuildingRepositoryError(
          'VALIDATION_ERROR',
          'A valid property ID is required'
        );
      }

      if (!(await findOwnedProperty(ownerId, propertyId))) {
        throw new BuildingRepositoryError(
          'FORBIDDEN',
          'Building property is not owned by this owner'
        );
      }

      const [result] = await pool.query(
        `INSERT INTO buildings
         (property_id, name, floor_count, status)
         VALUES (?, ?, ?, ?)`,
        [
          propertyId,
          input.name.trim(),
          input.floorCount ?? null,
          input.status ?? 'active'
        ]
      );

      return this.findByOwner(ownerId, result.insertId);
    },

    async findByOwner(ownerId, buildingId) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        !Number.isInteger(Number(buildingId))
      ) {
        return null;
      }

      const [rows] = await pool.query(
        `SELECT b.id, b.property_id, b.name, b.floor_count, b.status,
                b.created_at, b.updated_at
         FROM buildings b
         INNER JOIN properties p ON p.id = b.property_id
         WHERE b.id = ? AND p.owner_id = ? AND b.deleted_at IS NULL
           AND p.deleted_at IS NULL
         LIMIT 1`,
        [Number(buildingId), Number(ownerId)]
      );

      return normalizeBuilding(rows[0]);
    },

    async update(ownerId, buildingId, input) {
      const existing = await this.findByOwner(ownerId, buildingId);
      if (!existing) {
        return null;
      }

      if (
        input.propertyId !== undefined &&
        Number(input.propertyId) !== existing.propertyId
      ) {
        const canMove = await findOwnedProperty(ownerId, input.propertyId);
        if (!canMove) {
          throw new BuildingRepositoryError(
            'FORBIDDEN',
            'Building property is not owned by this owner'
          );
        }
      }

      const updatedInput = {
        propertyId:
          input.propertyId === undefined
            ? existing.propertyId
            : Number(input.propertyId),
        name: input.name ?? existing.name,
        floorCount:
          input.floorCount === undefined
            ? existing.floorCount
            : input.floorCount,
        status: input.status ?? existing.status
      };
      validateBuildingInput(updatedInput);

      await pool.query(
        `UPDATE buildings
         SET property_id = ?, name = ?, floor_count = ?, status = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [
          updatedInput.propertyId,
          updatedInput.name.trim(),
          updatedInput.floorCount,
          updatedInput.status,
          Number(buildingId)
        ]
      );

      return this.findByOwner(ownerId, buildingId);
    }
  };
}
