import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { BillingPeriodRepositoryError } from '../src/repositories/billing-period-repository.js';

const secret = 'billing-period-api-secret';

function authCookie(ownerId) {
  const token = createSessionToken(ownerId, secret, Date.now() + 60_000);
  return `${SESSION_COOKIE_NAME}=${token}`;
}

function createOwnerRepository() {
  return {
    async findById(id) {
      if (Number(id) === 1 || Number(id) === 2) {
        return {
          id: Number(id),
          name: `Owner ${id}`,
          status: 'active'
        };
      }
      return null;
    }
  };
}

function createBillingPeriodRepository() {
  const periods = [
    {
      id: 1,
      leaseId: 1,
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      dueDate: '2026-02-05',
      status: 'draft'
    }
  ];

  return {
    async listByOwner(ownerId) {
      return ownerId === 1 ? periods : [];
    },
    async findByOwner(ownerId, periodId) {
      if (ownerId !== 1) {
        return null;
      }
      return periods.find((period) =>
        period.id === Number(periodId)
      ) ?? null;
    },
    async create(ownerId, input) {
      if (!input.leaseId) {
        throw new BillingPeriodRepositoryError(
          'VALIDATION_ERROR',
          'Lease ID is required'
        );
      }
      if (ownerId === 1 && Number(input.leaseId) === 2) {
        throw new BillingPeriodRepositoryError(
          'FORBIDDEN',
          'Lease is not owned by this owner'
        );
      }
      if (
        periods.some((period) =>
          period.leaseId === Number(input.leaseId) &&
          input.periodStart < period.periodEnd &&
          period.periodStart < input.periodEnd
        )
      ) {
        throw new BillingPeriodRepositoryError(
          'BILLING_PERIOD_OVERLAP',
          'Billing period overlaps an existing period'
        );
      }
      const period = {
        id: periods.length + 1,
        leaseId: Number(input.leaseId),
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        dueDate: input.dueDate,
        status: input.status || 'draft'
      };
      periods.push(period);
      return period;
    },
    async update(ownerId, periodId, input) {
      const period = await this.findByOwner(ownerId, periodId);
      if (!period) {
        return null;
      }
      Object.assign(period, input);
      return period;
    }
  };
}

function createAppForTest() {
  return createApp({
    ownerRepository: createOwnerRepository(),
    billingPeriodRepository: createBillingPeriodRepository(),
    sessionSecret: secret
  });
}

test('billing period routes reject missing session', async () => {
  const response = await request(createAppForTest())
    .get('/api/billing-periods');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('owner can list own billing periods', async () => {
  const response = await request(createAppForTest())
    .get('/api/billing-periods')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 200);
  assert.equal(response.body.data.billingPeriods.length, 1);
  assert.equal(response.body.data.billingPeriods[0].leaseId, 1);
});

test('owner can create billing period', async () => {
  const response = await request(createAppForTest())
    .post('/api/billing-periods')
    .set('Cookie', authCookie(1))
    .send({
      leaseId: 1,
      periodStart: '2026-03-01',
      periodEnd: '2026-03-31',
      dueDate: '2026-04-05',
      status: 'draft'
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.billingPeriod.leaseId, 1);
  assert.equal(response.body.data.billingPeriod.status, 'draft');
});

test('cross-owner lease returns FORBIDDEN', async () => {
  const response = await request(createAppForTest())
    .post('/api/billing-periods')
    .set('Cookie', authCookie(1))
    .send({
      leaseId: 2,
      periodStart: '2026-03-01',
      periodEnd: '2026-03-31',
      dueDate: '2026-04-05'
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'FORBIDDEN');
});

test('overlapping billing period returns BILLING_PERIOD_OVERLAP', async () => {
  const response = await request(createAppForTest())
    .post('/api/billing-periods')
    .set('Cookie', authCookie(1))
    .send({
      leaseId: 1,
      periodStart: '2026-01-15',
      periodEnd: '2026-02-15',
      dueDate: '2026-02-20'
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'BILLING_PERIOD_OVERLAP');
});

test('owner cannot view another owner billing period', async () => {
  const response = await request(createAppForTest())
    .get('/api/billing-periods/99')
    .set('Cookie', authCookie(2));

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});
