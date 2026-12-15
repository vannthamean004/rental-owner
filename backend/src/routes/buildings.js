import { Router } from 'express';
import { BuildingRepositoryError } from '../repositories/building-repository.js';

function buildingErrorResponse(res, error) {
  if (!(error instanceof BuildingRepositoryError)) {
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

export function createBuildingRouter({ buildingRepository }) {
  if (!buildingRepository) {
    throw new Error('Building repository is required');
  }

  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const buildings = await buildingRepository.listByOwner(req.ownerId);
      res.status(200).json({
        success: true,
        data: { buildings },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const building = await buildingRepository.create(
        req.ownerId,
        req.body || {}
      );
      res.status(201).json({
        success: true,
        data: { building },
        error: null
      });
    } catch (error) {
      const response = buildingErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const building = await buildingRepository.findByOwner(
        req.ownerId,
        req.params.id
      );
      if (!building) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Building not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { building },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const building = await buildingRepository.update(
        req.ownerId,
        req.params.id,
        req.body || {}
      );
      if (!building) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Building not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { building },
        error: null
      });
    } catch (error) {
      const response = buildingErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  return router;
}
