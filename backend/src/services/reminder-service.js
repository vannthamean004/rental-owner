export function validateReminderInput({
  leaseExpiryDate,
  paymentDueDate,
  maintenanceStatus
}) {
  for (const date of [leaseExpiryDate, paymentDueDate]) {
    if (
      date &&
      Number.isNaN(new Date(`${date}T00:00:00Z`).getTime())
    ) {
      return false;
    }
  }
  if (
    maintenanceStatus &&
    !['open', 'assigned', 'in_progress', 'resolved', 'cancelled']
      .includes(maintenanceStatus)
  ) {
    return false;
  }
  return true;
}

export function createReminderService({
  notificationRepository,
  pool
}) {
  if (!notificationRepository || !pool) {
    throw new Error(
      'Notification repository and pool are required'
    );
  }
  return {
    async generateReminders(ownerId, nowMs = Date.now()) {
      const now = new Date(nowMs);
      const yyyy = now.toISOString().slice(0, 10);
      const later = new Date(nowMs + 7 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);

      const [leaseRows] = await pool.query(
        `SELECT l.id, l.tenant_id, l.end_date, t.owner_id
         FROM leases l
         INNER JOIN tenants t ON t.id = l.tenant_id
         WHERE t.owner_id = ? AND l.status = 'active'
           AND l.deleted_at IS NULL
           AND l.end_date BETWEEN ? AND ?`,
        [Number(ownerId), yyyy, later]
      );
      const [invoiceRows] = await pool.query(
        `SELECT i.id, i.due_date, l.tenant_id, t.owner_id
         FROM invoices i
         INNER JOIN leases l ON l.id = i.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         WHERE t.owner_id = ? AND i.status IN ('pending', 'overdue')
           AND i.deleted_at IS NULL
           AND i.due_date BETWEEN ? AND ?`,
        [Number(ownerId), yyyy, later]
      );
      const [maintenanceRows] = await pool.query(
        `SELECT mr.id, mr.status, mr.tenant_id, t.owner_id
         FROM maintenance_requests mr
         INNER JOIN tenants t ON t.id = mr.tenant_id
         WHERE t.owner_id = ? AND mr.status IN ('open', 'assigned', 'in_progress')
           AND mr.deleted_at IS NULL`,
        [Number(ownerId)]
      );

      const reminders = [];
      for (const lease of leaseRows) {
        reminders.push(await notificationRepository.queue({
          ownerId,
          tenantId: Number(lease.tenant_id),
          type: 'lease_expiry',
          payload: `Lease ${lease.id} expires on ${lease.end_date}`
        }));
      }
      for (const invoice of invoiceRows) {
        reminders.push(await notificationRepository.queue({
          ownerId,
          tenantId: Number(invoice.tenant_id),
          type: 'payment_due',
          payload: `Invoice ${invoice.id} is due on ${invoice.due_date}`
        }));
      }
      for (const request of maintenanceRows) {
        reminders.push(await notificationRepository.queue({
          ownerId,
          tenantId: Number(request.tenant_id),
          type: 'maintenance_status',
          payload: `Maintenance request ${request.id} status: ${request.status}`
        }));
      }
      return reminders;
    }
  };
}
