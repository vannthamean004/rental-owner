import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTelegramCommand
} from '../src/services/telegram-api.js';
import {
  findTelegramMaintenanceRequests,
  formatTelegramMaintenanceDetail
} from '../src/services/telegram-maintenance.js';

test('Telegram parser recognizes maintenance commands', () => {
  assert.equal(
    parseTelegramCommand({
      message: {
        text: '/maintenance Kitchen tap leaking',
        from: { id: 123 }
      }
    }).command,
    'maintenance'
  );
  assert.equal(
    parseTelegramCommand({
      message: {
        text: '/maintenance_status',
        from: { id: 123 }
      }
    }).command,
    'maintenance_status'
  );
});

test('Telegram maintenance exposes only linked tenant requests', async () => {
  const pool = {
    async query(sql, values) {
      if (sql.includes('FROM telegram_links')) {
        return Number(values[0]) === 123
          ? [[{ tenant_id: 7 }]]
          : [[]];
      }
      return [[{
        id: 1,
        tenant_id: 7,
        unit_id: 5,
        description: 'Kitchen tap is leaking',
        image_url: null,
        status: 'open',
        assigned_to: null,
        resolution: null,
        expense: 0,
        created_at: new Date(),
        updated_at: new Date()
      }]];
    }
  };
  const result =
    await findTelegramMaintenanceRequests(pool, 123);
  assert.equal(result.tenantId, 7);
  assert.equal(result.requests[0].status, 'open');
  await assert.rejects(
    findTelegramMaintenanceRequests(pool, 999),
    (error) => error.code === 'UNLINKED_TELEGRAM_ACCOUNT'
  );
});

test('maintenance status format is tenant-safe', () => {
  const text = formatTelegramMaintenanceDetail({
    requests: [{
      id: 1,
      unitId: 5,
      status: 'in_progress',
      description: 'Kitchen tap leaking',
      expense: 12000,
      createdAt: '2026-01-01'
    }]
  });
  assert.match(text, /សំណើ #1<\/b> · កំពុងដោះស្រាយ/);
  assert.match(text, /Kitchen tap leaking/);
  assert.match(text, /USD \$120\.00/);
});
