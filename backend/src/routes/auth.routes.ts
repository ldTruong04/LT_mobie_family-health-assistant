import { Router } from 'express';
import {
  register,
  verifyRegisterOtp,
  forgotPassword,
  verifyOtp,
  resetPassword,
  login,
  getProfile,
  updateProfile,
  updateAvatar,
  changePassword,
  requestDeleteAccount,
  confirmDeleteAccount,
  sendRestoreOtp,
  restoreAccount,
} from '../controllers/auth.controller';
import { authenticateToken } from '../middlewares/auth.middleware';

const router = Router();

router.post('/register', register);
router.post('/verify-register-otp', verifyRegisterOtp);
router.post('/forgot-password', forgotPassword);
router.post('/verify-otp', verifyOtp);
router.post('/reset-password', resetPassword);
router.post('/login', login);
router.post('/send-restore-otp', sendRestoreOtp);
router.post('/restore-account', restoreAccount);
router.get('/me', authenticateToken, getProfile);
router.put('/profile', authenticateToken, updateProfile);
router.put('/avatar', authenticateToken, updateAvatar);
router.put('/change-password', authenticateToken, changePassword);
router.post('/request-delete-account', authenticateToken, requestDeleteAccount);
router.post('/confirm-delete-account', authenticateToken, confirmDeleteAccount);

export default router;