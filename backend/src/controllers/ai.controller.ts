import { Response } from 'express';
import { vnDatesInText } from '../utils/vnDate';
import { AuthRequest } from '../middlewares/auth.middleware';
import { generateHealthAdvice, scanMedicalDocumentImage, scanPrescriptionImage } from '../services/ai.service';
import { VisionError } from '../services/geminiVision';

const sendVisionError = (res: Response, error: unknown, fallbackMessage: string) => {
  if (error instanceof VisionError) {
    res.status(error.status).json({ success: false, code: error.code, message: error.message });
    return;
  }
  res.status(500).json({ success: false, message: fallbackMessage, error: (error as Error)?.message });
};
import { pool } from '../config/db';

export const askAssistant = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const question = req.body.question || req.body.message;
  const { familyMemberId, presetIntent } = req.body;

  if (!userId || !question) {
    res.status(400).json({ message: 'Vui lòng cung cấp nội dung câu hỏi.' });
    return;
  }

  try {
    // Chỉ dùng hồ sơ của thành viên mà người dùng được phép xem
    const { canViewMember } = await import('./insights.controller');
    const allowedMemberId = familyMemberId && (await canViewMember(String(familyMemberId), userId)) ? String(familyMemberId) : undefined;
    const result = await generateHealthAdvice({ userId, familyMemberId: allowedMemberId, question, presetIntent });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    res.status(500).json({
      message: 'Lỗi khi kết nối trợ lý y tế AI.',
      error: (error as Error).message,
    });
  }
};

export const ocrScanDocument = async (req: AuthRequest, res: Response): Promise<void> => {
  const { imageBase64, imageUrl, documentType } = req.body;

  try {
    const extractedData = await scanMedicalDocumentImage({ imageBase64, imageUrl, documentType });
    res.status(200).json({
      success: true,
      message: 'Số hóa và trích xuất thông tin ảnh thành công.',
      extractedData,
    });
  } catch (error) {
    sendVisionError(res, error, 'Lỗi khi trích xuất hình ảnh bằng AI Vision.');
  }
};

export const prescriptionScanHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  const { imageBase64, imageUrl } = req.body;

  try {
    const scanResult = await scanPrescriptionImage({ imageBase64, imageUrl });
    res.status(200).json({
      success: true,
      message: 'Nhận diện và phân tích đơn thuốc thành công.',
      data: scanResult,
    });
  } catch (error) {
    sendVisionError(res, error, 'Lỗi khi quét đơn thuốc bằng AI Vision.');
  }
};

/**
 * Lịch sử chat AI theo trang (mới nhất trước, trả về theo thứ tự thời gian tăng dần để hiển thị).
 *  - Lần đầu: GET /ai/history?limit=20
 *  - Kéo lên tải thêm: GET /ai/history?limit=20&before=<created_at của tin cũ nhất đang hiển thị>
 * Dùng mốc thời gian (before) thay vì offset để không bị lặp/sót tin khi người dùng vừa gửi tin mới.
 * Vẫn nhận ?offset= cho client cũ.
 */
export const getConversationHistory = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  try {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const beforeRaw = typeof req.query.before === 'string' ? req.query.before : '';
    const before = beforeRaw && !isNaN(new Date(beforeRaw).getTime()) ? new Date(beforeRaw).toISOString() : null;

    const result = await pool.query(
      `WITH page AS (
         SELECT id, role, content, intent, created_at
         FROM ai_conversations
         WHERE user_id = $1 AND ($4::timestamptz IS NULL OR created_at < $4::timestamptz)
         ORDER BY created_at DESC
         LIMIT $2 OFFSET $3
       )
       SELECT id, role, content, intent, created_at
       FROM page
       ORDER BY created_at ASC, (role = 'user') DESC`,
      [userId, limit + 1, before ? 0 : offset, before]
    );

    const hasMore = result.rows.length > limit;
    const history = (hasMore ? result.rows.slice(-limit) : result.rows).map((m: any) =>
      m.role === 'assistant' ? { ...m, content: vnDatesInText(m.content) } : m
    );
    res.status(200).json({
      history,
      hasMore,
      limit,
      offset,
      nextBefore: history.length ? history[0].created_at : null,
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi lấy lịch sử tư vấn AI.', error: (error as Error).message });
  }
};

export const symptomTriageHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  const { bodyPart, symptoms, duration, severity, patientAge, patientGender, underlyingConditions } = req.body;

  if (!symptoms || !Array.isArray(symptoms) || symptoms.length === 0) {
    res.status(400).json({ message: 'Vui lòng chọn hoặc nhập ít nhất một triệu chứng.' });
    return;
  }

  try {
    const triage = await import('../services/ai.service').then((m) =>
      m.conductSymptomTriage({
        bodyPart,
        symptoms,
        duration,
        severity,
        patientAge,
        patientGender,
        underlyingConditions,
      })
    );
    res.status(200).json({ success: true, data: triage });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi sàng lọc triệu chứng.', error: (error as Error).message });
  }
};

export const drugInteractionHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  const { medications } = req.body;

  if (!medications || !Array.isArray(medications)) {
    res.status(400).json({ message: 'Vui lòng cung cấp danh sách tên thuốc (mảng chuỗi).' });
    return;
  }

  try {
    const result = await import('../services/ai.service').then((m) => m.checkDrugInteractions(medications));
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi kiểm tra tương tác thuốc.', error: (error as Error).message });
  }
};

// ==============================================================================
// 4. AUTONOMOUS AI ENDPOINTS (VOICE LOGGER, PROACTIVE BRIEFING & CLINICAL SUMMARY)
// ==============================================================================
export const transcribeAudioHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  const { audioBase64, mimeType } = req.body;
  if (!audioBase64 || typeof audioBase64 !== 'string') {
    res.status(400).json({ message: 'Vui lòng gửi kèm đoạn ghi âm.' });
    return;
  }
  try {
    const { transcribeAudioBase64 } = await import('../services/aiAutomation.service');
    const text = await transcribeAudioBase64(audioBase64, mimeType || 'audio/mp4');
    res.status(200).json({ success: true, text });
  } catch (error) {
    const msg = (error as Error).message || '';
    const busy = /429|RESOURCE_EXHAUSTED|quota|503|UNAVAILABLE/i.test(msg);
    res.status(busy ? 503 : 500).json({
      message: busy
        ? 'Trợ lý AI đang quá tải, vui lòng thử lại sau ít phút.'
        : 'Không chuyển được giọng nói thành văn bản. Vui lòng thử lại.',
      error: msg,
    });
  }
};

export const voiceHealthParseHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  const { text, audioBase64, mimeType, memberId } = req.body;

  if (audioBase64 && typeof audioBase64 === 'string') {
    try {
      const { parseHealthLogFromAudioBase64 } = await import('../services/aiAutomation.service');
      const result = await parseHealthLogFromAudioBase64(audioBase64, mimeType || 'audio/mp4', memberId);
      res.status(200).json({ success: true, data: result });
      return;
    } catch (error) {
      res.status(500).json({ message: 'Lỗi khi nhận diện giọng nói bằng AI.', error: (error as Error).message });
      return;
    }
  }

  if (!text || typeof text !== 'string') {
    res.status(400).json({ message: 'Vui lòng cung cấp chuỗi văn bản hoặc giọng nói cần phân tích.' });
    return;
  }

  try {
    const { parseHealthLogFromVoiceText } = await import('../services/aiAutomation.service');
    const result = await parseHealthLogFromVoiceText(text, memberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi phân tích ngữ nghĩa y tế bằng AI.', error: (error as Error).message });
  }
};

export const meterImageParseHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  const { imageBase64, memberId } = req.body;

  if (!imageBase64 || typeof imageBase64 !== 'string') {
    res.status(400).json({ message: 'Vui lòng cung cấp dữ liệu hình ảnh máy đo.' });
    return;
  }

  try {
    const { parseHealthLogFromMeterImage } = await import('../services/aiAutomation.service');
    const result = await parseHealthLogFromMeterImage(imageBase64, memberId);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    sendVisionError(res, error, 'Lỗi khi phân tích hình ảnh máy đo bằng AI.');
  }
};

export const doctorVisitSummaryHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  const { memberId } = req.params;

  if (!memberId) {
    res.status(400).json({ message: 'Thiếu mã thành viên (memberId).' });
    return;
  }

  try {
    const { generateDoctorVisitClinicalSummary } = await import('../services/aiAutomation.service');
    const summary = await generateDoctorVisitClinicalSummary(memberId as string);
    res.status(200).json({ success: true, data: summary });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi tạo tóm tắt bệnh án cho bác sĩ.', error: (error as Error).message });
  }
};
/** Đối chiếu kết quả khám định kỳ và xét nghiệm qua các lần, AI nhận xét cải thiện hay nguy cơ. */
export const periodicReviewHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  const memberId = String(req.params.memberId || '');
  const userId = req.user?.userId;
  if (!memberId) {
    res.status(400).json({ message: 'Thiếu mã thành viên (memberId).' });
    return;
  }
  try {
    const access = await pool.query(
      `SELECT 1 FROM family_members target
       JOIN family_members me ON me.family_id = target.family_id
       WHERE target.id = $1 AND me.user_id = $2 LIMIT 1`,
      [memberId, userId]
    );
    if (access.rows.length === 0) {
      res.status(403).json({ message: 'Bạn không có quyền xem hồ sơ của thành viên này.' });
      return;
    }
    const { reviewPeriodicExams } = await import('../services/healthInsights.service');
    const result = await reviewPeriodicExams(memberId);
    if (result.visits === 0) {
      res.status(200).json({ success: true, data: { ...result, summary: null }, message: 'Chưa có lần khám định kỳ hoặc xét nghiệm nào để đối chiếu.' });
      return;
    }
    if (!result.summary) {
      res.status(503).json({ message: 'AI đang bận, vui lòng thử lại sau ít phút.' });
      return;
    }
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi đối chiếu kết quả khám định kỳ.', error: (error as Error).message });
  }
};
