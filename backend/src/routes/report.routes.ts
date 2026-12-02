import { Router } from 'express';
import { getFamilySummaryReport } from '../controllers/report.controller';
import { authenticateToken } from '../middlewares/auth.middleware';

const router = Router();

router.use(authenticateToken);

router.get('/family-summary/:familyId', getFamilySummaryReport);

export default router;
