import { Router } from 'express';
import {
  AbaPayWayError,
  createAbaPayWayPayloadHash,
  verifyAbaPayWaySignature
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
  webhookSecret = process.env.ABA_PAYWAY_API_KEY
}) {
  if (!paymentWebhookRepository) {
    throw new Error('Payment webhook repository is required');
  }

  const router = Router();

  router.post('/', async (req, res, next) => {
    try {
      if (
        typeof webhookSecret !== 'string' ||
        webhookSecret.length === 0
      ) {
        throw new AbaPayWayError(
          'PAYWAY_CONFIGURATION_ERROR',
          'ABA PayWay API key is not configured'
        );
      }

      const signature =
        req.get('x-aba-signature') ||
        req.get('x-payway-signature') ||
        req.get('x-signature');
      const payloadText = JSON.stringify(req.body || {});
      if (
        !verifyAbaPayWaySignature(
          payloadText,
          signature,
          webhookSecret
        )
      ) {
        return res.status(401).json({
          success: false,
          data: null,
          error: {
            code: 'INVALID_PAYMENT_WEBHOOK_SIGNATURE',
            message: 'Payment webhook signature is invalid'
          }
        });
      }

      const eventKey = getAbaPayWayEventKey(req.body);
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

      const payloadHash =
        createAbaPayWayPayloadHash(payloadText);
      const registered =
        await paymentWebhookRepository.register({
          provider: 'aba-payway',
          eventKey,
          payloadHash
        });

      if (registered.duplicate) {
        if (registered.event?.payloadHash !== payloadHash) {
          await paymentWebhookRepository.markFailed(
            'aba-payway',
            eventKey
          );
          return res.status(409).json({
            success: false,
            data: null,
            error: {
              code: 'PAYMENT_WEBHOOK_PAYLOAD_MISMATCH',
              message: 'Webhook payload does not match the original event'
            }
          });
        }
        return res.status(200).json({
          success: true,
          data: {
            eventKey,
            duplicate: true,
            status: registered.event?.status || 'processed'
          },
          error: null
        });
      }

      await paymentWebhookRepository.markProcessing(
        'aba-payway',
        eventKey
      );
      await paymentWebhookRepository.markProcessed(
        'aba-payway',
        eventKey
      );

      if (paymentTransitionService) {
        try {
          await paymentTransitionService.applyVerifiedWebhook(req.body);
        } catch (error) {
          await paymentWebhookRepository.markFailed(
            'aba-payway',
            eventKey
          );
          throw error;
        }
      }

      return res.status(200).json({
        success: true,
        data: {
          eventKey,
          duplicate: false,
          status: 'processed'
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
