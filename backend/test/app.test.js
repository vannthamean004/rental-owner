import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

test('unknown routes return a safe 404 response', async () => {
  const response = await request(createApp()).get('/api/missing');

  assert.equal(response.status, 404);
  assert.deepEqual(response.body, {
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Route not found'
    }
  });
});

