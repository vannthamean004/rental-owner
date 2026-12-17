import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { LeaseRepositoryError } from '../src/repositories/lease-repository.js';

const secret = 'lease-api-test-secret';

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

function createLeaseRepository() {
  const leases = [];

  return {
    async listByOwner(ownerId) {
      return ownerId === 1 ? leases : [];
    },
    async create(ownerId, input) {
      if (!input.tenantId || !input.unitId) {
        throw new LeaseRepositoryError(
          'VALIDATION_ERROR',
          'Tenant and unit are required'
        );
      }
      const lease = {
        id: leases.length + 1,
        tenantId: Number(input.tenantId),
        unitId: Number(input.unitId),
        startDate: input.startDate,
        endDate: input.endDate ?? null,
        monthlyRent: Number(input.monthlyRent ?? 0),
        depositAmount: Number(input.depositAmount ?? 0),
        status: input.status || 'draft'
      };
      leases.push(lease);
      return lease;
    },
    async findByOwner(ownerId, leaseId) {
      if (ownerId !== 1) {
        return null;
      }
      return leases.find((lease) => lease.id === Number(leaseId)) ?? null;
    },
    async update(ownerId, leaseId, input) {
      const lease = await this.findByOwner(ownerId, leaseId);
      if (!lease) {
        return null;
      }
      Object.assign(lease, input);
      return lease;
    },
    async terminate(ownerId, leaseId) {
      const lease = await this.findByOwner(ownerId, leaseId);
      if (!lease) {
        return null;
      }
      lease.status = 'terminated';
      return lease;
    }
  };
}

function createFakePool(overrides = {}) {
  return {
    async query(sql) {
      if (sql.includes('FROM tenants')) {
        return [overrides.tenantMissing ? [] : [{ id: 1 }]];
      }
      if (sql.includes('FROM units u')) {
        return [
          overrides.unitMissing
            ? []
            : [{ id: 1, status: overrides.inactiveUnit ? 'inactive' : 'vacant' }]
        ];
      }
      if (sql.includes('FROM leases')) {
        return [
          overrides.overlap
            ? [{
                id: 10,
                unit_id: 1,
                start_date: '2026-01-01',
                end_date: '2026-06-30',
                status: 'active'
              }]
            : []
        ];
      }
      return [[]];
    }
  };
}

function createAppForTest(poolOverrides = {}) {
  return createApp({
    ownerRepository: createOwnerRepository(),
    leaseRepository: createLeaseRepository(),
    pool: createFakePool(poolOverrides),
    sessionSecret: secret
  });
}

test('lease routes reject requests without session', async () => {
  const response = await request(createAppForTest())
    .get('/api/leases');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('owner can create valid lease', async () => {
  const response = await request(createAppForTest())
    .post('/api/leases')
    .set('Cookie', authCookie(1))
    .send({
      tenantId: 1,
      unitId: 1,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      monthlyRent: 250000,
      depositAmount: 500000,
      status: 'draft'
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.lease.tenantId, 1);
  assert.equal(response.body.data.lease.unitId, 1);
});

test('owner can create an ongoing lease without an end date', async () => {
  const response = await request(createAppForTest())
    .post('/api/leases')
    .set('Cookie', authCookie(1))
    .send({
      tenantId: 1,
      unitId: 1,
      startDate: '2026-01-01',
      monthlyRent: 250000,
      status: 'active'
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.lease.endDate, null);
});

test('lease overlap returns LEASE_OVERLAP', async () => {
  const response = await request(createAppForTest({ overlap: true }))
    .post('/api/leases')
    .set('Cookie', authCookie(1))
    .send({
      tenantId: 1,
      unitId: 1,
      startDate: '2026-05-01',
      endDate: '2026-12-31'
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'LEASE_OVERLAP');
});

test('inactive unit returns UNIT_NOT_AVAILABLE', async () => {
  const response = await request(createAppForTest({ inactiveUnit: true }))
    .post('/api/leases')
    .set('Cookie', authCookie(1))
    .send({
      tenantId: 1,
      unitId: 1,
      startDate: '2026-01-01',
      endDate: '2026-12-31'
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'UNIT_NOT_AVAILABLE');
});

test('missing unit returns UNIT_NOT_AVAILABLE', async () => {
  const response = await request(createAppForTest({ unitMissing: true }))
    .post('/api/leases')
    .set('Cookie', authCookie(1))
    .send({
      tenantId: 1,
      unitId: 1,
      startDate: '2026-01-01',
      endDate: '2026-12-31'
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'UNIT_NOT_AVAILABLE');
});

test('reversed date range returns VALIDATION_ERROR', async () => {
  const response = await request(createAppForTest())
    .post('/api/leases')
    .set('Cookie', authCookie(1))
    .send({
      tenantId: 1,
      unitId: 1,
      startDate: '2026-12-31',
      endDate: '2026-01-01'
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('owner can view and update own lease', async () => {
  const app = createAppForTest();

  await request(app)
    .post('/api/leases')
    .set('Cookie', authCookie(1))
    .send({
      tenantId: 1,
      unitId: 1,
      startDate: '2027-01-01',
      endDate: '2027-12-31'
    });

  const view = await request(app)
    .get('/api/leases/1')
    .set('Cookie', authCookie(1));
  const update = await request(app)
    .patch('/api/leases/1')
    .set('Cookie', authCookie(1))
    .send({
      monthlyRent: 275000,
      status: 'active'
    });

  assert.equal(view.status, 200);
  assert.equal(update.status, 200);
  assert.equal(update.body.data.lease.monthlyRent, 275000);
});

test('owner cannot view or update another owner lease', async () => {
  const app = createAppForTest();
  const view = await request(app)
    .get('/api/leases/1')
    .set('Cookie', authCookie(2));
  const update = await request(app)
    .patch('/api/leases/1')
    .set('Cookie', authCookie(2))
    .send({ status: 'active' });

  assert.equal(view.status, 404);
  assert.equal(update.status, 404);
});
