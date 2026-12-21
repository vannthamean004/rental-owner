import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import {
  createDashboardRepository,
  validateIncomeDateRange
} from '../src/services/dashboard.js';

const secret = 'm7-dashboard-secret';

function authCookie(ownerId) {
  const token =
    createSessionToken(ownerId, secret, Date.now() + 60_000);
  return `${SESSION_COOKIE_NAME}=${token}`;
}

test('income date range rejects invalid or reversed dates', () => {
  assert.equal(
    validateIncomeDateRange('2026-01-01', '2026-01-31'),
    true
  );
  assert.equal(
    validateIncomeDateRange('2026-02-01', '2026-01-31'),
    false
  );
  assert.equal(
    validateIncomeDateRange('', ''),
    false
  );
});

function createFakePool() {
  return {
    async query(sql) {
      if (sql.includes('DATE(p.confirmed_at) BETWEEN ? AND ?')) {
        return [[
          { currency: 'USD', income_amount: 900000, payment_count: 3 },
          { currency: 'KHR', income_amount: 12000, payment_count: 1 }
        ]];
      }
      if (sql.includes('GROUP BY DATE_FORMAT(p.confirmed_at')) {
        return [[
          {
            month: '2026-01',
            currency: 'USD',
            total_amount: 25000,
            payment_count: 2
          },
          {
            month: '2026-01',
            currency: 'KHR',
            total_amount: 12000,
            payment_count: 1
          }
        ]];
      }
      if (sql.includes('FROM units u')) {
        return [[
          { status: 'occupied', unit_count: 3 },
          { status: 'vacant', unit_count: 2 },
          { status: 'inactive', unit_count: 1 }
        ]];
      }
      if (sql.includes('FROM invoices i')) {
        return [[
          { status: 'paid', invoice_count: 4 },
          { status: 'pending', invoice_count: 2 },
          { status: 'overdue', invoice_count: 1 }
        ]];
      }
      if (sql.includes('GROUP BY i.currency')) {
        return [[
          { currency: 'USD', total_amount: 25000, payment_count: 2 },
          { currency: 'KHR', total_amount: 12000, payment_count: 1 }
        ]];
      }
      if (sql.includes('FROM maintenance_requests mr')) {
        return [[
          { status: 'open', request_count: 2 },
          { status: 'assigned', request_count: 1 },
          { status: 'in_progress', request_count: 1 }
        ]];
      }
      return [[]];
    }
  };
}

test('dashboard repository aggregates owner data', async () => {
  const repository =
    createDashboardRepository(createFakePool());
  const dashboard =
    await repository.getOwnerDashboard(1);
  assert.equal(dashboard.units.occupied, 3);
  assert.equal(dashboard.invoices.overdue, 1);
  assert.equal(dashboard.maintenance.open, 2);
});

test('dashboard repository returns current-month income by currency', async () => {
  const repository =
    createDashboardRepository(createFakePool());
  const dashboard =
    await repository.getOwnerDashboard(1);

  assert.deepEqual(dashboard.monthlyIncome, [
    { currency: 'USD', totalAmount: 25000, paymentCount: 2 },
    { currency: 'KHR', totalAmount: 12000, paymentCount: 1 }
  ]);
});

test('income report groups totals by currency and preserves total count', async () => {
  const repository =
    createDashboardRepository(createFakePool());
  const report = await repository.getIncome(
    1,
    '2026-01-01',
    '2026-01-31'
  );
  assert.equal(report.incomeCents, 912000);
  assert.equal(report.paymentCount, 4);
  assert.deepEqual(report.incomeByCurrency, [
    { currency: 'USD', totalAmount: 900000, paymentCount: 3 },
    { currency: 'KHR', totalAmount: 12000, paymentCount: 1 }
  ]);
});

test('monthly income is grouped by month and currency', async () => {
  const repository =
    createDashboardRepository(createFakePool());
  const months = await repository.getMonthlyIncome(1, 6);

  assert.deepEqual(months, [
    {
      month: '2026-01',
      currency: 'USD',
      totalAmount: 25000,
      paymentCount: 2
    },
    {
      month: '2026-01',
      currency: 'KHR',
      totalAmount: 12000,
      paymentCount: 1
    }
  ]);
});

test('monthly income rejects invalid month counts', async () => {
  const repository =
    createDashboardRepository(createFakePool());
  await assert.rejects(
    repository.getMonthlyIncome(1, 25),
    { code: 'VALIDATION_ERROR' }
  );
});

test('protected dashboard routes require session', async () => {
  const app = createApp({
    dashboardRepository:
      createDashboardRepository(createFakePool()),
    ownerRepository: {
      async findById() {
        return { id: 1, status: 'active' };
      }
    },
    sessionSecret: secret
  });
  const missing = await request(app).get('/api/dashboard');
  assert.equal(missing.status, 401);
  const owner = await request(app)
    .get('/api/dashboard')
    .set('Cookie', authCookie(1));
  assert.equal(owner.status, 200);
  assert.equal(owner.body.data.units.occupied, 3);

  const monthlyIncome = await request(app)
    .get('/api/reports/income/monthly?months=6')
    .set('Cookie', authCookie(1));
  assert.equal(monthlyIncome.status, 200);
  assert.equal(monthlyIncome.body.data.months.length, 2);
});
