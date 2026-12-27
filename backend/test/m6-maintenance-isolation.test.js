import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import {
  MaintenanceRequestRepositoryError
} from '../src/repositories/maintenance-request-repository.js';

const secret = 'm6-maintenance-isolation-secret';

function authCookie(ownerId) {
  const token =
    createSessionToken(ownerId, secret, Date.now() + 60_000);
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

function createMaintenanceRepository() {
  const requests = [
    {
      id: 1,
      tenantId: 10,
      unitId: 5,
      description: 'Owner 1 leak',
      status: 'open',
      assignedTo: null,
      resolution: null,
      expense: 0
    },
    {
      id: 2,
      tenantId: 20,
      unitId: 6,
      description: 'Owner 2 leak',
      status: 'open',
      assignedTo: null,
      resolution: null,
      expense: 0
    }
  ];
  return {
    requests,
    async listByOwner(ownerId) {
      return ownerId === 1
        ? [requests[0]]
        : [requests[1]];
    },
    async findByOwner(ownerId, requestId) {
      return requests.find((item) =>
        item.id === Number(requestId) &&
        (ownerId === 1 ? item.id === 1 : item.id === 2)
      ) || null;
    },
    async createForTenant(tenantId, input) {
      return {
        id: 3,
        tenantId: Number(tenantId),
        unitId: 7,
        description: input.description,
        imageUrl: input.imageUrl,
        status: 'open',
        assignedTo: null,
        resolution: null,
        expense: 0
      };
    },
    async createByOwner(ownerId, tenantId, input) {
      if (Number(ownerId) !== 1 || Number(tenantId) !== 10) {
        throw new MaintenanceRequestRepositoryError(
          'LEASE_NOT_FOUND',
          'Active tenant lease not found'
        );
      }
      return {
        id: 3,
        tenantId: 10,
        unitId: 5,
        description: input.description,
        status: 'open',
        assignedTo: null,
        resolution: null,
        expense: 0
      };
    },
    async update(ownerId, requestId, input) {
      const request =
        await this.findByOwner(ownerId, requestId);
      if (!request) return null;
      if (input.status) request.status = input.status;
      if (input.assignedTo !== undefined) {
        request.assignedTo = input.assignedTo;
      }
      if (input.resolution !== undefined) {
        request.resolution = input.resolution;
      }
      if (input.expense !== undefined) {
        request.expense = Number(input.expense);
      }
      return request;
    }
  };
}

test('owner cannot list or view another owner maintenance request', async () => {
  const app = createApp({
    ownerRepository: createOwnerRepository(),
    maintenanceRequestRepository:
      createMaintenanceRepository(),
    sessionSecret: secret
  });
  const list = await request(app)
    .get('/api/maintenance-requests')
    .set('Cookie', authCookie(1));
  const crossOwner = await request(app)
    .get('/api/maintenance-requests/2')
    .set('Cookie', authCookie(1));
  assert.equal(list.status, 200);
  assert.equal(list.body.data.requests[0].id, 1);
  assert.equal(crossOwner.status, 404);
});

test('owner cannot update another owner maintenance request', async () => {
  const app = createApp({
    ownerRepository: createOwnerRepository(),
    maintenanceRequestRepository:
      createMaintenanceRepository(),
    sessionSecret: secret
  });
  const response = await request(app)
    .patch('/api/maintenance-requests/2')
    .set('Cookie', authCookie(1))
    .send({
      status: 'in_progress',
      expense: 5000
    });
  assert.equal(response.status, 404);
});

test('maintenance status notifications are sent only when status changes', async () => {
  const notified = [];
  const app = createApp({
    ownerRepository: createOwnerRepository(),
    maintenanceRequestRepository:
      createMaintenanceRepository(),
    telegramNotificationService: {
      async notifyMaintenanceStatusChanged(maintenanceRequest) {
        notified.push(maintenanceRequest.status);
      }
    },
    sessionSecret: secret
  });
  const unchanged = await request(app)
    .patch('/api/maintenance-requests/1')
    .set('Cookie', authCookie(1))
    .send({ expense: 1000 });
  const changed = await request(app)
    .patch('/api/maintenance-requests/1')
    .set('Cookie', authCookie(1))
    .send({ status: 'in_progress' });

  assert.equal(unchanged.status, 200);
  assert.equal(changed.status, 200);
  assert.deepEqual(notified, ['in_progress']);
});

test('owner can create maintenance requests only for a leased tenant they own', async () => {
  const app = createApp({
    ownerRepository: createOwnerRepository(),
    maintenanceRequestRepository:
      createMaintenanceRepository(),
    sessionSecret: secret
  });
  const created = await request(app)
    .post('/api/maintenance-requests')
    .set('Cookie', authCookie(1))
    .send({
      tenantId: 10,
      description: 'Repair the kitchen tap'
    });
  const rejected = await request(app)
    .post('/api/maintenance-requests')
    .set('Cookie', authCookie(1))
    .send({
      tenantId: 20,
      description: 'Attempt to access another owner tenant'
    });

  assert.equal(created.status, 201);
  assert.equal(created.body.data.request.tenantId, 10);
  assert.equal(rejected.status, 400);
});
