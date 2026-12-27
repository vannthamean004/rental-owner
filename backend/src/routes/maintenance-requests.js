import { Router } from 'express';
import { MaintenanceRequestRepositoryError } from
  '../repositories/maintenance-request-repository.js';
import { MaintenanceStateError } from
  '../services/maintenance-state.js';

function maintenanceErrorResponse(res, error) {
  if (
    !(error instanceof MaintenanceRequestRepositoryError) &&
    !(error instanceof MaintenanceStateError)
  ) {
    return null;
  }
  if (
    error.code === 'VALIDATION_ERROR' ||
    error.code === 'LEASE_NOT_FOUND'
  ) {
    return res.status(400).json({
      success: false,
      data: null,
      error: { code: error.code, message: error.message }
    });
  }
  if (error.code === 'INVALID_MAINTENANCE_TRANSITION') {
    return res.status(409).json({
      success: false,
      data: null,
      error: { code: error.code, message: error.message }
    });
  }
  return null;
}

export function createMaintenanceRequestRouter({
  maintenanceRequestRepository,
  maintenanceNotificationRepository,
  telegramNotificationService,
  logger
}) {
  if (!maintenanceRequestRepository) {
    throw new Error('Maintenance request repository is required');
  }
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const requests =
        await maintenanceRequestRepository.listByOwner(req.ownerId);
      res.status(200).json({
        success: true,
        data: { requests },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const request = await maintenanceRequestRepository.createByOwner(
        req.ownerId,
        req.body?.tenantId,
        req.body || {}
      );
      if (maintenanceNotificationRepository) {
        await maintenanceNotificationRepository.queue({
          maintenanceRequestId: request.id,
          tenantId: request.tenantId,
          payload: `Maintenance request ${request.id} status: ${request.status}`
        });
      }
      res.status(201).json({
        success: true,
        data: { request },
        error: null
      });
    } catch (error) {
      const response = maintenanceErrorResponse(res, error);
      if (response) return response;
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const request =
        await maintenanceRequestRepository.findByOwner(
          req.ownerId,
          req.params.id
        );
      if (!request) {
        return res.status(404).json({
          success: false,
          data: null,
          error: { code: 'NOT_FOUND', message: 'Maintenance request not found' }
        });
      }
      res.status(200).json({
        success: true,
        data: { request },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const previousRequest =
        await maintenanceRequestRepository.findByOwner(
          req.ownerId,
          req.params.id
        );
      if (!previousRequest) {
        return res.status(404).json({
          success: false,
          data: null,
          error: { code: 'NOT_FOUND', message: 'Maintenance request not found' }
        });
      }
      const previousStatus = previousRequest.status;
      const request =
        await maintenanceRequestRepository.update(
          req.ownerId,
          req.params.id,
          req.body || {}
        );
      if (!request) {
        return res.status(404).json({
          success: false,
          data: null,
          error: { code: 'NOT_FOUND', message: 'Maintenance request not found' }
        });
      }
      if (maintenanceNotificationRepository) {
        await maintenanceNotificationRepository.queue({
          maintenanceRequestId: request.id,
          tenantId: request.tenantId,
          payload: `Maintenance request ${request.id} status: ${request.status}`
        });
      }
      if (
        telegramNotificationService &&
        request.status !== previousStatus
      ) {
        try {
          await telegramNotificationService.notifyMaintenanceStatusChanged(
            request
          );
        } catch (error) {
          logger?.error('telegram_maintenance_notification_failed', {
            maintenanceRequestId: request.id,
            code: error.code || 'TELEGRAM_NOTIFICATION_FAILED'
          });
        }
      }
      res.status(200).json({
        success: true,
        data: { request },
        error: null
      });
    } catch (error) {
      const response = maintenanceErrorResponse(res, error);
      if (response) return response;
      next(error);
    }
  });

  return router;
}
