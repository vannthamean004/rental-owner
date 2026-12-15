import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createReceiptNumber,
  formatReceipt
} from '../src/services/receipt.js';
import {
  createReceiptRepository,
  ReceiptRepositoryError
} from '../src/repositories/receipt-repository.js';

test('receipt number identifies payment', () => {
  assert.match(
    createReceiptNumber(12, 1700000000000),
    /^RCT-12-1700000000000-[A-F0-9]{8}$/
  );
});

test('receipt format includes itemized server amounts', () => {
  const text = formatReceipt({
    receiptNumber: 'RCT-12-001',
    rentAmount: 250000,
    waterAmount: 15000,
    electricityAmount: 30000,
    otherAmount: 5000,
    totalAmount: 300000
  });
  assert.match(text, /Rent: 250000 cents/);
  assert.match(text, /Water: 15000 cents/);
  assert.match(text, /Total paid: 300000 cents/);
});

function createFakeReceiptPool() {
  const receipts = [];
  return {
    receipts,
    async query(sql, values = []) {
      if (sql.includes('FROM payments p') &&
          sql.includes('INNER JOIN invoices i')) {
        if (Number(values[0]) !== 1) return [[]];
        return [[{
          id: 1,
          invoice_id: 10,
          amount: 300000,
          status: 'paid',
          rent_amount: 250000,
          water_amount: 15000,
          electricity_amount: 30000,
          other_amount: 5000,
          total_amount: 300000
        }]];
      }
      if (sql.includes('INSERT INTO receipts')) {
        const existing = receipts.find((item) =>
          item.payment_id === Number(values[0])
        );
        if (existing) {
          const error = new Error('duplicate');
          error.code = 'ER_DUP_ENTRY';
          throw error;
        }
        const receipt = {
          id: receipts.length + 1,
          payment_id: Number(values[0]),
          receipt_number: values[1],
          rent_amount: Number(values[2]),
          water_amount: Number(values[3]),
          electricity_amount: Number(values[4]),
          other_amount: Number(values[5]),
          total_amount: Number(values[6]),
          telegram_delivered_at: null,
          created_at: new Date()
        };
        receipts.push(receipt);
        return [{ insertId: receipt.id }];
      }
      if (sql.includes('FROM receipts') &&
          sql.includes('WHERE payment_id = ?')) {
        const receipt = receipts.find((item) =>
          item.payment_id === Number(values[0])
        );
        return [[receipt].filter(Boolean)];
      }
      if (sql.includes('FROM receipts') &&
          sql.includes('WHERE id = ?')) {
        const receipt = receipts.find((item) =>
          item.id === Number(values[0])
        );
        return [[receipt].filter(Boolean)];
      }
      if (sql.includes('UPDATE receipts')) {
        const receipt = receipts.find((item) =>
          item.payment_id === Number(values[0])
        );
        if (receipt) receipt.telegram_delivered_at = new Date();
        return [{ affectedRows: receipt ? 1 : 0 }];
      }
      return [[]];
    }
  };
}

test('receipt repository stores once for paid payment', async () => {
  const pool = createFakeReceiptPool();
  const repository = createReceiptRepository(pool);

  const first = await repository.createForPaidPayment(
    1,
    'RCT-1-001'
  );
  const second = await repository.createForPaidPayment(
    1,
    'RCT-1-002'
  );

  assert.equal(first.receiptNumber, 'RCT-1-001');
  assert.equal(second.receiptNumber, 'RCT-1-001');
  assert.equal(first.totalAmount, 300000);
  assert.equal(pool.receipts.length, 1);
});

test('receipt repository rejects unpaid or missing payment', async () => {
  const repository =
    createReceiptRepository(createFakeReceiptPool());
  await assert.rejects(
    repository.createForPaidPayment(2, 'RCT-2-001'),
    (error) =>
      error instanceof ReceiptRepositoryError &&
      error.code === 'NOT_FOUND'
  );
});
