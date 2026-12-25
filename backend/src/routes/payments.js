import { Router } from 'express';
import { PaymentRepositoryError } from '../repositories/payment-repository.js';
import {
  AbaPayWayError,
  createAbaPayWayClient,
  createAbaPayWayProviderReference,
  createAbaPayWayRequest,
  getVerifiedAbaPaymentStatus,
  resolveAbaPayWayCallbackUrl
} from '../services/aba-payway.js';
import { PaymentTransitionError } from '../services/payment-transition.js';
import {
  formatTelegramPayQrCaption
} from '../services/telegram-payments.js';
import { sendTelegramPhoto } from '../services/telegram-bot.js';

function paymentErrorResponse(res, error) {
  if (
    !(error instanceof PaymentRepositoryError) &&
    !(error instanceof AbaPayWayError) &&
    !(error instanceof PaymentTransitionError)
  ) {
    return null;
  }

  if (
    error.code === 'VALIDATION_ERROR' ||
    error.code === 'PAYMENT_AMOUNT_MISMATCH'
  ) {
    return res.status(400).json({
      success: false,
      data: null,
      error: {
        code: error.code,
        message: error.message
      }
    });
  }

  if (error.code === 'NOT_FOUND') {
    return res.status(404).json({
      success: false,
      data: null,
      error: {
        code: 'NOT_FOUND',
        message: error.message
      }
    });
  }

  if (
    error.code === 'FORBIDDEN' ||
    error.code === 'INVOICE_ALREADY_PAID' ||
    error.code === 'INVALID_PAYMENT_TRANSITION' ||
    error.code === 'OVERPAYMENT_DETECTED'
  ) {
    return res.status(409).json({
      success: false,
      data: null,
      error: {
        code: error.code,
        message: error.message
      }
    });
  }

  if (error.code === 'DUPLICATE_PAYMENT') {
    return res.status(409).json({
      success: false,
      data: null,
      error: {
        code: 'DUPLICATE_PAYMENT',
        message: error.message
      }
    });
  }

  if (error.code === 'PAYWAY_CONFIGURATION_ERROR') {
    return res.status(503).json({
      success: false,
      data: null,
      error: {
        code: 'PAYWAY_CONFIGURATION_ERROR',
        message: error.message
      }
    });
  }

  if (
    error.code === 'PAYWAY_NETWORK_ERROR' ||
    error.code === 'PAYWAY_RESPONSE_ERROR' ||
    error.code === 'PAYWAY_REQUEST_FAILED'
  ) {
    return res.status(502).json({
      success: false,
      data: null,
      error: {
        code: error.code,
        message: error.message
      }
    });
  }

  return null;
}

export function createPaymentRouter({
  paymentRepository,
  invoiceRepository,
  paymentTransitionService,
  abaPayWayClient = createAbaPayWayClient(),
  telegramLinkRepository,
  telegramBotToken,
  telegramPhotoSender = sendTelegramPhoto,
  logger
}) {
  if (!paymentRepository) {
    throw new Error('Payment repository is required');
  }

  const router = Router();

  router.post('/:id/send-qr', async (req, res, next) => {
    if (
      !invoiceRepository ||
      !telegramLinkRepository ||
      typeof telegramLinkRepository.findLinkedByInvoice !== 'function' ||
      typeof telegramBotToken !== 'string' ||
      !telegramBotToken.trim() ||
      typeof telegramPhotoSender !== 'function' ||
      typeof paymentRepository.markQrSent !== 'function'
    ) {
      return res.status(503).json({
        success: false,
        data: null,
        error: {
          code: 'TELEGRAM_PAYMENT_UNAVAILABLE',
          message: 'Telegram QR delivery is not configured'
        }
      });
    }

    try {
      const payment = await paymentRepository.findByOwner(
        req.ownerId,
        req.params.id
      );
      if (!payment) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Payment not found'
          }
        });
      }

      const qrExpiresAt = payment.qrExpiresAt
        ? new Date(payment.qrExpiresAt).getTime()
        : null;
      if (
        payment.status !== 'pending' ||
        !payment.qrImage ||
        !['USD', 'KHR'].includes(payment.currency) ||
        (qrExpiresAt !== null &&
          (!Number.isFinite(qrExpiresAt) || qrExpiresAt <= Date.now()))
      ) {
        return res.status(409).json({
          success: false,
          data: null,
          error: {
            code: 'PAYMENT_QR_UNAVAILABLE',
            message: 'This payment does not have an active QR code'
          }
        });
      }

      const invoice = await invoiceRepository.findByOwner(
        req.ownerId,
        payment.invoiceId
      );
      if (!invoice) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Invoice not found'
          }
        });
      }
      if (invoice.status === 'paid') {
        return res.status(409).json({
          success: false,
          data: null,
          error: {
            code: 'INVOICE_ALREADY_PAID',
            message: 'A payment QR cannot be sent for a paid invoice'
          }
        });
      }

      const linkedTenant =
        await telegramLinkRepository.findLinkedByInvoice(
          req.ownerId,
          payment.invoiceId
        );
      if (!linkedTenant) {
        return res.status(409).json({
          success: false,
          data: null,
          error: {
            code: 'TELEGRAM_ACCOUNT_NOT_LINKED',
            message: 'The tenant must link their Telegram account first'
          }
        });
      }

      await telegramPhotoSender({
        token: telegramBotToken,
        chatId: linkedTenant.telegramUserId,
        photoData: payment.qrImage,
        caption: formatTelegramPayQrCaption({
          invoice: {
            ...invoice,
            amount: payment.amount,
            currency: payment.currency
          },
          payment
        }),
        parseMode: 'HTML'
      });

      const updatedPayment =
        await paymentRepository.markQrSent(payment.id);
      if (!updatedPayment) {
        return res.status(409).json({
          success: false,
          data: null,
          error: {
            code: 'PAYMENT_QR_UNAVAILABLE',
            message: 'The payment is no longer active'
          }
        });
      }

      return res.status(200).json({
        success: true,
        data: {
          payment: {
            id: updatedPayment.id,
            qrSentAt: updatedPayment.qrSentAt
          }
        },
        error: null
      });
    } catch (error) {
      if (
        error.code === 'TELEGRAM_API_NETWORK_ERROR' ||
        error.code === 'TELEGRAM_BOT_API_ERROR'
      ) {
        return res.status(502).json({
          success: false,
          data: null,
          error: {
            code: error.code,
            message: 'Unable to send the payment QR through Telegram'
          }
        });
      }
      next(error);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const payments =
        await paymentRepository.listByOwner(req.ownerId);
      res.status(200).json({
        success: true,
        data: { payments },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/check-status', async (req, res, next) => {
    try {
      if (
        !paymentTransitionService ||
        !abaPayWayClient ||
        typeof abaPayWayClient.checkTransaction !== 'function'
      ) {
        return res.status(503).json({
          success: false,
          data: null,
          error: {
            code: 'PAYMENT_STATUS_CHECK_UNAVAILABLE',
            message: 'ABA PayWay status checking is unavailable'
          }
        });
      }

      const payment =
        await paymentRepository.findByOwner(
          req.ownerId,
          req.params.id
        );
      if (!payment) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Payment not found'
          }
        });
      }
      if (payment.status === 'paid') {
        return res.status(200).json({
          success: true,
          data: { payment, providerStatus: 'APPROVED' },
          error: null
        });
      }
      if (
        payment.provider !== 'aba-payway' ||
        typeof payment.providerReference !== 'string' ||
        !payment.providerReference
      ) {
        return res.status(409).json({
          success: false,
          data: null,
          error: {
            code: 'PAYMENT_PROVIDER_REFERENCE_MISSING',
            message: 'This payment does not have a PayWay reference'
          }
        });
      }

      try {
        const response =
          await abaPayWayClient.checkTransaction(
            payment.providerReference
          );
        const status = getVerifiedAbaPaymentStatus(response);
        if (status === 'paid') {
          const updated =
            await paymentTransitionService.applyVerifiedWebhook({
              status: 'paid',
              providerReference: payment.providerReference,
              amount: payment.amount
            });
          return res.status(200).json({
            success: true,
            data: { payment: updated, providerStatus: 'APPROVED' },
            error: null
          });
        }
        if (status === 'failed') {
          return res.status(200).json({
            success: true,
            data: { payment, providerStatus: 'FAILED' },
            error: null
          });
        }
        if (status === 'cancelled') {
          return res.status(200).json({
            success: true,
            data: { payment, providerStatus: 'CANCELLED' },
            error: null
          });
        }
        return res.status(200).json({
          success: true,
          data: { payment, providerStatus: 'PENDING' },
          error: null
        });
      } catch (error) {
        if (error?.code === 'PAYWAY_RESPONSE_ERROR') {
          logger?.error('aba_payway_invalid_json_response', {
            requestId: req.requestId,
            operation: 'transaction_check',
            upstreamStatus: error.upstreamStatus,
            upstreamContentType: error.upstreamContentType
          });
        }
        return res.status(502).json({
          success: false,
          data: null,
          error: {
            code: error.code || 'PAYMENT_STATUS_CHECK_FAILED',
            message: error.message || 'Unable to check PayWay transaction',
            providerCode: error.providerCode || null,
            providerMessage: error.providerMessage || null
          }
        });
      }
    } catch (error) {
      const response = paymentErrorResponse(res, error);
      if (response) return response;
      next(error);
    }
  });

  router.post('/:id/refund', async (req, res, next) => {
    try {
      if (!paymentTransitionService) {
        return res.status(503).json({
          success: false,
          data: null,
          error: {
            code: 'PAYMENT_TRANSITION_UNAVAILABLE',
            message: 'Payment reversal is unavailable'
          }
        });
      }
      const payment =
        await paymentTransitionService.refund(
          req.ownerId,
          req.params.id,
          req.body?.evidence
        );
      res.status(200).json({
        success: true,
        data: { payment },
        error: null
      });
    } catch (error) {
      const response = paymentErrorResponse(res, error);
      if (response) return response;
      next(error);
    }
  });

  router.post('/:id/confirm', async (req, res, next) => {
    try {
      if (!paymentTransitionService) {
        return res.status(503).json({
          success: false,
          data: null,
          error: {
            code: 'PAYMENT_TRANSITION_UNAVAILABLE',
            message: 'Payment transition service is unavailable'
          }
        });
      }
      const payment =
        await paymentTransitionService.confirmManually(
          req.ownerId,
          req.params.id,
          req.body?.evidence
        );
      res.status(200).json({
        success: true,
        data: { payment },
        error: null
      });
    } catch (error) {
      const response = paymentErrorResponse(res, error);
      if (response) return response;
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const payment =
        await paymentRepository.findByOwner(
          req.ownerId,
          req.params.id
        );
      if (!payment) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Payment not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { payment },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/create', async (req, res, next) => {
    try {
      const body = req.body || {};
      const invoiceId = Number(body.invoiceId);
      const amount = Number(body.amount);

      if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
        return res.status(400).json({
          success: false,
          data: null,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'A valid invoice ID is required'
          }
        });
      }

      let invoice = null;
      if (invoiceRepository) {
        invoice =
          await invoiceRepository.findByOwner(
            req.ownerId,
            invoiceId
          );
        if (!invoice) {
          return res.status(404).json({
            success: false,
            data: null,
            error: {
              code: 'NOT_FOUND',
              message: 'Invoice not found'
            }
          });
        }
        if (invoice.status === 'paid') {
          return res.status(409).json({
            success: false,
            data: null,
            error: {
              code: 'INVOICE_ALREADY_PAID',
              message: 'Invoice is already paid'
            }
          });
        }
        if (amount !== invoice.totalAmount) {
          return res.status(400).json({
            success: false,
            data: null,
            error: {
              code: 'PAYMENT_AMOUNT_MISMATCH',
              message: 'Payment amount must match invoice total'
            }
          });
        }
      }

      if (!invoice?.currency) {
        return res.status(400).json({
          success: false,
          data: null,
          error: {
            code: 'INVOICE_CURRENCY_REQUIRED',
            message: 'Set this invoice currency to USD or KHR before creating a QR'
          }
        });
      }

      const providerReference =
        createAbaPayWayProviderReference();
      createAbaPayWayRequest({
        invoiceId,
        amount,
        currency: invoice.currency,
        merchantId: process.env.ABA_PAYWAY_MERCHANT_ID,
        apiKey: process.env.ABA_PAYWAY_API_KEY,
        callbackUrl: resolveAbaPayWayCallbackUrl(),
        providerReference
      });

      const pendingPayment = await paymentRepository.create(
        req.ownerId,
        {
          invoiceId,
          amount,
          method: 'aba-payway',
          provider: 'aba-payway',
          providerReference
        }
      );
      let qrData;
      try {
        qrData = await abaPayWayClient.createQr({
          invoiceId,
          amount,
          currency: invoice.currency,
          providerReference
        });
      } catch (error) {
        await paymentRepository.updateStatus(
          pendingPayment.id,
          'failed'
        );
        throw error;
      }
      const payment = await paymentRepository.updateQrData(
        pendingPayment.id,
        qrData
      );

      res.status(201).json({
        success: true,
        data: {
          payment,
          qrImage: payment.qrImage,
          qrString: payment.qrString,
          deeplink: payment.deeplink,
          expiresAt: payment.qrExpiresAt,
          providerReference
        },
        error: null
      });
    } catch (error) {
      const response = paymentErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  return router;
}
