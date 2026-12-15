import { Router } from 'express';
import { MeterReadingRepositoryError } from '../repositories/meter-reading-repository.js';
import {
  UtilityCalculationError
} from '../services/utility-calculation.js';

function meterReadingErrorResponse(res, error) {
  if (
    !(error instanceof MeterReadingRepositoryError) &&
    !(error instanceof UtilityCalculationError)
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

  if (error.code === 'INVALID_METER_READING') {
    return res.status(400).json({
      success: false,
      data: null,
      error: {
        code: 'INVALID_METER_READING',
        message: error.message
      }
    });
  }

  if (error.code === 'METER_READING_EXISTS') {
    return res.status(409).json({
      success: false,
      data: null,
      error: {
        code: 'METER_READING_EXISTS',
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

export function createMeterReadingRouter({ meterReadingRepository }) {
  if (!meterReadingRepository) {
    throw new Error('Meter reading repository is required');
  }

  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const readings =
        await meterReadingRepository.listByOwner(req.ownerId);
      res.status(200).json({
        success: true,
        data: { meterReadings: readings },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const reading =
        await meterReadingRepository.create(
          req.ownerId,
          req.body || {}
        );
      res.status(201).json({
        success: true,
        data: { meterReading: reading },
        error: null
      });
    } catch (error) {
      const response = meterReadingErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const reading =
        await meterReadingRepository.findByOwner(
          req.ownerId,
          req.params.id
        );
      if (!reading) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Meter reading not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { meterReading: reading },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const reading =
        await meterReadingRepository.update(
          req.ownerId,
          req.params.id,
          req.body || {}
        );
      if (!reading) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Meter reading not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: { meterReading: reading },
        error: null
      });
    } catch (error) {
      const response = meterReadingErrorResponse(res, error);
      if (response) {
        return response;
      }
      next(error);
    }
  });

  return router;
}
