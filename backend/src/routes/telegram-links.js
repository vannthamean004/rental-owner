import { Router } from 'express';
import { TelegramLinkRepositoryError } from '../repositories/telegram-link-repository.js';

function telegramLinkErrorResponse(res, error) {
  if (!(error instanceof TelegramLinkRepositoryError)) {
    return null;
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

  return res.status(409).json({
    success: false,
    data: null,
    error: {
      code: error.code,
      message: error.message
    }
  });
}

export function createTelegramLinksRouter({ telegramLinkRepository }) {
  if (!telegramLinkRepository) {
    throw new Error('Telegram link repository is required');
  }

  const router = Router();

  router.post('/tenants/:tenantId/code', async (req, res, next) => {
    try {
      const tenantId = Number(req.params.tenantId);
      if (!Number.isInteger(tenantId) || tenantId <= 0) {
        return res.status(400).json({
          success: false,
          data: null,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'A valid tenant ID is required'
          }
        });
      }

      const created = await telegramLinkRepository.create(
        req.ownerId,
        tenantId
      );

      res.status(201).json({
        success: true,
        data: {
          tenantId: created.tenantId,
          code: created.code,
          expiresAt: created.expiresAt
        },
        error: null
      });
    } catch (error) {
      const response = telegramLinkErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  router.get('/tenants/:tenantId/code', async (req, res, next) => {
    try {
      const tenantId = Number(req.params.tenantId);
      if (!Number.isInteger(tenantId) || tenantId <= 0) {
        return res.status(400).json({
          success: false,
          data: null,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'A valid tenant ID is required'
          }
        });
      }

      const link = await telegramLinkRepository.findByTenant(
        req.ownerId,
        tenantId
      );
      if (!link) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'No pending Telegram link code found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: {
          tenantId: link.tenantId,
          expiresAt: link.expiresAt,
          status: link.status
        },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
