import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BillingPeriodError,
  validateBillingPeriodDates,
  billingPeriodsOverlap,
  validateBillingPeriodOverlap
} from '../src/services/billing-period.js';
import {
  createBillingPeriodRepository,
  BillingPeriodRepositoryError
} from '../src/repositories/billing-period-repository.js';

test('billing period date validation accepts valid dates', () => {
  assert.doesNotThrow(() =>
    validateBillingPeriodDates({
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      dueDate: '2026-02-05'
    })
  );
});

test('billing period date validation rejects invalid and reversed dates', () => {
  assert.throws(
    () =>
      validateBillingPeriodDates({
        periodStart: '2026-02-30',
        periodEnd: '2026-03-31',
        dueDate: '2026-04-05'
      }),
    (error) =>
      error instanceof BillingPeriodError &&
      error.code === 'VALIDATION_ERROR'
  );
  assert.throws(
    () =>
      validateBillingPeriodDates({
        periodStart: '2026-01-31',
        periodEnd: '2026-01-01',
        dueDate: '2026-02-05'
      }),
    (error) =>
      error instanceof BillingPeriodError &&
      error.code === 'VALIDATION_ERROR'
  );
});

test('billing period overlap detects intersection', () => {
  assert.equal(
    billingPeriodsOverlap(
      '2026-01-01',
      '2026-01-31',
      '2026-01-15',
      '2026-02-15'
    ),
    true
  );
  assert.equal(
    billingPeriodsOverlap(
      '2026-01-01',
      '2026-01-31',
      '2026-02-01',
      '2026-02-28'
    ),
    false
  );
});

test('billing period overlap rejects existing non-cancelled period', () => {
  assert.throws(
    () =>
      validateBillingPeriodOverlap({
        periods: [{
          id: 10,
          periodStart: '2026-01-01',
          periodEnd: '2026-01-31',
          status: 'open'
        }],
        periodStart: '2026-01-15',
        periodEnd: '2026-02-15',
        dueDate: '2026-02-20'
      }),
    (error) =>
      error instanceof BillingPeriodError &&
      error.code === 'BILLING_PERIOD_OVERLAP'
  );
});

function createFakePool() {
  let nextId = 1;
  const periods = [];

  return {
    periods,
    async query(sql, values = []) {
      if (
        sql.includes('FROM leases l') &&
        sql.includes('WHERE l.id = ?')
      ) {
        const leaseId = Number(values[0]);
        const ownerId = Number(values[1]);
        const owned = leaseId === 1 && ownerId === 1;
        return [[owned ? { id: 1 } : null].filter(Boolean)];
      }

      if (
        sql.includes('FROM billing_periods') &&
        sql.includes('WHERE lease_id = ?')
      ) {
        return [periods.filter((period) =>
          period.lease_id === Number(values[0])
        )];
      }

      if (sql.includes('INSERT INTO billing_periods')) {
        const [
          leaseId,
          periodStart,
          periodEnd,
          dueDate,
          status
        ] = values;
        const period = {
          id: nextId++,
          lease_id: leaseId,
          period_start: periodStart,
          period_end: periodEnd,
          due_date: dueDate,
          status,
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null
        };
        periods.push(period);
        return [{ insertId: period.id }];
      }

      if (
        sql.includes('FROM billing_periods bp') &&
        sql.includes('bp.id = ?')
      ) {
        const period = periods.find((item) =>
          item.id === Number(values[0])
        );
        return [[period].filter(Boolean)];
      }

      if (
        sql.includes('FROM billing_periods bp') &&
        sql.includes('WHERE t.owner_id = ?')
      ) {
        return [periods];
      }

      if (sql.includes('UPDATE billing_periods')) {
        const [
          periodStart,
          periodEnd,
          dueDate,
          status,
          periodId
        ] = values;
        const period = periods.find((item) => item.id === Number(periodId));
        if (period) {
          period.period_start = periodStart;
          period.period_end = periodEnd;
          period.due_date = dueDate;
          period.status = status;
        }
        return [{ affectedRows: period ? 1 : 0 }];
      }

      return [[]];
    }
  };
}

test('billing period repository creates and lists owned period', async () => {
  const pool = createFakePool();
  const repository = createBillingPeriodRepository(pool);

  const created = await repository.create(1, {
    leaseId: 1,
    periodStart: '2026-01-01',
    periodEnd: '2026-01-31',
    dueDate: '2026-02-05',
    status: 'draft'
  });

  assert.equal(created.leaseId, 1);
  assert.equal(created.periodStart, '2026-01-01');
  assert.equal((await repository.listByOwner(1)).length, 1);
});

test('billing period repository rejects cross-owner lease', async () => {
  const repository =
    createBillingPeriodRepository(createFakePool());

  await assert.rejects(
    repository.create(2, {
      leaseId: 1,
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      dueDate: '2026-02-05'
    }),
    (error) =>
      error instanceof BillingPeriodRepositoryError &&
      error.code === 'FORBIDDEN'
  );
});

test('billing period repository rejects overlapping periods', async () => {
  const pool = createFakePool();
  const repository = createBillingPeriodRepository(pool);

  await repository.create(1, {
    leaseId: 1,
    periodStart: '2026-01-01',
    periodEnd: '2026-01-31',
    dueDate: '2026-02-05'
  });

  await assert.rejects(
    repository.create(1, {
      leaseId: 1,
      periodStart: '2026-01-15',
      periodEnd: '2026-02-15',
      dueDate: '2026-02-20'
    }),
    (error) =>
      error.code === 'BILLING_PERIOD_OVERLAP'
  );
});
