import { Router } from 'express';

// Public health-check router probed by Render deployment checks
const router = Router();

// GET /api/health — returns 200 OK with service identifier and UTC timestamp
router.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'gsl-enterprise-portfolio-api',
    timestamp: new Date().toISOString(),
  });
});

export default router;
