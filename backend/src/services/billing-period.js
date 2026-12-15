export class BillingPeriodError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BillingPeriodError';
    this.code = code;
  }
}

function parseDateOnly(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }

  const date = new Date(`${value}T00:00:00Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    return null;
  }
  return date;
}

export function validateBillingPeriodDates({
  periodStart,
  periodEnd,
  dueDate
}) {
  const start = parseDateOnly(periodStart);
  const end = parseDateOnly(periodEnd);
  const due = parseDateOnly(dueDate);

  if (!start || !end || !due) {
    throw new BillingPeriodError(
      'VALIDATION_ERROR',
      'Valid period start, period end and due date are required'
    );
  }
  if (end <= start) {
    throw new BillingPeriodError(
      'VALIDATION_ERROR',
      'Period end must be after period start'
    );
  }

  return { start, end, due };
}

export function billingPeriodsOverlap(startA, endA, startB, endB) {
  const aStart = typeof startA === 'string' ? parseDateOnly(startA) : startA;
  const aEnd = typeof endA === 'string' ? parseDateOnly(endA) : endA;
  const bStart = typeof startB === 'string' ? parseDateOnly(startB) : startB;
  const bEnd = typeof endB === 'string' ? parseDateOnly(endB) : endB;

  if (!aStart || !aEnd || !bStart || !bEnd) {
    return false;
  }

  return aStart < bEnd && bStart < aEnd;
}

export function validateBillingPeriodOverlap({
  periods,
  periodStart,
  periodEnd,
  excludedPeriodId = null
}) {
  validateBillingPeriodDates({
    periodStart,
    periodEnd,
    dueDate: periodEnd
  });

  const overlap = (periods || []).some((period) => {
    if (
      excludedPeriodId !== null &&
      Number(period.id) === Number(excludedPeriodId)
    ) {
      return false;
    }
    if (['cancelled'].includes(period.status)) {
      return false;
    }

    return billingPeriodsOverlap(
      periodStart,
      periodEnd,
      period.periodStart ?? period.period_start,
      period.periodEnd ?? period.period_end
    );
  });

  if (overlap) {
    throw new BillingPeriodError(
      'BILLING_PERIOD_OVERLAP',
      'Billing period overlaps an existing period'
    );
  }

  return true;
}
