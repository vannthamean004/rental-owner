export class UnitRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'UnitRepositoryError';
    this.code = code;
  }
}

export function createUnitRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalizeUnit(row) {
    if (!row) {
      return null;
    }

    return {
      id: Number(row.id),
      buildingId: Number(row.building_id),
      unitNumber: row.unit_number,
      rentalPrice: Number(row.rental_price),
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  function validateUnitInput(input) {
    if (
      typeof input.unitNumber !== 'string' ||
      input.unitNumber.trim().length < 1
    ) {
      throw new UnitRepositoryError(
        'VALIDATION_ERROR',
        'Unit number is required'
      );
    }

    if (
      input.rentalPrice !== undefined &&
      input.rentalPrice !== null &&
      (!Number.isInteger(Number(input.rentalPrice)) ||
        Number(input.rentalPrice) < 0)
    ) {
      throw new UnitRepositoryError(
        'VALIDATION_ERROR',
        'Rental price must be a non-negative integer in cents'
      );
    }

    if (
      input.status !== undefined &&
      !['vacant', 'occupied', 'inactive'].includes(input.status)
    ) {
      throw new UnitRepositoryError(
        'VALIDATION_ERROR',
        'Unit status must be vacant, occupied or inactive'
      );
    }
  }

  async function findOwnedBuilding(ownerId, buildingId) {
    const [rows] = await pool.query(
      `SELECT b.id
       FROM buildings b
       INNER JOIN properties p ON p.id = b.property_id
       WHERE b.id = ? AND p.owner_id = ? AND b.deleted_at IS NULL
         AND p.deleted_at IS NULL
       LIMIT 1`,
      [Number(buildingId), Number(ownerId)]
    );
    return Boolean(rows[0]);
  }

  return {
    async listByOwner(ownerId) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        return [];
      }

      const [rows] = await pool.query(
        `SELECT u.id, u.building_id, u.unit_number, u.rental_price,
                u.status, u.created_at, u.updated_at
         FROM units u
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties p ON p.id = b.property_id
         WHERE p.owner_id = ? AND u.deleted_at IS NULL
           AND b.deleted_at IS NULL AND p.deleted_at IS NULL
         ORDER BY u.id DESC`,
        [Number(ownerId)]
      );

      return rows.map(normalizeUnit);
    },

    async create(ownerId, input) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        throw new UnitRepositoryError(
          'FORBIDDEN',
          'Valid owner ID is required'
        );
      }

      validateUnitInput(input);

      const buildingId = Number(input.buildingId);
      if (!Number.isInteger(buildingId) || buildingId <= 0) {
        throw new UnitRepositoryError(
          'VALIDATION_ERROR',
          'A valid building ID is required'
        );
      }

      if (!(await findOwnedBuilding(ownerId, buildingId))) {
        throw new UnitRepositoryError(
          'FORBIDDEN',
          'Building is not owned by this owner'
        );
      }

      try {
        const [result] = await pool.query(
          `INSERT INTO units
           (building_id, unit_number, rental_price, status)
           VALUES (?, ?, ?, ?)`,
          [
            buildingId,
            input.unitNumber.trim(),
            Number(input.rentalPrice ?? 0),
            input.status ?? 'vacant'
          ]
        );

        return this.findByOwner(ownerId, result.insertId);
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          throw new UnitRepositoryError(
            'UNIT_NUMBER_EXISTS',
            'Unit number already exists in this building',
            error
          );
        }
        throw error;
      }
    },

    async findByOwner(ownerId, unitId) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        !Number.isInteger(Number(unitId))
      ) {
        return null;
      }

      const [rows] = await pool.query(
        `SELECT u.id, u.building_id, u.unit_number, u.rental_price,
                u.status, u.created_at, u.updated_at
         FROM units u
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties p ON p.id = b.property_id
         WHERE u.id = ? AND p.owner_id = ? AND u.deleted_at IS NULL
           AND b.deleted_at IS NULL AND p.deleted_at IS NULL
         LIMIT 1`,
        [Number(unitId), Number(ownerId)]
      );

      return normalizeUnit(rows[0]);
    },

    async update(ownerId, unitId, input) {
      const existing = await this.findByOwner(ownerId, unitId);
      if (!existing) {
        return null;
      }

      if (
        input.buildingId !== undefined &&
        Number(input.buildingId) !== existing.buildingId
      ) {
        const canMove = await findOwnedBuilding(ownerId, input.buildingId);
        if (!canMove) {
          throw new UnitRepositoryError(
            'FORBIDDEN',
            'Building is not owned by this owner'
          );
        }
      }

      const updatedInput = {
        buildingId:
          input.buildingId === undefined
            ? existing.buildingId
            : Number(input.buildingId),
        unitNumber: input.unitNumber ?? existing.unitNumber,
        rentalPrice:
          input.rentalPrice === undefined
            ? existing.rentalPrice
            : input.rentalPrice,
        status: input.status ?? existing.status
      };
      validateUnitInput(updatedInput);

      try {
        await pool.query(
          `UPDATE units
           SET building_id = ?, unit_number = ?, rental_price = ?,
               status = ?
           WHERE id = ? AND deleted_at IS NULL`,
          [
            updatedInput.buildingId,
            updatedInput.unitNumber.trim(),
            Number(updatedInput.rentalPrice),
            updatedInput.status,
            Number(unitId)
          ]
        );
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          throw new UnitRepositoryError(
            'UNIT_NUMBER_EXISTS',
            'Unit number already exists in this building',
            error
          );
        }
        throw error;
      }

      return this.findByOwner(ownerId, unitId);
    }
  };
}
