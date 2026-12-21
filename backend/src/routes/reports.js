import { Router } from 'express';

export function createReportsRouter({ dashboardRepository }) {
  if (!dashboardRepository) {
    throw new Error('Dashboard repository is required');
  }
  const router = Router();
  router.get('/income/monthly', async (req, res, next) => {
    try {
      const months = await dashboardRepository.getMonthlyIncome(
        req.ownerId,
        req.query.months ?? 6
      );
      res.status(200).json({
        success: true,
        data: { months },
        error: null
      });
    } catch (error) {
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
      next(error);
    }
  });
  router.get('/income', async (req, res, next) => {
    try {
      const report =
        await dashboardRepository.getIncome(
          req.ownerId,
          req.query.startDate,
          req.query.endDate
        );
      res.status(200).json({
        success: true,
        data: { report },
        error: null
      });
    } catch (error) {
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
      next(error);
    }
  });
  return router;
}
