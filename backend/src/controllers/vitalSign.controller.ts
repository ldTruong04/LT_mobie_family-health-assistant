import { Response } from 'express';
import { pool } from '../config/db';
import { AuthRequest } from '../middlewares/auth.middleware';
import { calculateBMI, assessVitalWarningLevel } from '../utils/healthCalculator';
import { checkMemberOperationPermission } from './family.controller';

// 1. Ghi nhận chỉ số sinh hiệu mới
export const addVitalSign = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const {
    familyMemberId,
    systolicBp,
    diastolicBp,
    bloodGlucose,
    glucoseState,
    heartRate,
    height,
    weight,
    notes,
    measuredAt,
  } = req.body;

  if (!familyMemberId) {
    res.status(400).json({ message: 'Vui lòng cung cấp mã thành viên được đo.' });
    return;
  }

  if (userId) {
    const perm = await checkMemberOperationPermission(userId, familyMemberId);
    if (!perm.allowed) {
      res.status(403).json({ message: perm.reason || 'Bạn không có quyền thêm sinh hiệu cho thành viên này.' });
      return;
    }
  }

  // Cho phép dung sai 5 phút tránh lệch mili-giây giữa server và client
  if (measuredAt && new Date(measuredAt).getTime() > Date.now() + 5 * 60 * 1000) {
    res.status(400).json({ message: 'Không thể ghi nhận chỉ số sinh hiệu vào thời gian trong tương lai.' });
    return;
  }

  try {
    const {
      temperature,
      spO2,
      spo2,
      customVitalName,
      custom_vital_name,
      customVitalValue,
      custom_vital_value,
    } = req.body;
    const cleanSpo2 = spO2 !== undefined ? spO2 : (spo2 !== undefined ? spo2 : null);
    const cleanCustomName = customVitalName || custom_vital_name || null;
    const cleanCustomVal = customVitalValue || custom_vital_value || null;
    const cleanNotes = notes || null;

    // Tự động tính BMI và mức độ cảnh báo
    const bmi = calculateBMI(height, weight);
    const warningLevel = assessVitalWarningLevel({
      systolicBp,
      diastolicBp,
      bloodGlucose,
      glucoseState,
      heartRate,
      temperature,
      spO2: cleanSpo2 ?? undefined,
      height,
      weight,
    });

    const result = await pool.query(
      `INSERT INTO vital_signs (
        family_member_id, recorded_by, systolic_bp, diastolic_bp, blood_glucose,
        glucose_state, heart_rate, temperature, height, weight, bmi, spo2, warning_level, notes, measured_at,
        custom_vital_name, custom_vital_value
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, COALESCE($15, CURRENT_TIMESTAMP), $16, $17)
      RETURNING *`,
      [
        familyMemberId,
        userId,
        systolicBp || null,
        diastolicBp || null,
        bloodGlucose || null,
        glucoseState || null,
        heartRate || null,
        temperature || null,
        height || null,
        weight || null,
        bmi || null,
        cleanSpo2,
        warningLevel,
        cleanNotes,
        measuredAt || null,
        cleanCustomName,
        cleanCustomVal,
      ]
    );

    res.status(201).json({
      message: 'Ghi nhận chỉ số sinh hiệu thành công.',
      vitalSign: result.rows[0],
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi lưu chỉ số sinh hiệu.', error: (error as Error).message });
  }
};

// 2. Lấy lịch sử chỉ số sinh hiệu theo thành viên gia đình (sắp xếp theo thời gian mới nhất)
export const getMemberVitalSigns = async (req: AuthRequest, res: Response): Promise<void> => {
  const { familyMemberId } = req.params;

  try {
    const result = await pool.query(
      `SELECT vs.*, u.full_name AS recorder_name
       FROM vital_signs vs
       LEFT JOIN users u ON vs.recorded_by = u.id
       WHERE vs.family_member_id = $1
       ORDER BY vs.measured_at DESC
       LIMIT 100`,
      [familyMemberId]
    );

    res.status(200).json({ vitalSigns: result.rows });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi truy vấn lịch sử sinh hiệu.', error: (error as Error).message });
  }
};

// 3. Cập nhật chỉ số sinh hiệu
export const updateVitalSign = async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const {
    vitalType,
    systolicBp,
    diastolicBp,
    bloodGlucose,
    glucoseState,
    heartRate,
    temperature,
    height,
    weight,
    customVitalName,
    custom_vital_name,
    customVitalValue,
    custom_vital_value,
    notes,
    measuredAt,
  } = req.body;

  try {
    const existing = await pool.query('SELECT family_member_id FROM vital_signs WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy dữ liệu sinh hiệu.' });
      return;
    }
    const userId = req.user?.userId;
    if (userId) {
      const perm = await checkMemberOperationPermission(userId, existing.rows[0].family_member_id);
      if (!perm.allowed) {
        res.status(403).json({ message: perm.reason || 'Bạn không có quyền chỉnh sửa sinh hiệu của thành viên này.' });
        return;
      }
    }

    // Cho phép dung sai 5 phút tránh lệch mili-giây
    if (measuredAt && new Date(measuredAt).getTime() > Date.now() + 5 * 60 * 1000) {
      res.status(400).json({ message: 'Không thể cập nhật chỉ số sinh hiệu vào thời gian trong tương lai.' });
      return;
    }

    const { spO2, spo2 } = req.body;
    const cleanSpo2 = spO2 !== undefined ? spO2 : (spo2 !== undefined ? spo2 : null);
    const cleanCustomName = customVitalName || custom_vital_name || null;
    const cleanCustomVal = customVitalValue || custom_vital_value || null;

    let targetSystolic = systolicBp || null;
    let targetDiastolic = diastolicBp || null;
    let targetGlucose = bloodGlucose || null;
    let targetGlucoseState = glucoseState || null;
    let targetHeartRate = heartRate || null;
    let targetTemperature = temperature || null;
    let targetHeight = height || null;
    let targetWeight = weight || null;
    let targetSpo2 = cleanSpo2;
    let targetCustomName = cleanCustomName;
    let targetCustomVal = cleanCustomVal;

    // Nếu client gửi rõ loại chỉ số đang chỉnh sửa, đặt lại các trường khác để tránh xung đột dữ liệu cũ
    if (vitalType) {
      if (vitalType === 'blood_pressure') {
        targetGlucose = null; targetGlucoseState = null; targetHeartRate = heartRate || null;
        targetTemperature = null; targetSpo2 = null;
        targetHeight = null; targetWeight = null; targetCustomName = null; targetCustomVal = null;
      } else if (vitalType === 'heart_rate') {
        targetSystolic = null; targetDiastolic = null; targetGlucose = null; targetGlucoseState = null;
        targetTemperature = null; targetSpo2 = null;
        targetHeight = null; targetWeight = null; targetCustomName = null; targetCustomVal = null;
      } else if (vitalType === 'blood_glucose') {
        targetSystolic = null; targetDiastolic = null; targetHeartRate = null;
        targetTemperature = null; targetSpo2 = null;
        targetHeight = null; targetWeight = null; targetCustomName = null; targetCustomVal = null;
      } else if (vitalType === 'spo2') {
        targetSystolic = null; targetDiastolic = null; targetGlucose = null; targetGlucoseState = null;
        targetHeartRate = null; targetTemperature = null;
        targetHeight = null; targetWeight = null; targetCustomName = null; targetCustomVal = null;
      } else if (vitalType === 'temperature') {
        targetSystolic = null; targetDiastolic = null; targetGlucose = null; targetGlucoseState = null;
        targetHeartRate = null; targetSpo2 = null;
        targetHeight = null; targetWeight = null; targetCustomName = null; targetCustomVal = null;
      } else if (vitalType === 'weight') {
        targetSystolic = null; targetDiastolic = null; targetGlucose = null; targetGlucoseState = null;
        targetHeartRate = null; targetTemperature = null; targetSpo2 = null;
        targetHeight = null; targetCustomName = null; targetCustomVal = null;
      } else if (vitalType === 'height') {
        targetSystolic = null; targetDiastolic = null; targetGlucose = null; targetGlucoseState = null;
        targetHeartRate = null; targetTemperature = null; targetSpo2 = null;
        targetWeight = null; targetCustomName = null; targetCustomVal = null;
      } else if (vitalType === 'other') {
        targetSystolic = null; targetDiastolic = null; targetGlucose = null; targetGlucoseState = null;
        targetHeartRate = null; targetTemperature = null; targetSpo2 = null;
        targetHeight = null; targetWeight = null;
      }
    }

    const bmi = calculateBMI(targetHeight, targetWeight);
    const warningLevel = assessVitalWarningLevel({
      systolicBp: targetSystolic ?? undefined,
      diastolicBp: targetDiastolic ?? undefined,
      bloodGlucose: targetGlucose ?? undefined,
      glucoseState: targetGlucoseState ?? undefined,
      heartRate: targetHeartRate ?? undefined,
      temperature: targetTemperature ?? undefined,
      spO2: targetSpo2 ?? undefined,
      height: targetHeight ?? undefined,
      weight: targetWeight ?? undefined,
    });

    const result = await pool.query(
      `UPDATE vital_signs SET
        systolic_bp = $1,
        diastolic_bp = $2,
        blood_glucose = $3,
        glucose_state = $4,
        heart_rate = $5,
        temperature = $6,
        height = $7,
        weight = $8,
        bmi = $9,
        spo2 = $10,
        warning_level = $11,
        notes = $12,
        measured_at = COALESCE($13, measured_at),
        custom_vital_name = $14,
        custom_vital_value = $15
       WHERE id = $16
       RETURNING *`,
      [
        targetSystolic,
        targetDiastolic,
        targetGlucose,
        targetGlucoseState,
        targetHeartRate,
        targetTemperature,
        targetHeight,
        targetWeight,
        bmi || null,
        targetSpo2,
        warningLevel,
        notes || null,
        measuredAt || null,
        targetCustomName,
        targetCustomVal,
        id,
      ]
    );

    if (result.rowCount === 0) {
      res.status(404).json({ message: 'Không tìm thấy bản ghi sinh hiệu.' });
      return;
    }

    res.status(200).json({
      message: 'Cập nhật chỉ số sinh hiệu thành công.',
      vitalSign: result.rows[0],
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi cập nhật sinh hiệu.', error: (error as Error).message });
  }
};

// 4. Xóa chỉ số sinh hiệu
export const deleteVitalSign = async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const userId = req.user?.userId;
  try {
    const existing = await pool.query('SELECT family_member_id FROM vital_signs WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy bản ghi sinh hiệu.' });
      return;
    }
    if (userId) {
      const perm = await checkMemberOperationPermission(userId, existing.rows[0].family_member_id);
      if (!perm.allowed) {
        res.status(403).json({ message: perm.reason || 'Bạn không có quyền xóa sinh hiệu của thành viên này.' });
        return;
      }
    }

    const result = await pool.query('DELETE FROM vital_signs WHERE id = $1 RETURNING *', [id]);
    if (result.rowCount === 0) {
      res.status(404).json({ message: 'Không tìm thấy bản ghi sinh hiệu.' });
      return;
    }
    res.status(200).json({ message: 'Đã xóa bản ghi sinh hiệu.' });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi xóa bản ghi sinh hiệu.', error: (error as Error).message });
  }
};