import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAINTENANCE_STATUSES,
  validateMaintenanceTransition
} from '../src/services/maintenance-state.js';
import {
  createMaintenanceRequestRepository,
  MaintenanceRequestRepositoryError
} from '../src/repositories/maintenance-request-repository.js';

test('maintenance statuses include M6 states', () => {
  assert.deepEqual(MAINTENANCE_STATUSES, [
    'open',
    'assigned',
    'in_progress',
    'resolved',
    'cancelled'
  ]);
});

test('maintenance transitions reject invalid updates', () => {
  assert.equal(
    validateMaintenanceTransition('open', 'assigned'),
    true
  );
  assert.throws(
    () => validateMaintenanceTransition('resolved', 'open'),
    (error) =>
      error.code === 'INVALID_MAINTENANCE_TRANSITION'
  );
});

function createFakePool() {
  const requests = [];
  return {
    requests,
    async query(sql, values = []) {
      if (
        sql.includes('FROM leases l') &&
        sql.includes('l.status =')
      ) {
        return [[{ unit_id: 5 }]];
      }
      if (sql.includes('INSERT INTO maintenance_requests')) {
        const request = {
          id: requests.length + 1,
          tenant_id: Number(values[0]),
          unit_id: Number(values[1]),
          description: values[2],
          image_url: values[3],
          status: 'open',
          assigned_to: null,
          resolution: null,
          expense: 0,
          created_at: new Date(),
          updated_at: new Date()
        };
        requests.push(request);
        return [{ insertId: request.id }];
      }
      if (
        sql.includes('FROM maintenance_requests') &&
        sql.includes('WHERE id = ?')
      ) {
        const request = requests.find((item) =>
          item.id === Number(values[0])
        );
        return [[request].filter(Boolean)];
      }
      if (
        sql.includes('FROM maintenance_requests mr') &&
        sql.includes('p.owner_id = ?')
      ) {
        return [requests];
      }
      if (sql.includes('UPDATE maintenance_requests')) {
        const request = requests.find((item) =>
          item.id === Number(values[4])
        );
        if (request) {
          request.status = values[0];
          request.assigned_to = values[1];
          request.resolution = values[2];
          request.expense = values[3];
        }
        return [{ affectedRows: request ? 1 : 0 }];
      }
      return [[]];
    }
  };
}

test('tenant maintenance repository creates active-lease request', async () => {
  const pool = createFakePool();
  const repository =
    createMaintenanceRequestRepository(pool);
  const request =
    await repository.createForTenant(7, {
      description: 'Kitchen tap is leaking',
      imageUrl: 'telegram-file:abc123'
    });
  assert.equal(request.tenantId, 7);
  assert.equal(request.unitId, 5);
  assert.equal(request.status, 'open');
  assert.equal(request.description, 'Kitchen tap is leaking');
});

test('owner can create a request only for a tenant with an active lease', async () => {
  const pool = createFakePool();
  const repository = createMaintenanceRequestRepository(pool);
  const request = await repository.createByOwner(12, 7, {
    description: 'Repair the bathroom tap'
  });

  assert.equal(request.tenantId, 7);
  assert.equal(request.unitId, 5);
  assert.match(
    pool.requests[0].description,
    /bathroom tap/
  );
});

test('maintenance update preserves an unassigned owner as null', async () => {
  const repository =
    createMaintenanceRequestRepository(createFakePool());
  const request = await repository.createForTenant(7, {
    description: 'Kitchen tap is leaking'
  });

  const updated = await repository.update(1, request.id, {
    status: 'assigned',
    assignedTo: null,
    resolution: 'Technician notified',
    expense: 100
  });

  assert.equal(updated.status, 'assigned');
  assert.equal(updated.assignedTo, null);
  assert.equal(updated.resolution, 'Technician notified');
  assert.equal(updated.expense, 100);
});

test('maintenance update can save expense and resolution without changing status', async () => {
  const repository =
    createMaintenanceRequestRepository(createFakePool());
  const request = await repository.createForTenant(7, {
    description: 'Kitchen tap is leaking'
  });

  const updated = await repository.update(1, request.id, {
    status: 'open',
    expense: 250,
    resolution: 'Replaced the washer'
  });

  assert.equal(updated.status, 'open');
  assert.equal(updated.expense, 250);
  assert.equal(updated.resolution, 'Replaced the washer');
});

test('maintenance repository rejects short description', async () => {
  const repository =
    createMaintenanceRequestRepository(createFakePool());
  await assert.rejects(
    repository.createForTenant(7, { description: 'no' }),
    (error) =>
      error instanceof MaintenanceRequestRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );
});
