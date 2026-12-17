import { Router } from 'express';
import { LeaseRepositoryError } from '../repositories/lease-repository.js';
import {
  LeaseValidationError,
  validateLeaseCreation
} from '../services/lease-validation.js';

function leaseErrorResponse(res, error) {
  if (
    !(error instanceof LeaseRepositoryError) &&
    !(error instanceof LeaseValidationError)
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

  if (
    error.code === 'LEASE_OVERLAP'
  ) {
    return res.status(409).json({
      success: false,
      data: null,
      error: {
        code: 'LEASE_OVERLAP',
        message: error.message
      }
    });
  }

  if (
    error.code === 'UNIT_NOT_AVAILABLE'
  ) {
    return res.status(409).json({
      success: false,
      data: null,
      error: {
        code: 'UNIT_NOT_AVAILABLE',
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

export function createLeaseRouter({
  leaseRepository,
  pool
}) {
  if (!leaseRepository) {
    throw new Error('Lease repository is required');
  }

  const router = Router();

  async function validateForLease(req, excludedLeaseId = null) {
    if (!pool) {
      return true;
    }
    await validateLeaseCreation({
      pool,
      ownerId: req.ownerId,
      tenantId: req.body?.tenantId,
      unitId: req.body?.unitId,
      startDate: req.body?.startDate,
      endDate: req.body?.endDate,
      excludedLeaseId
    });
  }

  router.get('/', async (req, res, next) => {
    try {
      const leases = await leaseRepository.listByOwner(req.ownerId);
      res.status(200).json({
        success: true,
        data: { leases },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      await validateForLease(req);
      const lease = await leaseRepository.create(
        req.ownerId,
        req.body || {}
      );
      res.status(201).json({
        success: true,
        data: { lease },
        error: null
      });
    } catch (error) {
      const response = leaseErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const lease = await leaseRepository.findByOwner(
        req.ownerId,
        req.params.id
      );
      if (!lease) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Lease not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { lease },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const existing = await leaseRepository.findByOwner(
        req.ownerId,
        req.params.id
      );
      if (!existing) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Lease not found'
          }
        });
      }

      const body = req.body || {};
      if (pool) {
        await validateLeaseCreation({
          pool,
          ownerId: req.ownerId,
          tenantId: body.tenantId ?? existing.tenantId,
          unitId: body.unitId ?? existing.unitId,
          startDate: body.startDate ?? existing.startDate,
          endDate: body.endDate === undefined
            ? existing.endDate
            : body.endDate,
          excludedLeaseId: existing.id
        });
      }

      const lease = await leaseRepository.update(
        req.ownerId,
        req.params.id,
        body
      );
      res.status(200).json({
        success: true,
        data: { lease },
        error: null
      });
    } catch (error) {
      const response = leaseErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  router.post('/:id/terminate', async (req, res, next) => {
    try {
      const lease = await leaseRepository.terminate(
        req.ownerId,
        req.params.id
      );
      if (!lease) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Lease not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { lease },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
