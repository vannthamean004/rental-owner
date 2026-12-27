import { validatePaymentTransition } from './payment-state.js';

export class PaymentTransitionError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'PaymentTransitionError';
    this.code = code;
  }
}

export function createPaymentTransitionService({
  paymentRepository,
  invoiceRepository,
  receiptService,
  telegramNotificationService,
  logger
}) {
  if (!paymentRepository) {
    throw new Error('Payment repository is required');
  }

  async function applyStatus({
    payment,
    nextStatus,
    confirmedBy = null,
    evidence = null
  }) {
    if (!payment) {
      throw new PaymentTransitionError(
        'NOT_FOUND',
        'Payment not found'
      );
    }
    if (nextStatus === 'paid' &&
      typeof paymentRepository.hasPaidPaymentForInvoice === 'function'
    ) {
      const duplicatePaid =
        await paymentRepository.hasPaidPaymentForInvoice(
          payment.invoiceId,
          payment.id
        );
      if (duplicatePaid) {
        throw new PaymentTransitionError(
          'OVERPAYMENT_DETECTED',
          'This invoice already has another paid payment'
        );
      }
    }
    validatePaymentTransition(payment.status, nextStatus);
    const updated =
      await paymentRepository.updateStatus(
        payment.id,
        nextStatus,
        { confirmedBy, evidence }
      );

    if (
      nextStatus === 'paid' &&
      invoiceRepository &&
      typeof invoiceRepository.markPaid === 'function'
    ) {
      await invoiceRepository.markPaid(payment.invoiceId);
    }
    if (nextStatus === 'paid' && telegramNotificationService) {
      try {
        await telegramNotificationService.notifyPaymentConfirmed(updated);
      } catch (error) {
        logger?.error('telegram_payment_notification_failed', {
          paymentId: updated.id,
          code: error.code || 'TELEGRAM_NOTIFICATION_FAILED'
        });
      }
    }
    if (nextStatus === 'paid' && receiptService) {
      await receiptService.issue(updated.id);
    }
    if (
      nextStatus === 'refunded' &&
      invoiceRepository &&
      typeof invoiceRepository.markUnpaid === 'function' &&
      typeof paymentRepository.hasPaidPaymentForInvoice === 'function'
    ) {
      const hasPaid =
        await paymentRepository.hasPaidPaymentForInvoice(
          payment.invoiceId
        );
      if (!hasPaid) {
        await invoiceRepository.markUnpaid(payment.invoiceId);
      }
    }
    return updated;
  }

  async function rejectDuplicatePaidPayment(payment) {
    if (
      typeof paymentRepository.hasPaidPaymentForInvoice !== 'function'
    ) {
      return;
    }
    const duplicatePaid =
      await paymentRepository.hasPaidPaymentForInvoice(
        payment.invoiceId,
        payment.id
      );
    if (duplicatePaid) {
      throw new PaymentTransitionError(
        'OVERPAYMENT_DETECTED',
        'This invoice already has another paid payment'
      );
    }
  }

  return {
    async confirmDemo(tenantId, paymentId) {
      if (
        !Number.isInteger(Number(tenantId)) ||
        !Number.isInteger(Number(paymentId))
      ) {
        throw new PaymentTransitionError(
          'VALIDATION_ERROR',
          'A valid tenant and payment are required'
        );
      }

      if (typeof paymentRepository.findByTenant !== 'function') {
        throw new PaymentTransitionError(
          'PAYMENT_TRANSITION_UNAVAILABLE',
          'Tenant demo payment confirmation is unavailable'
        );
      }

      const payment =
        await paymentRepository.findByTenant(
          Number(tenantId),
          Number(paymentId)
        );
      if (!payment) {
        throw new PaymentTransitionError(
          'NOT_FOUND',
          'Payment not found'
        );
      }
      await rejectDuplicatePaidPayment(payment);
      if (payment.status === 'paid') {
        return payment;
      }
      if (payment.status === 'pending') {
        await applyStatus({
          payment,
          nextStatus: 'processing'
        });
        const processingPayment = {
          ...payment,
          status: 'processing'
        };
        return applyStatus({
          payment: processingPayment,
          nextStatus: 'paid'
        });
      }
      if (payment.status === 'processing') {
        return applyStatus({
          payment,
          nextStatus: 'paid'
        });
      }
      throw new PaymentTransitionError(
        'INVALID_PAYMENT_TRANSITION',
        `Payment status ${payment.status} cannot be confirmed`
      );
    },

    async applyVerifiedWebhook(payload) {
      const status = String(payload?.status || '').toLowerCase();
      if (!['paid', 'failed', 'cancelled'].includes(status)) {
        throw new PaymentTransitionError(
          'VALIDATION_ERROR',
          'Webhook payment status is invalid'
        );
      }

      const providerReference =
        payload.providerReference ??
        payload.provider_reference ??
        payload.referenceId ??
        payload.reference_id ??
        payload.transactionId ??
        payload.transaction_id ??
        payload.orderId ??
        payload.order_id;
      if (
        typeof providerReference !== 'string' ||
        providerReference.trim().length === 0
      ) {
        throw new PaymentTransitionError(
          'VALIDATION_ERROR',
          'Provider reference is required'
        );
      }

      const payment =
        await paymentRepository.findByProviderReference(
          'aba-payway',
          providerReference.trim()
        );
      if (!payment) {
        throw new PaymentTransitionError(
          'NOT_FOUND',
          'Payment for provider reference not found'
        );
      }
      if (status === 'paid') {
        await rejectDuplicatePaidPayment(payment);
        if (payment.status === 'paid') {
          return payment;
        }
        const amount = Number(
          payload.amount ??
          payload.amountCents ??
          payload.amount_cents
        );
        if (
          !Number.isInteger(amount) ||
          amount !== payment.amount
        ) {
          throw new PaymentTransitionError(
            'PAYMENT_AMOUNT_MISMATCH',
            'Webhook amount must match payment amount'
          );
        }
        if (payment.status === 'pending') {
          await applyStatus({
            payment,
            nextStatus: 'processing'
          });
          const processingPayment = {
            ...payment,
            status: 'processing'
          };
          return applyStatus({
            payment: processingPayment,
            nextStatus: 'paid'
          });
        }
      }

      return applyStatus({
        payment,
        nextStatus: status
      });
    },

    async confirmManually(ownerId, paymentId, evidence) {
      if (
        typeof evidence !== 'string' ||
        evidence.trim().length === 0
      ) {
        throw new PaymentTransitionError(
          'VALIDATION_ERROR',
          'Manual confirmation evidence is required'
        );
      }

      const payment =
        await paymentRepository.findByOwner(
          ownerId,
          paymentId
        );
      if (!payment) {
        throw new PaymentTransitionError(
          'NOT_FOUND',
          'Payment not found'
        );
      }
      await rejectDuplicatePaidPayment(payment);
      if (payment.status === 'paid') {
        return payment;
      }
      if (payment.status === 'pending') {
        await applyStatus({
          payment,
          nextStatus: 'processing',
          confirmedBy: Number(ownerId),
          evidence: evidence.trim()
        });
        const processingPayment = {
          ...payment,
          status: 'processing'
        };
        return applyStatus({
          payment: processingPayment,
          nextStatus: 'paid',
          confirmedBy: Number(ownerId),
          evidence: evidence.trim()
        });
      }
      return applyStatus({
        payment,
        nextStatus: 'paid',
        confirmedBy: Number(ownerId),
        evidence: evidence.trim()
      });
    },

    async refund(ownerId, paymentId, evidence) {
      if (
        typeof evidence !== 'string' ||
        evidence.trim().length === 0
      ) {
        throw new PaymentTransitionError(
          'VALIDATION_ERROR',
          'Refund evidence is required'
        );
      }
      const payment =
        await paymentRepository.findByOwner(
          ownerId,
          paymentId
        );
      if (!payment) {
        throw new PaymentTransitionError(
          'NOT_FOUND',
          'Payment not found'
        );
      }
      if (payment.status !== 'paid') {
        throw new PaymentTransitionError(
          'INVALID_PAYMENT_TRANSITION',
          'Only a paid payment can be reversed'
        );
      }
      return applyStatus({
        payment,
        nextStatus: 'refunded',
        confirmedBy: Number(ownerId),
        evidence: evidence.trim()
      });
    }
  };
}
