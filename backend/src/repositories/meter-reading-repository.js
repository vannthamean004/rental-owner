export class MeterReadingRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'MeterReadingRepositoryError';
    this.code = code;
  }
}

export function createMeterReadingRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalizeMeterReading(row) {
    if (!row) {
      return null;
    }

    return {
      id: Number(row.id),
      unitId: Number(row.unit_id),
      utilityType: row.utility_type,
      periodStart: row.period_start,
      periodEnd: row.period_end,
      previousReading: Number(row.previous_reading),
      currentReading: Number(row.current_reading),
      usage: Number(row.usage_amount ?? row.usage),
      flatRate: Number(row.flat_rate),
      amount: Number(row.amount),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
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

  async function calculate(ownerId, input) {
    const utilityModule =
      await import('../services/utility-calculation.js');

    utilityModule.validateUtilityType(input.utilityType);
    const calculation = utilityModule.calculateMeterReading({
      previousReading: input.previousReading,
      currentReading: input.currentReading,
      flatRate: input.flatRate
    });

    return calculation;
  }

  return {
    async listByOwner(ownerId) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        return [];
      }

      const [rows] = await pool.query(
        `SELECT mr.id, mr.unit_id, mr.utility_type, mr.period_start,
                mr.period_end, mr.previous_reading, mr.current_reading,
                mr.usage_amount, mr.flat_rate, mr.amount,
                mr.created_at, mr.updated_at
         FROM meter_readings mr
         INNER JOIN units u ON u.id = mr.unit_id
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties p ON p.id = b.property_id
         WHERE p.owner_id = ? AND mr.deleted_at IS NULL
           AND u.deleted_at IS NULL AND b.deleted_at IS NULL
           AND p.deleted_at IS NULL
         ORDER BY mr.period_start DESC, mr.id DESC`,
        [Number(ownerId)]
      );

      return rows.map(normalizeMeterReading);
    },

    async findByOwner(ownerId, meterReadingId) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        !Number.isInteger(Number(meterReadingId))
      ) {
        return null;
      }

      const [rows] = await pool.query(
        `SELECT mr.id, mr.unit_id, mr.utility_type, mr.period_start,
                mr.period_end, mr.previous_reading, mr.current_reading,
                mr.usage_amount, mr.flat_rate, mr.amount,
                mr.created_at, mr.updated_at
         FROM meter_readings mr
         INNER JOIN units u ON u.id = mr.unit_id
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties p ON p.id = b.property_id
         WHERE mr.id = ? AND p.owner_id = ? AND mr.deleted_at IS NULL
           AND u.deleted_at IS NULL AND b.deleted_at IS NULL
           AND p.deleted_at IS NULL
         LIMIT 1`,
        [Number(meterReadingId), Number(ownerId)]
      );

      return normalizeMeterReading(rows[0]);
    },

    async create(ownerId, input) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        throw new MeterReadingRepositoryError(
          'FORBIDDEN',
          'Valid owner ID is required'
        );
      }

      const unitId = Number(input.unitId);
      if (!Number.isInteger(unitId) || unitId <= 0) {
        throw new MeterReadingRepositoryError(
          'VALIDATION_ERROR',
          'A valid unit ID is required'
        );
      }
      if (!(await findOwnedUnit(ownerId, unitId))) {
        throw new MeterReadingRepositoryError(
          'FORBIDDEN',
          'Unit is not owned by this owner'
        );
      }

      if (
        typeof input.periodStart !== 'string' ||
        typeof input.periodEnd !== 'string'
      ) {
        throw new MeterReadingRepositoryError(
          'VALIDATION_ERROR',
          'Period start and period end are required'
        );
      }

      const calculation = await calculate(ownerId, input);

      try {
        const [result] = await pool.query(
          `INSERT INTO meter_readings
           (unit_id, utility_type, period_start, period_end,
            previous_reading, current_reading, usage_amount, flat_rate, amount)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            unitId,
            input.utilityType,
            input.periodStart,
            input.periodEnd,
            Number(input.previousReading),
            Number(input.currentReading),
            calculation.usage,
            Number(input.flatRate),
            calculation.amount
          ]
        );

        return this.findByOwner(ownerId, result.insertId);
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          throw new MeterReadingRepositoryError(
            'METER_READING_EXISTS',
            'Meter reading already exists for this unit, utility and period',
            error
          );
        }
        throw error;
      }
    },

    async update(ownerId, meterReadingId, input) {
      const existing =
        await this.findByOwner(ownerId, meterReadingId);
      if (!existing) {
        return null;
      }

      const updated = {
        unitId: input.unitId === undefined
          ? existing.unitId
          : Number(input.unitId),
        utilityType: input.utilityType ?? existing.utilityType,
        periodStart: input.periodStart ?? existing.periodStart,
        periodEnd: input.periodEnd ?? existing.periodEnd,
        previousReading:
          input.previousReading === undefined
            ? existing.previousReading
            : input.previousReading,
        currentReading:
          input.currentReading === undefined
            ? existing.currentReading
            : input.currentReading,
        flatRate:
          input.flatRate === undefined
            ? existing.flatRate
            : input.flatRate
      };

      if (!(await findOwnedUnit(ownerId, updated.unitId))) {
        throw new MeterReadingRepositoryError(
          'FORBIDDEN',
          'Unit is not owned by this owner'
        );
      }

      const calculation = await calculate(ownerId, updated);

      try {
        await pool.query(
          `UPDATE meter_readings
           SET unit_id = ?, utility_type = ?, period_start = ?, period_end = ?,
               previous_reading = ?, current_reading = ?, usage_amount = ?,
               flat_rate = ?, amount = ?
           WHERE id = ? AND deleted_at IS NULL`,
          [
            updated.unitId,
            updated.utilityType,
            updated.periodStart,
            updated.periodEnd,
            Number(updated.previousReading),
            Number(updated.currentReading),
            calculation.usage,
            Number(updated.flatRate),
            calculation.amount,
            Number(meterReadingId)
          ]
        );
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          throw new MeterReadingRepositoryError(
            'METER_READING_EXISTS',
            'Meter reading already exists for this unit, utility and period',
            error
          );
        }
        throw error;
      }

      return this.findByOwner(ownerId, meterReadingId);
    }
  };
}
