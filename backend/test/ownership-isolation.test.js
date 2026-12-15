import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { PropertyRepositoryError } from '../src/repositories/property-repository.js';
import { BuildingRepositoryError } from '../src/repositories/building-repository.js';
import { UnitRepositoryError } from '../src/repositories/unit-repository.js';

const secret = 'ownership-isolation-secret';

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

function createPropertyRepository() {
  const properties = [
    { id: 1, ownerId: 1, name: 'Owner A House', address: 'A Street', status: 'active' },
    { id: 2, ownerId: 2, name: 'Owner B House', address: 'B Street', status: 'active' }
  ];

  return {
    async listByOwner(ownerId) {
      return properties.filter((property) => property.ownerId === ownerId);
    },
    async findByOwner(ownerId, propertyId) {
      return properties.find((property) =>
        property.ownerId === ownerId &&
        property.id === Number(propertyId)
      ) ?? null;
    },
    async update(ownerId, propertyId, input) {
      const property = await this.findByOwner(ownerId, propertyId);
      if (!property) {
        return null;
      }
      Object.assign(property, input);
      return property;
    }
  };
}

function createBuildingRepository() {
  const buildings = [
    { id: 1, propertyId: 1, name: 'Building A', floorCount: 3, status: 'active' },
    { id: 2, propertyId: 2, name: 'Building B', floorCount: 2, status: 'active' }
  ];

  return {
    async listByOwner(ownerId) {
      const ownedPropertyIds = ownerId === 1 ? [1] : [2];
      return buildings.filter((building) =>
        ownedPropertyIds.includes(building.propertyId)
      );
    },
    async findByOwner(ownerId, buildingId) {
      const ownedPropertyIds = ownerId === 1 ? [1] : [2];
      return buildings.find((building) =>
        ownedPropertyIds.includes(building.propertyId) &&
        building.id === Number(buildingId)
      ) ?? null;
    },
    async create(ownerId, input) {
      const ownedPropertyIds = ownerId === 1 ? [1] : [2];
      if (!ownedPropertyIds.includes(Number(input.propertyId))) {
        throw new BuildingRepositoryError(
          'FORBIDDEN',
          'Building property is not owned by this owner'
        );
      }
      const building = {
        id: buildings.length + 1,
        propertyId: Number(input.propertyId),
        name: input.name,
        floorCount: input.floorCount ?? null,
        status: input.status || 'active'
      };
      buildings.push(building);
      return building;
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

function createUnitRepository() {
  const units = [
    { id: 1, buildingId: 1, unitNumber: 'A-101', rentalPrice: 250000, status: 'vacant' },
    { id: 2, buildingId: 2, unitNumber: 'B-201', rentalPrice: 300000, status: 'occupied' }
  ];

  return {
    async listByOwner(ownerId) {
      const ownedBuildingIds = ownerId === 1 ? [1] : [2];
      return units.filter((unit) =>
        ownedBuildingIds.includes(unit.buildingId)
      );
    },
    async findByOwner(ownerId, unitId) {
      const ownedBuildingIds = ownerId === 1 ? [1] : [2];
      return units.find((unit) =>
        ownedBuildingIds.includes(unit.buildingId) &&
        unit.id === Number(unitId)
      ) ?? null;
    },
    async create(ownerId, input) {
      const ownedBuildingIds = ownerId === 1 ? [1] : [2];
      if (!ownedBuildingIds.includes(Number(input.buildingId))) {
        throw new UnitRepositoryError(
          'FORBIDDEN',
          'Building is not owned by this owner'
        );
      }
      const unit = {
        id: units.length + 1,
        buildingId: Number(input.buildingId),
        unitNumber: input.unitNumber,
        rentalPrice: Number(input.rentalPrice ?? 0),
        status: input.status || 'vacant'
      };
      units.push(unit);
      return unit;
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
      Object.assign(unit, input);
      return unit;
    }
  };
}

function createIsolationApp() {
  return createApp({
    ownerRepository: createOwnerRepository(),
    propertyRepository: createPropertyRepository(),
    buildingRepository: createBuildingRepository(),
    unitRepository: createUnitRepository(),
    sessionSecret: secret
  });
}

test('Owner A cannot list Owner B property, building or unit data', async () => {
  const app = createIsolationApp();

  const properties = await request(app)
    .get('/api/properties')
    .set('Cookie', authCookie(1));
  const buildings = await request(app)
    .get('/api/buildings')
    .set('Cookie', authCookie(1));
  const units = await request(app)
    .get('/api/units')
    .set('Cookie', authCookie(1));

  assert.equal(properties.status, 200);
  assert.equal(properties.body.data.properties.length, 1);
  assert.equal(properties.body.data.properties[0].ownerId, 1);
  assert.equal(buildings.body.data.buildings.length, 1);
  assert.equal(buildings.body.data.buildings[0].name, 'Building A');
  assert.equal(units.body.data.units.length, 1);
  assert.equal(units.body.data.units[0].unitNumber, 'A-101');
});

test('Owner A cannot view Owner B property, building or unit', async () => {
  const app = createIsolationApp();

  const property = await request(app)
    .get('/api/properties/2')
    .set('Cookie', authCookie(1));
  const building = await request(app)
    .get('/api/buildings/2')
    .set('Cookie', authCookie(1));
  const unit = await request(app)
    .get('/api/units/2')
    .set('Cookie', authCookie(1));

  assert.equal(property.status, 404);
  assert.equal(building.status, 404);
  assert.equal(unit.status, 404);
  assert.equal(property.body.data, null);
  assert.equal(building.body.data, null);
  assert.equal(unit.body.data, null);
});

test('Owner A cannot update Owner B property, building or unit', async () => {
  const app = createIsolationApp();

  const property = await request(app)
    .patch('/api/properties/2')
    .set('Cookie', authCookie(1))
    .send({ name: 'Hacked Property' });
  const building = await request(app)
    .patch('/api/buildings/2')
    .set('Cookie', authCookie(1))
    .send({ name: 'Hacked Building' });
  const unit = await request(app)
    .patch('/api/units/2')
    .set('Cookie', authCookie(1))
    .send({ unitNumber: 'Hacked Unit' });

  assert.equal(property.status, 404);
  assert.equal(building.status, 404);
  assert.equal(unit.status, 404);
  assert.equal(property.body.data, null);
  assert.equal(building.body.data, null);
  assert.equal(unit.body.data, null);
});

test('Owner A cannot attach building or unit to Owner B resources', async () => {
  const app = createIsolationApp();

  const building = await request(app)
    .post('/api/buildings')
    .set('Cookie', authCookie(1))
    .send({
      propertyId: 2,
      name: 'Cross-owner Building'
    });
  const unit = await request(app)
    .post('/api/units')
    .set('Cookie', authCookie(1))
    .send({
      buildingId: 2,
      unitNumber: 'A-999',
      rentalPrice: 250000
    });

  assert.equal(building.status, 403);
  assert.equal(building.body.error.code, 'FORBIDDEN');
  assert.equal(unit.status, 403);
  assert.equal(unit.body.error.code, 'FORBIDDEN');
});
