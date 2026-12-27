ALTER TABLE notifications
  MODIFY COLUMN status ENUM('queued', 'sending', 'sent', 'failed')
    NOT NULL DEFAULT 'queued',
  ADD COLUMN dedupe_key VARCHAR(191) NULL AFTER payload,
  ADD COLUMN failure_reason VARCHAR(500) NULL AFTER sent_at,
  ADD COLUMN attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER failure_reason,
  ADD COLUMN last_attempt_at TIMESTAMP NULL AFTER attempts,
  ADD UNIQUE KEY uq_notifications_dedupe_key (dedupe_key);
