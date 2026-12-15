import { Router } from 'express';
import { PropertyRepositoryError } from '../repositories/property-repository.js';

function propertyErrorResponse(res, error) {
  if (error instanceof PropertyRepositoryError) {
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
  }

  return null;
}

export function createPropertyRouter({ propertyRepository }) {
  if (!propertyRepository) {
    throw new Error('Property repository is required');
  }

  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const properties = await propertyRepository.listByOwner(req.ownerId);
      res.status(200).json({
        success: true,
        data: {
          properties
        },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const property = await propertyRepository.create(
        req.ownerId,
        req.body || {}
      );
      res.status(201).json({
        success: true,
        data: {
          property
        },
        error: null
      });
    } catch (error) {
      const response = propertyErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const property = await propertyRepository.findByOwner(
        req.ownerId,
        req.params.id
      );
      if (!property) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Property not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: {
          property
        },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const property = await propertyRepository.update(
        req.ownerId,
        req.params.id,
        req.body || {}
      );
      if (!property) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Property not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: {
          property
        },
        error: null
      });
    } catch (error) {
      const response = propertyErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  return router;
}
