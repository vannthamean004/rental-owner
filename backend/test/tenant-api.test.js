import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { TenantRepositoryError } from '../src/repositories/tenant-repository.js';

const secret = 'tenant-api-test-secret';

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
      if (
        input.email &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)
      ) {
        throw new TenantRepositoryError(
          'VALIDATION_ERROR',
          'Invalid tenant email'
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
      if (
        input.status &&
        !['active', 'inactive'].includes(input.status)
      ) {
        throw new TenantRepositoryError(
          'VALIDATION_ERROR',
          'Invalid tenant status'
        );
      }
      Object.assign(tenant, input);
      return tenant;
    }
  };
}

function createAppForTest() {
  return createApp({
    ownerRepository: createOwnerRepository(),
    tenantRepository: createTenantRepository(),
    sessionSecret: secret
  });
}

function authCookie(ownerId) {
  const token = createSessionToken(ownerId, secret, Date.now() + 60_000);
  return `${SESSION_COOKIE_NAME}=${token}`;
}

test('tenant routes reject requests without session', async () => {
  const response = await request(createAppForTest())
    .get('/api/tenants');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('owner can list only own tenants', async () => {
  const response = await request(createAppForTest())
    .get('/api/tenants')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 200);
  assert.equal(response.body.data.tenants.length, 1);
  assert.equal(response.body.data.tenants[0].ownerId, 1);
});

test('owner can create tenant', async () => {
  const response = await request(createAppForTest())
    .post('/api/tenants')
    .set('Cookie', authCookie(1))
    .send({
      fullName: 'Tenant C',
      phone: '012345678',
      email: 'tenant-c@example.com',
      status: 'active'
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.tenant.ownerId, 1);
  assert.equal(response.body.data.tenant.fullName, 'Tenant C');
});

test('invalid tenant email returns VALIDATION_ERROR', async () => {
  const response = await request(createAppForTest())
    .post('/api/tenants')
    .set('Cookie', authCookie(1))
    .send({
      fullName: 'Tenant C',
      email: 'invalid-email'
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('owner cannot view another owner tenant', async () => {
  const response = await request(createAppForTest())
    .get('/api/tenants/2')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});

test('owner can update own tenant', async () => {
  const response = await request(createAppForTest())
    .patch('/api/tenants/1')
    .set('Cookie', authCookie(1))
    .send({
      fullName: 'Tenant Updated',
      status: 'inactive'
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.tenant.fullName, 'Tenant Updated');
  assert.equal(response.body.data.tenant.status, 'inactive');
});

test('owner cannot update another owner tenant', async () => {
  const response = await request(createAppForTest())
    .patch('/api/tenants/2')
    .set('Cookie', authCookie(1))
    .send({
      fullName: 'Hacked Tenant'
    });

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});
