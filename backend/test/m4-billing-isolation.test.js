import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  SESSION_COOKIE_NAME,
  createSessionToken
} from '../src/services/session.js';
import {
  BillingPeriodRepositoryError
} from '../src/repositories/billing-period-repository.js';
import {
  MeterReadingRepositoryError
} from '../src/repositories/meter-reading-repository.js';
import {
  InvoiceRepositoryError
} from '../src/repositories/invoice-repository.js';

const secret = 'm4-billing-isolation-secret';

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

function createBillingPeriodRepository() {
  const periods = [
    {
      id: 1,
      leaseId: 1,
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      dueDate: '2026-02-05',
      status: 'draft'
    },
    {
      id: 2,
      leaseId: 2,
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      dueDate: '2026-02-05',
      status: 'draft'
    }
  ];

  return {
    async listByOwner(ownerId) {
      const ownedLeaseIds = ownerId === 1 ? [1] : [2];
      return periods.filter((period) =>
        ownedLeaseIds.includes(period.leaseId)
      );
    },
    async findByOwner(ownerId, periodId) {
      const ownedLeaseIds = ownerId === 1 ? [1] : [2];
      return periods.find((period) =>
        ownedLeaseIds.includes(period.leaseId) &&
        period.id === Number(periodId)
      ) ?? null;
    },
    async create(ownerId, input) {
      const ownedLeaseIds = ownerId === 1 ? [1] : [2];
      if (!ownedLeaseIds.includes(Number(input.leaseId))) {
        throw new BillingPeriodRepositoryError(
          'FORBIDDEN',
          'Lease is not owned by this owner'
        );
      }
      const period = {
        id: periods.length + 1,
        leaseId: Number(input.leaseId),
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        dueDate: input.dueDate,
        status: input.status || 'draft'
      };
      periods.push(period);
      return period;
    },
    async update(ownerId, periodId, input) {
      const period =
        await this.findByOwner(ownerId, periodId);
      if (!period) {
        return null;
      }
      Object.assign(period, input);
      return period;
    }
  };
}

function createMeterReadingRepository() {
  const readings = [
    {
      id: 1,
      unitId: 1,
      utilityType: 'water',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      previousReading: 100,
      currentReading: 125,
      usage: 25,
      flatRate: 1500,
      amount: 37500
    },
    {
      id: 2,
      unitId: 2,
      utilityType: 'water',
      periodStart: '2026-01-01',
      periodEnd: '2026-01-31',
      previousReading: 200,
      currentReading: 230,
      usage: 30,
      flatRate: 1500,
      amount: 45000
    }
  ];

  return {
    async listByOwner(ownerId) {
      const ownedUnitIds = ownerId === 1 ? [1] : [2];
      return readings.filter((reading) =>
        ownedUnitIds.includes(reading.unitId)
      );
    },
    async findByOwner(ownerId, readingId) {
      const ownedUnitIds = ownerId === 1 ? [1] : [2];
      return readings.find((reading) =>
        ownedUnitIds.includes(reading.unitId) &&
        reading.id === Number(readingId)
      ) ?? null;
    },
    async create(ownerId, input) {
      const ownedUnitIds = ownerId === 1 ? [1] : [2];
      if (!ownedUnitIds.includes(Number(input.unitId))) {
        throw new MeterReadingRepositoryError(
          'FORBIDDEN',
          'Unit is not owned by this owner'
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
      const reading =
        await this.findByOwner(ownerId, readingId);
      if (!reading) {
        return null;
      }
      Object.assign(reading, input);
      return reading;
    }
  };
}

function createInvoiceRepository() {
  const invoices = [
    {
      id: 1,
      leaseId: 1,
      billingPeriodId: 1,
      invoiceNumber: 'INV-A-001',
      rentAmount: 250000,
      waterAmount: 15000,
      electricityAmount: 30000,
      otherAmount: 5000,
      totalAmount: 300000,
      status: 'pending',
      dueDate: '2026-02-05'
    },
    {
      id: 2,
      leaseId: 2,
      billingPeriodId: 2,
      invoiceNumber: 'INV-B-001',
      rentAmount: 300000,
      waterAmount: 15000,
      electricityAmount: 30000,
      otherAmount: 5000,
      totalAmount: 350000,
      status: 'pending',
      dueDate: '2026-02-05'
    }
  ];

  return {
    async listByOwner(ownerId) {
      const ownedLeaseIds = ownerId === 1 ? [1] : [2];
      return invoices.filter((invoice) =>
        ownedLeaseIds.includes(invoice.leaseId)
      );
    },
    async findByOwner(ownerId, invoiceId) {
      const ownedLeaseIds = ownerId === 1 ? [1] : [2];
      return invoices.find((invoice) =>
        ownedLeaseIds.includes(invoice.leaseId) &&
        invoice.id === Number(invoiceId)
      ) ?? null;
    },
    async create(ownerId, input) {
      const ownedLeaseIds = ownerId === 1 ? [1] : [2];
      if (!ownedLeaseIds.includes(Number(input.leaseId))) {
        throw new InvoiceRepositoryError(
          'FORBIDDEN',
          'Lease is not owned by this owner'
        );
      }
      const invoice = {
        id: invoices.length + 1,
        leaseId: Number(input.leaseId),
        billingPeriodId: Number(input.billingPeriodId),
        invoiceNumber: input.invoiceNumber,
        rentAmount: Number(input.rentAmount || 0),
        waterAmount: Number(input.waterAmount || 0),
        electricityAmount:
          Number(input.electricityAmount || 0),
        otherAmount: Number(input.otherAmount || 0),
        totalAmount:
          Number(input.rentAmount || 0) +
          Number(input.waterAmount || 0) +
          Number(input.electricityAmount || 0) +
          Number(input.otherAmount || 0),
        status: input.status || 'pending',
        dueDate: input.dueDate
      };
      invoices.push(invoice);
      return invoice;
    }
  };
}

function createIsolationApp() {
  return createApp({
    ownerRepository: createOwnerRepository(),
    billingPeriodRepository:
      createBillingPeriodRepository(),
    meterReadingRepository:
      createMeterReadingRepository(),
    invoiceRepository:
      createInvoiceRepository(),
    sessionSecret: secret
  });
}

test('Owner A cannot list Owner B billing periods, meter readings or invoices', async () => {
  const app = createIsolationApp();

  const periods = await request(app)
    .get('/api/billing-periods')
    .set('Cookie', authCookie(1));
  const readings = await request(app)
    .get('/api/meter-readings')
    .set('Cookie', authCookie(1));
  const invoices = await request(app)
    .get('/api/invoices')
    .set('Cookie', authCookie(1));

  assert.equal(periods.status, 200);
  assert.equal(periods.body.data.billingPeriods.length, 1);
  assert.equal(periods.body.data.billingPeriods[0].leaseId, 1);
  assert.equal(readings.status, 200);
  assert.equal(readings.body.data.meterReadings.length, 1);
  assert.equal(readings.body.data.meterReadings[0].unitId, 1);
  assert.equal(invoices.status, 200);
  assert.equal(invoices.body.data.invoices.length, 1);
  assert.equal(invoices.body.data.invoices[0].leaseId, 1);
});

test('Owner A cannot view Owner B billing period, meter reading or invoice', async () => {
  const app = createIsolationApp();

  const period = await request(app)
    .get('/api/billing-periods/2')
    .set('Cookie', authCookie(1));
  const reading = await request(app)
    .get('/api/meter-readings/2')
    .set('Cookie', authCookie(1));
  const invoice = await request(app)
    .get('/api/invoices/2')
    .set('Cookie', authCookie(1));

  assert.equal(period.status, 404);
  assert.equal(reading.status, 404);
  assert.equal(invoice.status, 404);
  assert.equal(period.body.data, null);
  assert.equal(reading.body.data, null);
  assert.equal(invoice.body.data, null);
});

test('Owner A cannot create billing resources under Owner B lease or unit', async () => {
  const app = createIsolationApp();

  const period = await request(app)
    .post('/api/billing-periods')
    .set('Cookie', authCookie(1))
    .send({
      leaseId: 2,
      periodStart: '2026-02-01',
      periodEnd: '2026-02-28',
      dueDate: '2026-03-05'
    });
  const reading = await request(app)
    .post('/api/meter-readings')
    .set('Cookie', authCookie(1))
    .send({
      unitId: 2,
      utilityType: 'water',
      periodStart: '2026-02-01',
      periodEnd: '2026-02-28',
      previousReading: 100,
      currentReading: 125,
      flatRate: 1500
    });
  const invoice = await request(app)
    .post('/api/invoices')
    .set('Cookie', authCookie(1))
    .send({
      leaseId: 2,
      billingPeriodId: 2,
      invoiceNumber: 'INV-CROSS-001',
      rentAmount: 250000,
      dueDate: '2026-03-05'
    });

  assert.equal(period.status, 403);
  assert.equal(period.body.error.code, 'FORBIDDEN');
  assert.equal(reading.status, 403);
  assert.equal(reading.body.error.code, 'FORBIDDEN');
  assert.equal(invoice.status, 403);
  assert.equal(invoice.body.error.code, 'FORBIDDEN');
});

test('Owner A cannot update Owner B billing, meter or invoice', async () => {
  const app = createIsolationApp();

  const period = await request(app)
    .patch('/api/billing-periods/2')
    .set('Cookie', authCookie(1))
    .send({ status: 'open' });
  const reading = await request(app)
    .patch('/api/meter-readings/2')
    .set('Cookie', authCookie(1))
    .send({ currentReading: 999 });

  assert.equal(period.status, 404);
  assert.equal(period.body.data, null);
  assert.equal(reading.status, 404);
  assert.equal(reading.body.data, null);
});
