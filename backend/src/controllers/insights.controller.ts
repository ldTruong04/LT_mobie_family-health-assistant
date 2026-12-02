import { Response } from 'express';
import { pool } from '../config/db';
import { AuthRequest } from '../middlewares/auth.middleware';
import { analyzeVitalsTrend, computeMedicationAdherence } from '../services/healthInsights.service';

/** Người dùng được XEM dữ liệu của thành viên: chính mình, người quản lý, hoặc cùng nhóm gia đình. */
export const canViewMember = async (memberId: string, userId?: string): Promise<boolean> => {
  if (!memberId || !userId) return false;
  const res = await pool.query(
    `SELECT fm.id FROM family_members fm
     WHERE fm.id = $1
       AND (
         fm.user_id = $2
         OR fm.managed_by = $2
         OR (fm.family_id IS NOT NULL AND fm.family_id IN (
           SELECT family_id FROM family_members WHERE (user_id = $2 OR managed_by = $2) AND family_id IS NOT NULL
         ))
       )`,
    [memberId, userId]
  );
  return res.rows.length > 0;
};

const parseDays = (v: unknown, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const getVitalsTrend = async (req: AuthRequest, res: Response): Promise<void> => {
  const memberId = String(req.params.memberId);
  try {
    if (!(await canViewMember(memberId, req.user?.userId))) {
      res.status(403).json({ message: 'Bạn không có quyền xem dữ liệu của thành viên này.' });
      return;
    }
    const data = await analyzeVitalsTrend(memberId, parseDays(req.query.days, 30), req.query.ai !== 'false');
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi phân tích xu hướng sinh hiệu.', error: (error as Error).message });
  }
};

export const getMedicationAdherence = async (req: AuthRequest, res: Response): Promise<void> => {
  const memberId = String(req.params.memberId);
  try {
    if (!(await canViewMember(memberId, req.user?.userId))) {
      res.status(403).json({ message: 'Bạn không có quyền xem dữ liệu của thành viên này.' });
      return;
    }
    const data = await computeMedicationAdherence(memberId, parseDays(req.query.days, 30), req.query.ai !== 'false');
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi tính báo cáo tuân thủ dùng thuốc.', error: (error as Error).message });
  }
};
