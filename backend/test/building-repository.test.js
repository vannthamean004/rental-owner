import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingRepository,
  BuildingRepositoryError
} from '../src/repositories/building-repository.js';

function createFakeBuildingPool() {
  let nextBuildingId = 1;
  const properties = [
    { id: 1, owner_id: 1, deleted_at: null },
    { id: 2, owner_id: 2, deleted_at: null },
    { id: 3, owner_id: 1, deleted_at: null }
  ];
  const buildings = [];

  return {
    properties,
    buildings,
    async query(sql, values = []) {
      if (
        sql.includes('FROM properties') &&
        sql.includes('WHERE id = ? AND owner_id = ?')
      ) {
        const property = properties.find((item) =>
          item.id === Number(values[0]) &&
          item.owner_id === Number(values[1]) &&
          item.deleted_at === null
        );
        return [[property].filter(Boolean)];
      }

      if (sql.includes('INSERT INTO buildings')) {
        const [propertyId, name, floorCount, status] = values;
        const building = {
          id: nextBuildingId++,
          property_id: propertyId,
          name,
          floor_count: floorCount,
          status,
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null
        };
        buildings.push(building);
        return [{ insertId: building.id }];
      }

      if (
        sql.includes('FROM buildings b') &&
        sql.includes('ORDER BY b.id DESC')
      ) {
        const ownerId = Number(values[0]);
        const ownerPropertyIds = properties
          .filter((property) =>
            property.owner_id === ownerId &&
            property.deleted_at === null
          )
          .map((property) => property.id);
        const result = buildings.filter((building) =>
          ownerPropertyIds.includes(building.property_id) &&
          building.deleted_at === null
        );
        return [result];
      }

      if (
        sql.includes('FROM buildings b') &&
        sql.includes('b.id = ?')
      ) {
        const buildingId = Number(values[0]);
        const ownerId = Number(values[1]);
        const building = buildings.find((item) => item.id === buildingId);
        if (!building) {
          return [[]];
        }
        const property = properties.find((item) =>
          item.id === building.property_id &&
          item.owner_id === ownerId &&
          item.deleted_at === null
        );
        return [[building].filter(Boolean).filter(() => Boolean(property))];
      }

      if (sql.includes('UPDATE buildings')) {
        const [
          propertyId,
          name,
          floorCount,
          status,
          buildingId
        ] = values;
        const building = buildings.find((item) => item.id === Number(buildingId));
        if (building) {
          building.property_id = propertyId;
          building.name = name;
          building.floor_count = floorCount;
          building.status = status;
        }
        return [{ affectedRows: building ? 1 : 0 }];
      }

      return [[]];
    }
  };
}

test('building repository creates and lists only owned buildings', async () => {
  const pool = createFakeBuildingPool();
  const repository = createBuildingRepository(pool);

  await repository.create(1, {
    propertyId: 1,
    name: 'Building A',
    floorCount: 3,
    status: 'active'
  });
  await repository.create(2, {
    propertyId: 2,
    name: 'Building B',
    floorCount: 2,
    status: 'active'
  });

  const ownerOneBuildings = await repository.listByOwner(1);
  const ownerTwoBuildings = await repository.listByOwner(2);

  assert.equal(ownerOneBuildings.length, 1);
  assert.equal(ownerOneBuildings[0].name, 'Building A');
  assert.equal(ownerTwoBuildings[0].name, 'Building B');
});

test('building cannot be attached to another owner property', async () => {
  const repository = createBuildingRepository(createFakeBuildingPool());

  await assert.rejects(
    repository.create(1, {
      propertyId: 2,
      name: 'Building A'
    }),
    (error) =>
      error instanceof BuildingRepositoryError &&
      error.code === 'FORBIDDEN'
  );
});

test('building repository finds and updates owned building', async () => {
  const pool = createFakeBuildingPool();
  const repository = createBuildingRepository(pool);
  await repository.create(1, {
    propertyId: 1,
    name: 'Building A',
    floorCount: 3
  });

  assert.equal((await repository.findByOwner(1, 1)).name, 'Building A');
  assert.equal(await repository.findByOwner(2, 1), null);

  const updated = await repository.update(1, 1, {
    name: 'Building Updated',
    floorCount: 4,
    status: 'inactive'
  });

  assert.equal(updated.name, 'Building Updated');
  assert.equal(updated.floorCount, 4);
  assert.equal(updated.status, 'inactive');
});

test('building update cannot move building to another owner property', async () => {
  const pool = createFakeBuildingPool();
  const repository = createBuildingRepository(pool);
  await repository.create(1, {
    propertyId: 1,
    name: 'Building A'
  });

  await assert.rejects(
    repository.update(1, 1, {
      propertyId: 2
    }),
    (error) =>
      error instanceof BuildingRepositoryError &&
      error.code === 'FORBIDDEN'
  );
});

test('building repository validates name, floor count and status', async () => {
  const repository = createBuildingRepository(createFakeBuildingPool());

  await assert.rejects(
    repository.create(1, {
      propertyId: 1,
      name: ''
    }),
    (error) =>
      error instanceof BuildingRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );

  await assert.rejects(
    repository.create(1, {
      propertyId: 1,
      name: 'Building A',
      floorCount: -1
    }),
    (error) =>
      error instanceof BuildingRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );

  await assert.rejects(
    repository.create(1, {
      propertyId: 1,
      name: 'Building A',
      status: 'deleted'
    }),
    (error) =>
      error instanceof BuildingRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );
});
