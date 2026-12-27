import 'dotenv/config';
import { createApp } from './app.js';
import { createDatabasePool, checkDatabaseHealth } from './services/database.js';
import { createOwnerRepository } from './repositories/owner-repository.js';
import { createPropertyRepository } from './repositories/property-repository.js';
import { createBuildingRepository } from './repositories/building-repository.js';
import { createUnitRepository } from './repositories/unit-repository.js';
import { createTenantRepository } from './repositories/tenant-repository.js';
import { createLeaseRepository } from './repositories/lease-repository.js';
import { createTelegramLinkRepository } from './repositories/telegram-link-repository.js';
import { createBillingPeriodRepository } from './repositories/billing-period-repository.js';
import { createMeterReadingRepository } from './repositories/meter-reading-repository.js';
import { createInvoiceRepository } from './repositories/invoice-repository.js';
import { createPaymentRepository } from './repositories/payment-repository.js';
import { createPaymentWebhookRepository } from './repositories/payment-webhook-repository.js';
import { createReceiptRepository } from './repositories/receipt-repository.js';
import { createMaintenanceRequestRepository } from './repositories/maintenance-request-repository.js';
import { createMaintenanceNotificationRepository } from './repositories/maintenance-notification-repository.js';
import { createNotificationRepository } from './repositories/notification-repository.js';
import { createChatMessageRepository } from './repositories/chat-message-repository.js';
import { createDashboardRepository } from './services/dashboard.js';
import {
  configureTelegramWebhook,
  createTelegramWebhookSecretToken
} from './services/telegram-bot.js';
import { createLogger } from './services/logger.js';

const port = Number(process.env.PORT) || 3000;
const logger = createLogger();
const databasePool = createDatabasePool();
const ownerRepository = createOwnerRepository(databasePool);
const propertyRepository = createPropertyRepository(databasePool);
const buildingRepository = createBuildingRepository(databasePool);
const unitRepository = createUnitRepository(databasePool);
const tenantRepository = createTenantRepository(databasePool);
const leaseRepository = createLeaseRepository(databasePool);
const telegramLinkRepository =
  createTelegramLinkRepository(databasePool);
const billingPeriodRepository =
  createBillingPeriodRepository(databasePool);
const meterReadingRepository =
  createMeterReadingRepository(databasePool);
const invoiceRepository =
  createInvoiceRepository(databasePool);
const paymentRepository =
  createPaymentRepository(databasePool);
const paymentWebhookRepository =
  createPaymentWebhookRepository(databasePool);
const receiptRepository =
  createReceiptRepository(databasePool);
const maintenanceRequestRepository =
  createMaintenanceRequestRepository(databasePool);
const maintenanceNotificationRepository =
  createMaintenanceNotificationRepository(databasePool);
const notificationRepository =
  createNotificationRepository(databasePool);
const chatMessageRepository =
  createChatMessageRepository(databasePool);
const dashboardRepository =
  createDashboardRepository(databasePool);
const sessionSecret =
  process.env.SESSION_SECRET ||
  (process.env.NODE_ENV === 'production'
    ? undefined
    : 'development-only-session-secret');
const app = createApp({
  databaseHealthCheck: () => checkDatabaseHealth(databasePool),
  ownerRepository,
  propertyRepository,
  buildingRepository,
  unitRepository,
  tenantRepository,
  leaseRepository,
  pool: databasePool,
  telegramLinkRepository,
  telegramWebhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET,
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN,
  billingPeriodRepository,
  meterReadingRepository,
  invoiceRepository,
  paymentRepository,
  paymentWebhookRepository,
  abaPayWayWebhookSecret: process.env.ABA_PAYWAY_API_KEY,
  receiptRepository,
  maintenanceRequestRepository,
  maintenanceNotificationRepository,
  dashboardRepository,
  notificationRepository,
  chatMessageRepository,
  sessionSecret
});

let notificationInterval;
const server = app.listen(port, () => {
  logger.info('backend_listening', { port });

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    logger.warn('telegram_bot_not_configured', {
      code: 'TELEGRAM_BOT_TOKEN_MISSING'
    });
    return;
  }

  let notificationRunActive = false;
  const runTelegramNotifications = async () => {
    if (
      notificationRunActive ||
      !app.telegramNotificationService
    ) {
      return;
    }
    notificationRunActive = true;
    try {
      const result =
        await app.telegramNotificationService
          .generateDuePaymentReminders();
      logger.info('telegram_notification_schedule_completed', {
        queued: result.queued,
        sent: result.sent,
        failed: result.failed
      });
    } catch (error) {
      logger.error('telegram_notification_schedule_failed', {
        code: error.code || 'TELEGRAM_NOTIFICATION_SCHEDULE_FAILED'
      });
    } finally {
      notificationRunActive = false;
    }
  };
  void runTelegramNotifications();
  notificationInterval = setInterval(
    runTelegramNotifications,
    60 * 1000
  );
  notificationInterval.unref();

  const externalUrl = process.env.RENDER_EXTERNAL_URL;
  if (!externalUrl) {
    logger.error('telegram_webhook_configuration_failed', {
      code: 'RENDER_EXTERNAL_URL_MISSING'
    });
    return;
  }

  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!webhookSecret) {
    logger.error('telegram_webhook_configuration_failed', {
      code: 'TELEGRAM_WEBHOOK_SECRET_MISSING'
    });
    return;
  }

  void configureTelegramWebhook({
    token: botToken,
    webhookUrl: `${externalUrl.replace(/\/+$/, '')}/api/telegram/webhook`,
    secretToken: createTelegramWebhookSecretToken(webhookSecret)
  })
    .then(({ username }) => {
      logger.info('telegram_webhook_configured', {
        username: username || null
      });
    })
    .catch((error) => {
      logger.error('telegram_webhook_configuration_failed', {
        code: error.code || 'TELEGRAM_WEBHOOK_CONFIGURATION_FAILED',
        method: error.method,
        status: error.status
      });
    });
});

function shutdown(signal) {
  if (notificationInterval) {
    clearInterval(notificationInterval);
  }
  console.log(JSON.stringify({
    level: 'info',
    message: 'Shutdown initiated',
    signal,
    timestamp: new Date().toISOString()
  }));
  server.close(() => {
    databasePool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
