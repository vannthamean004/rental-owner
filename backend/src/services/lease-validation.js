export class LeaseValidationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'LeaseValidationError';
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

export function validateLeaseDateRange(startDate, endDate) {
  const start = parseDateOnly(startDate);
  const end = endDate == null || endDate === ''
    ? null
    : parseDateOnly(endDate);

  if (!start || (endDate != null && endDate !== '' && !end)) {
    throw new LeaseValidationError(
      'VALIDATION_ERROR',
      'A valid start date and optional end date are required'
    );
  }

  if (end && end <= start) {
    throw new LeaseValidationError(
      'VALIDATION_ERROR',
      'End date must be after start date'
    );
  }

  return {
    start,
    end
  };
}

export function datesOverlap(startA, endA, startB, endB) {
  const aStart = typeof startA === 'string' ? parseDateOnly(startA) : startA;
  const aEnd = endA == null || endA === ''
    ? Infinity
    : typeof endA === 'string'
      ? parseDateOnly(endA)
      : endA;
  const bStart = typeof startB === 'string' ? parseDateOnly(startB) : startB;
  const bEnd = endB == null || endB === ''
    ? Infinity
    : typeof endB === 'string'
      ? parseDateOnly(endB)
      : endB;

  if (!aStart || !bStart || !aEnd || !bEnd) {
    return false;
  }

  return aStart < bEnd && bStart < aEnd;
}

export function validateLeaseOverlap({
  unitId,
  startDate,
  endDate,
  leases,
  excludedLeaseId = null
}) {
  validateLeaseDateRange(startDate, endDate);

  const overlap = (leases || []).some((lease) => {
    if (Number(lease.unitId ?? lease.unit_id) !== Number(unitId)) {
      return false;
    }
    if (excludedLeaseId !== null && Number(lease.id) === Number(excludedLeaseId)) {
      return false;
    }

    const status =
      lease.status;
    if (!['draft', 'active'].includes(status)) {
      return false;
    }

    return datesOverlap(
      startDate,
      endDate,
      lease.startDate ?? lease.start_date,
      lease.endDate ?? lease.end_date
    );
  });

  if (overlap) {
    throw new LeaseValidationError(
      'LEASE_OVERLAP',
      'Lease overlaps an existing draft or active lease'
    );
  }

  return true;
}

export function validateUnitAvailability({
  unit,
  leases,
  startDate,
  endDate,
  excludedLeaseId = null
}) {
  if (!unit) {
    throw new LeaseValidationError(
      'UNIT_NOT_AVAILABLE',
      'Unit is not available'
    );
  }

  if (unit.status === 'inactive') {
    throw new LeaseValidationError(
      'UNIT_NOT_AVAILABLE',
      'Unit is inactive'
    );
  }

  validateLeaseOverlap({
    unitId: unit.id,
    startDate,
    endDate,
    leases,
    excludedLeaseId
  });

  return true;
}

export async function validateLeaseCreation({
  pool,
  ownerId,
  tenantId,
  unitId,
  startDate,
  endDate,
  excludedLeaseId = null
}) {
  validateLeaseDateRange(startDate, endDate);

  const [tenantRows] = await pool.query(
    `SELECT id
     FROM tenants
     WHERE id = ? AND owner_id = ? AND deleted_at IS NULL
     LIMIT 1`,
    [Number(tenantId), Number(ownerId)]
  );
  if (!tenantRows[0]) {
    throw new LeaseValidationError(
      'FORBIDDEN',
      'Tenant is not owned by this owner'
    );
  }

  const [unitRows] = await pool.query(
    `SELECT u.id, u.status
     FROM units u
     INNER JOIN buildings b ON b.id = u.building_id
     INNER JOIN properties p ON p.id = b.property_id
     WHERE u.id = ? AND p.owner_id = ? AND u.deleted_at IS NULL
       AND b.deleted_at IS NULL AND p.deleted_at IS NULL
     LIMIT 1`,
    [Number(unitId), Number(ownerId)]
  );
  if (!unitRows[0]) {
    throw new LeaseValidationError(
      'UNIT_NOT_AVAILABLE',
      'Unit is not available'
    );
  }

  const [leaseRows] = await pool.query(
    `SELECT id, unit_id, start_date, end_date, status
     FROM leases
     WHERE unit_id = ?
       AND status IN ('draft', 'active')
       AND deleted_at IS NULL`,
    [Number(unitId)]
  );

  validateUnitAvailability({
    unit: {
      id: Number(unitRows[0].id),
      status: unitRows[0].status
    },
    leases: leaseRows.map((lease) => ({
      id: lease.id,
      unitId: lease.unit_id,
      startDate: lease.start_date,
      endDate: lease.end_date,
      status: lease.status
    })),
    startDate,
    endDate,
    excludedLeaseId
  });

  return true;
}
