import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';

const secret = 'm7-dashboard-isolation-secret';

function authCookie(ownerId) {
  const token =
    createSessionToken(ownerId, secret, Date.now() + 60_000);
  return `${SESSION_COOKIE_NAME}=${token}`;
}

test('owner dashboard and income report are owner-scoped', async () => {
  const dashboardRepository = {
    async getOwnerDashboard(ownerId) {
      return {
        units: {
          occupied: ownerId === 1 ? 3 : 1,
          vacant: ownerId === 1 ? 2 : 4,
          inactive: 0
        },
        invoices: {
          paid: ownerId === 1 ? 4 : 1,
          pending: 2,
          overdue: 1
        },
        maintenance: {
          open: 1,
          assigned: 0,
          inProgress: 0,
          resolved: 0,
          cancelled: 0
        }
      };
    },
    async getIncome(ownerId, startDate, endDate) {
      return {
        startDate,
        endDate,
        incomeCents: ownerId === 1 ? 900000 : 350000,
        paymentCount: ownerId === 1 ? 3 : 1
      };
    }
  };
  const ownerRepository = {
    async findById(id) {
      if (Number(id) === 1 || Number(id) === 2) {
        return { id: Number(id), status: 'active' };
      }
      return null;
    }
  };
  const app = createApp({
    ownerRepository,
    dashboardRepository,
    sessionSecret: secret
  });
  const ownerOne = await request(app)
    .get('/api/dashboard')
    .set('Cookie', authCookie(1));
  const ownerTwoIncome = await request(app)
    .get('/api/reports/income?startDate=2026-01-01&endDate=2026-01-31')
    .set('Cookie', authCookie(2));
  assert.equal(ownerOne.status, 200);
  assert.equal(ownerOne.body.data.units.occupied, 3);
  assert.equal(ownerTwoIncome.status, 200);
  assert.equal(ownerTwoIncome.body.data.report.incomeCents, 350000);
});

test('income report rejects reversed date range', async () => {
  const app = createApp({
    dashboardRepository: {
      async getIncome() {
        const error = new Error(
          'Valid startDate and endDate are required'
        );
        error.code = 'VALIDATION_ERROR';
        throw error;
      }
    },
    ownerRepository: {
      async findById() {
        return { id: 1, status: 'active' };
      }
    },
    sessionSecret: secret
  });
  const response = await request(app)
    .get('/api/reports/income?startDate=2026-02-01&endDate=2026-01-31')
    .set('Cookie', authCookie(1));
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});
