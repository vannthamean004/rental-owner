ALTER TABLE payments
  ADD COLUMN qr_sent_at TIMESTAMP NULL AFTER qr_expires_at;
