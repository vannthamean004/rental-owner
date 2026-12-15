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
import { createDashboardRepository } from './services/dashboard.js';

const port = Number(process.env.PORT) || 3000;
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
  billingPeriodRepository,
  meterReadingRepository,
  invoiceRepository,
  paymentRepository,
  paymentWebhookRepository,
  receiptRepository,
  maintenanceRequestRepository,
  maintenanceNotificationRepository,
  dashboardRepository,
  notificationRepository,
  abaPayWayWebhookSecret: process.env.ABA_PAYWAY_API_KEY,
  sessionSecret
});

const server = app.listen(port, () => {
  console.log(`Backend listening on port ${port}`);
});

function shutdown(signal) {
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
