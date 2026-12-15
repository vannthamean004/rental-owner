CREATE TABLE IF NOT EXISTS units (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  building_id BIGINT UNSIGNED NOT NULL,
  unit_number VARCHAR(50) NOT NULL,
  rental_price BIGINT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('vacant', 'occupied', 'inactive') NOT NULL DEFAULT 'vacant',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_units_building_unit_number (building_id, unit_number),
  KEY idx_units_building_id (building_id),
  KEY idx_units_status (status),
  CONSTRAINT fk_units_building
    FOREIGN KEY (building_id) REFERENCES buildings(id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
