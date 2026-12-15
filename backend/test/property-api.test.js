import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { PropertyRepositoryError } from '../src/repositories/property-repository.js';

const secret = 'property-api-test-secret';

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
    {
      id: 1,
      ownerId: 1,
      name: 'Family House',
      address: 'Phnom Penh',
      status: 'active'
    },
    {
      id: 2,
      ownerId: 2,
      name: 'Other House',
      address: 'Siem Reap',
      status: 'active'
    }
  ];

  return {
    async listByOwner(ownerId) {
      return properties.filter((property) => property.ownerId === ownerId);
    },
    async create(ownerId, input) {
      if (!input.name || !input.address) {
        throw new PropertyRepositoryError(
          'VALIDATION_ERROR',
          'Name and address are required'
        );
      }
      const property = {
        id: properties.length + 1,
        ownerId,
        name: input.name,
        address: input.address,
        status: input.status || 'active'
      };
      properties.push(property);
      return property;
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
      if (input.status && !['active', 'inactive'].includes(input.status)) {
        throw new PropertyRepositoryError(
          'VALIDATION_ERROR',
          'Invalid property status'
        );
      }
      Object.assign(property, input);
      return property;
    }
  };
}

function createAppForTest() {
  return createApp({
    ownerRepository: createOwnerRepository(),
    propertyRepository: createPropertyRepository(),
    sessionSecret: secret
  });
}

function authCookie(ownerId) {
  const token = createSessionToken(ownerId, secret, Date.now() + 60_000);
  return `${SESSION_COOKIE_NAME}=${token}`;
}

test('property routes reject requests without session', async () => {
  const response = await request(createAppForTest())
    .get('/api/properties');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('owner can list only own properties', async () => {
  const response = await request(createAppForTest())
    .get('/api/properties')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 200);
  assert.equal(response.body.data.properties.length, 1);
  assert.equal(response.body.data.properties[0].ownerId, 1);
});

test('owner can create a property', async () => {
  const response = await request(createAppForTest())
    .post('/api/properties')
    .set('Cookie', authCookie(1))
    .send({
      name: 'New House',
      address: 'Kampot',
      status: 'active'
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.property.ownerId, 1);
  assert.equal(response.body.data.property.name, 'New House');
});

test('property validation returns VALIDATION_ERROR', async () => {
  const response = await request(createAppForTest())
    .post('/api/properties')
    .set('Cookie', authCookie(1))
    .send({
      name: '',
      address: ''
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('owner cannot view another owner property', async () => {
  const response = await request(createAppForTest())
    .get('/api/properties/2')
    .set('Cookie', authCookie(1));

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});

test('owner cannot update another owner property', async () => {
  const response = await request(createAppForTest())
    .patch('/api/properties/2')
    .set('Cookie', authCookie(1))
    .send({
      name: 'Hacked House'
    });

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});

test('owner can update own property', async () => {
  const response = await request(createAppForTest())
    .patch('/api/properties/1')
    .set('Cookie', authCookie(1))
    .send({
      name: 'Updated House',
      status: 'inactive'
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.property.name, 'Updated House');
  assert.equal(response.body.data.property.status, 'inactive');
});
