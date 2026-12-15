import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateReminderInput,
  createReminderService
} from '../src/services/reminder-service.js';

test('reminder input validates dates and maintenance status', () => {
  assert.equal(validateReminderInput({
    leaseExpiryDate: '2026-01-31',
    paymentDueDate: '2026-02-05',
    maintenanceStatus: 'in_progress'
  }), true);
  assert.equal(validateReminderInput({
    leaseExpiryDate: 'not-a-date'
  }), false);
  assert.equal(validateReminderInput({
    maintenanceStatus: 'unknown'
  }), false);
});

test('reminder service queues lease payment and maintenance reminders', async () => {
  const pool = {
    async query(sql) {
      if (sql.includes('FROM leases l')) {
        return [[{
          id: 1,
          tenant_id: 7,
          end_date: '2026-02-01'
        }]];
      }
      if (sql.includes('FROM invoices i')) {
        return [[{
          id: 10,
          tenant_id: 7,
          due_date: '2026-02-05'
        }]];
      }
      if (sql.includes('FROM maintenance_requests mr')) {
        return [[{
          id: 3,
          tenant_id: 7,
          status: 'in_progress'
        }]];
      }
      return [[]];
    }
  };
  const queued = [];
  const notificationRepository = {
    async queue(input) {
      queued.push(input);
      return { id: queued.length, ...input, status: 'queued' };
    }
  };
  const service = createReminderService({
    pool,
    notificationRepository
  });
  const reminders =
    await service.generateReminders(
      1,
      Date.parse('2026-01-26T00:00:00Z')
    );
  assert.equal(reminders.length, 3);
  assert.deepEqual(
    queued.map((item) => item.type).sort(),
    ['lease_expiry', 'maintenance_status', 'payment_due']
  );
});
