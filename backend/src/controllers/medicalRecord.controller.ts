import { Response } from 'express';
import { pool } from '../config/db';
import { AuthRequest } from '../middlewares/auth.middleware';
import { MedicationItem } from '../types';
import { checkMemberOperationPermission } from './family.controller';
import {
  isoDateOrNull,
  normalizeDetails,
  normalizeIcd,
  normalizeLabResults,
  saveRecordExtras,
} from '../utils/medicalRecordFields';

const LAB_RESULTS_SQL = `COALESCE((
          SELECT json_agg(json_build_object(
            'id', lr.id, 'test_name', lr.test_name, 'result_value', lr.result_value, 'unit', lr.unit,
            'reference_range', lr.reference_range, 'flag', lr.flag
          ) ORDER BY lr.sort_order, lr.created_at)
          FROM lab_results lr WHERE lr.medical_record_id = mr.id
        ), '[]'::json) AS lab_results`;

const cleanText = (v: any, max: number): string | null => {
  if (v === undefined || v === null) return null;
  const t = String(v).trim();
  return t ? t.slice(0, max) : null;
};

// 1. Tạo hồ sơ khám bệnh kèm đơn thuốc (sử dụng Transaction)
export const createMedicalRecord = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const {
    familyMemberId,
    medicalFacility,
    recordType,
    reasonForVisit,
    preliminaryDiagnosis,
    doctorConclusion,
    documentImageUrl,
    documentImages,
    examinationDate,
    prescription, // { prescriptionName?: string, medications?: MedicationItem[] }
    expenses, // [{ category, amount, notes, receiptUrl }]
    department,
    doctorName,
    icdCode,
    followUpDate,
    admissionDate,
    dischargeDate,
    details,
    labResults,
  } = req.body;

  if (userId && familyMemberId) {
    const perm = await checkMemberOperationPermission(userId, familyMemberId);
    if (!perm.allowed) {
      res.status(403).json({ message: perm.reason || 'Bạn không có quyền thêm bệnh án cho thành viên này.' });
      return;
    }
  }

  const docImg = documentImages && Array.isArray(documentImages) && documentImages.length > 0
    ? JSON.stringify(documentImages)
    : documentImageUrl
      ? (typeof documentImageUrl === 'string' && documentImageUrl.startsWith('[') ? documentImageUrl : JSON.stringify([documentImageUrl]))
      : null;

  if (!familyMemberId || !medicalFacility || !recordType || !reasonForVisit || !examinationDate) {
    res.status(400).json({
      message: 'Vui lòng điền đủ các trường bắt buộc: thành viên, nơi khám, loại khám, lý do khám và ngày khám.',
    });
    return;
  }

  const examDate = new Date(examinationDate);
  const maxAllowedDate = new Date();
  maxAllowedDate.setDate(maxAllowedDate.getDate() + 1);
  maxAllowedDate.setHours(23, 59, 59, 999);
  if (examDate > maxAllowedDate) {
    res.status(400).json({ message: 'Ngày khám bệnh không thể là ngày trong tương lai.' });
    return;
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Lưu thông tin hồ sơ khám bệnh
    const normDetails = normalizeDetails(details);
    const normFollowUp = isoDateOrNull(followUpDate);
    const recordResult = await client.query(
      `INSERT INTO medical_records (
        family_member_id, recorded_by, medical_facility, record_type,
        reason_for_visit, preliminary_diagnosis, doctor_conclusion,
        document_image_url, examination_date,
        department, doctor_name, icd_code, follow_up_date, admission_date, discharge_date, details
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      RETURNING *`,
      [
        familyMemberId,
        userId,
        medicalFacility,
        recordType,
        reasonForVisit,
        preliminaryDiagnosis || null,
        doctorConclusion || null,
        docImg,
        examinationDate,
        cleanText(department, 150),
        cleanText(doctorName, 150),
        normalizeIcd(icdCode),
        normFollowUp,
        isoDateOrNull(admissionDate),
        isoDateOrNull(dischargeDate),
        normDetails ? JSON.stringify(normDetails) : null,
      ]
    );

    const newRecord = recordResult.rows[0];
    const normLabs = normalizeLabResults(labResults);
    await saveRecordExtras(client, {
      recordId: newRecord.id,
      memberId: familyMemberId,
      userId: userId as string,
      facility: medicalFacility,
      diagnosis: preliminaryDiagnosis || null,
      examinationDate,
      followUpDate: normFollowUp,
      labResults: normLabs,
      details: normDetails,
      recordType,
      isUpdate: false,
    });
    let createdPrescription = null;
    const createdMedications: any[] = [];

    // 2. Nếu có gửi kèm đơn thuốc, lưu bảng prescriptions và medications
    if (prescription && prescription.medications && prescription.medications.length > 0) {
      const presResult = await client.query(
        `INSERT INTO prescriptions (medical_record_id, prescription_name)
         VALUES ($1, $2)
         RETURNING *`,
        [newRecord.id, prescription.prescriptionName || 'Đơn thuốc điều trị']
      );
      createdPrescription = presResult.rows[0];

      // Lưu từng mục thuốc trong đơn
      for (const med of prescription.medications as MedicationItem[]) {
        const medResult = await client.query(
          `INSERT INTO medications (
            prescription_id, name, dosage, frequency, timing, instructions, start_date, end_date,
            total_quantity, usage_instructions
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          RETURNING *`,
          [
            createdPrescription.id,
            med.name,
            String(med.dosage || 'Theo chỉ định').slice(0, 50),
            String(med.frequency || 'Hàng ngày').slice(0, 100),
            JSON.stringify(med.timing || { morning: true, noon: false, evening: true }),
            med.instructions || 'after_meal',
            med.startDate || new Date().toISOString().split('T')[0],
            med.endDate || null,
            med.quantity ? String(med.quantity).trim().slice(0, 100) : null,
            med.usage ? String(med.usage).trim() : null,
          ]
        );
        createdMedications.push(medResult.rows[0]);
      }
    }

    // 3. Nếu có gửi kèm chi phí y tế / viện phí, đồng bộ lưu bảng medical_expenses
    const createdExpenses: any[] = [];
    if (expenses && Array.isArray(expenses) && expenses.length > 0) {
      for (const exp of expenses) {
        const amt = Number(exp.amount ?? exp.total_amount ?? 0);
        if (amt > 0) {
          const cat = exp.category || 'Khám bệnh';
          let cFee = Number(exp.consultationFee ?? exp.consultation_fee ?? 0);
          let lFee = Number(exp.labTestFee ?? exp.lab_test_fee ?? 0);
          let mFee = Number(exp.medicineFee ?? exp.medicine_fee ?? 0);
          if (cat === 'Khám bệnh' && cFee === 0) cFee = amt;
          else if (cat === 'Mua thuốc' && mFee === 0) mFee = amt;
          else if (cat === 'Xét nghiệm' && lFee === 0) lFee = amt;

          const expRes = await client.query(
            `INSERT INTO medical_expenses (
              family_member_id, medical_record_id, category,
              consultation_fee, lab_test_fee, medicine_fee,
              insurance_covered, total_amount, expense_date,
              notes, receipt_url
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            RETURNING *`,
            [
              familyMemberId,
              newRecord.id,
              cat,
              cFee,
              lFee,
              mFee,
              0,
              amt,
              examinationDate,
              exp.notes || `Chi phí từ hồ sơ khám bệnh tại ${medicalFacility}`,
              exp.receiptUrl || exp.receipt_url || null,
            ]
          );
          createdExpenses.push(expRes.rows[0]);
        }
      }
    }

    await client.query('COMMIT');

    res.status(201).json({
      message: 'Tạo hồ sơ khám bệnh và đơn thuốc thành công.',
      medicalRecord: {
        ...newRecord,
        lab_results: normLabs.map((r) => ({
          test_name: r.testName, result_value: r.value, unit: r.unit || null,
          reference_range: r.referenceRange || null, flag: r.flag || null,
        })),
        prescription: createdPrescription
          ? {
              ...createdPrescription,
              medications: createdMedications,
            }
          : null,
        expenses: createdExpenses,
        expense: createdExpenses.length > 0 ? createdExpenses[0] : null,
      },
    });
  } catch (error) {
    console.error('❌ Error in createMedicalRecord:', error);
    await client.query('ROLLBACK');
    res.status(500).json({
      message: 'Lỗi hệ thống khi lưu hồ sơ khám bệnh.',
      error: (error as Error).message,
    });
  } finally {
    client.release();
  }
};

// 2. Lấy danh sách hồ sơ khám của thành viên (kèm đơn thuốc và chi phí)
export const getMemberMedicalRecords = async (req: AuthRequest, res: Response): Promise<void> => {
  const { familyMemberId } = req.params;

  try {
    const query = `
      SELECT 
        mr.*,
        u.full_name AS recorder_name,
        COALESCE(
          json_agg(
            json_build_object(
              'id', p.id,
              'prescription_name', p.prescription_name,
              'medications', (
                SELECT COALESCE(json_agg(m.*), '[]'::json)
                FROM medications m
                WHERE m.prescription_id = p.id
              )
            )
          ) FILTER (WHERE p.id IS NOT NULL), '[]'::json
        ) AS prescriptions,
        (
          SELECT json_build_object(
            'id', me.id,
            'category', me.category,
            'amount', me.total_amount,
            'consultation_fee', me.consultation_fee,
            'lab_test_fee', me.lab_test_fee,
            'medicine_fee', me.medicine_fee,
            'insurance_covered', me.insurance_covered,
            'total_amount', me.total_amount,
            'notes', me.notes,
            'receipt_url', me.receipt_url,
            'expense_date', me.expense_date
          )
          FROM medical_expenses me
          WHERE me.medical_record_id = mr.id
          ORDER BY me.expense_date DESC, me.id ASC
          LIMIT 1
        ) AS expense,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', me.id,
                'category', me.category,
                'amount', me.total_amount,
                'total_amount', me.total_amount,
                'consultation_fee', me.consultation_fee,
                'lab_test_fee', me.lab_test_fee,
                'medicine_fee', me.medicine_fee,
                'insurance_covered', me.insurance_covered,
                'notes', me.notes,
                'receipt_url', me.receipt_url,
                'expense_date', me.expense_date
              )
              ORDER BY me.expense_date DESC, me.id ASC
            )
            FROM medical_expenses me
            WHERE me.medical_record_id = mr.id
          ),
          '[]'::json
        ) AS expenses,
        ${LAB_RESULTS_SQL}
      FROM medical_records mr
      LEFT JOIN users u ON mr.recorded_by = u.id
      LEFT JOIN prescriptions p ON mr.id = p.medical_record_id
      WHERE mr.family_member_id = $1
      GROUP BY mr.id, u.full_name
      ORDER BY mr.examination_date DESC
    `;

    const result = await pool.query(query, [familyMemberId]);

    res.status(200).json({ medicalRecords: result.rows });
  } catch (error) {
    res.status(500).json({
      message: 'Lỗi khi truy vấn danh sách hồ sơ khám bệnh.',
      error: (error as Error).message,
    });
  }
};

// 3. Lấy chi tiết một hồ sơ khám bệnh cụ thể
export const getMedicalRecordDetail = async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;

  try {
    const query = `
      SELECT 
        mr.*,
        u.full_name AS recorder_name,
        COALESCE(
          json_agg(
            json_build_object(
              'id', p.id,
              'prescription_name', p.prescription_name,
              'medications', (
                SELECT COALESCE(json_agg(m.*), '[]'::json)
                FROM medications m
                WHERE m.prescription_id = p.id
              )
            )
          ) FILTER (WHERE p.id IS NOT NULL), '[]'::json
        ) AS prescriptions,
        (
          SELECT json_build_object(
            'id', me.id,
            'category', me.category,
            'amount', me.total_amount,
            'consultation_fee', me.consultation_fee,
            'lab_test_fee', me.lab_test_fee,
            'medicine_fee', me.medicine_fee,
            'insurance_covered', me.insurance_covered,
            'total_amount', me.total_amount,
            'notes', me.notes,
            'receipt_url', me.receipt_url,
            'expense_date', me.expense_date
          )
          FROM medical_expenses me
          WHERE me.medical_record_id = mr.id
          ORDER BY me.expense_date DESC, me.id ASC
          LIMIT 1
        ) AS expense,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', me.id,
                'category', me.category,
                'amount', me.total_amount,
                'total_amount', me.total_amount,
                'consultation_fee', me.consultation_fee,
                'lab_test_fee', me.lab_test_fee,
                'medicine_fee', me.medicine_fee,
                'insurance_covered', me.insurance_covered,
                'notes', me.notes,
                'receipt_url', me.receipt_url,
                'expense_date', me.expense_date
              )
              ORDER BY me.expense_date DESC, me.id ASC
            )
            FROM medical_expenses me
            WHERE me.medical_record_id = mr.id
          ),
          '[]'::json
        ) AS expenses,
        ${LAB_RESULTS_SQL}
      FROM medical_records mr
      LEFT JOIN users u ON mr.recorded_by = u.id
      LEFT JOIN prescriptions p ON mr.id = p.medical_record_id
      WHERE mr.id = $1
      GROUP BY mr.id, u.full_name
    `;

    const result = await pool.query(query, [id]);

    if (result.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy hồ sơ khám bệnh.' });
      return;
    }

    res.status(200).json({ medicalRecord: result.rows[0] });
  } catch (error) {
    res.status(500).json({
      message: 'Lỗi khi lấy chi tiết hồ sơ khám bệnh.',
      error: (error as Error).message,
    });
  }
};

// 4. Cập nhật hồ sơ khám bệnh
export const updateMedicalRecord = async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const userId = req.user?.userId;

  if (userId) {
    const existing = await pool.query('SELECT family_member_id FROM medical_records WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy hồ sơ khám bệnh để cập nhật.' });
      return;
    }
    const perm = await checkMemberOperationPermission(userId, existing.rows[0].family_member_id);
    if (!perm.allowed) {
      res.status(403).json({ message: perm.reason || 'Bạn không có quyền chỉnh sửa bệnh án của thành viên này.' });
      return;
    }
  }

  const {
    familyMemberId,
    medicalFacility,
    recordType,
    reasonForVisit,
    preliminaryDiagnosis,
    doctorConclusion,
    documentImageUrl,
    documentImages,
    examinationDate,
    prescription,
    expenses,
    department,
    doctorName,
    icdCode,
    followUpDate,
    admissionDate,
    dischargeDate,
    details,
    labResults,
  } = req.body;

  const hasImagesField = (documentImages !== undefined) || (documentImageUrl !== undefined);
  let docImg: string | null = null;
  if (documentImages && Array.isArray(documentImages)) {
    docImg = documentImages.length > 0 ? JSON.stringify(documentImages) : null;
  } else if (documentImageUrl) {
    docImg = typeof documentImageUrl === 'string' && documentImageUrl.startsWith('[')
      ? documentImageUrl
      : JSON.stringify([documentImageUrl]);
  }

  if (examinationDate) {
    const examDate = new Date(examinationDate);
    const maxAllowedDate = new Date();
    maxAllowedDate.setDate(maxAllowedDate.getDate() + 1);
    maxAllowedDate.setHours(23, 59, 59, 999);
    if (examDate > maxAllowedDate) {
      res.status(400).json({ message: 'Ngày khám bệnh không thể là ngày trong tương lai.' });
      return;
    }
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Client mới luôn gửi các trường mở rộng; client cũ không gửi thì giữ nguyên dữ liệu đã lưu
    const hasExtendedFields = [department, doctorName, icdCode, followUpDate, admissionDate, dischargeDate, details].some(
      (v) => v !== undefined
    );
    const normDetails = normalizeDetails(details);

    const updateResult = await client.query(
      `UPDATE medical_records
       SET family_member_id = COALESCE($1, family_member_id),
           medical_facility = COALESCE($2, medical_facility),
           record_type = COALESCE($3, record_type),
           reason_for_visit = COALESCE($4, reason_for_visit),
           preliminary_diagnosis = $5,
           doctor_conclusion = $6,
           document_image_url = CASE WHEN $7::boolean THEN $8 ELSE document_image_url END,
           examination_date = COALESCE($9, examination_date),
           department = CASE WHEN $11::boolean THEN $12 ELSE department END,
           doctor_name = CASE WHEN $11::boolean THEN $13 ELSE doctor_name END,
           icd_code = CASE WHEN $11::boolean THEN $14 ELSE icd_code END,
           follow_up_date = CASE WHEN $11::boolean THEN $15::date ELSE follow_up_date END,
           admission_date = CASE WHEN $11::boolean THEN $16::date ELSE admission_date END,
           discharge_date = CASE WHEN $11::boolean THEN $17::date ELSE discharge_date END,
           details = CASE WHEN $11::boolean THEN $18::jsonb ELSE details END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $10
       RETURNING *`,
      [
        familyMemberId || null,
        medicalFacility || null,
        recordType || null,
        reasonForVisit || null,
        preliminaryDiagnosis !== undefined ? preliminaryDiagnosis : null,
        doctorConclusion !== undefined ? doctorConclusion : null,
        hasImagesField,
        docImg,
        examinationDate || null,
        id,
        hasExtendedFields,
        cleanText(department, 150),
        cleanText(doctorName, 150),
        normalizeIcd(icdCode),
        isoDateOrNull(followUpDate),
        isoDateOrNull(admissionDate),
        isoDateOrNull(dischargeDate),
        normDetails ? JSON.stringify(normDetails) : null,
      ]
    );

    if (updateResult.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ message: 'Không tìm thấy hồ sơ khám bệnh để cập nhật.' });
      return;
    }

    const updatedRecord = updateResult.rows[0];
    if (hasExtendedFields || labResults !== undefined) {
      const dates = await client.query(
        `SELECT to_char(examination_date, 'YYYY-MM-DD') AS ed, to_char(follow_up_date, 'YYYY-MM-DD') AS fd
         FROM medical_records WHERE id = $1`,
        [id]
      );
      await saveRecordExtras(client, {
        recordId: id as string,
        memberId: updatedRecord.family_member_id,
        userId: userId as string,
        facility: updatedRecord.medical_facility,
        diagnosis: updatedRecord.preliminary_diagnosis,
        examinationDate: dates.rows[0].ed,
        followUpDate: dates.rows[0].fd || null,
        labResults: labResults !== undefined ? normalizeLabResults(labResults) : null,
        details: updatedRecord.details || null,
        recordType: updatedRecord.record_type,
        isUpdate: true,
      });
    }

    if (prescription && prescription.medications) {
      await client.query(
        'DELETE FROM medications WHERE prescription_id IN (SELECT id FROM prescriptions WHERE medical_record_id = $1)',
        [id]
      );
      await client.query('DELETE FROM prescriptions WHERE medical_record_id = $1', [id]);

      if (prescription.medications.length > 0) {
        const presResult = await client.query(
          `INSERT INTO prescriptions (medical_record_id, prescription_name)
           VALUES ($1, $2)
           RETURNING *`,
          [id, prescription.prescriptionName || 'Đơn thuốc điều trị']
        );
        const createdPrescription = presResult.rows[0];

        for (const med of prescription.medications as any[]) {
          const medStartDate = med.startDate || med.start_date || examinationDate || new Date().toISOString().slice(0, 10);
          const medEndDate = med.endDate || med.end_date || null;
          const medTiming = typeof med.timing === 'string'
            ? med.timing
            : JSON.stringify(med.timing || { morning: true, noon: false, evening: true });
          const medInstructions = med.instructions || 'after_meal';
          const medFrequency = med.frequency || 'Hàng ngày';
          const medDosage = String(med.dosage || 'Theo chỉ định').slice(0, 50);
          const medQuantity = (med.quantity ?? med.total_quantity) ? String(med.quantity ?? med.total_quantity).trim().slice(0, 100) : null;
          const medUsage = (med.usage ?? med.usage_instructions) ? String(med.usage ?? med.usage_instructions).trim() : null;

          await client.query(
            `INSERT INTO medications (
              prescription_id, name, dosage, frequency, timing, instructions, start_date, end_date,
              total_quantity, usage_instructions
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
              createdPrescription.id,
              med.name,
              medDosage,
              medFrequency,
              medTiming,
              medInstructions,
              medStartDate,
              medEndDate,
              medQuantity,
              medUsage,
            ]
          );
        }
      }
    }

    if (expenses !== undefined && Array.isArray(expenses)) {
      await client.query('DELETE FROM medical_expenses WHERE medical_record_id = $1', [id]);

      const targetMemberId = familyMemberId || updatedRecord.family_member_id;
      const targetDate = examinationDate || updatedRecord.examination_date;
      const targetFacility = medicalFacility || updatedRecord.medical_facility || 'Cơ sở y tế';

      for (const exp of expenses) {
        const amt = Number(exp.amount ?? exp.total_amount ?? 0);
        if (amt > 0) {
          const cat = exp.category || 'Khám bệnh';
          let cFee = Number(exp.consultationFee ?? exp.consultation_fee ?? 0);
          let lFee = Number(exp.labTestFee ?? exp.lab_test_fee ?? 0);
          let mFee = Number(exp.medicineFee ?? exp.medicine_fee ?? 0);
          if (cat === 'Khám bệnh' && cFee === 0) cFee = amt;
          else if (cat === 'Mua thuốc' && mFee === 0) mFee = amt;
          else if (cat === 'Xét nghiệm' && lFee === 0) lFee = amt;

          await client.query(
            `INSERT INTO medical_expenses (
              family_member_id, medical_record_id, category,
              consultation_fee, lab_test_fee, medicine_fee,
              insurance_covered, total_amount, expense_date,
              notes, receipt_url
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              targetMemberId,
              id,
              cat,
              cFee,
              lFee,
              mFee,
              0,
              amt,
              targetDate,
              exp.notes || `Chi phí từ hồ sơ khám bệnh tại ${targetFacility}`,
              exp.receiptUrl || exp.receipt_url || null,
            ]
          );
        }
      }
    }

    await client.query('COMMIT');

    res.status(200).json({
      message: 'Cập nhật hồ sơ khám bệnh thành công.',
      medicalRecord: updatedRecord,
    });
  } catch (error) {
    console.error('❌ Error in updateMedicalRecord:', error);
    await client.query('ROLLBACK');
    res.status(500).json({
      message: 'Lỗi khi cập nhật hồ sơ khám bệnh.',
      error: (error as Error).message,
    });
  } finally {
    client.release();
  }
};

// 5. Xóa hồ sơ khám bệnh (kèm đơn thuốc và thuốc)
export const deleteMedicalRecord = async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const userId = req.user?.userId;

  if (userId) {
    const existing = await pool.query('SELECT family_member_id FROM medical_records WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy hồ sơ khám bệnh để xóa.' });
      return;
    }
    const perm = await checkMemberOperationPermission(userId, existing.rows[0].family_member_id);
    if (!perm.allowed) {
      res.status(403).json({ message: perm.reason || 'Bạn không có quyền xóa bệnh án của thành viên này.' });
      return;
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Gỡ liên kết chi phí với bệnh án (giữ nguyên số tiền trong thống kê theo quy tắc nghiệp vụ)
    await client.query(
      'UPDATE medical_expenses SET medical_record_id = NULL WHERE medical_record_id = $1',
      [id]
    );

    await client.query(
      'DELETE FROM medications WHERE prescription_id IN (SELECT id FROM prescriptions WHERE medical_record_id = $1)',
      [id]
    );
    await client.query('DELETE FROM prescriptions WHERE medical_record_id = $1', [id]);

    const result = await client.query('DELETE FROM medical_records WHERE id = $1 RETURNING *', [id]);

    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ message: 'Không tìm thấy hồ sơ khám bệnh để xóa.' });
      return;
    }

    await client.query('COMMIT');
    res.status(200).json({ message: 'Đã xóa hồ sơ khám bệnh thành công.' });
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({
      message: 'Lỗi khi xóa hồ sơ khám bệnh.',
      error: (error as Error).message,
    });
  } finally {
    client.release();
  }
};