import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

test('configured frontend origin receives CORS headers', async () => {
  const response = await request(createApp({
    allowedOrigin: 'http://localhost:5173'
  }))
    .get('/api/health')
    .set('Origin', 'http://localhost:5173');

  assert.equal(response.status, 200);
  assert.equal(response.headers['access-control-allow-origin'], 'http://localhost:5173');
});

test('unconfigured origin is rejected', async () => {
  const response = await request(createApp({
    allowedOrigin: 'http://localhost:5173'
  }))
    .get('/api/health')
    .set('Origin', 'https://example.com');

  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'FORBIDDEN_ORIGIN');
});
