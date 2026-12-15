import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createUnitRepository,
  UnitRepositoryError
} from '../src/repositories/unit-repository.js';

function createFakeUnitPool() {
  let nextUnitId = 1;
  const buildings = [
    { id: 1, property_id: 1, owner_id: 1, deleted_at: null },
    { id: 2, property_id: 2, owner_id: 2, deleted_at: null },
    { id: 3, property_id: 3, owner_id: 1, deleted_at: null }
  ];
  const units = [];

  return {
    buildings,
    units,
    async query(sql, values = []) {
      if (
        sql.includes('FROM buildings b') &&
        sql.includes('WHERE b.id = ?')
      ) {
        const building = buildings.find((item) =>
          item.id === Number(values[0]) &&
          item.owner_id === Number(values[1]) &&
          item.deleted_at === null
        );
        return [[building].filter(Boolean)];
      }

      if (sql.includes('INSERT INTO units')) {
        const [buildingId, unitNumber, rentalPrice, status] = values;
        if (
          units.some((unit) =>
            unit.building_id === buildingId &&
            unit.unit_number === unitNumber
          )
        ) {
          const error = new Error('Duplicate unit number');
          error.code = 'ER_DUP_ENTRY';
          throw error;
        }

        const unit = {
          id: nextUnitId++,
          building_id: buildingId,
          unit_number: unitNumber,
          rental_price: rentalPrice,
          status,
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null
        };
        units.push(unit);
        return [{ insertId: unit.id }];
      }

      if (
        sql.includes('FROM units u') &&
        sql.includes('p.owner_id = ?') &&
        sql.includes('u.id = ?')
      ) {
        const unitId = Number(values[0]);
        const ownerId = Number(values[1]);
        const unit = units.find((item) => item.id === unitId);
        if (!unit) {
          return [[]];
        }
        const building = buildings.find((item) =>
          item.id === unit.building_id &&
          item.owner_id === ownerId &&
          item.deleted_at === null
        );
        return [[unit].filter(Boolean).filter(() => Boolean(building))];
      }

      if (
        sql.includes('FROM units u') &&
        sql.includes('p.owner_id = ?')
      ) {
        const ownerId = Number(values[0]);
        const ownedBuildingIds = buildings
          .filter((building) => building.owner_id === ownerId)
          .map((building) => building.id);
        return [units.filter((unit) =>
          ownedBuildingIds.includes(unit.building_id) &&
          unit.deleted_at === null
        )];
      }

      if (sql.includes('UPDATE units')) {
        const [
          buildingId,
          unitNumber,
          rentalPrice,
          status,
          unitId
        ] = values;
        if (
          units.some((unit) =>
            unit.id !== Number(unitId) &&
            unit.building_id === buildingId &&
            unit.unit_number === unitNumber
          )
        ) {
          const error = new Error('Duplicate unit number');
          error.code = 'ER_DUP_ENTRY';
          throw error;
        }
        const unit = units.find((item) => item.id === Number(unitId));
        if (unit) {
          unit.building_id = buildingId;
          unit.unit_number = unitNumber;
          unit.rental_price = rentalPrice;
          unit.status = status;
        }
        return [{ affectedRows: unit ? 1 : 0 }];
      }

      return [[]];
    }
  };
}

test('unit repository creates and lists owned units', async () => {
  const pool = createFakeUnitPool();
  const repository = createUnitRepository(pool);

  await repository.create(1, {
    buildingId: 1,
    unitNumber: 'A-101',
    rentalPrice: 250000,
    status: 'vacant'
  });
  await repository.create(2, {
    buildingId: 2,
    unitNumber: 'B-201',
    rentalPrice: 300000,
    status: 'vacant'
  });

  const ownerOneUnits = await repository.listByOwner(1);
  assert.equal(ownerOneUnits.length, 1);
  assert.equal(ownerOneUnits[0].unitNumber, 'A-101');
  assert.equal(ownerOneUnits[0].rentalPrice, 250000);
});

test('unit cannot be attached to another owner building', async () => {
  const repository = createUnitRepository(createFakeUnitPool());

  await assert.rejects(
    repository.create(1, {
      buildingId: 2,
      unitNumber: 'A-101',
      rentalPrice: 250000
    }),
    (error) =>
      error instanceof UnitRepositoryError &&
      error.code === 'FORBIDDEN'
  );
});

test('unit number must be unique within building', async () => {
  const pool = createFakeUnitPool();
  const repository = createUnitRepository(pool);
  await repository.create(1, {
    buildingId: 1,
    unitNumber: 'A-101',
    rentalPrice: 250000
  });

  await assert.rejects(
    repository.create(1, {
      buildingId: 1,
      unitNumber: 'A-101',
      rentalPrice: 260000
    }),
    (error) =>
      error instanceof UnitRepositoryError &&
      error.code === 'UNIT_NUMBER_EXISTS'
  );
});

test('unit repository finds and updates owned unit', async () => {
  const pool = createFakeUnitPool();
  const repository = createUnitRepository(pool);
  await repository.create(1, {
    buildingId: 1,
    unitNumber: 'A-101',
    rentalPrice: 250000,
    status: 'vacant'
  });

  assert.equal((await repository.findByOwner(1, 1)).unitNumber, 'A-101');
  assert.equal(await repository.findByOwner(2, 1), null);

  const updated = await repository.update(1, 1, {
    unitNumber: 'A-102',
    rentalPrice: 275000,
    status: 'occupied'
  });

  assert.equal(updated.unitNumber, 'A-102');
  assert.equal(updated.rentalPrice, 275000);
  assert.equal(updated.status, 'occupied');
});

test('unit repository validates number, rental price and status', async () => {
  const repository = createUnitRepository(createFakeUnitPool());

  await assert.rejects(
    repository.create(1, {
      buildingId: 1,
      unitNumber: '',
      rentalPrice: 250000
    }),
    (error) =>
      error instanceof UnitRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );

  await assert.rejects(
    repository.create(1, {
      buildingId: 1,
      unitNumber: 'A-101',
      rentalPrice: -1
    }),
    (error) =>
      error instanceof UnitRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );

  await assert.rejects(
    repository.create(1, {
      buildingId: 1,
      unitNumber: 'A-101',
      rentalPrice: 250000,
      status: 'deleted'
    }),
    (error) =>
      error instanceof UnitRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );
});
