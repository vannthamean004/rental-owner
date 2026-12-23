import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TelegramLeaseError,
  findTelegramLease,
  findTelegramTenantName,
  formatTelegramLeaseDetail,
  normalizeTelegramLeaseDetail
} from '../src/services/telegram-lease.js';

function createLinkedPool({ linked = true, lease = true } = {}) {
  return {
    async query(sql) {
      if (sql.includes('FROM telegram_links tl')) {
        return [linked ? [{
          tenant_id: 1,
          full_name: 'Registered Tenant'
        }] : []];
      }
      if (sql.includes('FROM leases l')) {
        return [
          lease
            ? [{
                tenant_id: 1,
                tenant_name: 'Registered Tenant',
                unit_id: 1,
                unit_number: 'A-101',
                start_date: '2026-01-01',
                end_date: '2026-12-31',
                monthly_rent: 250000,
                deposit_amount: 500000,
                status: 'active'
              }]
            : []
        ];
      }
      return [[]];
    }
  };
}

test('findTelegramLease returns only linked tenant lease and unit', async () => {
  const detail = await findTelegramLease(createLinkedPool(), 123456);

  assert.deepEqual(detail, {
    tenantId: 1,
    tenantName: 'Registered Tenant',
    unitId: 1,
    unitNumber: 'A-101',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    monthlyRent: 250000,
    depositAmount: 500000,
    status: 'active'
  });
});

test('unlinked Telegram account is rejected', async () => {
  await assert.rejects(
    findTelegramLease(createLinkedPool({ linked: false }), 123456),
    (error) =>
      error instanceof TelegramLeaseError &&
      error.code === 'UNLINKED_TELEGRAM_ACCOUNT'
  );
});

test('linked Telegram account with no lease is rejected', async () => {
  await assert.rejects(
    findTelegramLease(createLinkedPool({ lease: false }), 123456),
    (error) =>
      error instanceof TelegramLeaseError &&
      error.code === 'LEASE_NOT_FOUND'
  );
});

test('findTelegramTenantName returns the registered tenant name', async () => {
  assert.equal(
    await findTelegramTenantName(createLinkedPool(), 123456),
    'Registered Tenant'
  );
});

test('normalizeTelegramLeaseDetail refuses missing data', () => {
  assert.equal(normalizeTelegramLeaseDetail(null), null);
});

test('formatTelegramLeaseDetail does not leak unrelated data', () => {
  const text = formatTelegramLeaseDetail({
    tenantId: 1,
    unitId: 1,
    unitNumber: 'A-101',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    monthlyRent: 250000,
    depositAmount: 500000,
    status: 'active'
  });

  assert.match(text, /🏠 <b>ព័ត៌មានកិច្ចសន្យាជួល<\/b>/);
  assert.match(text, /បន្ទប់៖ <b>A-101<\/b>/);
  assert.match(text, /USD \$2,500\.00/);
  assert.match(text, /1 មករា 2026/);
  assert.doesNotMatch(text, /tenant 2/i);
  assert.doesNotMatch(text, /unit 2/i);
});

test('formatTelegramLeaseDetail escapes dynamic Telegram HTML fields', () => {
  const text = formatTelegramLeaseDetail({
    unitNumber: '<b>A & B</b>',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    monthlyRent: 10000,
    depositAmount: 0,
    status: 'active'
  });

  assert.match(text, /&lt;b&gt;A &amp; B&lt;\/b&gt;/);
  assert.doesNotMatch(text, /<b><b>A/);
});
