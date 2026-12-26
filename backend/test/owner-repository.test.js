import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOwnerRepository,
  OwnerRepositoryError
} from '../src/repositories/owner-repository.js';

function createFakePool(initialOwner = null) {
  const owners = initialOwner ? [initialOwner] : [];
  let nextId = 1;

  return {
    owners,
    async query(sql, values = []) {
      if (sql.includes('INSERT INTO owners')) {
        const [name, email, passwordHash, phone] = values;
        if (owners.some((owner) => owner.email === email)) {
          const duplicateError = new Error('Duplicate email');
          duplicateError.code = 'ER_DUP_ENTRY';
          throw duplicateError;
        }

        const owner = {
          id: nextId++,
          name,
          email,
          password_hash: passwordHash,
          phone,
          bank_name: null,
          bank_account_name: null,
          bank_account_number: null,
          bank_currency: 'USD',
          exchange_rate_khr_per_usd: null,
          signature_data_url: null,
          payment_qr_data_url: null,
          status: 'active',
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null
        };
        owners.push(owner);
        return [{ insertId: owner.id }];
      }

      if (sql.includes('UPDATE owners')) {
        if (sql.includes('SET signature_data_url = ?,')) {
          const owner = owners.find((item) => item.id === Number(values[2]));
          if (!owner) {
            return [{ affectedRows: 0 }];
          }
          owner.signature_data_url = values[0];
          owner.payment_qr_data_url = values[1];
          return [{ affectedRows: 1 }];
        }

        if (sql.includes('SET signature_data_url = ?')) {
          const owner = owners.find((item) => item.id === Number(values[1]));
          if (!owner) {
            return [{ affectedRows: 0 }];
          }
          owner.signature_data_url = values[0];
          return [{ affectedRows: 1 }];
        }

        if (sql.includes('SET exchange_rate_khr_per_usd = ?')) {
          const owner = owners.find((item) => item.id === Number(values[1]));
          if (!owner) {
            return [{ affectedRows: 0 }];
          }
          owner.exchange_rate_khr_per_usd = values[0];
          return [{ affectedRows: 1 }];
        }

        const owner = owners.find((item) => item.id === Number(values[4]));
        if (!owner) {
          return [{ affectedRows: 0 }];
        }
        [
          owner.bank_name,
          owner.bank_account_name,
          owner.bank_account_number,
          owner.bank_currency
        ] = values;
        return [{ affectedRows: 1 }];
      }

      if (sql.includes('WHERE email = ?')) {
        const owner = owners.find((item) => item.email === values[0]);
        const row = owner ? { ...owner } : null;
        if (row && !sql.includes('signature_data_url')) {
          delete row.signature_data_url;
          delete row.payment_qr_data_url;
        }
        return [[row].filter(Boolean)];
      }

      if (sql.includes('WHERE id = ?')) {
        const owner = owners.find((item) => item.id === Number(values[0]));
        const row = owner ? { ...owner } : null;
        if (row && !sql.includes('signature_data_url')) {
          delete row.signature_data_url;
          delete row.payment_qr_data_url;
        }
        return [[row].filter(Boolean)];
      }

      return [[]];
    }
  };
}

test('createOwner stores an owner and returns normalized data', async () => {
  const pool = createFakePool();
  const repository = createOwnerRepository(pool);

  const owner = await repository.create({
    name: 'Owner One',
    email: 'owner@example.com',
    passwordHash: 'scrypt$hash',
    phone: '012345678'
  });

  assert.equal(owner.id, 1);
  assert.equal(owner.email, 'owner@example.com');
  assert.equal(owner.passwordHash, 'scrypt$hash');
  assert.equal(owner.status, 'active');
});

test('findByEmail finds an owner by email', async () => {
  const pool = createFakePool();
  const repository = createOwnerRepository(pool);
  await repository.create({
    name: 'Owner One',
    email: 'owner@example.com',
    passwordHash: 'scrypt$hash'
  });

  const owner = await repository.findByEmail('owner@example.com');

  assert.equal(owner.name, 'Owner One');
  assert.equal(owner.passwordHash, 'scrypt$hash');
  assert.equal(await repository.findByEmail('missing@example.com'), null);
});

test('findById finds an owner by id', async () => {
  const pool = createFakePool();
  const repository = createOwnerRepository(pool);
  await repository.create({
    name: 'Owner One',
    email: 'owner@example.com',
    passwordHash: 'scrypt$hash'
  });

  assert.equal((await repository.findById(1)).email, 'owner@example.com');
  assert.equal(await repository.findById(999), null);
  assert.equal(await repository.findById('invalid'), null);
});

test('findByIdWithSignature selects private invoice images only on request', async () => {
  const repository = createOwnerRepository(createFakePool());
  await repository.create({
    name: 'Owner One',
    email: 'owner@example.com',
    passwordHash: 'scrypt$hash'
  });
  await repository.updateSignatureDataUrl(
    1,
    'data:image/png;base64,iVBORw0KGgo='
  );

  assert.equal((await repository.findById(1)).signatureDataUrl, '');
  assert.equal(
    (await repository.findByIdWithSignature(1)).signatureDataUrl,
    'data:image/png;base64,iVBORw0KGgo='
  );
  assert.equal((await repository.findById(1)).paymentQrDataUrl, '');
});

test('updateBankDetails persists invoice payment information', async () => {
  const repository = createOwnerRepository(createFakePool());
  await repository.create({
    name: 'Owner One',
    email: 'owner@example.com',
    passwordHash: 'scrypt$hash'
  });

  test('updateExchangeRate persists the owner currency exchange rate', async () => {
    const repository = createOwnerRepository(createFakePool());
    await repository.create({
      name: 'Owner One',
      email: 'owner@example.com',
      passwordHash: 'scrypt$hash'
    });

    const owner = await repository.updateExchangeRate(1, '4100.5000');

    assert.equal(owner.exchangeRateKhrPerUsd, 4100.5);
  });

  const owner = await repository.updateBankDetails(1, {
    bankName: 'ABA Bank',
    bankAccountName: 'Owner One',
    bankAccountNumber: '000 387 094',
    bankCurrency: 'USD'
  });

  assert.equal(owner.bankName, 'ABA Bank');
  assert.equal(owner.bankAccountName, 'Owner One');
  assert.equal(owner.bankAccountNumber, '000 387 094');
  assert.equal(owner.bankCurrency, 'USD');
});

test('updateSignatureDataUrl persists a private owner signature', async () => {
  const repository = createOwnerRepository(createFakePool());
  await repository.create({
    name: 'Owner One',
    email: 'owner@example.com',
    passwordHash: 'scrypt$hash'
  });
  const signatureDataUrl = 'data:image/png;base64,iVBORw0KGgo=';

  const owner = await repository.updateSignatureDataUrl(
    1,
    signatureDataUrl
  );

  assert.equal(owner.signatureDataUrl, signatureDataUrl);
});

test('updateInvoiceImages persists the signature and payment QR together', async () => {
  const repository = createOwnerRepository(createFakePool());
  await repository.create({
    name: 'Owner One',
    email: 'owner@example.com',
    passwordHash: 'scrypt$hash'
  });
  const signatureDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const paymentQrDataUrl = 'data:image/png;base64,iVBORw0KGgo=';

  const owner = await repository.updateInvoiceImages(
    1,
    signatureDataUrl,
    paymentQrDataUrl
  );

  assert.equal(owner.signatureDataUrl, signatureDataUrl);
  assert.equal(owner.paymentQrDataUrl, paymentQrDataUrl);
});

test('duplicate email returns EMAIL_EXISTS', async () => {
  const pool = createFakePool();
  const repository = createOwnerRepository(pool);
  await repository.create({
    name: 'Owner One',
    email: 'owner@example.com',
    passwordHash: 'scrypt$hash'
  });

  await assert.rejects(
    repository.create({
      name: 'Owner Two',
      email: 'owner@example.com',
      passwordHash: 'scrypt$other'
    }),
    (error) =>
      error instanceof OwnerRepositoryError &&
      error.code === 'EMAIL_EXISTS'
  );
});

test('create rejects missing required fields', async () => {
  const repository = createOwnerRepository(createFakePool());

  await assert.rejects(
    repository.create({
      name: '',
      email: 'owner@example.com',
      passwordHash: 'scrypt$hash'
    }),
    (error) =>
      error instanceof OwnerRepositoryError &&
      error.code === 'VALIDATION_ERROR'
  );
});
