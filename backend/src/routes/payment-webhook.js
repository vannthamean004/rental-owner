import { Router } from 'express';
import { createHash } from 'node:crypto';
import {
  AbaPayWayError,
  getVerifiedAbaPaymentStatus,
  verifyAbaPayWayCallbackSignature
} from '../services/aba-payway.js';
import { PaymentWebhookRepositoryError } from
  '../repositories/payment-webhook-repository.js';

function webhookErrorResponse(res, error) {
  if (
    error instanceof AbaPayWayError ||
    error instanceof PaymentWebhookRepositoryError
  ) {
    const status =
      error.code === 'PAYWAY_CONFIGURATION_ERROR'
        ? 503
        : error.code === 'VALIDATION_ERROR'
          ? 400
          : [
              'PAYWAY_NETWORK_ERROR',
              'PAYWAY_RESPONSE_ERROR',
              'PAYWAY_REQUEST_FAILED'
            ].includes(error.code)
            ? 502
          : 409;
    return res.status(status).json({
      success: false,
      data: null,
      error: { code: error.code, message: error.message }
    });
  }
  return null;
}

export function getAbaPayWayEventKey(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const value =
    payload.eventId ??
    payload.event_id ??
    payload.providerReference ??
    payload.provider_reference ??
    payload.referenceId ??
    payload.reference_id ??
    payload.transactionId ??
    payload.transaction_id ??
    payload.orderId ??
    payload.order_id;
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null;
}

export function createPaymentWebhookRouter({
  paymentWebhookRepository,
  paymentTransitionService,
  paymentRepository,
  abaPayWayClient,
  webhookSecret = process.env.ABA_PAYWAY_API_KEY
}) {
  if (!paymentWebhookRepository) {
    throw new Error('Payment webhook repository is required');
  }

  const router = Router();

  router.post('/', async (req, res, next) => {
    try {
      if (!abaPayWayClient) {
        throw new AbaPayWayError(
          'PAYWAY_CONFIGURATION_ERROR',
          'ABA PayWay transaction verification is not configured'
        );
      }
      if (typeof webhookSecret !== 'string' || !webhookSecret) {
        throw new AbaPayWayError(
          'PAYWAY_CONFIGURATION_ERROR',
          'ABA PayWay API key is not configured'
        );
      }
      const signature = req.get('x-payway-hmac-sha512');
      if (
        !verifyAbaPayWayCallbackSignature(
          req.body || {},
          signature,
          webhookSecret
        )
      ) {
        return res.status(401).json({
          success: false,
          data: null,
          error: {
            code: 'INVALID_PAYMENT_WEBHOOK_SIGNATURE',
            message: 'ABA PayWay callback signature is invalid'
          }
        });
      }

      const eventKey =
        typeof req.body?.tran_id === 'string'
          ? req.body.tran_id.trim()
          : getAbaPayWayEventKey(req.body);
      if (!eventKey) {
        return res.status(400).json({
          success: false,
          data: null,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Payment webhook event key is required'
          }
        });
      }

      const payloadHash = createHash('sha256')
        .update(JSON.stringify(req.body || {}))
        .digest('hex');
      const registered =
        await paymentWebhookRepository.register({
          provider: 'aba-payway',
          eventKey,
          payloadHash
        });

      const payment = paymentRepository
        ? await paymentRepository.findByProviderReference(
            'aba-payway',
            eventKey
          )
        : null;
      if (!payment) {
        await paymentWebhookRepository.markFailed(
          'aba-payway',
          eventKey
        );
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Payment for provider reference not found'
          }
        });
      }

      if (
        registered.duplicate &&
        ['paid', 'failed', 'cancelled'].includes(payment.status)
      ) {
        await paymentWebhookRepository.markProcessed(
          'aba-payway',
          eventKey
        );
        return res.status(200).json({
          success: true,
          data: {
            eventKey,
            duplicate: true,
            status: payment.status
          },
          error: null
        });
      }

      await paymentWebhookRepository.markProcessing(
        'aba-payway',
        eventKey
      );
      let verifiedStatus;
      try {
        const verifiedTransaction =
          await abaPayWayClient.checkTransaction(eventKey);
        verifiedStatus =
          getVerifiedAbaPaymentStatus(verifiedTransaction);
        if (verifiedStatus && paymentTransitionService) {
          await paymentTransitionService.applyVerifiedWebhook({
            status: verifiedStatus,
            providerReference: eventKey,
            amount: payment.amount
          });
        }
      } catch (error) {
        await paymentWebhookRepository.markFailed(
          'aba-payway',
          eventKey
        );
        throw error;
      }
      await paymentWebhookRepository.markProcessed(
        'aba-payway',
        eventKey
      );

      return res.status(200).json({
        success: true,
        data: {
          eventKey,
          duplicate: registered.duplicate,
          status: verifiedStatus || 'pending'
        },
        error: null
      });
    } catch (error) {
      const response = webhookErrorResponse(res, error);
      if (response) return response;
      next(error);
    }
  });

  return router;
}
