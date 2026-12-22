ALTER TABLE owners
  ADD COLUMN bank_name VARCHAR(80) NULL AFTER phone,
  ADD COLUMN bank_account_name VARCHAR(120) NULL AFTER bank_name,
  ADD COLUMN bank_account_number VARCHAR(50) NULL AFTER bank_account_name,
  ADD COLUMN bank_currency CHAR(3) NOT NULL DEFAULT 'USD' AFTER bank_account_number;
