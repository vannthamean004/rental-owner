import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPropertyRepository,
  PropertyRepositoryError
} from '../src/repositories/property-repository.js';

function createFakePropertyPool() {
  let nextId = 1;
  const properties = [];

  return {
    properties,
    async query(sql, values = []) {
      if (sql.includes('INSERT INTO properties')) {
        const [ownerId, name, address, status] = values;
        const property = {
          id: nextId++,
          owner_id: ownerId,
          name,
          address,
          status,
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null
        };
        properties.push(property);
        return [{ insertId: property.id }];
      }

      if (sql.includes('FROM properties') && sql.includes('WHERE owner_id = ?')) {
        return [properties.filter((property) =>
          property.owner_id === Number(values[0]) &&
          property.deleted_at === null
        )];
      }

      if (sql.includes('UPDATE properties')) {
        const [name, address, status, propertyId, ownerId] = values;
        const property = properties.find((item) =>
          item.id === Number(propertyId) &&
          item.owner_id === Number(ownerId)
        );
        if (property) {
          property.name = name;
          property.address = address;
          property.status = status;
        }
        return [{ affectedRows: property ? 1 : 0 }];
      }

      if (sql.includes('WHERE id = ? AND owner_id = ?')) {
        const property = properties.find((item) =>
          item.id === Number(values[0]) &&
          item.owner_id === Number(values[1]) &&
          item.deleted_at === null
        );
        return [[property].filter(Boolean)];
      }

      return [[]];
    }
  };
}

test('property repository creates and lists only owner properties', async () => {
  const pool = createFakePropertyPool();
  const repository = createPropertyRepository(pool);

  await repository.create(1, {
    name: 'Family House',
    address: 'Phnom Penh',
    status: 'active'
  });
  await repository.create(2, {
    name: 'Other House',
    address: 'Siem Reap',
    status: 'active'
  });

  const ownerOneProperties = await repository.listByOwner(1);
  const ownerTwoProperties = await repository.listByOwner(2);

  assert.equal(ownerOneProperties.length, 1);
  assert.equal(ownerOneProperties[0].ownerId, 1);
  assert.equal(ownerOneProperties[0].name, 'Family House');
  assert.equal(ownerTwoProperties[0].ownerId, 2);
});

test('property repository finds property only by owner and property ID', async () => {
  const pool = createFakePropertyPool();
  const repository = createPropertyRepository(pool);
  await repository.create(1, {
    name: 'Family House',
    address: 'Phnom Penh'
  });

  assert.equal((await repository.findByOwner(1, 1)).name, 'Family House');
  assert.equal(await repository.findByOwner(2, 1), null);
});

test('property repository updates only owner-owned property', async () => {
  const pool = createFakePropertyPool();
  const repository = createPropertyRepository(pool);
  await repository.create(1, {
    name: 'Family House',
    address: 'Phnom Penh'
  });

  const updated = await repository.update(1, 1, {
    name: 'Updated House',
    status: 'inactive'
  });
  const forbiddenUpdate = await repository.update(2, 1, {
    name: 'Hacked House'
  });

  assert.equal(updated.name, 'Updated House');
  assert.equal(updated.status, 'inactive');
  assert.equal(forbiddenUpdate, null);
  assert.equal((await repository.findByOwner(1, 1)).name, 'Updated House');
});

test('property repository validates required fields and status', async () => {
  const repository = createPropertyRepository(createFakePropertyPool());

  await assert.rejects(
    repository.create(1, {
      name: '',
      address: 'Phnom Penh'
    }),
    (error) =>
      error instanceof PropertyRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );

  await assert.rejects(
    repository.create(1, {
      name: 'Family House',
      address: 'Phnom Penh',
      status: 'deleted'
    }),
    (error) =>
      error instanceof PropertyRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );
});
