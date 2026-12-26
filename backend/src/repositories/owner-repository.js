export class OwnerRepositoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'OwnerRepositoryError';
    this.code = code;
  }
}

export function createOwnerRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }

  function normalizeOwner(row) {
    if (!row) {
      return null;
    }

    return {
      id: Number(row.id),
      name: row.name,
      email: row.email,
      passwordHash: row.password_hash,
      phone: row.phone,
      bankName: row.bank_name || '',
      bankAccountName: row.bank_account_name || '',
      bankAccountNumber: row.bank_account_number || '',
      bankCurrency: row.bank_currency || 'USD',
      exchangeRateKhrPerUsd: row.exchange_rate_khr_per_usd == null
        ? null
        : Number(row.exchange_rate_khr_per_usd),
      signatureDataUrl: row.signature_data_url || '',
      paymentQrDataUrl: row.payment_qr_data_url || '',
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  async function findOwnerById(id, includeInvoiceImages = false) {
    if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
      return null;
    }

    const invoiceImageColumns = includeInvoiceImages
      ? ', signature_data_url, payment_qr_data_url'
      : '';
    const [rows] = await pool.query(
      `SELECT id, name, email, password_hash, phone,
              bank_name, bank_account_name, bank_account_number,
              bank_currency, exchange_rate_khr_per_usd${invoiceImageColumns}, status,
              created_at, updated_at
       FROM owners
       WHERE id = ? AND deleted_at IS NULL
       LIMIT 1`,
      [Number(id)]
    );

    return normalizeOwner(rows[0]);
  }

  return {
    async create({ name, email, passwordHash, phone = null }) {
      if (!name || !email || !passwordHash) {
        throw new OwnerRepositoryError(
          'VALIDATION_ERROR',
          'Name, email and password hash are required'
        );
      }

      try {
        const [result] = await pool.query(
          `INSERT INTO owners
           (name, email, password_hash, phone, status)
           VALUES (?, ?, ?, ?, 'active')`,
          [name, email, passwordHash, phone]
        );

        return this.findById(result.insertId);
      } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
          throw new OwnerRepositoryError(
            'EMAIL_EXISTS',
            'An owner with this email already exists',
            error
          );
        }

        throw error;
      }
    },

    async findByEmail(email) {
      if (!email) {
        return null;
      }

      const [rows] = await pool.query(
        `SELECT id, name, email, password_hash, phone,
                bank_name, bank_account_name, bank_account_number,
                bank_currency, exchange_rate_khr_per_usd, status,
                created_at, updated_at
         FROM owners
         WHERE email = ? AND deleted_at IS NULL
         LIMIT 1`,
        [email]
      );

      return normalizeOwner(rows[0]);
    },

    async findById(id) {
      return findOwnerById(id);
    },

    async findByIdWithSignature(id) {
      return findOwnerById(id, true);
    },

    async updateBankDetails(id, details) {
      if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
        return null;
      }

      await pool.query(
        `UPDATE owners
         SET bank_name = ?,
             bank_account_name = ?,
             bank_account_number = ?,
             bank_currency = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [
          details.bankName,
          details.bankAccountName,
          details.bankAccountNumber,
          details.bankCurrency,
          Number(id)
        ]
      );

      return this.findById(id);
    },

    async updateExchangeRate(id, exchangeRateKhrPerUsd) {
      if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
        return null;
      }

      await pool.query(
        `UPDATE owners
         SET exchange_rate_khr_per_usd = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [exchangeRateKhrPerUsd, Number(id)]
      );

      return this.findById(id);
    },

    async updateSignatureDataUrl(id, signatureDataUrl) {
      if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
        return null;
      }

      await pool.query(
        `UPDATE owners
         SET signature_data_url = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [signatureDataUrl, Number(id)]
      );

      return this.findByIdWithSignature(id);
    },

    async updateInvoiceImages(id, signatureDataUrl, paymentQrDataUrl) {
      if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
        return null;
      }

      await pool.query(
        `UPDATE owners
         SET signature_data_url = ?,
             payment_qr_data_url = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [signatureDataUrl, paymentQrDataUrl, Number(id)]
      );

      return this.findByIdWithSignature(id);
    }
  };
}
