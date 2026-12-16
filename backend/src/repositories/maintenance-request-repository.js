import {
  validateMaintenanceStatus,
  validateMaintenanceTransition
} from '../services/maintenance-state.js';

export class MaintenanceRequestRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'MaintenanceRequestRepositoryError';
    this.code = code;
  }
}

export function createMaintenanceRequestRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalize(row) {
    if (!row) return null;
    return {
      id: Number(row.id),
      tenantId: Number(row.tenant_id),
      unitId: Number(row.unit_id),
      description: row.description,
      imageUrl: row.image_url,
      status: row.status,
      assignedTo: row.assigned_to === null
        ? null
        : Number(row.assigned_to),
      resolution: row.resolution,
      expense: Number(row.expense),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  function validateInput(input) {
    if (
      typeof input.description !== 'string' ||
      input.description.trim().length < 3 ||
      input.description.trim().length > 4000
    ) {
      throw new MaintenanceRequestRepositoryError(
        'VALIDATION_ERROR',
        'Maintenance description must be 3 to 4000 characters'
      );
    }
    if (
      input.imageUrl !== undefined &&
      input.imageUrl !== null &&
      (typeof input.imageUrl !== 'string' ||
        input.imageUrl.length > 2048)
    ) {
      throw new MaintenanceRequestRepositoryError(
        'VALIDATION_ERROR',
        'Maintenance image URL is invalid'
      );
    }
    if (
      input.expense !== undefined &&
      (!Number.isInteger(Number(input.expense)) ||
        Number(input.expense) < 0)
    ) {
      throw new MaintenanceRequestRepositoryError(
        'VALIDATION_ERROR',
        'Expense must be a non-negative integer in cents'
      );
    }
  }

  async function findTenantUnit(tenantId) {
    const [rows] = await pool.query(
      `SELECT l.unit_id
       FROM leases l
       WHERE l.tenant_id = ? AND l.status = 'active'
         AND l.deleted_at IS NULL
       ORDER BY l.id DESC
       LIMIT 1`,
      [Number(tenantId)]
    );
    return rows[0] ? Number(rows[0].unit_id) : null;
  }

  return {
    async listByOwner(ownerId) {
      const [rows] = await pool.query(
        `SELECT mr.id, mr.tenant_id, mr.unit_id, mr.description,
                mr.image_url, mr.status, mr.assigned_to,
                mr.resolution, mr.expense, mr.created_at, mr.updated_at
         FROM maintenance_requests mr
         INNER JOIN tenants t ON t.id = mr.tenant_id
         INNER JOIN units u ON u.id = mr.unit_id
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties p ON p.id = b.property_id
         WHERE t.owner_id = ? AND p.owner_id = ?
           AND mr.deleted_at IS NULL
         ORDER BY mr.id DESC`,
        [Number(ownerId), Number(ownerId)]
      );
      return rows.map(normalize);
    },

    async findByOwner(ownerId, requestId) {
      const [rows] = await pool.query(
        `SELECT mr.id, mr.tenant_id, mr.unit_id, mr.description,
                mr.image_url, mr.status, mr.assigned_to,
                mr.resolution, mr.expense, mr.created_at, mr.updated_at
         FROM maintenance_requests mr
         INNER JOIN tenants t ON t.id = mr.tenant_id
         INNER JOIN units u ON u.id = mr.unit_id
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties p ON p.id = b.property_id
         WHERE mr.id = ? AND t.owner_id = ? AND p.owner_id = ?
           AND mr.deleted_at IS NULL
         LIMIT 1`,
        [Number(requestId), Number(ownerId), Number(ownerId)]
      );
      return normalize(rows[0]);
    },

    async createForTenant(tenantId, input) {
      validateInput(input);
      const unitId = await findTenantUnit(tenantId);
      if (!unitId) {
        throw new MaintenanceRequestRepositoryError(
          'LEASE_NOT_FOUND',
          'No active lease was found for this tenant'
        );
      }
      const [result] = await pool.query(
        `INSERT INTO maintenance_requests
         (tenant_id, unit_id, description, image_url, status,
          assigned_to, resolution, expense)
         VALUES (?, ?, ?, ?, 'open', NULL, NULL, 0)`,
        [
          Number(tenantId),
          unitId,
          input.description.trim(),
          input.imageUrl || null
        ]
      );
      const [rows] = await pool.query(
        `SELECT id, tenant_id, unit_id, description, image_url,
                status, assigned_to, resolution, expense,
                created_at, updated_at
         FROM maintenance_requests
         WHERE id = ?`,
        [Number(result.insertId)]
      );
      return normalize(rows[0]);
    },

    async update(ownerId, requestId, input) {
      const existing = await this.findByOwner(ownerId, requestId);
      if (!existing) return null;

      if (input.status !== undefined) {
        validateMaintenanceStatus(input.status);
        validateMaintenanceTransition(existing.status, input.status);
      }
      validateInput({
        description: input.description ?? existing.description,
        imageUrl: input.imageUrl ?? existing.imageUrl,
        expense: input.expense ?? existing.expense
      });

      const status = input.status ?? existing.status;
      const assignedTo =
        input.assignedTo === undefined
          ? existing.assignedTo
          : input.assignedTo === null
            ? null
            : Number(input.assignedTo);
      const resolution =
        input.resolution === undefined
          ? existing.resolution
          : input.resolution;
      const expense =
        input.expense === undefined
          ? existing.expense
          : Number(input.expense);

      await pool.query(
        `UPDATE maintenance_requests
         SET status = ?, assigned_to = ?, resolution = ?, expense = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [
          status,
          assignedTo,
          resolution,
          expense,
          Number(requestId)
        ]
      );
      return this.findByOwner(ownerId, requestId);
    }
  };
}
