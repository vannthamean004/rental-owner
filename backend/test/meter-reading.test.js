import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UtilityCalculationError,
  parseMeterReading,
  calculateUtilityUsage,
  calculateUtilityAmount,
  calculateMeterReading,
  validateUtilityType
} from '../src/services/utility-calculation.js';
import {
  createMeterReadingRepository,
  MeterReadingRepositoryError
} from '../src/repositories/meter-reading-repository.js';

test('utility usage uses current minus previous reading', () => {
  assert.equal(
    calculateUtilityUsage({
      previousReading: 100,
      currentReading: 125.5
    }),
    25.5
  );
});

test('utility usage rejects negative or lower current reading', () => {
  assert.throws(
    () =>
      calculateUtilityUsage({
        previousReading: -1,
        currentReading: 100
      }),
    (error) =>
      error instanceof UtilityCalculationError &&
      error.code === 'VALIDATION_ERROR'
  );
  assert.throws(
    () =>
      calculateUtilityUsage({
        previousReading: 100,
        currentReading: 99
      }),
    (error) =>
      error instanceof UtilityCalculationError &&
      error.code === 'INVALID_METER_READING'
  );
});

test('utility amount uses flat-rate cents', () => {
  assert.equal(
    calculateUtilityAmount({
      usage: 25,
      flatRate: 1500
    }),
    37500
  );
});

test('meter reading calculation returns usage and amount', () => {
  assert.deepEqual(
    calculateMeterReading({
      previousReading: 100,
      currentReading: 125,
      flatRate: 1500
    }),
    {
      usage: 25,
      amount: 37500
    }
  );
});

test('utility type and meter parsing are validated', () => {
  assert.equal(validateUtilityType('water'), true);
  assert.throws(
    () => validateUtilityType('gas'),
    (error) =>
      error instanceof UtilityCalculationError &&
      error.code === 'VALIDATION_ERROR'
  );
  assert.equal(parseMeterReading(-1), null);
  assert.equal(parseMeterReading('12.5'), 12.5);
});

function createFakeMeterPool() {
  let nextId = 1;
  const readings = [];
  const ownedUnits = [1];

  return {
    readings,
    async query(sql, values = []) {
      if (
        sql.includes('FROM units u') &&
        sql.includes('WHERE u.id = ?')
      ) {
        const unitId = Number(values[0]);
        const ownerId = Number(values[1]);
        return [[ownedUnits.includes(unitId) && ownerId === 1
          ? { id: unitId }
          : null].filter(Boolean)];
      }

      if (sql.includes('INSERT INTO meter_readings')) {
        const [
          unitId,
          utilityType,
          periodStart,
          periodEnd,
          previousReading,
          currentReading,
          usage,
          flatRate,
          amount
        ] = values;
        if (
          readings.some((reading) =>
            reading.unit_id === unitId &&
            reading.utility_type === utilityType &&
            reading.period_start === periodStart &&
            reading.period_end === periodEnd
          )
        ) {
          const error = new Error('Duplicate meter reading');
          error.code = 'ER_DUP_ENTRY';
          throw error;
        }
        const reading = {
          id: nextId++,
          unit_id: unitId,
          utility_type: utilityType,
          period_start: periodStart,
          period_end: periodEnd,
          previous_reading: previousReading,
          current_reading: currentReading,
          usage,
          flat_rate: flatRate,
          amount,
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null
        };
        readings.push(reading);
        return [{ insertId: reading.id }];
      }

      if (
        sql.includes('FROM meter_readings mr') &&
        sql.includes('mr.id = ?')
      ) {
        const reading = readings.find((item) =>
          item.id === Number(values[0])
        );
        return [[reading].filter(Boolean)];
      }

      if (
        sql.includes('FROM meter_readings mr') &&
        sql.includes('WHERE p.owner_id = ?')
      ) {
        return [readings];
      }

      if (sql.includes('UPDATE meter_readings')) {
        const [
          unitId,
          utilityType,
          periodStart,
          periodEnd,
          previousReading,
          currentReading,
          usage,
          flatRate,
          amount,
          readingId
        ] = values;
        const reading =
          readings.find((item) => item.id === Number(readingId));
        if (reading) {
          reading.unit_id = unitId;
          reading.utility_type = utilityType;
          reading.period_start = periodStart;
          reading.period_end = periodEnd;
          reading.previous_reading = previousReading;
          reading.current_reading = currentReading;
          reading.usage = usage;
          reading.flat_rate = flatRate;
          reading.amount = amount;
        }
        return [{ affectedRows: reading ? 1 : 0 }];
      }

      return [[]];
    }
  };
}

test('meter repository creates reading with calculated usage and amount', async () => {
  const pool = createFakeMeterPool();
  const repository = createMeterReadingRepository(pool);

  const reading = await repository.create(1, {
    unitId: 1,
    utilityType: 'water',
    periodStart: '2026-01-01',
    periodEnd: '2026-01-31',
    previousReading: 100,
    currentReading: 125,
    flatRate: 1500
  });

  assert.equal(reading.unitId, 1);
  assert.equal(reading.usage, 25);
  assert.equal(reading.amount, 37500);
});

test('meter repository rejects cross-owner unit', async () => {
  const repository =
    createMeterReadingRepository(createFakeMeterPool());

  await assert.rejects(
    repository.create(2, {
      unitId: 1,
      utilityType: 'water',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      previousReading: 100,
      currentReading: 125,
      flatRate: 1500
    }),
    (error) =>
      error instanceof MeterReadingRepositoryError &&
      error.code === 'FORBIDDEN'
  );
});

test('meter repository rejects duplicate unit utility period', async () => {
  const pool = createFakeMeterPool();
  const repository = createMeterReadingRepository(pool);
  const input = {
    unitId: 1,
    utilityType: 'electricity',
    periodStart: '2026-01-01',
    periodEnd: '2026-01-31',
    previousReading: 100,
    currentReading: 125,
    flatRate: 2000
  };

  await repository.create(1, input);
  await assert.rejects(
    repository.create(1, input),
    (error) =>
      error instanceof MeterReadingRepositoryError &&
      error.code === 'METER_READING_EXISTS'
  );
});
