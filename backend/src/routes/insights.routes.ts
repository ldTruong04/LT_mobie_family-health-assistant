import { Router } from 'express';
import { authenticateToken } from '../middlewares/auth.middleware';
import { getMedicationAdherence, getVitalsTrend } from '../controllers/insights.controller';

const router = Router();

router.use(authenticateToken);

// GET /api/insights/vitals-trend/:memberId?days=30&ai=true
router.get('/vitals-trend/:memberId', getVitalsTrend);
// GET /api/insights/adherence/:memberId?days=30&ai=true
router.get('/adherence/:memberId', getMedicationAdherence);

export default router;
