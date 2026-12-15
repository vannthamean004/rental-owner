CREATE TABLE IF NOT EXISTS payment_confirmation_audit (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payment_id BIGINT UNSIGNED NOT NULL,
  confirmed_by BIGINT UNSIGNED NOT NULL,
  evidence TEXT NOT NULL,
  confirmed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payment_confirmation_audit_payment (payment_id),
  KEY idx_payment_confirmation_audit_confirmed_by (confirmed_by),
  CONSTRAINT fk_payment_confirmation_audit_payment
    FOREIGN KEY (payment_id) REFERENCES payments(id)
    ON UPDATE CASCADE
    ON DELETE CASCADE,
  CONSTRAINT fk_payment_confirmation_audit_owner
    FOREIGN KEY (confirmed_by) REFERENCES owners(id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
