import { Router } from 'express';
import {
  BillingPeriodRepositoryError
} from '../repositories/billing-period-repository.js';
import {
  BillingPeriodError
} from '../services/billing-period.js';

function billingPeriodErrorResponse(res, error) {
  if (
    !(error instanceof BillingPeriodRepositoryError) &&
    !(error instanceof BillingPeriodError)
  ) {
    return null;
  }

  if (
    error.code === 'VALIDATION_ERROR'
  ) {
    return res.status(400).json({
      success: false,
      data: null,
      error: {
        code: 'VALIDATION_ERROR',
        message: error.message
      }
    });
  }

  if (error.code === 'BILLING_PERIOD_OVERLAP') {
    return res.status(409).json({
      success: false,
      data: null,
      error: {
        code: 'BILLING_PERIOD_OVERLAP',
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

  return null;
}

export function createBillingPeriodRouter({ billingPeriodRepository }) {
  if (!billingPeriodRepository) {
    throw new Error('Billing period repository is required');
  }

  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const periods =
        await billingPeriodRepository.listByOwner(req.ownerId);
      res.status(200).json({
        success: true,
        data: { billingPeriods: periods },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const period =
        await billingPeriodRepository.create(
          req.ownerId,
          req.body || {}
        );
      res.status(201).json({
        success: true,
        data: { billingPeriod: period },
        error: null
      });
    } catch (error) {
      const response = billingPeriodErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const period =
        await billingPeriodRepository.findByOwner(
          req.ownerId,
          req.params.id
        );
      if (!period) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Billing period not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { billingPeriod: period },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const period =
        await billingPeriodRepository.update(
          req.ownerId,
          req.params.id,
          req.body || {}
        );
      if (!period) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Billing period not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { billingPeriod: period },
        error: null
      });
    } catch (error) {
      const response = billingPeriodErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  return router;
}
