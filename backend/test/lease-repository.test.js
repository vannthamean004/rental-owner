import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLeaseRepository,
  LeaseRepositoryError
} from '../src/repositories/lease-repository.js';

function createFakeLeasePool() {
  let nextId = 1;
  const tenants = [
    { id: 1, owner_id: 1, deleted_at: null },
    { id: 2, owner_id: 2, deleted_at: null }
  ];
  const units = [
    { id: 1, owner_id: 1, deleted_at: null },
    { id: 2, owner_id: 2, deleted_at: null }
  ];
  const leases = [];

  return {
    tenants,
    units,
    leases,
    async query(sql, values = []) {
      if (sql.includes('FROM tenants') && sql.includes('WHERE id = ?')) {
        const tenant = tenants.find((item) =>
          item.id === Number(values[0]) &&
          item.owner_id === Number(values[1]) &&
          item.deleted_at === null
        );
        return [[tenant].filter(Boolean)];
      }

      if (sql.includes('FROM units u') && sql.includes('WHERE u.id = ?')) {
        const unit = units.find((item) =>
          item.id === Number(values[0]) &&
          item.owner_id === Number(values[1]) &&
          item.deleted_at === null
        );
        return [[unit].filter(Boolean)];
      }

      if (sql.includes('INSERT INTO leases')) {
        const [
          tenantId,
          unitId,
          startDate,
          endDate,
          monthlyRent,
          depositAmount,
          status
        ] = values;
        const lease = {
          id: nextId++,
          tenant_id: tenantId,
          unit_id: unitId,
          start_date: startDate,
          end_date: endDate,
          monthly_rent: monthlyRent,
          deposit_amount: depositAmount,
          status,
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null
        };
        leases.push(lease);
        return [{ insertId: lease.id }];
      }

      if (
        sql.includes('FROM leases l') &&
        sql.includes('WHERE l.id = ?')
      ) {
        const leaseId = Number(values[0]);
        const ownerId = Number(values[1]);
        const lease = leases.find((item) => item.id === leaseId);
        if (!lease) {
          return [[]];
        }
        const tenant = tenants.find((item) =>
          item.id === lease.tenant_id &&
          item.owner_id === ownerId
        );
        const unit = units.find((item) =>
          item.id === lease.unit_id &&
          item.owner_id === ownerId
        );
        return [[lease].filter(() => Boolean(tenant && unit))];
      }

      if (
        sql.includes('FROM leases l') &&
        sql.includes('WHERE t.owner_id = ?')
      ) {
        const ownerId = Number(values[0]);
        return [leases.filter((lease) => {
          const tenant = tenants.find((item) => item.id === lease.tenant_id);
          const unit = units.find((item) => item.id === lease.unit_id);
          return tenant?.owner_id === ownerId && unit?.owner_id === ownerId;
        })];
      }

      if (sql.includes('UPDATE leases') && sql.includes('status = ?')) {
        const [
          tenantId,
          unitId,
          startDate,
          endDate,
          monthlyRent,
          depositAmount,
          status,
          leaseId
        ] = values;
        const lease = leases.find((item) => item.id === Number(leaseId));
        if (lease) {
          lease.tenant_id = tenantId;
          lease.unit_id = unitId;
          lease.start_date = startDate;
          lease.end_date = endDate;
          lease.monthly_rent = monthlyRent;
          lease.deposit_amount = depositAmount;
          lease.status = status;
        }
        return [{ affectedRows: lease ? 1 : 0 }];
      }

      if (
        sql.includes('UPDATE leases') &&
        sql.includes("status = 'terminated'")
      ) {
        const lease = leases.find((item) => item.id === Number(values[0]));
        if (lease) {
          lease.status = 'terminated';
        }
        return [{ affectedRows: lease ? 1 : 0 }];
      }

      return [[]];
    }
  };
}

test('lease repository creates and lists owned leases', async () => {
  const pool = createFakeLeasePool();
  const repository = createLeaseRepository(pool);

  const lease = await repository.create(1, {
    tenantId: 1,
    unitId: 1,
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    monthlyRent: 250000,
    depositAmount: 500000,
    status: 'active'
  });

  assert.equal(lease.ownerId, undefined);
  assert.equal(lease.tenantId, 1);
  assert.equal(lease.unitId, 1);
  assert.equal(lease.monthlyRent, 250000);
  assert.equal((await repository.listByOwner(1)).length, 1);
  assert.equal((await repository.listByOwner(2)).length, 0);
});

test('lease repository supports ongoing leases without an end date', async () => {
  const pool = createFakeLeasePool();
  const repository = createLeaseRepository(pool);

  const lease = await repository.create(1, {
    tenantId: 1,
    unitId: 1,
    startDate: '2026-01-01',
    endDate: '',
    status: 'active'
  });

  assert.equal(lease.endDate, null);
  assert.equal(pool.leases[0].end_date, null);
});

test('lease cannot attach cross-owner tenant or unit', async () => {
  const repository = createLeaseRepository(createFakeLeasePool());

  await assert.rejects(
    repository.create(1, {
      tenantId: 2,
      unitId: 1,
      startDate: '2026-01-01',
      endDate: '2026-12-31'
    }),
    (error) =>
      error instanceof LeaseRepositoryError &&
      error.code === 'FORBIDDEN'
  );

  await assert.rejects(
    repository.create(1, {
      tenantId: 1,
      unitId: 2,
      startDate: '2026-01-01',
      endDate: '2026-12-31'
    }),
    (error) =>
      error instanceof LeaseRepositoryError &&
      error.code === 'FORBIDDEN'
  );
});

test('lease repository validates dates, rent and status', async () => {
  const repository = createLeaseRepository(createFakeLeasePool());

  await assert.rejects(
    repository.create(1, {
      tenantId: 1,
      unitId: 1,
      startDate: '2026-12-31',
      endDate: '2026-01-01'
    }),
    (error) =>
      error instanceof LeaseRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );

  await assert.rejects(
    repository.create(1, {
      tenantId: 1,
      unitId: 1,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      monthlyRent: -1
    }),
    (error) =>
      error instanceof LeaseRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );

  await assert.rejects(
    repository.create(1, {
      tenantId: 1,
      unitId: 1,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      status: 'deleted'
    }),
    (error) =>
      error instanceof LeaseRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );
});

test('lease repository updates and terminates owned lease', async () => {
  const pool = createFakeLeasePool();
  const repository = createLeaseRepository(pool);
  await repository.create(1, {
    tenantId: 1,
    unitId: 1,
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    monthlyRent: 250000,
    depositAmount: 500000,
    status: 'draft'
  });

  const updated = await repository.update(1, 1, {
    monthlyRent: 275000,
    status: 'active',
    endDate: null
  });
  assert.equal(updated.monthlyRent, 275000);
  assert.equal(updated.status, 'active');
  assert.equal(updated.endDate, null);

  const terminated = await repository.terminate(1, 1);
  assert.equal(terminated.status, 'terminated');
  assert.equal(await repository.findByOwner(2, 1), null);
});
