export class PaymentStateError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PaymentStateError';
    this.code = code;
  }
}

export const PAYMENT_STATES = [
  'pending',
  'processing',
  'paid',
  'failed',
  'cancelled',
  'refunded'
];

const ALLOWED_TRANSITIONS = {
  pending: ['processing', 'cancelled', 'failed'],
  processing: ['paid', 'failed', 'cancelled', 'refunded'],
  paid: ['refunded'],
  failed: ['pending', 'processing'],
  cancelled: [],
  refunded: []
};

export function validatePaymentState(status) {
  if (!PAYMENT_STATES.includes(status)) {
    throw new PaymentStateError(
      'VALIDATION_ERROR',
      'Payment status is invalid'
    );
  }
  return true;
}

export function validatePaymentTransition(currentStatus, nextStatus) {
  validatePaymentState(currentStatus);
  validatePaymentState(nextStatus);

  if (!ALLOWED_TRANSITIONS[currentStatus]?.includes(nextStatus)) {
    throw new PaymentStateError(
      'INVALID_PAYMENT_TRANSITION',
      `Cannot transition payment from ${currentStatus} to ${nextStatus}`
    );
  }
  return true;
}

export function validatePaymentAmount(amount, invoiceTotal) {
  const paymentAmount = Number(amount);
  const total = Number(invoiceTotal);

  if (
    !Number.isInteger(paymentAmount) ||
    paymentAmount <= 0
  ) {
    throw new PaymentStateError(
      'VALIDATION_ERROR',
      'Payment amount must be a positive integer in cents'
    );
  }
  if (
    !Number.isInteger(total) ||
    total <= 0
  ) {
    throw new PaymentStateError(
      'VALIDATION_ERROR',
      'Invoice total is invalid'
    );
  }
  if (paymentAmount !== total) {
    throw new PaymentStateError(
      'PAYMENT_AMOUNT_MISMATCH',
      'Payment amount must match invoice total'
    );
  }
  return true;
}
