CREATE TABLE IF NOT EXISTS meter_readings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  unit_id BIGINT UNSIGNED NOT NULL,
  utility_type ENUM('water', 'electricity') NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  previous_reading DECIMAL(12,3) UNSIGNED NOT NULL DEFAULT 0,
  current_reading DECIMAL(12,3) UNSIGNED NOT NULL,
  usage_amount DECIMAL(12,3) UNSIGNED NOT NULL DEFAULT 0,
  flat_rate BIGINT UNSIGNED NOT NULL DEFAULT 0,
  amount BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_meter_readings_unit_type_period (
    unit_id,
    utility_type,
    period_start,
    period_end
  ),
  KEY idx_meter_readings_unit_type (unit_id, utility_type),
  CONSTRAINT fk_meter_readings_unit
    FOREIGN KEY (unit_id) REFERENCES units(id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
