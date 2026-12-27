import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { createNotificationsRouter } from
  '../src/routes/notifications.js';

test('notification generation endpoint is registered beside notification listing', async () => {
  const app = express();
  app.use((req, res, next) => {
    req.ownerId = 7;
    next();
  });
  app.use('/api/notifications', createNotificationsRouter({
    notificationRepository: {
      async listByOwner(ownerId) {
        assert.equal(ownerId, 7);
        return [];
      }
    },
    reminderService: {
      async generateReminders(ownerId) {
        assert.equal(ownerId, 7);
        return [{ id: 12, status: 'queued' }];
      }
    }
  }));

  const listed = await request(app).get('/api/notifications');
  const generated = await request(app).post('/api/notifications/generate');

  assert.equal(listed.status, 200);
  assert.equal(generated.status, 201);
  assert.equal(generated.body.data.notifications[0].id, 12);
});
