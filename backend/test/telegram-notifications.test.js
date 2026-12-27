import test from 'node:test';
import assert from 'node:assert/strict';
import { createTelegramNotificationService } from
  '../src/services/telegram-notifications.js';

function createNotificationRepository() {
  const notifications = new Map();
  let nextId = 1;
  return {
    notifications,
    async queue(input) {
      const existing = [...notifications.values()].find((item) =>
        item.dedupeKey === input.dedupeKey
      );
      if (existing) return existing;
      const notification = {
        ...input,
        id: nextId++,
        status: 'queued'
      };
      notifications.set(notification.id, notification);
      return notification;
    },
    async claimQueued() {
      const queued = [...notifications.values()]
        .filter((item) => item.status === 'queued')
        .map((item) => {
          item.status = 'sending';
          return { ...item, telegramUserId: 12345 };
        });
      return queued;
    },
    async markSent(id) {
      notifications.get(id).status = 'sent';
    },
    async markFailed(id, reason) {
      const notification = notifications.get(id);
      notification.status = 'failed';
      notification.failureReason = reason;
    }
  };
}

test('invoice-created notifications are deduplicated and delivered to linked tenants', async () => {
  const notificationRepository = createNotificationRepository();
  const sent = [];
  const service = createTelegramNotificationService({
    pool: {
      async query() {
        return [[{
          id: 8,
          invoice_number: 'INV-2026-008',
          rent_amount: 250000,
          water_amount: 0,
          electricity_amount: 0,
          other_amount: 0,
          total_amount: 250000,
          currency: 'KHR',
          due_date: '2026-02-05',
          period_start: '2026-02-01',
          period_end: '2026-02-28',
          tenant_id: 12,
          owner_id: 3
        }]];
      }
    },
    notificationRepository,
    botToken: 'test-token',
    messageSender: async (message) => sent.push(message)
  });

  await service.notifyInvoiceCreated(3, { id: 8 });
  await service.notifyInvoiceCreated(3, { id: 8 });

  assert.equal(notificationRepository.notifications.size, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].chatId, 12345);
  assert.match(sent[0].text, /INV-2026-008/);
  assert.equal(
    [...notificationRepository.notifications.values()][0].status,
    'sent'
  );
});

test('automatic payment reminders send only three days before and on the due date', async () => {
  const notificationRepository = createNotificationRepository();
  const sent = [];
  const invoices = [
    {
      id: 1,
      invoice_number: 'INV-THREE-DAYS',
      total_amount: 300000,
      currency: 'KHR',
      due_date: '2026-02-05',
      tenant_id: 12,
      owner_id: 3
    },
    {
      id: 2,
      invoice_number: 'INV-DUE-TODAY',
      total_amount: 200000,
      currency: 'KHR',
      due_date: '2026-02-02',
      tenant_id: 12,
      owner_id: 3
    },
    {
      id: 3,
      invoice_number: 'INV-TWO-DAYS',
      total_amount: 100000,
      currency: 'KHR',
      due_date: '2026-02-04',
      tenant_id: 12,
      owner_id: 3
    }
  ];
  const service = createTelegramNotificationService({
    pool: {
      async query() {
        return [invoices];
      }
    },
    notificationRepository,
    botToken: 'test-token',
    messageSender: async (message) => sent.push(message)
  });

  const result = await service.generateDuePaymentReminders(
    Date.parse('2026-02-02T12:00:00.000Z')
  );

  assert.equal(result.queued, 2);
  assert.equal(result.sent, 2);
  assert.equal(sent.length, 2);
  assert.ok(sent.some((message) => /ក្នុង 3 ថ្ងៃ/.test(message.text)));
  assert.ok(sent.some((message) => /ថ្ងៃនេះជាថ្ងៃកំណត់/.test(message.text)));
  assert.ok(sent.every((message) => !/INV-TWO-DAYS/.test(message.text)));
});
