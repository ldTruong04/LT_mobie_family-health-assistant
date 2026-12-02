import { Response } from 'express';
import { pool } from '../config/db';
import { AuthRequest } from '../middlewares/auth.middleware';
import { analyzeVitalsTrend, computeMedicationAdherence } from '../services/healthInsights.service';

/**
 * Báo cáo - thống kê tổng hợp sức khỏe gia đình theo kỳ (mặc định 6 tháng gần nhất):
 * chi phí y tế (theo tháng, loại, thành viên), lượt khám theo loại, chẩn đoán hay gặp,
 * xét nghiệm bất thường, tuân thủ thuốc & tình trạng sinh hiệu từng người, tiêm chủng, lịch hẹn sắp tới.
 */
/** Chuẩn hoá loại bệnh án (dữ liệu cũ có thể lưu chuỗi tự do như "Khám chuyên khoa Tim Mạch") về 6 loại */
const RECORD_TYPE_SQL = `CASE
  WHEN record_type IN ('new_exam', 're_exam', 'periodic_exam', 'lab_test', 'inpatient', 'vaccination') THEN record_type
  WHEN record_type ILIKE '%tiêm%' OR record_type ILIKE '%vaccin%' THEN 'vaccination'
  WHEN record_type ILIKE '%nằm viện%' OR record_type ILIKE '%nội trú%' THEN 'inpatient'
  WHEN record_type ILIKE '%xét nghiệm%' AND record_type NOT ILIKE '%khám%' THEN 'lab_test'
  WHEN record_type ILIKE '%định kỳ%' OR record_type ILIKE '%tổng quát%' THEN 'periodic_exam'
  WHEN record_type ILIKE '%tái khám%' THEN 're_exam'
  ELSE 'new_exam' END`;

export const getFamilySummaryReport = async (req: AuthRequest, res: Response): Promise<void> => {
  const { familyId } = req.params;
  const userId = req.user?.userId;
  const months = Math.min(24, Math.max(1, Number(req.query.months) || 6));

  try {
    const access = await pool.query(
      `SELECT 1 FROM family_members WHERE (family_id = $1 OR id = $1) AND user_id = $2 LIMIT 1`,
      [familyId, userId]
    );
    if (access.rows.length === 0) {
      res.status(403).json({ message: 'Bạn không thuộc gia đình này.' });
      return;
    }

    const membersRes = await pool.query(
      `SELECT id, display_name, relationship FROM family_members WHERE family_id = $1 OR id = $1 ORDER BY joined_at ASC`,
      [familyId]
    );
    const memberIds = membersRes.rows.map((m: any) => m.id);
    const since = `CURRENT_DATE - INTERVAL '${months} months'`;

    const [expMonthly, expCategory, expMember, visitsByType, visitsMonthly, topDiagnoses, labStats, vacStats, upcoming] =
      await Promise.all([
        pool.query(
          `SELECT to_char(date_trunc('month', expense_date), 'YYYY-MM') AS month,
                  COALESCE(SUM(total_amount), 0)::float AS total
           FROM medical_expenses WHERE family_member_id = ANY($1::uuid[]) AND expense_date >= ${since}
           GROUP BY 1 ORDER BY 1`,
          [memberIds]
        ),
        pool.query(
          `SELECT COALESCE(category, 'Khác') AS category, COUNT(*)::int AS count, COALESCE(SUM(total_amount), 0)::float AS total
           FROM medical_expenses WHERE family_member_id = ANY($1::uuid[]) AND expense_date >= ${since}
           GROUP BY 1 ORDER BY total DESC`,
          [memberIds]
        ),
        pool.query(
          `SELECT family_member_id AS member_id, COALESCE(SUM(total_amount), 0)::float AS total
           FROM medical_expenses WHERE family_member_id = ANY($1::uuid[]) AND expense_date >= ${since}
           GROUP BY 1`,
          [memberIds]
        ),
        pool.query(
          `SELECT ${RECORD_TYPE_SQL} AS record_type, COUNT(*)::int AS count FROM medical_records
           WHERE family_member_id = ANY($1::uuid[]) AND examination_date >= ${since} GROUP BY 1 ORDER BY count DESC`,
          [memberIds]
        ),
        pool.query(
          `SELECT to_char(date_trunc('month', examination_date), 'YYYY-MM') AS month, COUNT(*)::int AS count
           FROM medical_records WHERE family_member_id = ANY($1::uuid[]) AND examination_date >= ${since}
           GROUP BY 1 ORDER BY 1`,
          [memberIds]
        ),
        pool.query(
          `SELECT preliminary_diagnosis AS diagnosis, MAX(icd_code) AS icd_code, COUNT(*)::int AS count
           FROM medical_records
           WHERE family_member_id = ANY($1::uuid[]) AND examination_date >= ${since}
             AND preliminary_diagnosis IS NOT NULL AND preliminary_diagnosis <> ''
           GROUP BY 1 ORDER BY count DESC, MAX(examination_date) DESC LIMIT 5`,
          [memberIds]
        ),
        pool.query(
          `SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE lr.flag IN ('high', 'low'))::int AS abnormal
           FROM lab_results lr JOIN medical_records mr ON mr.id = lr.medical_record_id
           WHERE mr.family_member_id = ANY($1::uuid[]) AND mr.examination_date >= ${since}`,
          [memberIds]
        ).catch(() => ({ rows: [{ total: 0, abnormal: 0 }] })),
        pool.query(
          `SELECT
             COUNT(*) FILTER (WHERE status = 'completed' AND administered_date >= ${since})::int AS completed,
             COUNT(*) FILTER (WHERE status NOT IN ('completed', 'skipped') AND scheduled_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 60)::int AS upcoming,
             COUNT(*) FILTER (WHERE status NOT IN ('completed', 'skipped') AND scheduled_date < CURRENT_DATE
                              AND scheduled_date >= CURRENT_DATE - INTERVAL '1 year')::int AS overdue
           FROM vaccine_schedules WHERE family_member_id = ANY($1::uuid[])`,
          [memberIds]
        ),
        pool.query(
          `SELECT r.id, r.title, r.reminder_type, to_char(r.start_date, 'YYYY-MM-DD') AS start_date, fm.display_name
           FROM reminders r JOIN family_members fm ON fm.id = r.family_member_id
           WHERE r.family_member_id = ANY($1::uuid[]) AND r.is_active = TRUE
             AND r.reminder_type IN ('appointment', 'checkup', 'lab_test', 'vaccination')
             AND r.start_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 30
           ORDER BY r.start_date ASC LIMIT 8`,
          [memberIds]
        ),
      ]);

    // Tình trạng từng thành viên (sinh hiệu 30 ngày + tuân thủ thuốc 30 ngày, không gọi AI để nhanh)
    const memberStatus = await Promise.all(
      membersRes.rows.map(async (m: any) => {
        const [trend, adherence] = await Promise.all([
          analyzeVitalsTrend(m.id, 30, false).catch(() => null),
          computeMedicationAdherence(m.id, 30, false).catch(() => null),
        ]);
        const exp = expMember.rows.find((e: any) => e.member_id === m.id);
        return {
          memberId: m.id,
          name: m.display_name,
          relationship: m.relationship,
          vitalsStatus: trend?.overallStatus || 'no_data',
          alerts: (trend?.alerts || []).slice(0, 3).map((a) => ({ level: a.level, title: a.title })),
          measurements: trend?.totalMeasurements || 0,
          adherenceRate: adherence?.overallRate ?? null,
          adherenceLabel: adherence?.ratingLabel || null,
          expenseTotal: exp ? Number(exp.total) : 0,
        };
      })
    );

    const totalExpense = expMonthly.rows.reduce((s: number, r: any) => s + Number(r.total), 0);
    const adherenceRates = memberStatus.map((m) => m.adherenceRate).filter((x): x is number => typeof x === 'number');

    res.status(200).json({
      data: {
        months,
        generatedAt: new Date().toISOString(),
        overview: {
          totalExpense,
          visits: visitsByType.rows.reduce((s: number, r: any) => s + r.count, 0),
          abnormalLabs: Number(labStats.rows[0]?.abnormal || 0),
          totalLabs: Number(labStats.rows[0]?.total || 0),
          avgAdherence: adherenceRates.length
            ? Math.round(adherenceRates.reduce((a, b) => a + b, 0) / adherenceRates.length)
            : null,
          membersNeedAttention: memberStatus.filter((m) => m.vitalsStatus === 'concern' || m.vitalsStatus === 'watch').length,
        },
        expenses: {
          monthly: expMonthly.rows.map((r: any) => ({ month: r.month, total: Number(r.total) })),
          byCategory: expCategory.rows.map((r: any) => ({ category: r.category, count: r.count, total: Number(r.total) })),
        },
        visits: {
          byType: visitsByType.rows,
          monthly: visitsMonthly.rows,
          topDiagnoses: topDiagnoses.rows,
        },
        vaccines: vacStats.rows[0] || { completed: 0, upcoming: 0, overdue: 0 },
        upcomingAppointments: upcoming.rows.map((r: any) => ({
          id: r.id,
          title: r.title,
          type: r.reminder_type,
          date: r.start_date,
          memberName: r.display_name,
        })),
        members: memberStatus,
      },
    });
  } catch (error) {
    console.error('❌ getFamilySummaryReport:', error);
    res.status(500).json({ message: 'Lỗi khi tổng hợp báo cáo gia đình.', error: (error as Error).message });
  }
};
