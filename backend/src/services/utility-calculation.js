export class UtilityCalculationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'UtilityCalculationError';
    this.code = code;
  }
}

export function parseMeterReading(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0
    ? number
    : null;
}

export function calculateUtilityUsage({
  previousReading,
  currentReading
}) {
  const previous = parseMeterReading(previousReading);
  const current = parseMeterReading(currentReading);

  if (previous === null || current === null) {
    throw new UtilityCalculationError(
      'VALIDATION_ERROR',
      'Meter readings must be non-negative numbers'
    );
  }
  if (current < previous) {
    throw new UtilityCalculationError(
      'INVALID_METER_READING',
      'Current reading must be greater than or equal to previous reading'
    );
  }

  return Number((current - previous).toFixed(3));
}

export function calculateUtilityAmount({
  usage,
  flatRate
}) {
  const usageNumber = parseMeterReading(usage);
  const flatRateNumber = Number(flatRate);

  if (
    usageNumber === null ||
    !Number.isInteger(flatRateNumber) ||
    flatRateNumber < 0
  ) {
    throw new UtilityCalculationError(
      'VALIDATION_ERROR',
      'Usage and flat rate must be valid non-negative values'
    );
  }

  const amount =
    Number((usageNumber * flatRateNumber).toFixed(0));
  if (!Number.isInteger(amount) || amount < 0) {
    throw new UtilityCalculationError(
      'VALIDATION_ERROR',
      'Calculated utility amount is invalid'
    );
  }

  return amount;
}

export function calculateMeterReading({
  previousReading,
  currentReading,
  flatRate
}) {
  const usage = calculateUtilityUsage({
    previousReading,
    currentReading
  });
  const amount = calculateUtilityAmount({
    usage,
    flatRate
  });

  return {
    usage,
    amount
  };
}

export function validateUtilityType(utilityType) {
  if (!['water', 'electricity'].includes(utilityType)) {
    throw new UtilityCalculationError(
      'VALIDATION_ERROR',
      'Utility type must be water or electricity'
    );
  }
  return true;
}
