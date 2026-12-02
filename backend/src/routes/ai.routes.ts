import { Router } from 'express';
import {
  askAssistant,
  ocrScanDocument,
  prescriptionScanHandler,
  getConversationHistory,
  symptomTriageHandler,
  drugInteractionHandler,
  voiceHealthParseHandler,
  transcribeAudioHandler,
  meterImageParseHandler,
  doctorVisitSummaryHandler,
  periodicReviewHandler,
} from '../controllers/ai.controller';
import { authenticateToken } from '../middlewares/auth.middleware';

const router = Router();

router.use(authenticateToken);

// Hỏi đáp và lịch sử hội thoại
router.post('/chat', askAssistant);
router.post('/transcribe', transcribeAudioHandler);
router.get('/history', getConversationHistory);

// Quét giấy tờ y tế
router.post('/ocr-scan', ocrScanDocument);
router.post('/scan-prescription', prescriptionScanHandler);

// Sàng lọc triệu chứng, tương tác thuốc
router.post('/symptom-triage', symptomTriageHandler);
router.post('/drug-interaction', drugInteractionHandler);

// Nhập sinh hiệu bằng giọng nói, ảnh máy đo; tóm tắt khám cho bác sĩ
router.post('/voice-health-parse', voiceHealthParseHandler);
router.post('/meter-image-parse', meterImageParseHandler);
router.get('/doctor-visit-summary/:memberId', doctorVisitSummaryHandler);
router.post('/periodic-review/:memberId', periodicReviewHandler);

export default router;
