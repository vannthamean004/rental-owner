import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LeaseValidationError,
  validateLeaseDateRange,
  datesOverlap,
  validateLeaseOverlap,
  validateUnitAvailability,
  validateLeaseCreation
} from '../src/services/lease-validation.js';

test('lease date range rejects invalid or reversed dates', () => {
  assert.throws(
    () => validateLeaseDateRange('2026-02-30', '2026-03-01'),
    (error) =>
      error instanceof LeaseValidationError &&
      error.code === 'VALIDATION_ERROR'
  );
  assert.throws(
    () => validateLeaseDateRange('2026-03-02', '2026-03-01'),
    (error) =>
      error instanceof LeaseValidationError &&
      error.code === 'VALIDATION_ERROR'
  );
});

test('lease date range accepts valid dates', () => {
  const range = validateLeaseDateRange('2026-01-01', '2026-12-31');

  assert.equal(range.start.toISOString().slice(0, 10), '2026-01-01');
  assert.equal(range.end.toISOString().slice(0, 10), '2026-12-31');
});

test('lease date range accepts a missing end date for ongoing rentals', () => {
  const range = validateLeaseDateRange('2026-01-01', null);

  assert.equal(range.start.toISOString().slice(0, 10), '2026-01-01');
  assert.equal(range.end, null);
});

test('datesOverlap detects intersecting ranges and not adjacent ranges', () => {
  assert.equal(
    datesOverlap(
      '2026-01-01',
      '2026-06-30',
      '2026-06-01',
      '2026-12-31'
    ),
    true
  );
  assert.equal(
    datesOverlap(
      '2026-01-01',
      '2026-06-30',
      '2026-07-01',
      '2026-12-31'
    ),
    false
  );
});

test('lease overlap rejects draft or active lease on same unit', () => {
  assert.throws(
    () =>
      validateLeaseOverlap({
        unitId: 1,
        startDate: '2026-05-01',
        endDate: '2026-08-31',
        leases: [
          {
            id: 10,
            unitId: 1,
            startDate: '2026-01-01',
            endDate: '2026-06-30',
            status: 'active'
          }
        ]
      }),
    (error) =>
      error instanceof LeaseValidationError &&
      error.code === 'LEASE_OVERLAP'
  );
});

test('open-ended active lease blocks another lease on the same unit', () => {
  assert.throws(
    () =>
      validateLeaseOverlap({
        unitId: 1,
        startDate: '2027-01-01',
        endDate: null,
        leases: [
          {
            id: 10,
            unitId: 1,
            startDate: '2026-01-01',
            endDate: null,
            status: 'active'
          }
        ]
      }),
    (error) =>
      error instanceof LeaseValidationError &&
      error.code === 'LEASE_OVERLAP'
  );
});

test('lease overlap ignores terminated leases and excluded lease', () => {
  assert.doesNotThrow(() =>
    validateLeaseOverlap({
      unitId: 1,
      startDate: '2026-05-01',
      endDate: '2026-08-31',
      excludedLeaseId: 10,
      leases: [
        {
          id: 10,
          unitId: 1,
          startDate: '2026-01-01',
          endDate: '2026-12-31',
          status: 'active'
        },
        {
          id: 11,
          unitId: 1,
          startDate: '2026-01-01',
          endDate: '2026-12-31',
          status: 'terminated'
        }
      ]
    })
  );
});

test('unit availability rejects inactive and missing units', () => {
  assert.throws(
    () =>
      validateUnitAvailability({
        unit: { id: 1, status: 'inactive' },
        leases: [],
        startDate: '2026-01-01',
        endDate: '2026-12-31'
      }),
    (error) =>
      error instanceof LeaseValidationError &&
      error.code === 'UNIT_NOT_AVAILABLE'
  );
  assert.throws(
    () =>
      validateUnitAvailability({
        unit: null,
        leases: [],
        startDate: '2026-01-01',
        endDate: '2026-12-31'
      }),
    (error) =>
      error instanceof LeaseValidationError &&
      error.code === 'UNIT_NOT_AVAILABLE'
  );
});

test('validateLeaseCreation verifies tenant, unit and overlap in pool', async () => {
  const pool = {
    async query(sql) {
      if (sql.includes('FROM tenants')) {
        return [[{ id: 1 }]];
      }
      if (sql.includes('FROM units u')) {
        return [[{ id: 1, status: 'vacant' }]];
      }
      if (sql.includes('FROM leases')) {
        return [[
          {
            id: 10,
            unit_id: 1,
            start_date: '2026-01-01',
            end_date: '2026-06-30',
            status: 'active'
          }
        ]];
      }
      return [[]];
    }
  };

  await assert.rejects(
    validateLeaseCreation({
      pool,
      ownerId: 1,
      tenantId: 1,
      unitId: 1,
      startDate: '2026-05-01',
      endDate: '2026-12-31'
    }),
    (error) =>
      error instanceof LeaseValidationError &&
      error.code === 'LEASE_OVERLAP'
  );
});
