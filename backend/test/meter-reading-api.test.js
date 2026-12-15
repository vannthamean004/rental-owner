import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import { MeterReadingRepositoryError } from '../src/repositories/meter-reading-repository.js';
import { UtilityCalculationError } from '../src/services/utility-calculation.js';

const secret = 'meter-reading-api-secret';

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

function createMeterReadingRepository() {
  const readings = [];

  return {
    async listByOwner(ownerId) {
      return ownerId === 1 ? readings : [];
    },
    async findByOwner(ownerId, readingId) {
      if (ownerId !== 1) {
        return null;
      }
      return readings.find((reading) =>
        reading.id === Number(readingId)
      ) ?? null;
    },
    async create(ownerId, input) {
      if (ownerId === 1 && Number(input.unitId) === 2) {
        throw new MeterReadingRepositoryError(
          'FORBIDDEN',
          'Unit is not owned by this owner'
        );
      }
      if (
        input.utilityType &&
        !['water', 'electricity'].includes(input.utilityType)
      ) {
        throw new MeterReadingRepositoryError(
          'VALIDATION_ERROR',
          'Utility type is invalid'
        );
      }
      if (Number(input.currentReading) < Number(input.previousReading)) {
        throw new UtilityCalculationError(
          'INVALID_METER_READING',
          'Current reading must be greater than or equal to previous reading'
        );
      }
      const usage =
        Number(input.currentReading) -
        Number(input.previousReading);
      const reading = {
        id: readings.length + 1,
        unitId: Number(input.unitId),
        utilityType: input.utilityType,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        previousReading: Number(input.previousReading),
        currentReading: Number(input.currentReading),
        usage,
        flatRate: Number(input.flatRate),
        amount: usage * Number(input.flatRate)
      };
      readings.push(reading);
      return reading;
    },
    async update(ownerId, readingId, input) {
      const reading = await this.findByOwner(ownerId, readingId);
      if (!reading) {
        return null;
      }
      Object.assign(reading, input);
      return reading;
    }
  };
}

function createAppForTest() {
  return createApp({
    ownerRepository: createOwnerRepository(),
    meterReadingRepository: createMeterReadingRepository(),
    sessionSecret: secret
  });
}

test('meter reading routes reject missing session', async () => {
  const response = await request(createAppForTest())
    .get('/api/meter-readings');

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_REQUIRED');
});

test('owner can create meter reading', async () => {
  const response = await request(createAppForTest())
    .post('/api/meter-readings')
    .set('Cookie', authCookie(1))
    .send({
      unitId: 1,
      utilityType: 'water',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      previousReading: 100,
      currentReading: 125,
      flatRate: 1500
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.data.meterReading.usage, 25);
  assert.equal(response.body.data.meterReading.amount, 37500);
});

test('current lower than previous reading returns INVALID_METER_READING', async () => {
  const response = await request(createAppForTest())
    .post('/api/meter-readings')
    .set('Cookie', authCookie(1))
    .send({
      unitId: 1,
      utilityType: 'electricity',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      previousReading: 125,
      currentReading: 100,
      flatRate: 2000
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'INVALID_METER_READING');
});

test('invalid utility type returns VALIDATION_ERROR', async () => {
  const response = await request(createAppForTest())
    .post('/api/meter-readings')
    .set('Cookie', authCookie(1))
    .send({
      unitId: 1,
      utilityType: 'gas',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      previousReading: 100,
      currentReading: 125,
      flatRate: 1500
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('cross-owner unit returns FORBIDDEN', async () => {
  const response = await request(createAppForTest())
    .post('/api/meter-readings')
    .set('Cookie', authCookie(1))
    .send({
      unitId: 2,
      utilityType: 'water',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      previousReading: 100,
      currentReading: 125,
      flatRate: 1500
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'FORBIDDEN');
});
