ALTER TABLE owners
  ADD COLUMN exchange_rate_khr_per_usd DECIMAL(12,4) NULL
    AFTER bank_currency;
