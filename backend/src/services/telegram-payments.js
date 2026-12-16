export class TelegramPaymentsError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TelegramPaymentsError';
    this.code = code;
  }
}

export async function findTelegramPayments(pool, telegramUserId) {
  if (!Number.isInteger(Number(telegramUserId)) || Number(telegramUserId) <= 0) {
    throw new TelegramPaymentsError(
      'UNLINKED_TELEGRAM_ACCOUNT',
      'Telegram account is not linked'
    );
  }
  const [linkRows] = await pool.query(
    `SELECT tl.tenant_id
     FROM telegram_links tl
     WHERE tl.telegram_user_id = ? AND tl.status = 'used'
     LIMIT 1`,
    [Number(telegramUserId)]
  );
  if (!linkRows[0]) {
    throw new TelegramPaymentsError(
      'UNLINKED_TELEGRAM_ACCOUNT',
      'Telegram account is not linked'
    );
  }

  const tenantId = Number(linkRows[0].tenant_id);
  const [paymentRows] = await pool.query(
    `SELECT p.id, p.invoice_id, p.amount, p.currency, p.status,
            p.provider, p.provider_reference, p.qr_image,
            p.payment_deeplink, p.qr_expires_at, p.confirmed_at,
            r.receipt_number, r.total_amount AS receipt_total
     FROM payments p
     INNER JOIN invoices i ON i.id = p.invoice_id
     INNER JOIN leases l ON l.id = i.lease_id
     LEFT JOIN receipts r ON r.payment_id = p.id
     WHERE l.tenant_id = ? AND p.deleted_at IS NULL
       AND i.deleted_at IS NULL AND l.deleted_at IS NULL
     ORDER BY p.id DESC
     LIMIT 20`,
    [tenantId]
  );
  return {
    tenantId,
    payments: paymentRows.map((row) => ({
      id: Number(row.id),
      invoiceId: Number(row.invoice_id),
      amount: Number(row.amount),
      currency: row.currency || null,
      status: row.status,
      provider: row.provider,
      providerReference: row.provider_reference,
      qrImage: row.qr_image || null,
      deeplink: row.payment_deeplink || null,
      qrExpiresAt: row.qr_expires_at || null,
      confirmedAt: row.confirmed_at,
      receiptNumber: row.receipt_number,
      receiptTotal: row.receipt_total === null
        ? null
        : Number(row.receipt_total)
    }))
  };
}

export function formatTelegramPaymentsDetail({ payments }) {
  if (!payments || payments.length === 0) {
    return 'No payments are available for your tenant account.';
  }
  return [
    'Tenant payments:',
    ...payments.map((payment) =>
      [
        `Payment ${payment.id} (${payment.status})`,
        `Amount: ${
          payment.currency === 'USD'
            ? `USD $${(payment.amount / 100).toFixed(2)}`
            : payment.currency === 'KHR'
              ? `${payment.amount} KHR`
              : `${payment.amount} (currency needs owner setup)`
        }`,
        `Receipt: ${payment.receiptNumber || 'Not issued'}`
      ].join(' | ')
    )
  ].join('\n');
}
