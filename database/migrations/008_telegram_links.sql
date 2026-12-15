CREATE TABLE IF NOT EXISTS telegram_links (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id BIGINT UNSIGNED NOT NULL,
  telegram_user_id BIGINT UNSIGNED NULL,
  link_code_hash CHAR(64) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP NULL,
  status ENUM('pending', 'used', 'expired', 'revoked') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_telegram_links_code_hash (link_code_hash),
  UNIQUE KEY uq_telegram_links_telegram_user_id (telegram_user_id),
  KEY idx_telegram_links_tenant_status (tenant_id, status),
  KEY idx_telegram_links_expires_at (expires_at),
  CONSTRAINT fk_telegram_links_tenant
    FOREIGN KEY (tenant_id) REFERENCES tenants(id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
