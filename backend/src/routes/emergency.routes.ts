import { Router } from 'express';
import { triggerSOS, getEmergencyMedicalId, getActiveSOSAlerts } from '../controllers/emergency.controller';
import { authenticateToken } from '../middlewares/auth.middleware';

const router = Router();

router.use(authenticateToken);

router.post('/sos', triggerSOS);
router.get('/alerts/:familyId', getActiveSOSAlerts);
router.get('/medical-id/:memberId', getEmergencyMedicalId);

export default router;
