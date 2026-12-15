import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { BuildingRepositoryError } from '../src/repositories/building-repository.js';

const secret = 'building-api-test-secret';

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

function createBuildingRepository() {
  const buildings = [
    {
      id: 1,
      propertyId: 1,
      name: 'Building A',
      floorCount: 3,
      status: 'active'
    },
    {
      id: 2,
      propertyId: 2,
      name: 'Building B',
      floorCount: 2,
      status: 'active'
    }
  ];

  return {
    async listByOwner(ownerId) {
      const ownedPropertyIds = ownerId === 1 ? [1] : [2];
      return buildings.filter((building) =>
        ownedPropertyIds.includes(building.propertyId)
      );
    },
    async create(ownerId, input) {
      if (!input.name) {
        throw new BuildingRepositoryError(
          'VALIDATION_ERROR',
          'Building name is required'
        );
      }
      const propertyId = Number(input.propertyId);
      const ownedPropertyIds = ownerId === 1 ? [1] : [2];
      if (!ownedPropertyIds.includes(propertyId)) {
        throw new BuildingRepositoryError(
          'FORBIDDEN',
          'Building property is not owned by this owner'
        );
      }
      const building = {
        id: buildings.length + 1,
        propertyId,
        name: input.name,
        floorCount:
          input.floorCount === undefined ? null : Number(input.floorCount),
        status: input.status || 'active'
      };
      buildings.push(building);
      return building;
    },
    async findByOwner(ownerId, buildingId) {
      const ownedPropertyIds = ownerId === 1 ? [1] : [2];
      return buildings.find((building) =>
        ownedPropertyIds.includes(building.propertyId) &&
        building.id === Number(buildingId)
      ) ?? null;
    },
    async update(ownerId, buildingId, input) {
      const building = await this.findByOwner(ownerId, buildingId);
      if (!building) {
        return null;
      }
      if (
        input.propertyId !== undefined &&
        Number(input.propertyId) !== building.propertyId
      ) {
        const ownedPropertyIds = ownerId === 1 ? [1] : [2];
        if (!ownedPropertyIds.includes(Number(input.propertyId))) {
          throw new BuildingRepositoryError(
            'FORBIDDEN',
            'Building property is not owned by this owner'
          );
        }
      }
      Object.assign(building, input);
      return building;
    }
  };
}

function createAppForTest() {
  return createApp({
    ownerRepository: createOwnerRepository(),
    buildingRepository: createBuildingRepository(),
    sessionSecret: secret
  });
}

function authCookie(ownerId) {
  const token = createSessionToken(ownerId, secret, Date.now() + 60_000);
  return `${SESSION_COOKIE_NAME}=${token}`;
}

test('building routes reject requests without session', async () => {
  const response = await request(createAppForTest())
    .get('/api/buildings');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('owner can list only own buildings', async () => {
  const response = await request(createAppForTest())
    .get('/api/buildings')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 200);
  assert.equal(response.body.data.buildings.length, 1);
  assert.equal(response.body.data.buildings[0].name, 'Building A');
});

test('owner can create building under owned property', async () => {
  const response = await request(createAppForTest())
    .post('/api/buildings')
    .set('Cookie', authCookie(1))
    .send({
      propertyId: 1,
      name: 'Building C',
      floorCount: 4,
      status: 'active'
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.building.propertyId, 1);
  assert.equal(response.body.data.building.name, 'Building C');
});

test('owner cannot create building under another owner property', async () => {
  const response = await request(createAppForTest())
    .post('/api/buildings')
    .set('Cookie', authCookie(1))
    .send({
      propertyId: 2,
      name: 'Building C'
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'FORBIDDEN');
});

test('owner cannot view another owner building', async () => {
  const response = await request(createAppForTest())
    .get('/api/buildings/2')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});

test('owner can update own building', async () => {
  const response = await request(createAppForTest())
    .patch('/api/buildings/1')
    .set('Cookie', authCookie(1))
    .send({
      name: 'Building Updated',
      floorCount: 5,
      status: 'inactive'
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.building.name, 'Building Updated');
  assert.equal(response.body.data.building.floorCount, 5);
});

test('owner cannot update another owner building', async () => {
  const response = await request(createAppForTest())
    .patch('/api/buildings/2')
    .set('Cookie', authCookie(1))
    .send({
      name: 'Hacked Building'
    });

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});
