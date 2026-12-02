import { Response } from 'express';
import { pool } from '../config/db';
import { AuthRequest } from '../middlewares/auth.middleware';
import { checkMemberOperationPermission } from './family.controller';

// 1. Ghi nhận chi phí khám chữa bệnh (gia đình tự chi trả toàn bộ)
export const addMedicalExpense = async (req: AuthRequest, res: Response): Promise<void> => {
  const {
    familyMemberId,
    medicalRecordId,
    category = 'Khám bệnh',
    amount,
    consultationFee = 0,
    labTestFee = 0,
    medicineFee = 0,
    expenseDate,
    notes,
    receiptUrl,
    receiptImageUrl,
  } = req.body;

  if (!familyMemberId || !expenseDate) {
    res.status(400).json({ message: 'Vui lòng cung cấp mã thành viên và ngày phát sinh chi phí.' });
    return;
  }

  const userId = req.user?.userId;
  if (userId) {
    const perm = await checkMemberOperationPermission(userId, familyMemberId);
    if (!perm.allowed) {
      res.status(403).json({ message: perm.reason || 'Bạn không có quyền thêm chi phí y tế cho thành viên này.' });
      return;
    }
  }

  let cFee = Number(consultationFee || 0);
  let lFee = Number(labTestFee || 0);
  let mFee = Number(medicineFee || 0);

  const rawAmount = amount !== undefined && amount !== null ? Number(amount) : (req.body.totalAmount !== undefined ? Number(req.body.totalAmount) : null);
  if (rawAmount !== null && rawAmount > 0) {
    if (category === 'Khám bệnh' && cFee === 0) cFee = rawAmount;
    else if (category === 'Mua thuốc' && mFee === 0) mFee = rawAmount;
    else if (category === 'Xét nghiệm' && lFee === 0) lFee = rawAmount;
  }

  const finalAmount = rawAmount !== null ? rawAmount : Math.max(0, cFee + lFee + mFee);

  if (!Number.isFinite(finalAmount) || finalAmount <= 0) {
    res.status(400).json({ message: 'Số tiền chi phí y tế phải lớn hơn 0.' });
    return;
  }

  try {
    const result = await pool.query(
      `INSERT INTO medical_expenses (
        family_member_id, medical_record_id, category, consultation_fee, lab_test_fee,
        medicine_fee, insurance_covered, total_amount, expense_date, notes, receipt_url
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [
        familyMemberId,
        medicalRecordId || null,
        category,
        cFee,
        lFee,
        mFee,
        0,
        finalAmount,
        expenseDate,
        notes || null,
        receiptUrl || receiptImageUrl || null,
      ]
    );

    res.status(201).json({
      message: 'Ghi nhận chi phí y tế thành công.',
      expense: result.rows[0],
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi lưu chi phí y tế.', error: (error as Error).message });
  }
};

/** Các cột thông tin lần khám gắn với khoản chi (nếu khoản chi lấy từ bệnh án). */
const RECORD_JOIN_COLUMNS = `
  mr.medical_facility AS record_facility,
  mr.record_type AS record_type,
  mr.reason_for_visit AS record_reason,
  mr.preliminary_diagnosis AS record_diagnosis,
  mr.examination_date AS record_date`;

// 2. Danh sách và tổng chi phí của một thành viên
export const getMemberExpensesSummary = async (req: AuthRequest, res: Response): Promise<void> => {
  const { familyMemberId } = req.params;

  try {
    const listRes = await pool.query(
      `SELECT me.*, ${RECORD_JOIN_COLUMNS}
       FROM medical_expenses me
       LEFT JOIN medical_records mr ON mr.id = me.medical_record_id
       WHERE me.family_member_id = $1
       ORDER BY me.expense_date DESC`,
      [familyMemberId]
    );

    const statsRes = await pool.query(
      `SELECT
        COALESCE(SUM(consultation_fee), 0) AS total_consultation,
        COALESCE(SUM(lab_test_fee), 0) AS total_lab_tests,
        COALESCE(SUM(medicine_fee), 0) AS total_medicine,
        COALESCE(SUM(total_amount), 0) AS total_amount
       FROM medical_expenses
       WHERE family_member_id = $1`,
      [familyMemberId]
    );

    res.status(200).json({
      summary: statsRes.rows[0],
      expenses: listRes.rows,
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi lấy thống kê chi phí.', error: (error as Error).message });
  }
};

// 3. Thống kê chi phí toàn bộ hộ gia đình (theo thành viên, theo loại và danh sách chi tiết)
export const getFamilyExpensesStats = async (req: AuthRequest, res: Response): Promise<void> => {
  const { familyId } = req.params;

  try {
    const statsRes = await pool.query(
      `SELECT
        COALESCE(SUM(me.consultation_fee), 0) AS total_consultation,
        COALESCE(SUM(me.lab_test_fee), 0) AS total_lab_tests,
        COALESCE(SUM(me.medicine_fee), 0) AS total_medicine,
        COALESCE(SUM(me.total_amount), 0) AS total_amount
       FROM medical_expenses me
       JOIN family_members fm ON me.family_member_id = fm.id
       WHERE fm.family_id = $1 OR fm.id = $1`,
      [familyId]
    );

    const memberBreakdownRes = await pool.query(
      `SELECT
        fm.id AS member_id,
        fm.display_name,
        COALESCE(SUM(me.total_amount), 0) AS member_total
       FROM family_members fm
       LEFT JOIN medical_expenses me ON me.family_member_id = fm.id
       WHERE fm.family_id = $1 OR fm.id = $1
       GROUP BY fm.id, fm.display_name
       ORDER BY member_total DESC, fm.display_name ASC`,
      [familyId]
    );

    const familyCatRes = await pool.query(
      `SELECT
        COALESCE(me.category, 'Khác') AS category,
        COUNT(me.id) AS count,
        COALESCE(SUM(me.total_amount), 0) AS total
       FROM medical_expenses me
       JOIN family_members fm ON me.family_member_id = fm.id
       WHERE fm.family_id = $1 OR fm.id = $1
       GROUP BY COALESCE(me.category, 'Khác')
       ORDER BY total DESC`,
      [familyId]
    );

    const allExpensesRes = await pool.query(
      `SELECT me.*, fm.display_name AS member_name, ${RECORD_JOIN_COLUMNS}
       FROM medical_expenses me
       JOIN family_members fm ON me.family_member_id = fm.id
       LEFT JOIN medical_records mr ON mr.id = me.medical_record_id
       WHERE fm.family_id = $1 OR fm.id = $1
       ORDER BY me.expense_date DESC, me.id`,
      [familyId]
    );

    const overall = statsRes.rows[0] || {};
    res.status(200).json({
      overall: {
        total_consultation: Number(overall.total_consultation || 0),
        total_lab_tests: Number(overall.total_lab_tests || 0),
        total_medicine: Number(overall.total_medicine || 0),
        total_amount: Number(overall.total_amount || 0),
      },
      memberBreakdown: memberBreakdownRes.rows.map((m) => ({
        member_id: m.member_id,
        display_name: m.display_name,
        member_total: Number(m.member_total || 0),
      })),
      categoryBreakdown: familyCatRes.rows.map((c) => ({
        category: c.category,
        count: parseInt(c.count, 10) || 0,
        total: Number(c.total || 0),
      })),
      allExpenses: allExpensesRes.rows,
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi tính toán chi phí gia đình.', error: (error as Error).message });
  }
};

// 4. Xóa khoản chi phí y tế
export const deleteMedicalExpense = async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  try {
    const found = await pool.query('SELECT family_member_id FROM medical_expenses WHERE id = $1', [id]);
    if (found.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy khoản chi phí này.' });
      return;
    }
    const perm = await checkMemberOperationPermission(req.user!.userId, found.rows[0].family_member_id);
    if (!perm.allowed) {
      res.status(403).json({ message: perm.reason || 'Bạn không có quyền xóa khoản chi này.' });
      return;
    }
    await pool.query('DELETE FROM medical_expenses WHERE id = $1', [id]);
    res.status(200).json({ message: 'Đã xóa khoản chi phí y tế thành công.' });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi xóa chi phí y tế.', error: (error as Error).message });
  }
};
