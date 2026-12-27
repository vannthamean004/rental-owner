import express from 'express';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createOwnerAccountRouter } from './routes/owner-account.js';
import { createRequireOwner } from './middleware/require-owner.js';
import { createPropertyRouter } from './routes/properties.js';
import { createBuildingRouter } from './routes/buildings.js';
import { createUnitRouter } from './routes/units.js';
import { createTenantRouter } from './routes/tenants.js';
import { createLeaseRouter } from './routes/leases.js';
import { createTelegramLinksRouter } from './routes/telegram-links.js';
import { createTelegramWebhookRouter } from './routes/telegram-webhook.js';
import { createTelegramMiniAppRouter } from './routes/telegram-mini-app.js';
import { createBillingPeriodRouter } from './routes/billing-periods.js';
import { createMeterReadingRouter } from './routes/meter-readings.js';
import { createInvoiceRouter } from './routes/invoices.js';
import { createPaymentRouter } from './routes/payments.js';
import { createPaymentWebhookRouter } from './routes/payment-webhook.js';
import { createPaymentTransitionService } from './services/payment-transition.js';
import { createReceiptRepository } from './repositories/receipt-repository.js';
import { createReceiptService } from './services/receipt.js';
import { createMaintenanceRequestRouter } from './routes/maintenance-requests.js';
import { createMaintenanceRequestRepository } from './repositories/maintenance-request-repository.js';
import { createMaintenanceNotificationRepository } from './repositories/maintenance-notification-repository.js';
import { createDashboardRepository } from './services/dashboard.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createReportsRouter } from './routes/reports.js';
import { createNotificationsRouter } from './routes/notifications.js';
import { createNotificationRepository } from './repositories/notification-repository.js';
import { createTelegramNotificationService } from
  './services/telegram-notifications.js';
import { createChatRouter } from './routes/chat.js';
import { createReminderService } from './services/reminder-service.js';
import { createAbaPayWayClient } from './services/aba-payway.js';
import { renderTelegramInvoicePdf } from
  './services/telegram-invoice-pdf.js';
import { randomUUID } from 'node:crypto';
import { createLogger } from './services/logger.js';

function getTelegramMiniAppUrl(frontendOrigin) {
  try {
    const url = new URL(String(frontendOrigin).split(',')[0].trim());
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password
    ) {
      return null;
    }
    return new URL('/telegram', url.origin).toString();
  } catch {
    return null;
  }
}

export function createApp({
  databaseHealthCheck,
  ownerRepository,
  sessionSecret = process.env.SESSION_SECRET,
  propertyRepository,
  buildingRepository,
  unitRepository,
  tenantRepository,
  leaseRepository,
  pool,
  telegramLinkRepository,
  telegramWebhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET,
  telegramBotToken = process.env.TELEGRAM_BOT_TOKEN,
  telegramInvoicePdfRenderer = renderTelegramInvoicePdf,
  telegramMessageSender,
  telegramPhotoSender,
  chatMessageRepository,
  billingPeriodRepository,
  meterReadingRepository,
  invoiceRepository,
  paymentRepository,
  paymentWebhookRepository,
  abaPayWayWebhookSecret = process.env.ABA_PAYWAY_API_KEY,
  abaPayWayClient,
  receiptRepository,
  maintenanceRequestRepository,
  maintenanceNotificationRepository,
  dashboardRepository,
  notificationRepository,
  telegramNotificationService,
  logger: loggerOverride,
  allowedOrigin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
} = {}) {
  const app = express();
  const resolvedAbaPayWayClient =
    abaPayWayClient ||
    (paymentRepository || paymentWebhookRepository
      ? createAbaPayWayClient()
      : null);
  const telegramWebAppUrl = getTelegramMiniAppUrl(allowedOrigin);
  const logger = loggerOverride || createLogger();
  const productionOrigins = [
    'https://frontend-seven-wine-qatfsti70q.vercel.app',
    'https://frontend-vanntha-mean.vercel.app'
  ];
  const isTrustedVercelPreviewOrigin = (origin) =>
    /^https:\/\/frontend-[a-z0-9-]+-vanntha-mean\.vercel\.app$/.test(origin);
  const allowedOrigins = new Set(
    [
      ...String(allowedOrigin)
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
      ...productionOrigins
    ]
  );
  if (!allowedOrigins.size) {
    allowedOrigins.add('http://localhost:5173');
  }
  const resolvedDashboardRepository =
    dashboardRepository ||
    (pool ? createDashboardRepository(pool) : null);
  const resolvedNotificationRepository =
    notificationRepository ||
    (pool ? createNotificationRepository(pool) : null);
  const resolvedTelegramNotificationService =
    telegramNotificationService ||
    (pool && resolvedNotificationRepository
      ? createTelegramNotificationService({
          pool,
          notificationRepository: resolvedNotificationRepository,
          botToken: telegramBotToken,
          webAppUrl: telegramWebAppUrl,
          messageSender: telegramMessageSender,
          logger
        })
      : null);
  const reminderService =
    resolvedNotificationRepository && pool
      ? createReminderService({
          notificationRepository:
            resolvedNotificationRepository,
          pool
        })
      : null;
  const receiptService =
    receiptRepository
      ? createReceiptService({ receiptRepository })
      : null;
  const paymentTransitionService =
    paymentRepository
      ? createPaymentTransitionService({
          paymentRepository,
          invoiceRepository,
          receiptService,
          telegramNotificationService:
            resolvedTelegramNotificationService,
          logger
        })
      : null;

  app.use((req, res, next) => {
    const requestId =
      req.get('x-request-id') || randomUUID();
    req.requestId = requestId;
    res.set('X-Request-Id', requestId);
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.set(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()'
    );
    res.set(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'"
    );

    const origin = req.get('origin');
    if (
      origin &&
      !allowedOrigins.has(origin) &&
      !isTrustedVercelPreviewOrigin(origin)
    ) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN_ORIGIN',
          message: 'Origin is not allowed'
        }
      });
    }

    if (origin) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Vary', 'Origin');
    }
    res.set('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type,X-CSRF-Token');
    res.set('Access-Control-Allow-Credentials', 'true');

    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }

    next();
  });
  app.use((req, res, next) => {
    res.on('finish', () => {
      logger.info('http_request', {
        requestId: req.requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode
      });
    });
    next();
  });
  app.use(express.json({ limit: '160kb' }));
  app.use('/api/health', createHealthRouter({ databaseHealthCheck }));
  if (telegramLinkRepository && telegramBotToken && pool) {
    app.use(
      '/api/telegram/mini-app',
      createTelegramMiniAppRouter({
        botToken: telegramBotToken,
        pool,
        chatMessageRepository,
        maintenanceRequestRepository,
        maintenanceNotificationRepository,
        paymentRepository,
        abaPayWayClient: resolvedAbaPayWayClient,
        paymentTransitionService,
        invoicePdfRenderer: telegramInvoicePdfRenderer
      })
    );
  }
  if (paymentWebhookRepository) {
    app.use(
      '/api/payments/aba-payway/webhook',
      createPaymentWebhookRouter({
        paymentWebhookRepository,
        paymentTransitionService,
        paymentRepository,
        abaPayWayClient: resolvedAbaPayWayClient,
        webhookSecret: abaPayWayWebhookSecret
      })
    );
  }
  if (telegramLinkRepository) {
    app.use(
      '/api/telegram/webhook',
      createTelegramWebhookRouter({
        telegramLinkRepository,
        pool,
        webhookSecret: telegramWebhookSecret,
        maintenanceRequestRepository,
        maintenanceNotificationRepository,
        paymentRepository,
        abaPayWayClient: resolvedAbaPayWayClient,
        botToken: telegramBotToken,
        webAppUrl: telegramWebAppUrl,
        messageSender: telegramMessageSender,
        photoSender: telegramPhotoSender,
        chatMessageRepository,
        logger
      })
    );
  }
  if (ownerRepository) {
    app.use('/api/auth', createAuthRouter({
      ownerRepository,
      sessionSecret
    }));
    app.requireOwner = createRequireOwner({
      sessionSecret,
      ownerRepository
    });
    app.use(
      '/api/owner-account',
      app.requireOwner,
      createOwnerAccountRouter({ ownerRepository })
    );
    if (propertyRepository) {
      app.use(
        '/api/properties',
        app.requireOwner,
        createPropertyRouter({ propertyRepository })
      );
    }
    if (buildingRepository) {
      app.use(
        '/api/buildings',
        app.requireOwner,
        createBuildingRouter({ buildingRepository })
      );
    }
    if (unitRepository) {
      app.use(
        '/api/units',
        app.requireOwner,
        createUnitRouter({ unitRepository })
      );
    }
    if (tenantRepository) {
      app.use(
        '/api/tenants',
        app.requireOwner,
        createTenantRouter({ tenantRepository })
      );
    }
    if (leaseRepository) {
      app.use(
        '/api/leases',
        app.requireOwner,
        createLeaseRouter({
          leaseRepository,
          pool
        })
      );
    }
    if (telegramLinkRepository) {
      app.use(
        '/api/telegram',
        app.requireOwner,
        createTelegramLinksRouter({ telegramLinkRepository })
      );
    }
    if (chatMessageRepository) {
      app.use(
        '/api/chat',
        app.requireOwner,
        createChatRouter({
          chatMessageRepository,
          telegramBotToken,
          telegramMessageSender,
          logger
        })
      );
    }
    if (billingPeriodRepository) {
      app.use(
        '/api/billing-periods',
        app.requireOwner,
        createBillingPeriodRouter({ billingPeriodRepository })
      );
    }
    if (meterReadingRepository) {
      app.use(
        '/api/meter-readings',
        app.requireOwner,
        createMeterReadingRouter({ meterReadingRepository })
      );
    }
    if (invoiceRepository) {
      app.use(
        '/api/invoices',
        app.requireOwner,
        createInvoiceRouter({
          invoiceRepository,
          telegramNotificationService:
            resolvedTelegramNotificationService,
          logger
        })
      );
    }
    if (paymentRepository) {
      app.use(
        '/api/payments',
        app.requireOwner,
        createPaymentRouter({
          paymentRepository,
          invoiceRepository,
          paymentTransitionService,
          abaPayWayClient: resolvedAbaPayWayClient,
          telegramLinkRepository,
          telegramBotToken,
          telegramPhotoSender,
          logger
        })
      );
    }
    if (maintenanceRequestRepository) {
      app.use(
        '/api/maintenance-requests',
        app.requireOwner,
        createMaintenanceRequestRouter({
          maintenanceRequestRepository,
          maintenanceNotificationRepository:
            maintenanceNotificationRepository,
          telegramNotificationService:
            resolvedTelegramNotificationService,
          logger
        })
      );
    }
    if (resolvedDashboardRepository) {
      app.use(
        '/api/dashboard',
        app.requireOwner,
        createDashboardRouter({
          dashboardRepository: resolvedDashboardRepository
        })
      );
      app.use(
        '/api/reports',
        app.requireOwner,
        createReportsRouter({
          dashboardRepository: resolvedDashboardRepository
        })
      );
    }
    if (resolvedNotificationRepository) {
      app.use(
        '/api/notifications',
        app.requireOwner,
        createNotificationsRouter({
          notificationRepository:
            resolvedNotificationRepository,
          reminderService
        })
      );
    }
  }
  app.use(notFoundHandler);
  app.use(errorHandler);
  app.telegramNotificationService =
    resolvedTelegramNotificationService;

  return app;
}
