export function validateIncomeDateRange(startDate, endDate) {
  const start = typeof startDate === 'string'
    ? new Date(`${startDate}T00:00:00Z`)
    : null;
  const end = typeof endDate === 'string'
    ? new Date(`${endDate}T00:00:00Z`)
    : null;
  if (
    !startDate ||
    !endDate ||
    Number.isNaN(start?.getTime()) ||
    Number.isNaN(end?.getTime()) ||
    end < start
  ) {
    return false;
  }
  return true;
}

export function createDashboardRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }
  return {
    async getOwnerDashboard(ownerId) {
      const [unitRows] = await pool.query(
        `SELECT u.status, COUNT(*) AS unit_count
         FROM units u
         INNER JOIN buildings b ON b.id = u.building_id
         INNER JOIN properties p ON p.id = b.property_id
         WHERE p.owner_id = ? AND u.deleted_at IS NULL
           AND b.deleted_at IS NULL AND p.deleted_at IS NULL
         GROUP BY u.status`,
        [Number(ownerId)]
      );
      const counts = {
        occupied: 0,
        vacant: 0,
        inactive: 0
      };
      for (const row of unitRows) {
        if (row.status === 'occupied') {
          counts.occupied = Number(row.unit_count);
        }
        if (row.status === 'vacant') {
          counts.vacant = Number(row.unit_count);
        }
        if (row.status === 'inactive') {
          counts.inactive = Number(row.unit_count);
        }
      }

      const [invoiceRows] = await pool.query(
        `SELECT i.status, COUNT(*) AS invoice_count
         FROM invoices i
         INNER JOIN leases l ON l.id = i.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         WHERE t.owner_id = ? AND i.deleted_at IS NULL
           AND l.deleted_at IS NULL AND t.deleted_at IS NULL
         GROUP BY i.status`,
        [Number(ownerId)]
      );
      const invoices = {
        paid: 0,
        pending: 0,
        overdue: 0
      };
      for (const row of invoiceRows) {
        if (row.status === 'paid') invoices.paid = Number(row.invoice_count);
        if (row.status === 'pending') invoices.pending = Number(row.invoice_count);
        if (row.status === 'overdue') invoices.overdue = Number(row.invoice_count);
      }

      const [incomeRows] = await pool.query(
        `SELECT i.currency, SUM(p.amount) AS total_amount,
                COUNT(*) AS payment_count
         FROM payments p
         INNER JOIN invoices i ON i.id = p.invoice_id
         INNER JOIN leases l ON l.id = i.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         WHERE t.owner_id = ? AND p.status = 'paid'
           AND p.confirmed_at >= DATE_FORMAT(CURRENT_DATE(), '%Y-%m-01')
           AND p.confirmed_at < DATE_ADD(LAST_DAY(CURRENT_DATE()), INTERVAL 1 DAY)
           AND p.deleted_at IS NULL AND i.deleted_at IS NULL
           AND l.deleted_at IS NULL AND t.deleted_at IS NULL
         GROUP BY i.currency`,
        [Number(ownerId)]
      );
      const monthlyIncome = incomeRows.map((row) => ({
        currency: row.currency || null,
        totalAmount: Number(row.total_amount || 0),
        paymentCount: Number(row.payment_count || 0)
      }));

      const [maintenanceRows] = await pool.query(
        `SELECT mr.status, COUNT(*) AS request_count
         FROM maintenance_requests mr
         INNER JOIN tenants t ON t.id = mr.tenant_id
         WHERE t.owner_id = ? AND mr.deleted_at IS NULL
           AND t.deleted_at IS NULL
         GROUP BY mr.status`,
        [Number(ownerId)]
      );
      const maintenance = {
        open: 0,
        assigned: 0,
        inProgress: 0,
        resolved: 0,
        cancelled: 0
      };
      for (const row of maintenanceRows) {
        if (row.status === 'open') maintenance.open = Number(row.request_count);
        if (row.status === 'assigned') maintenance.assigned = Number(row.request_count);
        if (row.status === 'in_progress') maintenance.inProgress = Number(row.request_count);
        if (row.status === 'resolved') maintenance.resolved = Number(row.request_count);
        if (row.status === 'cancelled') maintenance.cancelled = Number(row.request_count);
      }
      return { units: counts, invoices, monthlyIncome, maintenance };
    },

    async getIncome(ownerId, startDate, endDate) {
      if (!validateIncomeDateRange(startDate, endDate)) {
        const error = new Error(
          'Valid startDate and endDate are required'
        );
        error.code = 'VALIDATION_ERROR';
        throw error;
      }
      const [rows] = await pool.query(
        `SELECT i.currency, COALESCE(SUM(p.amount), 0) AS income_amount,
                COUNT(*) AS payment_count
         FROM payments p
         INNER JOIN invoices i ON i.id = p.invoice_id
         INNER JOIN leases l ON l.id = i.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         WHERE t.owner_id = ? AND p.status = 'paid'
           AND p.deleted_at IS NULL AND i.deleted_at IS NULL
           AND l.deleted_at IS NULL AND t.deleted_at IS NULL
           AND DATE(p.confirmed_at) BETWEEN ? AND ?
         GROUP BY i.currency`,
        [Number(ownerId), startDate, endDate]
      );
      const incomeByCurrency = rows.map((row) => ({
        currency: row.currency || null,
        totalAmount: Number(row.income_amount || 0),
        paymentCount: Number(row.payment_count || 0)
      }));
      return {
        startDate,
        endDate,
        incomeCents: incomeByCurrency.reduce(
          (total, item) => total + item.totalAmount,
          0
        ),
        paymentCount: incomeByCurrency.reduce(
          (total, item) => total + item.paymentCount,
          0
        ),
        incomeByCurrency
      };
    },

    async getMonthlyIncome(ownerId, monthCount = 6) {
      const count = Number(monthCount);
      if (!Number.isInteger(count) || count < 1 || count > 24) {
        const error = new Error('Month count must be between 1 and 24');
        error.code = 'VALIDATION_ERROR';
        throw error;
      }

      const [rows] = await pool.query(
        `SELECT DATE_FORMAT(p.confirmed_at, '%Y-%m') AS month,
                i.currency, SUM(p.amount) AS total_amount,
                COUNT(*) AS payment_count
         FROM payments p
         INNER JOIN invoices i ON i.id = p.invoice_id
         INNER JOIN leases l ON l.id = i.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         WHERE t.owner_id = ? AND p.status = 'paid'
           AND p.confirmed_at >= DATE_SUB(
             DATE_FORMAT(CURRENT_DATE(), '%Y-%m-01'),
             INTERVAL ${count - 1} MONTH
           )
           AND p.confirmed_at < DATE_ADD(
             DATE_FORMAT(CURRENT_DATE(), '%Y-%m-01'),
             INTERVAL 1 MONTH
           )
           AND p.deleted_at IS NULL AND i.deleted_at IS NULL
           AND l.deleted_at IS NULL AND t.deleted_at IS NULL
         GROUP BY DATE_FORMAT(p.confirmed_at, '%Y-%m'), i.currency
         ORDER BY month ASC`,
        [Number(ownerId)]
      );
      return rows.map((row) => ({
        month: row.month,
        currency: row.currency || null,
        totalAmount: Number(row.total_amount || 0),
        paymentCount: Number(row.payment_count || 0)
      }));
    }
  };
}
