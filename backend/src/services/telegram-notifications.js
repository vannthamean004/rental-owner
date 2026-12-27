import { sendTelegramMessage } from './telegram-bot.js';
import {
  formatTelegramCurrency,
  formatTelegramDate,
  formatTelegramStatus
} from
  './telegram-format.js';
import { telegramMiniAppInlineKeyboard } from './telegram-api.js';

const dayMilliseconds = 24 * 60 * 60 * 1000;

function dateInPhnomPenh(nowMs) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Phnom_Penh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(nowMs);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function addDays(date, days) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function dateOnly(value) {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value).slice(0, 10);
}

function formatInvoiceMessage(invoice, heading) {
  return [
    heading,
    `វិក្កយបត្រ៖ ${invoice.invoice_number}`,
    `រយៈពេល៖ ${formatTelegramDate(invoice.period_start)} - ${formatTelegramDate(invoice.period_end)}`,
    `ថ្លៃជួល៖ ${formatTelegramCurrency(invoice.rent_amount, invoice.currency)}`,
    `ថ្លៃទឹក៖ ${formatTelegramCurrency(invoice.water_amount, invoice.currency)}`,
    `ថ្លៃភ្លើង៖ ${formatTelegramCurrency(invoice.electricity_amount, invoice.currency)}`,
    `ថ្លៃផ្សេងៗ៖ ${formatTelegramCurrency(invoice.other_amount, invoice.currency)}`,
    `សរុប៖ ${formatTelegramCurrency(invoice.total_amount, invoice.currency)}`,
    `ថ្ងៃត្រូវបង់៖ ${formatTelegramDate(invoice.due_date)}`,
    'សូមចុច «វិក្កយបត្រជួល» ដើម្បីមើលវិក្កយបត្រ ឬ «បង់វិក្កយបត្រ» ដើម្បីទទួល QR។'
  ].join('\n');
}

export function createTelegramNotificationService({
  pool,
  notificationRepository,
  botToken,
  webAppUrl,
  messageSender = sendTelegramMessage,
  logger
}) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A MySQL pool is required');
  }
  if (!notificationRepository) {
    throw new Error('Notification repository is required');
  }

  const replyMarkup = telegramMiniAppInlineKeyboard(webAppUrl) || undefined;

  async function enqueue({
    ownerId,
    tenantId,
    type,
    payload,
    dedupeKey
  }) {
    if (!ownerId || !tenantId) {
      throw new Error('Notification owner and tenant are required');
    }
    const notification = await notificationRepository.queue({
      ownerId,
      tenantId,
      type,
      payload,
      dedupeKey
    });
    await dispatchQueued();
    return notification;
  }

  async function dispatchQueued() {
    if (!botToken) {
      return { sent: 0, failed: 0 };
    }
    const notifications = await notificationRepository.claimQueued();
    let sent = 0;
    let failed = 0;
    for (const notification of notifications) {
      try {
        if (!notification.telegramUserId) {
          throw new Error('Tenant Telegram account is not linked');
        }
        await messageSender({
          token: botToken,
          chatId: notification.telegramUserId,
          text: notification.payload,
          ...(replyMarkup ? { replyMarkup } : {})
        });
        await notificationRepository.markSent(notification.id);
        sent += 1;
      } catch (error) {
        await notificationRepository.markFailed(
          notification.id,
          error.message || 'Telegram message delivery failed'
        );
        logger?.error('telegram_notification_delivery_failed', {
          notificationId: notification.id,
          type: notification.type,
          code: error.code || 'TELEGRAM_NOTIFICATION_FAILED',
          status: error.status
        });
        failed += 1;
      }
    }
    return { sent, failed };
  }

  async function findInvoice(invoiceId, ownerId) {
    const [rows] = await pool.query(
      `SELECT i.id, i.invoice_number, i.rent_amount, i.water_amount,
              i.electricity_amount, i.other_amount, i.total_amount,
              i.currency, i.due_date, bp.period_start,
              bp.period_end, t.id AS tenant_id, t.owner_id
       FROM invoices i
       INNER JOIN billing_periods bp
         ON bp.id = i.billing_period_id AND bp.lease_id = i.lease_id
       INNER JOIN leases l ON l.id = i.lease_id
       INNER JOIN tenants t ON t.id = l.tenant_id
       WHERE i.id = ? AND t.owner_id = ? AND i.deleted_at IS NULL
         AND bp.deleted_at IS NULL AND l.deleted_at IS NULL
         AND t.deleted_at IS NULL
       LIMIT 1`,
      [Number(invoiceId), Number(ownerId)]
    );
    return rows[0] || null;
  }

  return {
    async dispatchQueued() {
      return dispatchQueued();
    },

    async notifyInvoiceCreated(ownerId, invoice) {
      const details = await findInvoice(invoice.id, ownerId);
      if (!details) {
        throw new Error('Invoice details were not found for Telegram delivery');
      }
      return enqueue({
        ownerId: Number(details.owner_id),
        tenantId: Number(details.tenant_id),
        type: 'invoice_created',
        payload: formatInvoiceMessage(
          details,
          '🧾 ម្ចាស់ផ្ទះបានផ្ញើវិក្កយបត្រជួលថ្មី'
        ),
        dedupeKey: `invoice:${details.id}:created`
      });
    },

    async notifyPaymentConfirmed(payment) {
      const [rows] = await pool.query(
        `SELECT i.id, i.invoice_number, i.total_amount, i.currency,
                t.id AS tenant_id, t.owner_id
         FROM invoices i
         INNER JOIN leases l ON l.id = i.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         WHERE i.id = ? AND i.deleted_at IS NULL
           AND l.deleted_at IS NULL AND t.deleted_at IS NULL
         LIMIT 1`,
        [Number(payment.invoiceId)]
      );
      const invoice = rows[0];
      if (!invoice) {
        throw new Error('Invoice details were not found for payment notification');
      }
      return enqueue({
        ownerId: Number(invoice.owner_id),
        tenantId: Number(invoice.tenant_id),
        type: 'payment_confirmed',
        payload: [
          '✅ ការបង់ប្រាក់ត្រូវបានបញ្ជាក់រួចរាល់',
          `វិក្កយបត្រ៖ ${invoice.invoice_number}`,
          `ចំនួនទឹកប្រាក់៖ ${formatTelegramCurrency(payment.amount, payment.currency || invoice.currency)}`,
          'សូមចុច «ការបង់ប្រាក់» ដើម្បីមើលបង្កាន់ដៃ។'
        ].join('\n'),
        dedupeKey: `payment:${payment.id}:confirmed`
      });
    },

    async notifyMaintenanceStatusChanged(request) {
      const [rows] = await pool.query(
        `SELECT owner_id
         FROM tenants
         WHERE id = ? AND deleted_at IS NULL
         LIMIT 1`,
        [Number(request.tenantId)]
      );
      if (!rows[0]) {
        throw new Error('Tenant was not found for maintenance notification');
      }
      const lines = [
        '🛠 ស្ថានភាពសំណើជួសជុលត្រូវបានធ្វើបច្ចុប្បន្នភាព',
        `សំណើលេខ៖ ${request.id}`,
        `ស្ថានភាព៖ ${formatTelegramStatus(request.status)}`
      ];
      if (request.resolution) {
        lines.push(`ការដោះស្រាយ៖ ${request.resolution}`);
      }
      return enqueue({
        ownerId: Number(rows[0].owner_id),
        tenantId: Number(request.tenantId),
        type: 'maintenance_status',
        payload: lines.join('\n'),
        dedupeKey: `maintenance:${request.id}:status:${request.status}`
      });
    },

    async generateDuePaymentReminders(nowMs = Date.now()) {
      const today = dateInPhnomPenh(nowMs);
      const reminderLimit = addDays(today, 3);
      const [rows] = await pool.query(
        `SELECT i.id, i.invoice_number, i.total_amount, i.currency,
                i.due_date, t.id AS tenant_id, t.owner_id
         FROM invoices i
         INNER JOIN leases l ON l.id = i.lease_id
         INNER JOIN tenants t ON t.id = l.tenant_id
         WHERE i.status IN ('pending', 'overdue')
           AND i.due_date BETWEEN ? AND ?
           AND i.deleted_at IS NULL AND l.deleted_at IS NULL
           AND t.deleted_at IS NULL
         ORDER BY i.due_date ASC, i.id ASC`,
        [today, reminderLimit]
      );
      const reminders = [];
      for (const invoice of rows) {
        const dueDate = dateOnly(invoice.due_date);
        const daysRemaining = Math.round(
          (
            new Date(`${dueDate}T00:00:00.000Z`).getTime() -
            new Date(`${today}T00:00:00.000Z`).getTime()
          ) / dayMilliseconds
        );
        if (daysRemaining !== 0 && daysRemaining !== 3) {
          continue;
        }
        const isDueToday = daysRemaining <= 0;
        reminders.push(await notificationRepository.queue({
          ownerId: Number(invoice.owner_id),
          tenantId: Number(invoice.tenant_id),
          type: 'payment_reminder',
          payload: [
            isDueToday
              ? '⏰ ថ្ងៃនេះជាថ្ងៃកំណត់បង់វិក្កយបត្រ'
              : `⏰ សូមរំលឹក៖ វិក្កយបត្រដល់ថ្ងៃកំណត់ក្នុង ${daysRemaining} ថ្ងៃ`,
            `វិក្កយបត្រ៖ ${invoice.invoice_number}`,
            `ចំនួនទឹកប្រាក់៖ ${formatTelegramCurrency(invoice.total_amount, invoice.currency)}`,
            `ថ្ងៃត្រូវបង់៖ ${formatTelegramDate(dueDate)}`,
            'ចុច «បង់វិក្កយបត្រ» ដើម្បីទទួល QR បង់ប្រាក់។'
          ].join('\n'),
          dedupeKey: isDueToday
            ? `invoice:${invoice.id}:due:${dueDate}`
            : `invoice:${invoice.id}:reminder:${dueDate}`
        }));
      }
      const delivery = await dispatchQueued();
      return { queued: reminders.length, ...delivery };
    }
  };
}
