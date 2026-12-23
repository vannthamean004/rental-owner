import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PAYMENT_STATES,
  PaymentStateError,
  validatePaymentState,
  validatePaymentTransition,
  validatePaymentAmount
} from '../src/services/payment-state.js';
import {
  createPaymentRepository,
  PaymentRepositoryError
} from '../src/repositories/payment-repository.js';

test('payment states contain required M5 states', () => {
  assert.deepEqual(PAYMENT_STATES, [
    'pending',
    'processing',
    'paid',
    'failed',
    'cancelled',
    'refunded'
  ]);
});

test('payment state validation rejects unknown status', () => {
  assert.equal(validatePaymentState('pending'), true);
  assert.throws(
    () => validatePaymentState('mystery'),
    (error) =>
      error instanceof PaymentStateError &&
      error.code === 'VALIDATION_ERROR'
  );
});

test('payment transitions follow allowed state changes', () => {
  assert.equal(validatePaymentTransition('pending', 'processing'), true);
  assert.equal(validatePaymentTransition('processing', 'paid'), true);
  assert.equal(validatePaymentTransition('paid', 'refunded'), true);
  assert.throws(
    () => validatePaymentTransition('cancelled', 'paid'),
    (error) =>
      error instanceof PaymentStateError &&
      error.code === 'INVALID_PAYMENT_TRANSITION'
  );
});

test('payment amount must be positive and match invoice total', () => {
  assert.equal(validatePaymentAmount(300000, 300000), true);
  assert.throws(
    () => validatePaymentAmount(299999, 300000),
    (error) =>
      error instanceof PaymentStateError &&
      error.code === 'PAYMENT_AMOUNT_MISMATCH'
  );
  assert.throws(
    () => validatePaymentAmount(0, 300000),
    (error) =>
      error instanceof PaymentStateError &&
      error.code === 'VALIDATION_ERROR'
  );
});

function createFakePaymentPool() {
  let nextId = 1;
  const payments = [];

  return {
    payments,
    async query(sql, values = []) {
      if (
        sql.includes('FROM payments p') &&
        sql.includes('p.provider = ?')
      ) {
        const payment = payments.find((item) =>
          item.provider === values[0] &&
          item.provider_reference === values[1]
        );
        return [[payment].filter(Boolean)];
      }

      if (
        sql.includes('SET qr_image = ?')
      ) {
        const [qrImage, qrString, deeplink, expiresAt, paymentId] = values;
        const payment = payments.find((item) =>
          item.id === Number(paymentId)
        );
        if (payment) {
          payment.qr_image = qrImage;
          payment.qr_string = qrString;
          payment.payment_deeplink = deeplink;
          payment.qr_expires_at = expiresAt;
        }
        return [{ affectedRows: payment ? 1 : 0 }];
      }

      if (sql.includes('SET status = ?')) {
        const [status, confirmedBy, , paymentId] = values;
        if (status === 'paid' && confirmedBy === 0) {
          throw new Error(
            'Cannot add or update a child row: fk_payments_confirmed_by'
          );
        }
        const payment = payments.find((item) =>
          item.id === Number(paymentId)
        );
        if (payment) payment.status = status;
        return [{ affectedRows: payment ? 1 : 0 }];
      }

      if (
        sql.includes('FROM invoices i') &&
        sql.includes('i.id = ?')
      ) {
        if (values[0] === 1) {
          return [[{
            id: 1,
            total_amount: 300000,
            currency: 'USD',
            status: 'pending'
          }]];
        }
        if (values[0] === 2) {
          return [[{
            id: 2,
            tenant_id: 1,
            total_amount: 300000,
            currency: 'USD',
            status: 'pending'
          }]];
        }
        return [[]];
      }

      if (
        sql.includes('FROM invoices i') &&
        sql.includes('l.tenant_id')
      ) {
        return [[{
          id: 1,
          tenant_id: 1,
          total_amount: 300000,
          currency: 'USD',
          status: 'pending'
        }]];
      }

      if (
        sql.includes('FROM payments') &&
        sql.includes('status IN')
      ) {
        const invoiceId = Number(values[0]);
        const duplicate = payments.find((payment) =>
          payment.invoice_id === invoiceId &&
          ['pending', 'processing', 'paid'].includes(payment.status)
        );
        return [[duplicate].filter(Boolean)];
      }

      if (
        sql.includes('FROM payments p') &&
        sql.includes('p.id = ?')
      ) {
        const payment = payments.find((item) =>
          item.id === Number(values[0])
        );
        return [[payment].filter(Boolean)];
      }

      if (sql.includes('INSERT INTO payments')) {
        const [
          invoiceId,
          amount,
          currency,
          method,
          provider,
          providerReference
        ] = values;
        const payment = {
          id: nextId++,
          invoice_id: invoiceId,
          amount,
          currency,
          method,
          status: 'pending',
          provider,
          provider_reference: providerReference,
          confirmed_by: null,
          confirmed_at: null,
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null
        };
        payments.push(payment);
        return [{ insertId: payment.id }];
      }

      if (
        sql.includes('FROM payments') &&
        sql.includes('WHERE id = ?')
      ) {
        const payment = payments.find((item) =>
          item.id === Number(values[0])
        );
        return [[payment].filter(Boolean)];
      }

      if (
        sql.includes('FROM payments p') &&
        sql.includes('WHERE t.owner_id = ?')
      ) {
        return [payments];
      }

      return [[]];
    }
  };
}

test('payment repository creates owner-owned payment', async () => {
  const pool = createFakePaymentPool();
  const repository = createPaymentRepository(pool);

  const payment = await repository.create(1, {
    invoiceId: 1,
    amount: 300000,
    method: 'aba-payway',
    provider: 'aba-payway',
    providerReference: 'ABA-001'
  });

  assert.equal(payment.invoiceId, 1);
  assert.equal(payment.amount, 300000);
  assert.equal(payment.status, 'pending');
});

test('system-confirmed paid payment does not write owner ID zero', async () => {
  const repository =
    createPaymentRepository(createFakePaymentPool());
  const payment = await repository.create(1, {
    invoiceId: 1,
    amount: 300000,
    method: 'aba-payway',
    provider: 'aba-payway',
    providerReference: 'ABA-001'
  });

  const updated = await repository.updateStatus(
    payment.id,
    'paid',
    { confirmedBy: null }
  );

  assert.equal(updated.status, 'paid');
  assert.equal(updated.confirmedBy, null);
});

test('payment repository persists QR data and finds provider transactions', async () => {
  const repository =
    createPaymentRepository(createFakePaymentPool());
  const payment = await repository.create(1, {
    invoiceId: 1,
    amount: 300000,
    method: 'aba-payway',
    provider: 'aba-payway',
    providerReference: 'ABA-001'
  });
  const expiry = new Date(Date.now() + 60_000);
  const updated = await repository.updateQrData(payment.id, {
    qrImage: 'data:image/png;base64,aGVsbG8=',
    qrString: '000201',
    deeplink: 'abamobilebank://payment',
    expiresAt: expiry
  });
  const found = await repository.findByProviderReference(
    'aba-payway',
    'ABA-001'
  );

  assert.equal(updated.qrImage, 'data:image/png;base64,aGVsbG8=');
  assert.equal(updated.qrString, '000201');
  assert.equal(found.id, payment.id);
  assert.equal(found.qrExpiresAt, expiry);
});

test('payment repository rejects amount mismatch', async () => {
  const repository =
    createPaymentRepository(createFakePaymentPool());

  await assert.rejects(
    repository.create(1, {
      invoiceId: 1,
      amount: 299999,
      method: 'aba-payway',
      provider: 'aba-payway'
    }),
    (error) =>
      error instanceof PaymentRepositoryError &&
      error.code === 'PAYMENT_AMOUNT_MISMATCH'
  );
});

test('payment repository rejects duplicate active payment', async () => {
  const pool = createFakePaymentPool();
  const repository = createPaymentRepository(pool);
  await repository.create(1, {
    invoiceId: 1,
    amount: 300000,
    method: 'aba-payway',
    provider: 'aba-payway',
    providerReference: 'ABA-001'
  });

  await assert.rejects(
    repository.create(1, {
      invoiceId: 1,
      amount: 300000,
      method: 'aba-payway',
      provider: 'aba-payway',
      providerReference: 'ABA-002'
    }),
    (error) =>
      error instanceof PaymentRepositoryError &&
      error.code === 'DUPLICATE_PAYMENT'
  );
});
