import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { UnitRepositoryError } from '../src/repositories/unit-repository.js';

const secret = 'unit-api-test-secret';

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

function createUnitRepository() {
  const units = [
    {
      id: 1,
      buildingId: 1,
      unitNumber: 'A-101',
      rentalPrice: 250000,
      status: 'vacant'
    },
    {
      id: 2,
      buildingId: 2,
      unitNumber: 'B-201',
      rentalPrice: 300000,
      status: 'occupied'
    }
  ];

  return {
    async listByOwner(ownerId) {
      const ownedBuildingIds = ownerId === 1 ? [1] : [2];
      return units.filter((unit) =>
        ownedBuildingIds.includes(unit.buildingId)
      );
    },
    async create(ownerId, input) {
      if (!input.unitNumber) {
        throw new UnitRepositoryError(
          'VALIDATION_ERROR',
          'Unit number is required'
        );
      }
      const ownedBuildingIds = ownerId === 1 ? [1] : [2];
      const buildingId = Number(input.buildingId);
      if (!ownedBuildingIds.includes(buildingId)) {
        throw new UnitRepositoryError(
          'FORBIDDEN',
          'Building is not owned by this owner'
        );
      }
      if (
        input.status &&
        !['vacant', 'occupied', 'inactive'].includes(input.status)
      ) {
        throw new UnitRepositoryError(
          'VALIDATION_ERROR',
          'Invalid unit status'
        );
      }
      if (
        units.some((unit) =>
          unit.buildingId === buildingId &&
          unit.unitNumber === input.unitNumber
        )
      ) {
        throw new UnitRepositoryError(
          'UNIT_NUMBER_EXISTS',
          'Unit number already exists in this building'
        );
      }

      const unit = {
        id: units.length + 1,
        buildingId,
        unitNumber: input.unitNumber,
        rentalPrice: Number(input.rentalPrice ?? 0),
        status: input.status || 'vacant'
      };
      units.push(unit);
      return unit;
    },
    async findByOwner(ownerId, unitId) {
      const ownedBuildingIds = ownerId === 1 ? [1] : [2];
      return units.find((unit) =>
        ownedBuildingIds.includes(unit.buildingId) &&
        unit.id === Number(unitId)
      ) ?? null;
    },
    async update(ownerId, unitId, input) {
      const unit = await this.findByOwner(ownerId, unitId);
      if (!unit) {
        return null;
      }
      if (
        input.buildingId !== undefined &&
        Number(input.buildingId) !== unit.buildingId
      ) {
        const ownedBuildingIds = ownerId === 1 ? [1] : [2];
        if (!ownedBuildingIds.includes(Number(input.buildingId))) {
          throw new UnitRepositoryError(
            'FORBIDDEN',
            'Building is not owned by this owner'
          );
        }
      }
      if (
        input.status &&
        !['vacant', 'occupied', 'inactive'].includes(input.status)
      ) {
        throw new UnitRepositoryError(
          'VALIDATION_ERROR',
          'Invalid unit status'
        );
      }
      Object.assign(unit, input);
      return unit;
    }
  };
}

function createAppForTest() {
  return createApp({
    ownerRepository: createOwnerRepository(),
    unitRepository: createUnitRepository(),
    sessionSecret: secret
  });
}

function authCookie(ownerId) {
  const token = createSessionToken(ownerId, secret, Date.now() + 60_000);
  return `${SESSION_COOKIE_NAME}=${token}`;
}

test('unit routes reject requests without session', async () => {
  const response = await request(createAppForTest())
    .get('/api/units');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('owner can list only own units', async () => {
  const response = await request(createAppForTest())
    .get('/api/units')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 200);
  assert.equal(response.body.data.units.length, 1);
  assert.equal(response.body.data.units[0].unitNumber, 'A-101');
});

test('owner can create unit under owned building', async () => {
  const response = await request(createAppForTest())
    .post('/api/units')
    .set('Cookie', authCookie(1))
    .send({
      buildingId: 1,
      unitNumber: 'A-102',
      rentalPrice: 260000,
      status: 'vacant'
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.unit.buildingId, 1);
  assert.equal(response.body.data.unit.unitNumber, 'A-102');
});

test('invalid unit status returns VALIDATION_ERROR', async () => {
  const response = await request(createAppForTest())
    .post('/api/units')
    .set('Cookie', authCookie(1))
    .send({
      buildingId: 1,
      unitNumber: 'A-102',
      rentalPrice: 260000,
      status: 'deleted'
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('owner cannot create unit under another owner building', async () => {
  const response = await request(createAppForTest())
    .post('/api/units')
    .set('Cookie', authCookie(1))
    .send({
      buildingId: 2,
      unitNumber: 'A-102',
      rentalPrice: 260000
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'FORBIDDEN');
});

test('owner cannot view another owner unit', async () => {
  const response = await request(createAppForTest())
    .get('/api/units/2')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});

test('owner can update own unit', async () => {
  const response = await request(createAppForTest())
    .patch('/api/units/1')
    .set('Cookie', authCookie(1))
    .send({
      unitNumber: 'A-103',
      rentalPrice: 275000,
      status: 'occupied'
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.unit.unitNumber, 'A-103');
  assert.equal(response.body.data.unit.status, 'occupied');
});

test('duplicate unit number returns UNIT_NUMBER_EXISTS', async () => {
  const response = await request(createAppForTest())
    .post('/api/units')
    .set('Cookie', authCookie(1))
    .send({
      buildingId: 1,
      unitNumber: 'A-101',
      rentalPrice: 260000
    });

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'UNIT_NUMBER_EXISTS');
});
