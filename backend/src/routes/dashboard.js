import { Router } from 'express';

export function createDashboardRouter({ dashboardRepository }) {
  if (!dashboardRepository) {
    throw new Error('Dashboard repository is required');
  }
  const router = Router();
  router.get('/', async (req, res, next) => {
    try {
      const dashboard =
        await dashboardRepository.getOwnerDashboard(req.ownerId);
      res.status(200).json({
        success: true,
        data: dashboard,
        error: null
      });
    } catch (error) {
      next(error);
    }
  });
  return router;
}
