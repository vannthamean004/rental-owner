import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { checkDatabaseHealth } from '../src/services/database.js';

test('database health endpoint returns ok for a live connection', async () => {
  const response = await request(createApp({
    databaseHealthCheck: async () => ({ database: 'ok' })
  })).get('/api/health/database');

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    success: true,
    data: {
      status: 'ok',
      database: 'ok'
    }
  });
});

test('database health endpoint hides connection errors', async () => {
  const response = await request(createApp({
    databaseHealthCheck: async () => {
      throw Object.assign(new Error('secret host details'), {
        code: 'DATABASE_UNAVAILABLE'
      });
    }
  })).get('/api/health/database');

  assert.equal(response.status, 503);
  assert.deepEqual(response.body, {
    success: false,
    error: {
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database health check failed'
    }
  });
});

test('checkDatabaseHealth returns ok for a successful query', async () => {
  const pool = {
    async query() {
      return [[{ value: 1 }]];
    }
  };

  assert.deepEqual(await checkDatabaseHealth(pool), { database: 'ok' });
});
