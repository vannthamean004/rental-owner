export const MAINTENANCE_STATUSES = [
  'open',
  'assigned',
  'in_progress',
  'resolved',
  'cancelled'
];

export class MaintenanceStateError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MaintenanceStateError';
    this.code = code;
  }
}

const transitions = {
  open: ['assigned', 'in_progress', 'cancelled'],
  assigned: ['in_progress', 'cancelled'],
  in_progress: ['resolved', 'cancelled'],
  resolved: [],
  cancelled: []
};

export function validateMaintenanceStatus(status) {
  if (!MAINTENANCE_STATUSES.includes(status)) {
    throw new MaintenanceStateError(
      'VALIDATION_ERROR',
      'Maintenance status is invalid'
    );
  }
  return true;
}

export function validateMaintenanceTransition(current, next) {
  validateMaintenanceStatus(current);
  validateMaintenanceStatus(next);
  if (!transitions[current]?.includes(next)) {
    throw new MaintenanceStateError(
      'INVALID_MAINTENANCE_TRANSITION',
      `Cannot transition maintenance from ${current} to ${next}`
    );
  }
  return true;
}
