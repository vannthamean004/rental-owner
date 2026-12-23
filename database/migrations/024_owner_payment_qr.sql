ALTER TABLE owners
  ADD COLUMN payment_qr_data_url TEXT NULL AFTER signature_data_url;
