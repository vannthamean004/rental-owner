import { Router } from 'express';
import {
  InvoiceRepositoryError
} from '../repositories/invoice-repository.js';
import {
  InvoiceCalculationError
} from '../services/invoice-calculation.js';

function invoiceErrorResponse(res, error) {
  if (
    !(error instanceof InvoiceRepositoryError) &&
    !(error instanceof InvoiceCalculationError)
  ) {
    return null;
  }

  if (error.code === 'VALIDATION_ERROR') {
    return res.status(400).json({
      success: false,
      data: null,
      error: {
        code: 'VALIDATION_ERROR',
        message: error.message
      }
    });
  }

  if (error.code === 'INVOICE_EXISTS') {
    return res.status(409).json({
      success: false,
      data: null,
      error: {
        code: 'INVOICE_EXISTS',
        message: error.message
      }
    });
  }

  if (
    error.code === 'INVOICE_ALREADY_PAID' ||
    error.code === 'CURRENCY_IMMUTABLE'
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

  if (error.code === 'FORBIDDEN') {
    return res.status(403).json({
      success: false,
      data: null,
      error: {
        code: 'FORBIDDEN',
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

  return null;
}

export function createInvoiceRouter({
  invoiceRepository,
  telegramNotificationService,
  logger
}) {
  if (!invoiceRepository) {
    throw new Error('Invoice repository is required');
  }

  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const invoices =
        await invoiceRepository.listByOwner(req.ownerId);
      res.status(200).json({
        success: true,
        data: { invoices },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const invoice =
        await invoiceRepository.create(
          req.ownerId,
          req.body || {}
        );
      if (telegramNotificationService) {
        try {
          await telegramNotificationService.notifyInvoiceCreated(
            req.ownerId,
            invoice
          );
        } catch (error) {
          logger?.error('telegram_invoice_notification_failed', {
            invoiceId: invoice.id,
            code: error.code || 'TELEGRAM_NOTIFICATION_FAILED'
          });
        }
      }
      res.status(201).json({
        success: true,
        data: { invoice },
        error: null
      });
    } catch (error) {
      const response = invoiceErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  router.patch('/:id/currency', async (req, res, next) => {
    try {
      if (typeof invoiceRepository.updateCurrency !== 'function') {
        return res.status(503).json({
          success: false,
          data: null,
          error: {
            code: 'INVOICE_CURRENCY_UPDATE_UNAVAILABLE',
            message: 'Invoice currency updates are unavailable'
          }
        });
      }
      const invoice = await invoiceRepository.updateCurrency(
        req.ownerId,
        req.params.id,
        req.body?.currency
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
      return res.status(200).json({
        success: true,
        data: { invoice },
        error: null
      });
    } catch (error) {
      const response = invoiceErrorResponse(res, error);
      if (response) return response;
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const invoice =
        await invoiceRepository.findByOwner(
          req.ownerId,
          req.params.id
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

      res.status(200).json({
        success: true,
        data: { invoice },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
