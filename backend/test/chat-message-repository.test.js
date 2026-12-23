import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ChatMessageRepositoryError,
  createChatMessageRepository
} from '../src/repositories/chat-message-repository.js';

function createPool({ ownerId = 2, telegramUserId = 55 } = {}) {
  const rows = [];
  const calls = [];
  return {
    rows,
    calls,
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes('SELECT DISTINCT t.id AS tenant_id')) {
        return [[{
          tenant_id: 7,
          full_name: 'Thida',
          phone: '0887919333',
          property_name: 'Rental Home',
          building_name: 'Building B',
          unit_number: '302',
          lease_status: 'active',
          lease_start_date: '2026-01-01',
          lease_end_date: '2027-12-31',
          monthly_rent: 45000,
          deposit_amount: 90000,
          pending_invoice_count: 0,
          overdue_invoice_count: 0,
          last_message: 'Hello',
          last_sender_role: 'tenant',
          last_message_at: new Date('2026-12-21T06:00:00Z'),
          unread_count: 2
        }]];
      }
      if (sql.includes('SELECT t.id AS tenant_id, tl.telegram_user_id')) {
        return ownerId === Number(values[1]) ? [[{
          tenant_id: 7,
          telegram_user_id: telegramUserId
        }]] : [[]];
      }
      if (sql.includes('FROM telegram_links tl')) {
        return [[{
          tenant_id: 7,
          owner_id: ownerId
        }]];
      }
      if (sql.startsWith('INSERT INTO chat_messages')) {
        const row = {
          id: rows.length + 1,
          tenant_id: values[0],
          sender_role: values[1],
          channel: values[2],
          body: values[3],
          owner_read_at: values[4],
          tenant_read_at: values[5],
          telegram_delivery_status: values[6],
          created_at: new Date('2026-12-21T00:00:00Z')
        };
        rows.push(row);
        return [{ insertId: row.id }];
      }
      if (sql.includes('WHERE id = ?') && sql.includes('SELECT id')) {
        return [[rows.find((row) => row.id === values[0])].filter(Boolean)];
      }
      if (sql.includes('UPDATE chat_messages')) {
        const row = rows.find((item) => item.id === values[1]);
        if (row && sql.includes('telegram_delivery_status = ?')) {
          row.telegram_delivery_status = values[0];
        }
        return [{ affectedRows: row ? 1 : 0 }];
      }
      if (sql.includes('FROM (') && sql.includes('recent_messages')) {
        return [rows.filter((row) => row.tenant_id === values[0])];
      }
      if (sql.includes('WHERE t.id = ? AND t.owner_id = ?')) {
        return ownerId === Number(values[1]) ? [[{ id: values[0] }]] : [[]];
      }
      return [[]];
    }
  };
}

test('lists tenant conversation details with current lease and payment status', async () => {
  const pool = createPool();
  const repository = createChatMessageRepository(pool);

  const [conversation] = await repository.listConversationsByOwner(2);

  assert.equal(conversation.tenantId, 7);
  assert.equal(conversation.propertyName, 'Rental Home');
  assert.equal(conversation.buildingName, 'Building B');
  assert.equal(conversation.unitNumber, '302');
  assert.equal(conversation.leaseStatus, 'active');
  assert.equal(conversation.monthlyRent, 45000);
  assert.equal(conversation.depositAmount, 90000);
  assert.equal(conversation.pendingInvoiceCount, 0);
  assert.equal(conversation.overdueInvoiceCount, 0);
  assert.equal(conversation.unreadCount, 2);
  assert.deepEqual(pool.calls[0].values, [2]);
});

test('stores linked tenant messages and marks owner replies as read by tenant', async () => {
  const pool = createPool();
  const repository = createChatMessageRepository(pool);
  const created = await repository.createTenantMessage(
    55,
    'Please check the water tap',
    'mini_app'
  );

  assert.equal(created.tenantId, 7);
  assert.equal(created.ownerId, 2);
  assert.equal(created.message.senderRole, 'tenant');
  assert.equal(created.message.channel, 'mini_app');
  assert.equal(created.message.body, 'Please check the water tap');

  const ownerMessage = await repository.createOwnerMessage(
    2,
    7,
    'I will check it today'
  );
  assert.equal(ownerMessage.telegramUserId, 55);
  assert.equal(ownerMessage.message.telegramDeliveryStatus, 'queued');

  await repository.markTelegramDelivery(ownerMessage.message.id, 'sent');
  assert.equal(pool.rows[1].telegram_delivery_status, 'sent');
});

test('does not expose a tenant conversation to a different owner', async () => {
  const repository = createChatMessageRepository(
    createPool({ ownerId: 2 })
  );

  assert.equal(await repository.listMessagesByOwner(99, 7), null);
  assert.equal(await repository.createOwnerMessage(99, 7, 'Hello'), null);
});

test('rejects blank and oversized messages before inserting', async () => {
  const pool = createPool();
  const repository = createChatMessageRepository(pool);

  await assert.rejects(
    repository.createTenantMessage(55, '  ', 'mini_app'),
    (error) =>
      error instanceof ChatMessageRepositoryError &&
      error.code === 'INVALID_CHAT_MESSAGE'
  );
  await assert.rejects(
    repository.createTenantMessage(55, 'x'.repeat(4001), 'mini_app'),
    (error) =>
      error instanceof ChatMessageRepositoryError &&
      error.code === 'INVALID_CHAT_MESSAGE'
  );
  assert.equal(pool.rows.length, 0);
});

test('rejects Telegram channel messages outside the Mini App chat', async () => {
  const pool = createPool();
  const repository = createChatMessageRepository(pool);

  await assert.rejects(
    repository.createTenantMessage(55, 'Hello', 'telegram'),
    (error) =>
      error instanceof ChatMessageRepositoryError &&
      error.code === 'INVALID_CHAT_CHANNEL'
  );
});
