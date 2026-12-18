import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTelegramLinkRepository,
  TelegramLinkRepositoryError
} from '../src/repositories/telegram-link-repository.js';
import {
  TelegramLinkError,
  hashTelegramLinkCode
} from '../src/services/telegram-link.js';

function createFakePool() {
  const tenants = [
    { id: 1, owner_id: 1, deleted_at: null },
    { id: 2, owner_id: 2, deleted_at: null }
  ];
  const links = [];
  let nextId = 1;

  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    async query(sql, values = []) {
      if (sql.includes('FROM tenants') && sql.includes('WHERE id = ?')) {
        const tenant = tenants.find((item) =>
          item.id === Number(values[0]) &&
          item.owner_id === Number(values[1]) &&
          item.deleted_at === null
        );
        return [[tenant].filter(Boolean)];
      }

      if (
        sql.includes('UPDATE telegram_links') &&
        sql.includes('status = ?')
      ) {
        return [{ affectedRows: 0 }];
      }

      if (
        sql.includes('UPDATE telegram_links') &&
        sql.includes("status = 'revoked'")
      ) {
        for (const link of links) {
          if (
            link.tenant_id === Number(values[0]) &&
            link.status === 'pending'
          ) {
            link.status = 'revoked';
          }
        }
        return [{ affectedRows: 1 }];
      }

      if (sql.includes('INSERT INTO telegram_links')) {
        const [tenantId, codeHash, expiresAt] = values;
        const link = {
          id: nextId++,
          tenant_id: tenantId,
          telegram_user_id: null,
          link_code_hash: codeHash,
          expires_at: expiresAt,
          used_at: null,
          status: 'pending',
          created_at: new Date(),
          updated_at: new Date()
        };
        links.push(link);
        return [{ insertId: link.id }];
      }

      if (
        sql.includes('SELECT id, tenant_id, telegram_user_id') &&
        sql.includes('FOR UPDATE')
      ) {
        const link = links.find((item) => item.link_code_hash === values[0]);
        return [[link].filter(Boolean)];
      }

      if (
        sql.includes('SELECT id, tenant_id') &&
        sql.includes('telegram_user_id = ?')
      ) {
        const link = links.find((item) =>
          item.telegram_user_id === Number(values[0]) &&
          item.status === 'used'
        );
        return [[link].filter(Boolean)];
      }

      if (
        sql.includes('UPDATE telegram_links') &&
        sql.includes('telegram_user_id = ?')
      ) {
        const [telegramUserId, usedAt, linkId] = values;
        const link = links.find((item) => item.id === Number(linkId));
        if (link) {
          link.telegram_user_id = telegramUserId;
          link.used_at = usedAt;
          link.status = 'used';
        }
        return [{ affectedRows: link ? 1 : 0 }];
      }

      return [[]];
    },
    release() {}
  };

  const pool = {
    links,
    async getConnection() {
      return connection;
    },
    async query(sql, values = []) {
      if (sql.includes('FROM telegram_links tl')) {
        const tenantId = Number(values[0]);
        const ownerId = Number(values[1]);
        const tenant = tenants.find((item) =>
          item.id === tenantId &&
          item.owner_id === ownerId
        );
        if (!tenant) {
          return [[]];
        }
        const link = [...links]
          .reverse()
          .find((item) =>
            item.tenant_id === tenantId &&
            item.status === 'pending'
          );
        return [[link].filter(Boolean)];
      }
      if (sql.includes('FROM telegram_links') && sql.includes('link_code_hash = ?')) {
        const link = links.find((item) => item.link_code_hash === values[0]);
        return [[link].filter(Boolean)];
      }
      return [[]];
    }
  };

  return pool;
}

test('repository creates pending 15-minute link for owned tenant', async () => {
  const pool = createFakePool();
  const repository = createTelegramLinkRepository(pool);
  const now = Date.parse('2026-01-01T00:00:00Z');

  const created = await repository.create(1, 1, now);

  assert.match(created.code, /^[A-Z0-9]{12}$/);
  assert.equal(created.tenantId, 1);
  assert.equal(created.expiresAt.getTime(), now + 15 * 60 * 1000);
  assert.equal(pool.links.length, 1);
  assert.equal(pool.links[0].link_code_hash, hashTelegramLinkCode(created.code));
  assert.equal(pool.links[0].telegram_user_id, null);
});

test('repository finds only an owned tenant invoice Telegram link', async () => {
  let queryValues;
  const pool = {
    async getConnection() {
      return createFakePool().getConnection();
    },
    async query(sql, values) {
      assert.match(sql, /i\.id = \? AND t\.owner_id = \? AND p\.owner_id = \?/);
      assert.match(sql, /tl\.status = 'used'/);
      queryValues = values;
      return [[{ tenant_id: 7, telegram_user_id: 123456 }]];
    }
  };
  const repository = createTelegramLinkRepository(pool);

  const linkedTenant = await repository.findLinkedByInvoice(1, 23);

  assert.deepEqual(linkedTenant, {
    tenantId: 7,
    telegramUserId: 123456
  });
  assert.deepEqual(queryValues, [23, 1, 1]);
});

test('repository revokes prior pending code when creating a new code', async () => {
  const pool = createFakePool();
  const repository = createTelegramLinkRepository(pool);
  const first = await repository.create(1, 1, Date.parse('2026-01-01T00:00:00Z'));
  const second = await repository.create(1, 1, Date.parse('2026-01-01T00:01:00Z'));

  assert.equal(pool.links.find((link) => link.link_code_hash === hashTelegramLinkCode(first.code)).status, 'revoked');
  assert.equal(pool.links.find((link) => link.link_code_hash === hashTelegramLinkCode(second.code)).status, 'pending');
});

test('repository rejects cross-owner tenant code creation', async () => {
  const repository = createTelegramLinkRepository(createFakePool());

  await assert.rejects(
    repository.create(1, 2),
    (error) =>
      error instanceof TelegramLinkRepositoryError &&
      error.code === 'FORBIDDEN'
  );
});

test('repository consumes pending code and links Telegram account', async () => {
  const pool = createFakePool();
  const repository = createTelegramLinkRepository(pool);
  const now = Date.parse('2026-01-01T00:00:00Z');
  const created = await repository.create(1, 1, now);

  const consumed = await repository.consume(1, created.code, 123456789, now + 60_000);

  assert.equal(consumed.tenantId, 1);
  assert.equal(consumed.telegramUserId, 123456789);
  assert.equal(pool.links[0].status, 'used');
  assert.equal(pool.links[0].telegram_user_id, 123456789);
});

test('repository rejects expired and reused codes', async () => {
  const pool = createFakePool();
  const repository = createTelegramLinkRepository(pool);
  const now = Date.parse('2026-01-01T00:00:00Z');
  const created = await repository.create(1, 1, now);

  await assert.rejects(
    repository.consume(1, created.code, 123456789, now + 16 * 60 * 1000),
    (error) =>
      error instanceof TelegramLinkRepositoryError &&
      error.code === 'LINK_CODE_EXPIRED'
  );

  await repository.consume(1, created.code, 123456789, now + 60_000);
  await assert.rejects(
    repository.consume(1, created.code, 987654321, now + 120_000),
    (error) =>
      error instanceof TelegramLinkRepositoryError &&
      error.code === 'LINK_CODE_REUSED'
  );
});

test('repository rejects a Telegram account linked to another tenant', async () => {
  const pool = createFakePool();
  const repository = createTelegramLinkRepository(pool);
  const now = Date.parse('2026-01-01T00:00:00Z');

  const first = await repository.create(1, 1, now);
  await repository.consume(1, first.code, 123456789, now + 60_000);

  const second = await repository.create(2, 2, now);
  await assert.rejects(
    repository.consume(2, second.code, 123456789, now + 60_000),
    (error) =>
      error instanceof TelegramLinkRepositoryError ||
      error instanceof TelegramLinkError
  );
});
