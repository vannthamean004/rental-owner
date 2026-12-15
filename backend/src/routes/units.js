import { Router } from 'express';
import { UnitRepositoryError } from '../repositories/unit-repository.js';

function unitErrorResponse(res, error) {
  if (!(error instanceof UnitRepositoryError)) {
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

  if (error.code === 'UNIT_NUMBER_EXISTS') {
    return res.status(409).json({
      success: false,
      data: null,
      error: {
        code: 'UNIT_NUMBER_EXISTS',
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

export function createUnitRouter({ unitRepository }) {
  if (!unitRepository) {
    throw new Error('Unit repository is required');
  }

  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const units = await unitRepository.listByOwner(req.ownerId);
      res.status(200).json({
        success: true,
        data: { units },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const unit = await unitRepository.create(
        req.ownerId,
        req.body || {}
      );
      res.status(201).json({
        success: true,
        data: { unit },
        error: null
      });
    } catch (error) {
      const response = unitErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const unit = await unitRepository.findByOwner(
        req.ownerId,
        req.params.id
      );
      if (!unit) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Unit not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { unit },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const unit = await unitRepository.update(
        req.ownerId,
        req.params.id,
        req.body || {}
      );
      if (!unit) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Unit not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { unit },
        error: null
      });
    } catch (error) {
      const response = unitErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  return router;
}
