import { Router } from 'express';
import { TenantRepositoryError } from '../repositories/tenant-repository.js';

function tenantErrorResponse(res, error) {
  if (!(error instanceof TenantRepositoryError)) {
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

export function createTenantRouter({ tenantRepository }) {
  if (!tenantRepository) {
    throw new Error('Tenant repository is required');
  }

  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const tenants = await tenantRepository.listByOwner(req.ownerId);
      res.status(200).json({
        success: true,
        data: { tenants },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const tenant = await tenantRepository.create(
        req.ownerId,
        req.body || {}
      );
      res.status(201).json({
        success: true,
        data: { tenant },
        error: null
      });
    } catch (error) {
      const response = tenantErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const tenant = await tenantRepository.findByOwner(
        req.ownerId,
        req.params.id
      );
      if (!tenant) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Tenant not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { tenant },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const tenant = await tenantRepository.update(
        req.ownerId,
        req.params.id,
        req.body || {}
      );
      if (!tenant) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Tenant not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { tenant },
        error: null
      });
    } catch (error) {
      const response = tenantErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  return router;
}
