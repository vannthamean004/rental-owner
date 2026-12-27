import test from 'node:test';
import assert from 'node:assert/strict';
import { createPaymentTransitionService } from
  '../src/services/payment-transition.js';

function createRepositories(initialStatus = 'pending') {
  const payments = [{
    id: 1,
    invoiceId: 10,
    amount: 300000,
    status: initialStatus,
    providerReference: 'ABA-10-001'
  }];
  const invoices = [{ id: 10, status: 'pending' }];

  return {
    payments,
    invoices,
    paymentRepository: {
      async findByProviderReference(provider, reference) {
        return payments.find((payment) =>
          payment.providerReference === reference
        ) || null;
      },
      async findByOwner(ownerId, paymentId) {
        return payments.find((payment) =>
          payment.id === Number(paymentId)
        ) || null;
      },
      async hasPaidPaymentForInvoice(invoiceId, excludePaymentId = null) {
        return payments.some((payment) =>
          payment.invoiceId === invoiceId &&
          payment.status === 'paid' &&
          (!excludePaymentId || payment.id !== excludePaymentId)
        );
      },
      async findByTenant(tenantId, paymentId) {
        return Number(tenantId) === 3 &&
          Number(paymentId) === 1
          ? payments[0]
          : null;
      },
      async updateStatus(paymentId, status, options = {}) {
        const payment = payments.find((item) =>
          item.id === Number(paymentId)
        );
        if (!payment) return null;
        payment.status = status;
        if (options.confirmedBy) {
          payment.confirmedBy = options.confirmedBy;
          payment.confirmedAt = new Date();
        }
        payment.confirmationEvidence = options.evidence || null;
        return payment;
      }
    },
    invoiceRepository: {
      async markPaid(invoiceId) {
        const invoice = invoices.find((item) =>
          item.id === Number(invoiceId)
        );
        if (invoice && invoice.status !== 'paid') {
          invoice.status = 'paid';
        }
        return invoice;
      },
      async markUnpaid(invoiceId) {
        const invoice = invoices.find((item) =>
          item.id === invoiceId
        );
        if (invoice) invoice.status = 'pending';
        return invoice;
      }
    }
  };
}

test('verified paid webhook transitions pending to paid once', async () => {
  const context = createRepositories();
  const service = createPaymentTransitionService(context);

  const first = await service.applyVerifiedWebhook({
    status: 'paid',
    providerReference: 'ABA-10-001',
    amount: 300000
  });
  const second = await service.applyVerifiedWebhook({
    status: 'paid',
    providerReference: 'ABA-10-001',
    amount: 300000
  });

  assert.equal(first.status, 'paid');
  assert.equal(second.status, 'paid');
  assert.equal(context.payments[0].status, 'paid');
  assert.equal(context.invoices[0].status, 'paid');
});

test('payment confirmation sends one Telegram notification on the paid transition', async () => {
  const context = createRepositories();
  const confirmedPayments = [];
  const service = createPaymentTransitionService({
    ...context,
    telegramNotificationService: {
      async notifyPaymentConfirmed(payment) {
        confirmedPayments.push(payment.id);
      }
    }
  });

  await service.applyVerifiedWebhook({
    status: 'paid',
    providerReference: 'ABA-10-001',
    amount: 300000
  });
  await service.applyVerifiedWebhook({
    status: 'paid',
    providerReference: 'ABA-10-001',
    amount: 300000
  });

  assert.deepEqual(confirmedPayments, [1]);
});

test('verified webhook rejects amount mismatch', async () => {
  const context = createRepositories();
  const service = createPaymentTransitionService(context);

  await assert.rejects(
    service.applyVerifiedWebhook({
      status: 'paid',
      providerReference: 'ABA-10-001',
      amount: 299999
    }),
    (error) =>
      error.code === 'PAYMENT_AMOUNT_MISMATCH'
  );
  assert.equal(context.invoices[0].status, 'pending');
});

test('manual owner confirmation records confirmer evidence and time', async () => {
  const context = createRepositories();
  const service = createPaymentTransitionService(context);

  const payment = await service.confirmManually(
    7,
    1,
    'Bank transfer reference BT-123'
  );

  assert.equal(payment.status, 'paid');
  assert.equal(payment.confirmedBy, 7);
  assert.equal(payment.confirmationEvidence, 'Bank transfer reference BT-123');
  assert.ok(payment.confirmedAt);
  assert.equal(context.invoices[0].status, 'paid');
});

test('manual confirmation requires evidence', async () => {
  const context = createRepositories();
  const service = createPaymentTransitionService(context);

  await assert.rejects(
    service.confirmManually(7, 1, ''),
    (error) => error.code === 'VALIDATION_ERROR'
  );
});

test('second paid payment cannot overpay the same invoice', async () => {
  const context = createRepositories();
  context.payments[0].status = 'paid';
  context.invoices[0].status = 'paid';
  context.payments.push({
    id: 2,
    invoiceId: 10,
    amount: 300000,
    status: 'pending',
    providerReference: 'ABA-10-002'
  });
  const service = createPaymentTransitionService(context);

  await assert.rejects(
    service.confirmManually(7, 2, 'Duplicate payment evidence'),
    (error) => error.code === 'OVERPAYMENT_DETECTED'
  );
  assert.equal(context.payments[1].status, 'pending');
  assert.equal(context.invoices[0].status, 'paid');
});

test('paid payment can be reversed and invoice reopened', async () => {
  const context = createRepositories();
  context.payments[0].status = 'paid';
  const service = createPaymentTransitionService(context);

  const refunded = await service.refund(7, 1, 'ABA refund reference RF-123');

  assert.equal(refunded.status, 'refunded');
  assert.equal(context.payments[0].status, 'refunded');
  assert.equal(context.invoices[0].status, 'pending');
});

test('demo tenant confirmation transitions pending payment and invoice once', async () => {
  const context = createRepositories();
  const service = createPaymentTransitionService(context);

  const first = await service.confirmDemo(3, 1);
  const second = await service.confirmDemo(3, 1);

  assert.equal(first.status, 'paid');
  assert.equal(second.status, 'paid');
  assert.equal(context.payments[0].status, 'paid');
  assert.equal(context.invoices[0].status, 'paid');
});
