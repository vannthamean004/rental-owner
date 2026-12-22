import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTenantRepository,
  TenantRepositoryError
} from '../src/repositories/tenant-repository.js';

function createFakeTenantPool() {
  let nextId = 1;
  const tenants = [];

  return {
    tenants,
    async query(sql, values = []) {
      if (sql.includes('INSERT INTO tenants')) {
        const [ownerId, fullName, phone, email, status] = values;
        const tenant = {
          id: nextId++,
          owner_id: ownerId,
          full_name: fullName,
          phone,
          email,
          status,
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null
        };
        tenants.push(tenant);
        return [{ insertId: tenant.id }];
      }

      if (
        sql.includes('FROM tenants') &&
        (sql.includes('WHERE owner_id = ?') ||
          sql.includes('WHERE t.owner_id = ?'))
      ) {
        const ownerTenants = tenants.filter((tenant) =>
          tenant.owner_id === Number(values[0]) &&
          tenant.deleted_at === null
        );
        if (sql.includes('AS telegram_linked')) {
          return [ownerTenants.map((tenant) => ({
            ...tenant,
            unit_number: tenant.id === 1 ? 'A-101' : null,
            telegram_linked: tenant.id === 1 ? 1 : 0
          }))];
        }
        return [ownerTenants];
      }

      if (sql.includes('UPDATE tenants')) {
        const [
          fullName,
          phone,
          email,
          status,
          tenantId,
          ownerId
        ] = values;
        const tenant = tenants.find((item) =>
          item.id === Number(tenantId) &&
          item.owner_id === Number(ownerId)
        );
        if (tenant) {
          tenant.full_name = fullName;
          tenant.phone = phone;
          tenant.email = email;
          tenant.status = status;
        }
        return [{ affectedRows: tenant ? 1 : 0 }];
      }

      if (sql.includes('WHERE id = ? AND owner_id = ?')) {
        const tenant = tenants.find((item) =>
          item.id === Number(values[0]) &&
          item.owner_id === Number(values[1]) &&
          item.deleted_at === null
        );
        return [[tenant].filter(Boolean)];
      }

      return [[]];
    }
  };
}

test('tenant repository creates and lists only owner tenants', async () => {
  const pool = createFakeTenantPool();
  const repository = createTenantRepository(pool);

  await repository.create(1, {
    fullName: 'Tenant A',
    phone: '012345678',
    email: 'tenant-a@example.com',
    status: 'active'
  });
  await repository.create(2, {
    fullName: 'Tenant B',
    email: 'tenant-b@example.com',
    status: 'active'
  });

  const ownerOneTenants = await repository.listByOwner(1);
  const ownerTwoTenants = await repository.listByOwner(2);

  assert.equal(ownerOneTenants.length, 1);
  assert.equal(ownerOneTenants[0].ownerId, 1);
  assert.equal(ownerOneTenants[0].fullName, 'Tenant A');
  assert.equal(ownerOneTenants[0].unitNumber, 'A-101');
  assert.equal(ownerOneTenants[0].telegramLinked, true);
  assert.equal(ownerTwoTenants[0].ownerId, 2);
});

test('tenant repository finds and updates owned tenant', async () => {
  const pool = createFakeTenantPool();
  const repository = createTenantRepository(pool);
  await repository.create(1, {
    fullName: 'Tenant A',
    email: 'tenant-a@example.com'
  });

  assert.equal((await repository.findByOwner(1, 1)).fullName, 'Tenant A');
  assert.equal(await repository.findByOwner(2, 1), null);

  const updated = await repository.update(1, 1, {
    fullName: 'Tenant Updated',
    phone: '098765432',
    status: 'inactive'
  });

  assert.equal(updated.fullName, 'Tenant Updated');
  assert.equal(updated.phone, '098765432');
  assert.equal(updated.status, 'inactive');
});

test('tenant repository rejects invalid contact and status', async () => {
  const repository = createTenantRepository(createFakeTenantPool());

  await assert.rejects(
    repository.create(1, {
      fullName: 'A',
      email: 'invalid-email'
    }),
    (error) =>
      error instanceof TenantRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );

  await assert.rejects(
    repository.create(1, {
      fullName: 'Tenant A',
      phone: 'abc',
      email: 'tenant@example.com'
    }),
    (error) =>
      error instanceof TenantRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );

  await assert.rejects(
    repository.create(1, {
      fullName: 'Tenant A',
      status: 'deleted'
    }),
    (error) =>
      error instanceof TenantRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );
});
