import { Router } from 'express';
import {
  createMedicalRecord,
  getMemberMedicalRecords,
  getMedicalRecordDetail,
  updateMedicalRecord,
  deleteMedicalRecord,
} from '../controllers/medicalRecord.controller';
import { authenticateToken } from '../middlewares/auth.middleware';

const router = Router();

router.use(authenticateToken);

router.post('/', createMedicalRecord);
router.get('/member/:familyMemberId', getMemberMedicalRecords);
router.get('/:id', getMedicalRecordDetail);
router.put('/:id', updateMedicalRecord);
router.delete('/:id', deleteMedicalRecord);

export default router;