import { Router } from 'express';
import {
  addVitalSign,
  getMemberVitalSigns,
  updateVitalSign,
  deleteVitalSign,
} from '../controllers/vitalSign.controller';
import { authenticateToken } from '../middlewares/auth.middleware';

const router = Router();

router.use(authenticateToken);

router.post('/', addVitalSign);
router.get('/member/:familyMemberId', getMemberVitalSigns);
router.put('/:id', updateVitalSign);
router.delete('/:id', deleteVitalSign);

export default router;