import { Router } from 'express';
import { authenticateToken } from '../middlewares/auth.middleware';
import {
  getMemberRoadmaps,
  createTreatmentRoadmap,
  updateTreatmentRoadmap,
  deleteTreatmentRoadmap,
  logTreatmentDose,
  getTreatmentDoseLogs,
} from '../controllers/treatment.controller';

const router = Router();

router.use(authenticateToken);

router.get('/roadmaps/:memberId', getMemberRoadmaps);
router.post('/roadmaps', createTreatmentRoadmap);
router.put('/roadmaps/:id', updateTreatmentRoadmap);
router.delete('/roadmaps/:id', deleteTreatmentRoadmap);
router.post('/log-dose', logTreatmentDose);
router.get('/dose-logs/:roadmapId', getTreatmentDoseLogs);

export default router;
