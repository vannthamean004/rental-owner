import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { TenantRepositoryError } from '../src/repositories/tenant-repository.js';
import { LeaseRepositoryError } from '../src/repositories/lease-repository.js';

const secret = 'tenant-lease-isolation-secret';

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

function createTenantRepository() {
  const tenants = [
    {
      id: 1,
      ownerId: 1,
      fullName: 'Tenant A',
      phone: '012345678',
      email: 'tenant-a@example.com',
      status: 'active'
    },
    {
      id: 2,
      ownerId: 2,
      fullName: 'Tenant B',
      phone: '098765432',
      email: 'tenant-b@example.com',
      status: 'active'
    }
  ];

  return {
    async listByOwner(ownerId) {
      return tenants.filter((tenant) => tenant.ownerId === ownerId);
    },
    async create(ownerId, input) {
      if (!input.fullName) {
        throw new TenantRepositoryError(
          'VALIDATION_ERROR',
          'Full name is required'
        );
      }
      const tenant = {
        id: tenants.length + 1,
        ownerId,
        fullName: input.fullName,
        phone: input.phone ?? null,
        email: input.email ?? null,
        status: input.status || 'active'
      };
      tenants.push(tenant);
      return tenant;
    },
    async findByOwner(ownerId, tenantId) {
      return tenants.find((tenant) =>
        tenant.ownerId === ownerId &&
        tenant.id === Number(tenantId)
      ) ?? null;
    },
    async update(ownerId, tenantId, input) {
      const tenant = await this.findByOwner(ownerId, tenantId);
      if (!tenant) {
        return null;
      }
      Object.assign(tenant, input);
      return tenant;
    }
  };
}

function createLeaseRepository() {
  const leases = [
    {
      id: 1,
      tenantId: 1,
      unitId: 1,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      monthlyRent: 250000,
      depositAmount: 500000,
      status: 'active'
    },
    {
      id: 2,
      tenantId: 2,
      unitId: 2,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      monthlyRent: 300000,
      depositAmount: 600000,
      status: 'active'
    }
  ];

  return {
    async listByOwner(ownerId) {
      const ownedTenantIds = ownerId === 1 ? [1] : [2];
      const ownedUnitIds = ownerId === 1 ? [1] : [2];
      return leases.filter((lease) =>
        ownedTenantIds.includes(lease.tenantId) &&
        ownedUnitIds.includes(lease.unitId)
      );
    },
    async create(ownerId, input) {
      const ownedTenantIds = ownerId === 1 ? [1] : [2];
      const ownedUnitIds = ownerId === 1 ? [1] : [2];
      if (!ownedTenantIds.includes(Number(input.tenantId))) {
        throw new LeaseRepositoryError(
          'FORBIDDEN',
          'Tenant is not owned by this owner'
        );
      }
      if (!ownedUnitIds.includes(Number(input.unitId))) {
        throw new LeaseRepositoryError(
          'FORBIDDEN',
          'Unit is not owned by this owner'
        );
      }
      const lease = {
        id: leases.length + 1,
        tenantId: Number(input.tenantId),
        unitId: Number(input.unitId),
        startDate: input.startDate,
        endDate: input.endDate,
        monthlyRent: Number(input.monthlyRent ?? 0),
        depositAmount: Number(input.depositAmount ?? 0),
        status: input.status || 'draft'
      };
      leases.push(lease);
      return lease;
    },
    async findByOwner(ownerId, leaseId) {
      const ownedTenantIds = ownerId === 1 ? [1] : [2];
      const ownedUnitIds = ownerId === 1 ? [1] : [2];
      return leases.find((lease) =>
        ownedTenantIds.includes(lease.tenantId) &&
        ownedUnitIds.includes(lease.unitId) &&
        lease.id === Number(leaseId)
      ) ?? null;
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

function createIsolationPool() {
  return {
    async query(sql) {
      if (sql.includes('FROM tenants')) {
        return [[{ id: 1 }]];
      }
      if (sql.includes('FROM units u')) {
        return [[{ id: 1, status: 'vacant' }]];
      }
      if (sql.includes('FROM leases')) {
        return [[]];
      }
      return [[]];
    }
  };
}

function createIsolationApp() {
  return createApp({
    ownerRepository: createOwnerRepository(),
    tenantRepository: createTenantRepository(),
    leaseRepository: createLeaseRepository(),
    pool: createIsolationPool(),
    sessionSecret: secret
  });
}

test('Owner A cannot list Owner B tenants or leases', async () => {
  const app = createIsolationApp();

  const tenants = await request(app)
    .get('/api/tenants')
    .set('Cookie', authCookie(1));
  const leases = await request(app)
    .get('/api/leases')
    .set('Cookie', authCookie(1));

  assert.equal(tenants.status, 200);
  assert.equal(tenants.body.data.tenants.length, 1);
  assert.equal(tenants.body.data.tenants[0].ownerId, 1);
  assert.equal(leases.status, 200);
  assert.equal(leases.body.data.leases.length, 1);
  assert.equal(leases.body.data.leases[0].tenantId, 1);
  assert.equal(leases.body.data.leases[0].unitId, 1);
});

test('Owner A cannot view Owner B tenant or lease', async () => {
  const app = createIsolationApp();

  const tenant = await request(app)
    .get('/api/tenants/2')
    .set('Cookie', authCookie(1));
  const lease = await request(app)
    .get('/api/leases/2')
    .set('Cookie', authCookie(1));

  assert.equal(tenant.status, 404);
  assert.equal(tenant.body.error.code, 'NOT_FOUND');
  assert.equal(tenant.body.data, null);
  assert.equal(lease.status, 404);
  assert.equal(lease.body.error.code, 'NOT_FOUND');
  assert.equal(lease.body.data, null);
});

test('Owner A cannot update Owner B tenant or lease', async () => {
  const app = createIsolationApp();

  const tenant = await request(app)
    .patch('/api/tenants/2')
    .set('Cookie', authCookie(1))
    .send({ fullName: 'Hacked Tenant' });
  const lease = await request(app)
    .patch('/api/leases/2')
    .set('Cookie', authCookie(1))
    .send({ status: 'terminated' });

  assert.equal(tenant.status, 404);
  assert.equal(tenant.body.data, null);
  assert.equal(lease.status, 404);
  assert.equal(lease.body.data, null);
});

test('Owner A cannot create tenant/lease using Owner B tenant or unit', async () => {
  const app = createIsolationApp();

  const tenant = await request(app)
    .post('/api/tenants')
    .set('Cookie', authCookie(1))
    .send({
      fullName: 'Owned Tenant',
      status: 'active'
    });
  assert.equal(tenant.status, 201);

  const lease = await request(app)
    .post('/api/leases')
    .set('Cookie', authCookie(1))
    .send({
      tenantId: 2,
      unitId: 2,
      startDate: '2027-01-01',
      endDate: '2027-12-31'
    });

  assert.equal(lease.status, 403);
  assert.equal(lease.body.error.code, 'FORBIDDEN');
});

test('Owner A cannot terminate Owner B lease', async () => {
  const app = createIsolationApp();

  const response = await request(app)
    .post('/api/leases/2/terminate')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
  assert.equal(response.body.data, null);
});
