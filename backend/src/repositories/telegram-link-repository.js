import {
  generateTelegramLinkCode,
  getTelegramLinkExpiry,
  hashTelegramLinkCode,
  validateTelegramLinkCodeFormat,
  validateTelegramLinkRecord
} from '../services/telegram-link.js';

export class TelegramLinkRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'TelegramLinkRepositoryError';
    this.code = code;
  }
}

export function createTelegramLinkRepository(pool) {
  if (!pool || typeof pool.getConnection !== 'function') {
    throw new Error('A MySQL pool with getConnection is required');
  }

  function normalizeLink(row) {
    if (!row) {
      return null;
    }

    return {
      id: Number(row.id),
      tenantId: Number(row.tenant_id),
      telegramUserId:
        row.telegram_user_id === null
          ? null
          : Number(row.telegram_user_id),
      linkCodeHash: row.link_code_hash,
      expiresAt: row.expires_at,
      usedAt: row.used_at,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  async function findOwnedTenant(connection, ownerId, tenantId) {
    const [rows] = await connection.query(
      `SELECT id
       FROM tenants
       WHERE id = ? AND owner_id = ? AND deleted_at IS NULL
       LIMIT 1`,
      [Number(tenantId), Number(ownerId)]
    );
    return Boolean(rows[0]);
  }

  return {
    async findLinkedByInvoice(ownerId, invoiceId) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        Number(ownerId) <= 0 ||
        !Number.isInteger(Number(invoiceId)) ||
        Number(invoiceId) <= 0
      ) {
        return null;
      }

      const [rows] = await pool.query(
        `SELECT t.id AS tenant_id, tl.telegram_user_id
         FROM invoices i
         INNER JOIN leases l ON l.id = i.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         INNER JOIN units u ON u.id = l.unit_id
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties p ON p.id = b.property_id
         INNER JOIN telegram_links tl
           ON tl.tenant_id = t.id AND tl.status = 'used'
         WHERE i.id = ? AND t.owner_id = ? AND p.owner_id = ?
           AND tl.telegram_user_id IS NOT NULL
           AND i.deleted_at IS NULL AND l.deleted_at IS NULL
           AND t.deleted_at IS NULL AND u.deleted_at IS NULL
           AND b.deleted_at IS NULL AND p.deleted_at IS NULL
         ORDER BY tl.id DESC
         LIMIT 1`,
        [Number(invoiceId), Number(ownerId), Number(ownerId)]
      );

      return rows[0]
        ? {
            tenantId: Number(rows[0].tenant_id),
            telegramUserId: Number(rows[0].telegram_user_id)
          }
        : null;
    },

    async create(ownerId, tenantId, nowMs = Date.now()) {
      if (!Number.isInteger(Number(ownerId)) || Number(ownerId) <= 0) {
        throw new TelegramLinkRepositoryError(
          'FORBIDDEN',
          'Valid owner ID is required'
        );
      }
      if (!Number.isInteger(Number(tenantId)) || Number(tenantId) <= 0) {
        throw new TelegramLinkRepositoryError(
          'VALIDATION_ERROR',
          'A valid tenant ID is required'
        );
      }

      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();

        if (!(await findOwnedTenant(connection, ownerId, tenantId))) {
          throw new TelegramLinkRepositoryError(
            'FORBIDDEN',
            'Tenant is not owned by this owner'
          );
        }

        await connection.query(
          `UPDATE telegram_links
           SET status = 'revoked',
               updated_at = CURRENT_TIMESTAMP
           WHERE tenant_id = ? AND status = 'pending'`,
          [Number(tenantId)]
        );

        const code = generateTelegramLinkCode();
        const linkCodeHash = hashTelegramLinkCode(code);
        const expiresAt = getTelegramLinkExpiry(nowMs);

        const [result] = await connection.query(
          `INSERT INTO telegram_links
           (tenant_id, telegram_user_id, link_code_hash,
            expires_at, used_at, status)
           VALUES (?, NULL, ?, ?, NULL, 'pending')`,
          [Number(tenantId), linkCodeHash, expiresAt]
        );

        await connection.commit();

        return {
          id: Number(result.insertId),
          tenantId: Number(tenantId),
          code,
          expiresAt
        };
      } catch (error) {
        await connection.rollback();

        if (error instanceof TelegramLinkRepositoryError) {
          throw error;
        }
        throw error;
      } finally {
        connection.release();
      }
    },

    async findByTenant(ownerId, tenantId) {
      if (
        !Number.isInteger(Number(ownerId)) ||
        !Number.isInteger(Number(tenantId))
      ) {
        return null;
      }

      const [rows] = await pool.query(
        `SELECT tl.id, tl.tenant_id, tl.telegram_user_id,
                tl.link_code_hash, tl.expires_at, tl.used_at,
                tl.status, tl.created_at, tl.updated_at
         FROM telegram_links tl
         INNER JOIN tenants t ON t.id = tl.tenant_id
         WHERE tl.tenant_id = ? AND t.owner_id = ?
           AND tl.status = 'pending'
         ORDER BY tl.id DESC
         LIMIT 1`,
        [Number(tenantId), Number(ownerId)]
      );

      return normalizeLink(rows[0]);
    },

    async findByCode(code, nowMs = Date.now()) {
      const normalizedCode = validateTelegramLinkCodeFormat(code);
      const hash = hashTelegramLinkCode(normalizedCode);

      const [rows] = await pool.query(
        `SELECT id, tenant_id, telegram_user_id, link_code_hash,
                expires_at, used_at, status, created_at, updated_at
         FROM telegram_links
         WHERE link_code_hash = ?
         LIMIT 1`,
        [hash]
      );

      const record = normalizeLink(rows[0]);
      if (!record) {
        throw new Error('INVALID_LINK_CODE');
      }

      validateTelegramLinkRecord({
        record,
        nowMs
      });

      return record;
    },

    async consume(ownerId, code, telegramUserId, nowMs = Date.now()) {
      if (!Number.isInteger(Number(telegramUserId)) || Number(telegramUserId) <= 0) {
        throw new TelegramLinkRepositoryError(
          'VALIDATION_ERROR',
          'A valid Telegram user ID is required'
        );
      }

      const normalizedCode = validateTelegramLinkCodeFormat(code);
      const hash = hashTelegramLinkCode(normalizedCode);
      const connection = await pool.getConnection();

      try {
        await connection.beginTransaction();

        const [linkRows] = await connection.query(
          `SELECT id, tenant_id, telegram_user_id, link_code_hash,
                  expires_at, used_at, status, created_at, updated_at
           FROM telegram_links
           WHERE link_code_hash = ?
           FOR UPDATE`,
          [hash]
        );

        const record = normalizeLink(linkRows[0]);
        if (!record) {
          throw new TelegramLinkRepositoryError(
            'INVALID_LINK_CODE',
            'Link code is invalid'
          );
        }

        validateTelegramLinkRecord({
          record,
          nowMs
        });

        const [tenantRows] =
          Number(ownerId) > 0
          ? await connection.query(
          `SELECT id
           FROM tenants
           WHERE id = ? AND owner_id = ? AND deleted_at IS NULL
           LIMIT 1`,
          [record.tenantId, Number(ownerId)]
        )
          : [[{ id: record.tenantId }]];
        if (!tenantRows[0]) {
          throw new TelegramLinkRepositoryError(
            'FORBIDDEN',
            'Tenant is not owned by this owner'
          );
        }

        const [duplicateRows] = await connection.query(
          `SELECT id, tenant_id
           FROM telegram_links
           WHERE telegram_user_id = ? AND status = 'used'
             AND tenant_id <> ?
           LIMIT 1`,
          [Number(telegramUserId), record.tenantId]
        );
        if (duplicateRows[0]) {
          throw new TelegramLinkRepositoryError(
            'TELEGRAM_ACCOUNT_LINKED',
            'Telegram account is already linked to another tenant'
          );
        }

        await connection.query(
          `UPDATE telegram_links
           SET telegram_user_id = ?, status = 'used',
               used_at = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [Number(telegramUserId), new Date(nowMs), record.id]
        );

        await connection.commit();

        return {
          id: record.id,
          tenantId: record.tenantId,
          telegramUserId: Number(telegramUserId),
          expiresAt: record.expiresAt,
          usedAt: new Date(nowMs)
        };
      } catch (error) {
        await connection.rollback();

        if (error instanceof TelegramLinkRepositoryError) {
          throw error;
        }
        if (error.code) {
          throw new TelegramLinkRepositoryError(
            error.code,
            error.message,
            error
          );
        }
        throw error;
      } finally {
        connection.release();
      }
    }
  };
}
