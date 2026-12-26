import { Router } from 'express';
import { MaintenanceRequestRepositoryError } from
  '../repositories/maintenance-request-repository.js';
import {
  TelegramBillsError,
  findTelegramInvoiceForDownload,
  findTelegramInvoices
} from '../services/telegram-bills.js';
import {
  createTelegramInvoiceDownloadToken,
  verifyTelegramInvoiceDownloadToken
} from '../services/telegram-invoice-download.js';
import {
  TelegramLeaseError,
  findTelegramLease,
  findTelegramTenantName
} from '../services/telegram-lease.js';
import {
  TelegramMaintenanceError,
  findTelegramMaintenanceRequests
} from '../services/telegram-maintenance.js';
import {
  TelegramPaymentsError,
  createTelegramPaymentQr,
  findTelegramPayments,
  findTelegramUnpaidInvoices
} from '../services/telegram-payments.js';
import {
  TelegramMiniAppAuthError,
  verifyTelegramMiniAppInitData
} from '../services/telegram-mini-app-auth.js';
import {
  reconcilePendingAbaPayments
} from '../services/aba-payway.js';

const UNLINKED_ACCOUNT = 'UNLINKED_TELEGRAM_ACCOUNT';

function sendUnlinkedError(res) {
  return res.status(403).json({
    success: false,
    data: null,
    error: {
      code: 'TELEGRAM_ACCOUNT_NOT_LINKED',
      message: 'សូមភ្ជាប់គណនី Telegram ជាមួយគណនីអ្នកជួលជាមុនសិន។'
    }
  });
}

function sendAuthError(res) {
  return res.status(401).json({
    success: false,
    data: null,
    error: {
      code: 'INVALID_TELEGRAM_AUTH',
      message: 'សូមបិទហើយបើក Mini App ម្ដងទៀតតាមរយៈ Telegram។'
    }
  });
}

export function createTelegramMiniAppRouter({
  botToken,
  pool,
  chatMessageRepository,
  maintenanceRequestRepository,
  maintenanceNotificationRepository,
  paymentRepository,
  abaPayWayClient,
  paymentTransitionService,
  invoicePdfRenderer,
  demoMode = String(process.env.ABA_PAYWAY_DEMO_MODE).toLowerCase() === 'true'
}) {
  const router = Router();
  const configuredApiUrl =
    typeof process.env.ABA_PAYWAY_API_URL === 'string'
      ? process.env.ABA_PAYWAY_API_URL.trim()
      : '';
  const demoModeEnabled =
    demoMode &&
    (
      !configuredApiUrl ||
      configuredApiUrl === 'https://checkout-sandbox.payway.com.kh'
    );

  function authenticate(req, res) {
    try {
      return verifyTelegramMiniAppInitData(
        req.body?.initData,
        botToken
      );
    } catch (error) {
      if (error instanceof TelegramMiniAppAuthError) {
        sendAuthError(res);
        return null;
      }
      throw error;
    }
  }

  router.post('/session', async (req, res, next) => {
    const identity = authenticate(req, res);
    if (!identity) return;
    if (!pool) {
      return res.status(503).json({
        success: false,
        data: null,
        error: {
          code: 'TELEGRAM_MINI_APP_UNAVAILABLE',
          message: 'មិនអាចភ្ជាប់ទៅសេវាកម្មបានទេ។ សូមព្យាយាមម្ដងទៀត។'
        }
      });
    }

    try {
      const [lease, bills, initialPayments, maintenance] = await Promise.all([
        findTelegramLease(pool, identity.userId).catch((error) => {
          if (
            error instanceof TelegramLeaseError &&
            error.code === 'LEASE_NOT_FOUND'
          ) {
            return null;
          }
          throw error;
        }),
        findTelegramInvoices(pool, identity.userId),
        findTelegramPayments(pool, identity.userId),
        findTelegramMaintenanceRequests(pool, identity.userId)
      ]);
      let payments = initialPayments;
      const reconciledPayments =
        await reconcilePendingAbaPayments({
          payments: payments.payments,
          abaPayWayClient,
          paymentTransitionService
        });
      if (
        reconciledPayments.some((payment) => payment.status === 'paid')
      ) {
        payments = await findTelegramPayments(pool, identity.userId);
      } else {
        payments = {
          ...payments,
          payments: reconciledPayments
        };
      }
      const telegramDisplayName = [
        identity.user.first_name,
        identity.user.last_name
      ].filter((part) => typeof part === 'string').join(' ').trim();
      const displayName = lease?.tenantName ||
        await findTelegramTenantName(pool, identity.userId) ||
        telegramDisplayName ||
        'អ្នកជួល';

      return res.status(200).json({
        success: true,
        data: {
          user: {
            displayName,
            username: identity.user.username || null
          },
          lease: lease && {
            unitNumber: lease.unitNumber,
            startDate: lease.startDate,
            endDate: lease.endDate,
            monthlyRent: lease.monthlyRent,
            depositAmount: lease.depositAmount,
            status: lease.status
          },
          invoices: bills.invoices.map((invoice) => ({
            id: invoice.invoiceId,
            invoiceNumber: invoice.invoiceNumber,
            rentAmount: invoice.rentAmount,
            waterAmount: invoice.waterAmount,
            electricityAmount: invoice.electricityAmount,
            otherAmount: invoice.otherAmount,
            totalAmount: invoice.totalAmount,
            currency: invoice.currency,
            status: invoice.status,
            dueDate: invoice.dueDate,
            pdfToken: createTelegramInvoiceDownloadToken({
              invoiceId: invoice.invoiceId,
              telegramUserId: identity.userId,
              botToken
            })
          })),
          payments: payments.payments.map((payment) => {
            const qrIsAvailable =
              payment.status === 'pending' &&
              payment.qrSentAt &&
              payment.qrImage &&
              (!payment.qrExpiresAt ||
                new Date(payment.qrExpiresAt).getTime() > Date.now());
            return {
              id: payment.id,
              invoiceId: payment.invoiceId,
              amount: payment.amount,
              currency: payment.currency,
              status: payment.status,
              receiptNumber: payment.receiptNumber,
              confirmedAt: payment.confirmedAt,
              createdAt: payment.createdAt,
              ...(qrIsAvailable
                ? {
                    qrImage: payment.qrImage,
                    deeplink: payment.deeplink,
                    qrExpiresAt: payment.qrExpiresAt
                  }
                : {})
            };
          }),
          demoMode: demoModeEnabled,
          maintenanceRequests: maintenance.requests.map((request) => ({
            id: request.id,
            unitId: request.unitId,
            description: request.description,
            status: request.status,
            resolution: request.resolution,
            createdAt: request.createdAt
          }))
        },
        error: null
      });
    } catch (error) {
      if (
        error instanceof TelegramLeaseError ||
        error instanceof TelegramBillsError ||
        error instanceof TelegramPaymentsError ||
        error instanceof TelegramMaintenanceError
      ) {
        if (error.code === UNLINKED_ACCOUNT) {
          return sendUnlinkedError(res);
        }
      }
      return next(error);
    }
  });

  router.get('/invoices/:invoiceId/pdf', async (req, res, next) => {
    const invoiceId = Number(req.params.invoiceId);
    if (!Number.isSafeInteger(invoiceId) || invoiceId <= 0) {
      return res.status(404).send('វិក្កយបត្រនេះមិនអាចទាញយកបានទេ។');
    }

    const token = verifyTelegramInvoiceDownloadToken({
      token: req.query.token,
      invoiceId,
      botToken
    });
    if (!token) {
      return res.status(404).send(
        'តំណទាញយកមិនត្រឹមត្រូវ ឬផុតកំណត់ហើយ។ សូមបើក Mini App ម្ដងទៀត។'
      );
    }

    try {
      const invoice = await findTelegramInvoiceForDownload(
        pool,
        token.telegramUserId,
        invoiceId
      );
      if (!invoice) {
        return res.status(404).send('រកមិនឃើញវិក្កយបត្រនេះទេ។');
      }
      if (typeof invoicePdfRenderer !== 'function') {
        return res.status(503).send(
          'សេវាកម្មបង្កើត PDF មិនទាន់ដំណើរការទេ។'
        );
      }

      const pdf = await invoicePdfRenderer(invoice);
      if (!Buffer.isBuffer(pdf)) {
        throw new Error('Invoice PDF renderer must return a Buffer');
      }

      const safeInvoiceNumber = String(
        invoice.invoiceNumber || `invoice-${invoice.id}`
      )
        .replace(/[^a-z0-9._-]+/gi, '-')
        .replace(/^-+|-+$/g, '') || `invoice-${invoice.id}`;
      res.set({
        'Cache-Control': 'private, no-store, max-age=0',
        'Content-Type': 'application/pdf',
        'Content-Disposition':
          `attachment; filename="${safeInvoiceNumber}.pdf"`
      });
      return res.status(200).send(pdf);
    } catch (error) {
      return next(error);
    }
  });

  router.post('/chat/messages', async (req, res, next) => {
    const identity = authenticate(req, res);
    if (!identity) return;
    if (!chatMessageRepository) {
      return res.status(503).json({
        success: false,
        data: null,
        error: {
          code: 'TELEGRAM_CHAT_UNAVAILABLE',
          message: 'ការជជែកមិនទាន់ដំណើរការទេ។ សូមព្យាយាមម្ដងទៀត។'
        }
      });
    }

    try {
      const conversation =
        await chatMessageRepository.listMessagesForTelegramUser(
          identity.userId
        );
      if (!conversation) return sendUnlinkedError(res);
      return res.status(200).json({
        success: true,
        data: conversation,
        error: null
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/chat/messages/send', async (req, res, next) => {
    const identity = authenticate(req, res);
    if (!identity) return;
    if (!chatMessageRepository) {
      return res.status(503).json({
        success: false,
        data: null,
        error: {
          code: 'TELEGRAM_CHAT_UNAVAILABLE',
          message: 'ការជជែកមិនទាន់ដំណើរការទេ។ សូមព្យាយាមម្ដងទៀត។'
        }
      });
    }
    if (
      typeof req.body?.body !== 'string' ||
      req.body.body.trim().length === 0 ||
      req.body.body.trim().length > 4000
    ) {
      return res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'INVALID_CHAT_MESSAGE',
          message: 'សារត្រូវមានចន្លោះពី 1 ដល់ 4000 តួអក្សរ។'
        }
      });
    }

    try {
      const created = await chatMessageRepository.createTenantMessage(
        identity.userId,
        req.body.body,
        'mini_app'
      );
      if (!created) return sendUnlinkedError(res);
      return res.status(201).json({
        success: true,
        data: created,
        error: null
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/invoices/:invoiceId/pay', async (req, res, next) => {
    const identity = authenticate(req, res);
    if (!identity) return;
    if (!pool || !paymentRepository || !abaPayWayClient) {
      return res.status(503).json({
        success: false,
        data: null,
        error: {
          code: 'TELEGRAM_PAYMENT_UNAVAILABLE',
          message: 'ការបង់ប្រាក់មិនទាន់ដំណើរការទេ។ សូមព្យាយាមម្ដងទៀត។'
        }
      });
    }

    const invoiceId = Number(req.params.invoiceId);
    if (!Number.isSafeInteger(invoiceId) || invoiceId <= 0) {
      return res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'INVALID_INVOICE_ID',
          message: 'លេខវិក្កយបត្រមិនត្រឹមត្រូវទេ។'
        }
      });
    }

    try {
      const tenant = await findTelegramUnpaidInvoices(
        pool,
        identity.userId
      );
      const invoice = tenant.invoices.find((item) => item.id === invoiceId);
      if (!invoice) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'INVOICE_NOT_AVAILABLE',
            message: 'មិនអាចរកឃើញវិក្កយបត្រមិនទាន់បង់នេះទេ។'
          }
        });
      }
      if (!invoice.currency) {
        return res.status(400).json({
          success: false,
          data: null,
          error: {
            code: 'INVOICE_CURRENCY_REQUIRED',
            message: 'វិក្កយបត្រនេះមិនទាន់កំណត់ USD ឬ KHR ទេ។'
          }
        });
      }

      const payments = await findTelegramPayments(pool, identity.userId);
      const existingQr = payments.payments.find((payment) =>
        payment.invoiceId === invoice.id &&
        payment.status === 'pending' &&
        payment.qrImage &&
        (!payment.qrExpiresAt ||
          new Date(payment.qrExpiresAt).getTime() > Date.now())
      );
      const payment = existingQr || await createTelegramPaymentQr({
        tenantId: tenant.tenantId,
        ownerId: tenant.ownerId,
        invoice,
        paymentRepository,
        abaPayWayClient
      });

      return res.status(existingQr ? 200 : 201).json({
        success: true,
        data: {
          invoice: {
            id: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            amount: invoice.amount,
            currency: invoice.currency,
            dueDate: invoice.dueDate
          },
          payment: {
            id: payment.id,
            status: payment.status,
            qrImage: payment.qrImage || null,
            deeplink: payment.deeplink || payment.paymentDeeplink || null,
            qrExpiresAt: payment.qrExpiresAt || null
          },
          demoMode: demoModeEnabled
        },
        error: null
      });
    } catch (error) {
      if (
        (
          error instanceof TelegramPaymentsError ||
          error instanceof TelegramBillsError
        ) &&
        error.code === UNLINKED_ACCOUNT
      ) {
        return sendUnlinkedError(res);
      }
      return next(error);
    }
  });

  router.post('/invoices/:invoiceId/confirm-demo', async (req, res, next) => {
    const identity = authenticate(req, res);
    if (!identity) return;
    if (!demoModeEnabled) {
      return res.status(403).json({
        success: false,
        data: null,
        error: {
          code: 'DEMO_PAYMENT_DISABLED',
          message: 'Demo payment confirmation is disabled.'
        }
      });
    }
    if (
      !pool ||
      !paymentRepository ||
      !paymentTransitionService
    ) {
      return res.status(503).json({
        success: false,
        data: null,
        error: {
          code: 'DEMO_PAYMENT_UNAVAILABLE',
          message: 'Demo payment confirmation is unavailable.'
        }
      });
    }

    const invoiceId = Number(req.params.invoiceId);
    if (!Number.isSafeInteger(invoiceId) || invoiceId <= 0) {
      return res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'INVALID_INVOICE_ID',
          message: 'Invoice ID is invalid.'
        }
      });
    }

    try {
      const tenant = await findTelegramUnpaidInvoices(
        pool,
        identity.userId
      );
      const invoice = tenant.invoices.find((item) => item.id === invoiceId);
      if (!invoice) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'INVOICE_NOT_AVAILABLE',
            message: 'Invoice is not available for demo confirmation.'
          }
        });
      }

      const payments = await findTelegramPayments(pool, identity.userId);
      const pendingPayment = payments.payments.find((payment) =>
        payment.invoiceId === invoiceId &&
        ['pending', 'processing'].includes(payment.status)
      );
      if (!pendingPayment) {
        return res.status(409).json({
          success: false,
          data: null,
          error: {
            code: 'DEMO_PAYMENT_NOT_FOUND',
            message: 'Create a demo payment QR before confirmation.'
          }
        });
      }

      const payment =
        await paymentTransitionService.confirmDemo(
          tenant.tenantId,
          pendingPayment.id
        );
      return res.status(200).json({
        success: true,
        data: {
          payment,
          invoiceId,
          demoMode: true
        },
        error: null
      });
    } catch (error) {
      if (error instanceof TelegramPaymentsError) {
        if (error.code === UNLINKED_ACCOUNT) {
          return sendUnlinkedError(res);
        }
      }
      return next(error);
    }
  });

  router.post('/maintenance-requests', async (req, res, next) => {
    const identity = authenticate(req, res);
    if (!identity) return;
    if (!pool || !maintenanceRequestRepository) {
      return res.status(503).json({
        success: false,
        data: null,
        error: {
          code: 'TELEGRAM_MAINTENANCE_UNAVAILABLE',
          message: 'សំណើជួសជុលមិនទាន់ដំណើរការទេ។ សូមព្យាយាមម្ដងទៀត។'
        }
      });
    }

    if (
      typeof req.body?.description !== 'string' ||
      req.body.description.trim().length < 3 ||
      req.body.description.trim().length > 4000
    ) {
      return res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'INVALID_MAINTENANCE_DESCRIPTION',
          message: 'សូមពិពណ៌នាបញ្ហាយ៉ាងតិច 3 តួអក្សរ។'
        }
      });
    }

    try {
      const { tenantId } = await findTelegramMaintenanceRequests(
        pool,
        identity.userId
      );
      const request = await maintenanceRequestRepository.createForTenant(
        tenantId,
        { description: req.body.description }
      );
      if (maintenanceNotificationRepository) {
        await maintenanceNotificationRepository.queue({
          maintenanceRequestId: request.id,
          tenantId,
          payload: `Maintenance request ${request.id} created by tenant`
        });
      }
      return res.status(201).json({
        success: true,
        data: {
          request: {
            id: request.id,
            unitId: request.unitId,
            description: request.description,
            status: request.status,
            createdAt: request.createdAt
          }
        },
        error: null
      });
    } catch (error) {
      if (
        error instanceof TelegramMaintenanceError &&
        error.code === UNLINKED_ACCOUNT
      ) {
        return sendUnlinkedError(res);
      }
      if (
        error instanceof MaintenanceRequestRepositoryError &&
        error.code === 'LEASE_NOT_FOUND'
      ) {
        return res.status(409).json({
          success: false,
          data: null,
          error: {
            code: 'ACTIVE_LEASE_REQUIRED',
            message: 'សំណើជួសជុលត្រូវការកិច្ចសន្យាជួលសកម្ម។'
          }
        });
      }
      return next(error);
    }
  });

  return router;
}
