export function createMaintenanceNotificationRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }
  return {
    async queue({ maintenanceRequestId, tenantId, payload }) {
      const [result] = await pool.query(
        `INSERT INTO maintenance_notifications
         (maintenance_request_id, tenant_id, channel, status, payload)
         VALUES (?, ?, 'telegram', 'queued', ?)`,
        [Number(maintenanceRequestId), Number(tenantId), String(payload)]
      );
      return {
        id: Number(result.insertId),
        maintenanceRequestId: Number(maintenanceRequestId),
        tenantId: Number(tenantId),
        channel: 'telegram',
        status: 'queued',
        payload: String(payload)
      };
    }
  };
}
