export class InvoiceCalculationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'InvoiceCalculationError';
    this.code = code;
  }
}

export function normalizeIntegerCents(value, fieldName) {
  const cents = Number(value);
  if (!Number.isInteger(cents) || cents < 0) {
    throw new InvoiceCalculationError(
      'VALIDATION_ERROR',
      `${fieldName} must be a non-negative integer in cents`
    );
  }
  return cents;
}

export function calculateInvoiceTotal({
  rentAmount,
  waterAmount = 0,
  electricityAmount = 0,
  otherAmount = 0
}) {
  const rent =
    normalizeIntegerCents(rentAmount, 'Rent amount');
  const water =
    normalizeIntegerCents(waterAmount, 'Water amount');
  const electricity =
    normalizeIntegerCents(
      electricityAmount,
      'Electricity amount'
    );
  const other =
    normalizeIntegerCents(otherAmount, 'Other amount');

  return {
    rentAmount: rent,
    waterAmount: water,
    electricityAmount: electricity,
    otherAmount: other,
    totalAmount:
      rent + water + electricity + other
  };
}

export function validateInvoiceStatus(status) {
  if (
    status !== undefined &&
    !['pending', 'paid', 'overdue', 'cancelled'].includes(status)
  ) {
    throw new InvoiceCalculationError(
      'VALIDATION_ERROR',
      'Invoice status is invalid'
    );
  }
  return true;
}

export function validateInvoiceNumber(invoiceNumber) {
  if (
    typeof invoiceNumber !== 'string' ||
    invoiceNumber.trim().length < 3
  ) {
    throw new InvoiceCalculationError(
      'VALIDATION_ERROR',
      'Invoice number is required'
    );
  }
  return invoiceNumber.trim();
}

export function validateInvoiceDueDate(dueDate) {
  if (typeof dueDate !== 'string') {
    throw new InvoiceCalculationError(
      'VALIDATION_ERROR',
      'Valid invoice due date is required'
    );
  }
  const date = new Date(`${dueDate}T00:00:00Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== dueDate
  ) {
    throw new InvoiceCalculationError(
      'VALIDATION_ERROR',
      'Valid invoice due date is required'
    );
  }
  return dueDate;
}
