import { randomBytes } from 'node:crypto';

export class ReceiptError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ReceiptError';
    this.code = code;
  }
}

export function createReceiptNumber(paymentId, nowMs = Date.now()) {
  if (!Number.isInteger(Number(paymentId)) || Number(paymentId) <= 0) {
    throw new ReceiptError(
      'VALIDATION_ERROR',
      'A valid payment ID is required'
    );
  }
  const suffix = randomBytes(4).toString('hex').toUpperCase();
  return `RCT-${Number(paymentId)}-${nowMs}-${suffix}`;
}

export function formatReceipt(receipt) {
  if (!receipt) {
    throw new ReceiptError(
      'NOT_FOUND',
      'Receipt not found'
    );
  }
  return [
    `Receipt ${receipt.receiptNumber}`,
    `Rent: ${receipt.rentAmount} cents`,
    `Water: ${receipt.waterAmount} cents`,
    `Electricity: ${receipt.electricityAmount} cents`,
    `Other: ${receipt.otherAmount} cents`,
    `Total paid: ${receipt.totalAmount} cents`
  ].join('\n');
}

export function createReceiptService({ receiptRepository }) {
  if (!receiptRepository) {
    throw new Error('Receipt repository is required');
  }
  return {
    async issue(paymentId) {
      const receiptNumber =
        createReceiptNumber(paymentId);
      return receiptRepository.createForPaidPayment(
        paymentId,
        receiptNumber
      );
    },
    async markDelivered(paymentId) {
      return receiptRepository.markTelegramDelivered(paymentId);
    }
  };
}
