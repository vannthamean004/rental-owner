import { Router } from 'express';

export function createNotificationsRouter({
  notificationRepository,
  reminderService
}) {
  if (!notificationRepository) {
    throw new Error('Notification repository is required');
  }
  const router = Router();
  router.get('/', async (req, res, next) => {
    try {
      const notifications =
        await notificationRepository.listByOwner(req.ownerId);
      res.status(200).json({
        success: true,
        data: { notifications },
        error: null
      });
      router.post('/generate', async (req, res, next) => {
        try {
          if (!reminderService) {
            return res.status(503).json({
              success: false,
              data: null,
              error: {
                code: 'REMINDER_SERVICE_UNAVAILABLE',
                message: 'Reminder service is unavailable'
              }
            });
          }
          const notifications =
            await reminderService.generateReminders(req.ownerId);
          res.status(201).json({
            success: true,
            data: { notifications },
            error: null
          });
        } catch (error) {
          next(error);
        }
      });
    } catch (error) {
      next(error);
    }
  });
  return router;
}
