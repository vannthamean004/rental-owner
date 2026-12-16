import test from 'node:test';
import assert from 'node:assert/strict';
import {
  InvoiceCalculationError,
  normalizeIntegerCents,
  calculateInvoiceTotal,
  validateInvoiceStatus,
  validateInvoiceNumber,
  validateInvoiceDueDate
} from '../src/services/invoice-calculation.js';
import {
  createInvoiceRepository,
  InvoiceRepositoryError
} from '../src/repositories/invoice-repository.js';

test('invoice total is rent plus water electricity and other amounts', () => {
  assert.deepEqual(
    calculateInvoiceTotal({
      rentAmount: 250000,
      waterAmount: 15000,
      electricityAmount: 30000,
      otherAmount: 5000
    }),
    {
      rentAmount: 250000,
      waterAmount: 15000,
      electricityAmount: 30000,
      otherAmount: 5000,
      totalAmount: 300000
    }
  );
});

test('invoice amounts reject negative or fractional cents', () => {
  assert.throws(
    () => normalizeIntegerCents(-1, 'Rent amount'),
    (error) =>
      error instanceof InvoiceCalculationError &&
      error.code === 'VALIDATION_ERROR'
  );
  assert.throws(
    () => normalizeIntegerCents(10.5, 'Water amount'),
    (error) =>
      error instanceof InvoiceCalculationError &&
      error.code === 'VALIDATION_ERROR'
  );
});

test('invoice number, due date and status are validated', () => {
  assert.equal(validateInvoiceNumber('INV-2026-001'), 'INV-2026-001');
  assert.throws(
    () => validateInvoiceNumber(''),
    (error) =>
      error instanceof InvoiceCalculationError &&
      error.code === 'VALIDATION_ERROR'
  );
  assert.equal(validateInvoiceDueDate('2026-02-05'), '2026-02-05');
  assert.throws(
    () => validateInvoiceDueDate('2026-02-30'),
    (error) =>
      error instanceof InvoiceCalculationError &&
      error.code === 'VALIDATION_ERROR'
  );
  assert.equal(validateInvoiceStatus('pending'), true);
  assert.throws(
    () => validateInvoiceStatus('deleted'),
    (error) =>
      error instanceof InvoiceCalculationError &&
      error.code === 'VALIDATION_ERROR'
  );
});

function createFakeInvoicePool() {
  let nextId = 1;
  const invoices = [];
  const ownedLeases = [{ id: 1, owner_id: 1 }];
  const ownedPeriods = [{ id: 10, lease_id: 1 }];

  return {
    invoices,
    async query(sql, values = []) {
      if (
        sql.includes('FROM leases l') &&
        sql.includes('WHERE l.id = ?')
      ) {
        const lease = ownedLeases.find((item) =>
          item.id === Number(values[0]) &&
          item.owner_id === Number(values[1])
        );
        return [[lease].filter(Boolean)];
      }

      if (
        sql.includes('FROM billing_periods bp') &&
        sql.includes('bp.lease_id')
      ) {
        const period = ownedPeriods.find((item) =>
          item.id === Number(values[0]) &&
          item.lease_id === Number(values[1])
        );
        return [[period].filter(Boolean)];
      }

      if (sql.includes('INSERT INTO invoices')) {
        const [
          leaseId,
          billingPeriodId,
          invoiceNumber,
          rentAmount,
          waterAmount,
          electricityAmount,
          otherAmount,
          totalAmount,
          currency,
          status,
          dueDate
        ] = values;
        if (
          invoices.some((invoice) =>
            invoice.invoice_number === invoiceNumber ||
            invoice.billing_period_id === billingPeriodId
          )
        ) {
          const error = new Error('Duplicate invoice');
          error.code = 'ER_DUP_ENTRY';
          throw error;
        }
        const invoice = {
          id: nextId++,
          lease_id: leaseId,
          billing_period_id: billingPeriodId,
          invoice_number: invoiceNumber,
          rent_amount: rentAmount,
          water_amount: waterAmount,
          electricity_amount: electricityAmount,
          other_amount: otherAmount,
          total_amount: totalAmount,
          currency,
          status,
          due_date: dueDate,
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null
        };
        invoices.push(invoice);
        return [{ insertId: invoice.id }];
      }

      if (
        sql.includes('UPDATE invoices SET currency')
      ) {
        const [currency, invoiceId] = values;
        const invoice = invoices.find((item) =>
          item.id === Number(invoiceId)
        );
        if (invoice) invoice.currency = currency;
        return [{ affectedRows: invoice ? 1 : 0 }];
      }

      if (
        sql.includes('FROM invoices i') &&
        sql.includes('i.id = ?')
      ) {
        const invoice = invoices.find((item) =>
          item.id === Number(values[0])
        );
        return [[invoice].filter(Boolean)];
      }

      if (
        sql.includes('FROM invoices i') &&
        sql.includes('WHERE t.owner_id = ?')
      ) {
        return [invoices];
      }

      return [[]];
    }
  };
}

test('invoice repository creates server-calculated invoice', async () => {
  const pool = createFakeInvoicePool();
  const repository = createInvoiceRepository(pool);

  const invoice = await repository.create(1, {
    leaseId: 1,
    billingPeriodId: 10,
    invoiceNumber: 'INV-2026-001',
    currency: 'USD',
    rentAmount: 250000,
    waterAmount: 15000,
    electricityAmount: 30000,
    otherAmount: 5000,
    status: 'pending',
    dueDate: '2026-02-05'
  });

  assert.equal(invoice.leaseId, 1);
  assert.equal(invoice.billingPeriodId, 10);
  assert.equal(invoice.totalAmount, 300000);
});

test('invoice repository rejects cross-owner lease', async () => {
  const repository =
    createInvoiceRepository(createFakeInvoicePool());

  await assert.rejects(
    repository.create(2, {
      leaseId: 1,
      billingPeriodId: 10,
      invoiceNumber: 'INV-2026-002',
      rentAmount: 250000,
      dueDate: '2026-02-05'
    }),
    (error) =>
      error instanceof InvoiceRepositoryError &&
      error.code === 'FORBIDDEN'
  );
});

test('invoice repository rejects duplicate invoice or billing period', async () => {
  const pool = createFakeInvoicePool();
  const repository = createInvoiceRepository(pool);
  const input = {
    leaseId: 1,
    billingPeriodId: 10,
    invoiceNumber: 'INV-2026-001',
    currency: 'USD',
    rentAmount: 250000,
    dueDate: '2026-02-05'
  };

  await repository.create(1, input);
  await assert.rejects(
    repository.create(1, input),
    (error) =>
      error instanceof InvoiceRepositoryError &&
      error.code === 'INVOICE_EXISTS'
  );
});
