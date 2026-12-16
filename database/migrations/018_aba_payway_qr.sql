ALTER TABLE invoices
  ADD COLUMN currency CHAR(3) NULL AFTER total_amount;

ALTER TABLE payments
  ADD COLUMN currency CHAR(3) NULL AFTER amount,
  ADD COLUMN qr_image LONGTEXT NULL AFTER provider_reference,
  ADD COLUMN qr_string TEXT NULL AFTER qr_image,
  ADD COLUMN payment_deeplink TEXT NULL AFTER qr_string,
  ADD COLUMN qr_expires_at TIMESTAMP NULL AFTER payment_deeplink;
