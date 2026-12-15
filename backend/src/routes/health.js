import { Router } from 'express';

export function createHealthRouter({ databaseHealthCheck } = {}) {
  const router = Router();

  router.get('/', (req, res) => {
    res.status(200).json({
      success: true,
      data: {
        status: 'ok'
      }
    });
  });

  router.get('/database', async (req, res, next) => {
    if (!databaseHealthCheck) {
      const error = new Error('Database health check is not configured');
      error.code = 'DATABASE_UNAVAILABLE';
      return next(error);
    }

    try {
      const database = await databaseHealthCheck();
      res.status(200).json({
        success: true,
        data: {
          status: 'ok',
          ...database
        }
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
