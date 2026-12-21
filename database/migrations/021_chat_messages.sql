CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id BIGINT UNSIGNED NOT NULL,
  sender_role ENUM('owner', 'tenant') NOT NULL,
  channel ENUM('dashboard', 'mini_app', 'telegram') NOT NULL,
  body TEXT NOT NULL,
  owner_read_at TIMESTAMP NULL,
  tenant_read_at TIMESTAMP NULL,
  telegram_delivery_status
    ENUM('not_applicable', 'queued', 'sent', 'failed')
    NOT NULL DEFAULT 'not_applicable',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_chat_messages_tenant_id (tenant_id, id),
  KEY idx_chat_messages_owner_unread
    (tenant_id, sender_role, owner_read_at),
  KEY idx_chat_messages_tenant_unread
    (tenant_id, sender_role, tenant_read_at),
  CONSTRAINT fk_chat_messages_tenant
    FOREIGN KEY (tenant_id) REFERENCES tenants(id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
