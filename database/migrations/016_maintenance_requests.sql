CREATE TABLE IF NOT EXISTS maintenance_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id BIGINT UNSIGNED NOT NULL,
  unit_id BIGINT UNSIGNED NOT NULL,
  description TEXT NOT NULL,
  image_url VARCHAR(2048) NULL,
  status ENUM('open', 'assigned', 'in_progress', 'resolved', 'cancelled')
    NOT NULL DEFAULT 'open',
  assigned_to BIGINT UNSIGNED NULL,
  resolution TEXT NULL,
  expense BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL,
  PRIMARY KEY (id),
  KEY idx_maintenance_owner_status (tenant_id, status),
  KEY idx_maintenance_unit_status (unit_id, status),
  CONSTRAINT fk_maintenance_tenant
    FOREIGN KEY (tenant_id) REFERENCES tenants(id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT fk_maintenance_unit
    FOREIGN KEY (unit_id) REFERENCES units(id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT fk_maintenance_assigned_owner
    FOREIGN KEY (assigned_to) REFERENCES owners(id)
    ON UPDATE CASCADE
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS maintenance_notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  maintenance_request_id BIGINT UNSIGNED NOT NULL,
  tenant_id BIGINT UNSIGNED NOT NULL,
  channel VARCHAR(40) NOT NULL DEFAULT 'telegram',
  status ENUM('queued', 'sent', 'failed') NOT NULL DEFAULT 'queued',
  payload TEXT NOT NULL,
  sent_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_maintenance_notifications_request (maintenance_request_id, status),
  CONSTRAINT fk_maintenance_notification_request
    FOREIGN KEY (maintenance_request_id) REFERENCES maintenance_requests(id)
    ON UPDATE CASCADE
    ON DELETE CASCADE,
  CONSTRAINT fk_maintenance_notification_tenant
    FOREIGN KEY (tenant_id) REFERENCES tenants(id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
