/**
 * Trường dữ liệu bệnh án theo loại giấy tờ y tế phổ biến ở Việt Nam
 * (phiếu khám / sổ khám bệnh, đơn thuốc, phiếu kết quả xét nghiệm, giấy ra viện, phiếu tiêm chủng).
 *
 * - Cột riêng trên medical_records: department, doctor_name, icd_code, follow_up_date,
 *   admission_date, discharge_date
 * - Trường đặc thù theo loại lưu trong cột JSONB `details`
 * - Chỉ số xét nghiệm lưu bảng lab_results (1 dòng / chỉ số)
 */
import { PoolClient } from 'pg';

export const RECORD_TYPES = ['new_exam', 're_exam', 'periodic_exam', 'lab_test', 'inpatient', 'vaccination'] as const;
export type RecordTypeKey = (typeof RECORD_TYPES)[number];

export interface VisitVitals {
  pulse?: number | null;
  systolicBp?: number | null;
  diastolicBp?: number | null;
  temperature?: number | null;
  weight?: number | null;
  spo2?: number | null;
}

export interface RecordDetails {
  visitVitals?: VisitVitals;
  /** Giấy ra viện: phương pháp điều trị */
  treatmentMethod?: string;
  /** Phiếu tiêm chủng */
  vaccine?: {
    name?: string;
    disease?: string;
    doseOrder?: number;
    lotNumber?: string;
    reaction?: string;
  };
}

export interface LabResultInput {
  testName: string;
  value: string;
  unit?: string;
  referenceRange?: string;
  flag?: 'high' | 'low' | 'normal' | null;
}

const str = (v: any, max: number): string | null => {
  if (v === undefined || v === null) return null;
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
};

const num = (v: any, min: number, max: number): number | null => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

export const isoDateOrNull = (v: any): string | null => {
  if (!v) return null;
  const s = String(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s).getTime()) ? s : null;
};

/** Chuẩn hoá mã ICD-10: "i10" → "I10", "E11.9" giữ nguyên; sai định dạng → null */
export const normalizeIcd = (v: any): string | null => {
  const s = String(v || '').toUpperCase().replace(/\s+/g, '').trim();
  const m = s.match(/^[A-Z]\d{2}(\.\d{1,2})?/);
  return m ? m[0] : null;
};

export const normalizeDetails = (raw: any): RecordDetails | null => {
  if (!raw || typeof raw !== 'object') return null;
  const out: RecordDetails = {};
  const v = raw.visitVitals || {};
  const vitals: VisitVitals = {
    pulse: num(v.pulse, 20, 250),
    systolicBp: num(v.systolicBp, 50, 260),
    diastolicBp: num(v.diastolicBp, 30, 180),
    temperature: num(v.temperature, 30, 45),
    weight: num(v.weight, 0.5, 400),
    spo2: num(v.spo2, 50, 100),
  };
  if (Object.values(vitals).some((x) => x !== null)) out.visitVitals = vitals;
  const tm = str(raw.treatmentMethod, 1000);
  if (tm) out.treatmentMethod = tm;
  const vac = raw.vaccine || {};
  const vaccine = {
    name: str(vac.name, 150) || undefined,
    disease: str(vac.disease, 255) || undefined,
    doseOrder: num(vac.doseOrder, 1, 10) || undefined,
    lotNumber: str(vac.lotNumber, 50) || undefined,
    reaction: str(vac.reaction, 500) || undefined,
  };
  if (Object.values(vaccine).some((x) => x !== undefined)) out.vaccine = vaccine;
  return Object.keys(out).length ? out : null;
};

/** Tự tính cờ Cao/Thấp từ khoảng tham chiếu dạng "3.9 - 6.4", "< 3.4", "> 1.0", "≤ 200" */
export const computeLabFlag = (value: string, referenceRange?: string | null): 'high' | 'low' | 'normal' | null => {
  const val = Number(String(value).replace(',', '.').replace(/[^\d.\-]/g, ''));
  if (!Number.isFinite(val) || !referenceRange) return null;
  const r = referenceRange.replace(/,/g, '.').replace(/\s+/g, '');
  const range = r.match(/^(-?\d+(?:\.\d+)?)[-–~](-?\d+(?:\.\d+)?)/);
  if (range) {
    const lo = Number(range[1]);
    const hi = Number(range[2]);
    return val < lo ? 'low' : val > hi ? 'high' : 'normal';
  }
  const lt = r.match(/^(?:<|≤|<=)(-?\d+(?:\.\d+)?)/);
  if (lt) return val > Number(lt[1]) ? 'high' : 'normal';
  const gt = r.match(/^(?:>|≥|>=)(-?\d+(?:\.\d+)?)/);
  if (gt) return val < Number(gt[1]) ? 'low' : 'normal';
  return null;
};

export const normalizeLabResults = (raw: any): LabResultInput[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r: any) => {
      const testName = str(r?.testName ?? r?.test_name, 150);
      const value = str(r?.value ?? r?.result_value, 50);
      if (!testName || !value) return null;
      const referenceRange = str(r?.referenceRange ?? r?.reference_range, 80);
      const given = ['high', 'low', 'normal'].includes(r?.flag) ? r.flag : null;
      return {
        testName,
        value,
        unit: str(r?.unit, 30) || undefined,
        referenceRange: referenceRange || undefined,
        flag: computeLabFlag(value, referenceRange) ?? given,
      } as LabResultInput;
    })
    .filter(Boolean)
    .slice(0, 60) as LabResultInput[];
};

/** Lưu các phần phụ của bệnh án: chỉ số xét nghiệm, lịch nhắc tái khám, mũi tiêm vào Sổ tiêm chủng */
export const saveRecordExtras = async (
  client: PoolClient,
  opts: {
    recordId: string;
    memberId: string;
    userId: string;
    facility: string;
    diagnosis?: string | null;
    examinationDate: string;
    followUpDate: string | null;
    labResults?: LabResultInput[] | null; // null/undefined = không đổi
    details: RecordDetails | null;
    recordType: string;
    isUpdate: boolean;
  }
) => {
  // 1. Chỉ số xét nghiệm
  if (opts.labResults) {
    await client.query('DELETE FROM lab_results WHERE medical_record_id = $1', [opts.recordId]);
    for (let i = 0; i < opts.labResults.length; i++) {
      const r = opts.labResults[i];
      await client.query(
        `INSERT INTO lab_results (medical_record_id, test_name, result_value, unit, reference_range, flag, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [opts.recordId, r.testName, r.value, r.unit || null, r.referenceRange || null, r.flag || null, i]
      );
    }
  }

  // 2. Lịch nhắc tái khám gắn với bệnh án (tạo / cập nhật / xoá theo ngày hẹn)
  await client.query(`DELETE FROM reminders WHERE medical_record_id = $1`, [opts.recordId]);
  if (opts.followUpDate && opts.followUpDate >= new Date().toISOString().slice(0, 10)) {
    await client.query(
      `INSERT INTO reminders (
         family_member_id, created_by, reminder_type, title, notes, frequency_type, reminder_times,
         start_date, end_date, medical_record_id
       ) VALUES ($1, $2, $8, $3, $4, 'none', $5::time[], $6, $6, $7)`,
      [
        opts.memberId,
        opts.userId,
        (opts.recordType === 'vaccination' && opts.details?.vaccine?.name
          ? `Tiêm ${opts.details.vaccine.name} mũi ${(opts.details.vaccine.doseOrder || 1) + 1} tại ${opts.facility}`
          : `Tái khám tại ${opts.facility}`
        ).slice(0, 200),
        (opts.recordType === 'vaccination'
          ? ['Mang theo sổ/phiếu tiêm chủng.']
          : [opts.diagnosis ? `Chẩn đoán: ${opts.diagnosis}` : '', 'Mang theo sổ khám bệnh, đơn thuốc cũ và thẻ BHYT.']
        )
          .filter(Boolean)
          .join(' • '),
        ['07:30:00'],
        opts.followUpDate,
        opts.recordId,
        opts.recordType === 'vaccination' ? 'vaccination' : 'appointment',
      ]
    );
  }

  // 3. Phiếu tiêm chủng → ghi mũi đã tiêm vào Sổ tiêm chủng
  const vac = opts.details?.vaccine;
  const MARK = 'Ghi nhận từ bệnh án';
  const linked = await client.query(
    `SELECT id, notes FROM vaccine_schedules WHERE medical_record_id = $1`,
    [opts.recordId]
  );
  if (opts.recordType !== 'vaccination' || !vac?.name) {
    // Bỏ liên kết: mũi do bệnh án tạo thì xoá, mũi có sẵn trong lịch thì trả về trạng thái chưa tiêm
    for (const row of linked.rows) {
      if (String(row.notes || '').startsWith(MARK)) {
        await client.query(`DELETE FROM vaccine_schedules WHERE id = $1`, [row.id]);
      } else {
        await client.query(
          `UPDATE vaccine_schedules SET status = 'upcoming', administered_date = NULL, medical_record_id = NULL,
             updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
          [row.id]
        );
      }
    }
    return;
  }

  const doseOrder = vac.doseOrder || 1;
  const notes = `${MARK}${vac.reaction ? ` • Phản ứng sau tiêm: ${vac.reaction}` : ''}`;
  let targetId: string | null = linked.rows[0]?.id || null;
  if (!targetId) {
    // Ưu tiên đánh dấu mũi đang chờ tiêm có sẵn trong lịch (cùng bệnh / vắc-xin, cùng thứ tự mũi)
    const pending = await client.query(
      `SELECT id FROM vaccine_schedules
       WHERE family_member_id = $1 AND dose_order = $2 AND medical_record_id IS NULL
         AND status NOT IN ('completed', 'skipped')
         AND (disease_prevented ILIKE $3 OR vaccine_name ILIKE $4)
       ORDER BY scheduled_date ASC NULLS LAST LIMIT 1`,
      [opts.memberId, doseOrder, `%${vac.disease || vac.name}%`, `%${vac.name}%`]
    );
    targetId = pending.rows[0]?.id || null;
  }

  if (targetId) {
    await client.query(
      `UPDATE vaccine_schedules
       SET status = 'completed', administered_date = $2, administered_location = $3, batch_number = COALESCE($4, batch_number),
           medical_record_id = $5, updated_at = CURRENT_TIMESTAMP,
           notes = CASE WHEN notes IS NULL OR notes LIKE '${MARK}%' THEN $6 ELSE notes END
       WHERE id = $1`,
      [targetId, opts.examinationDate, opts.facility.slice(0, 200), vac.lotNumber || null, opts.recordId, notes]
    );
  } else {
    await client.query(
      `INSERT INTO vaccine_schedules (
         family_member_id, vaccine_name, disease_prevented, dose_order, dose_name, target_age_group,
         scheduled_date, status, administered_date, administered_location, batch_number, notes, medical_record_id
       ) VALUES ($1, $2, $3, $4, $5, 'Theo chỉ định', $6, 'completed', $6, $7, $8, $9, $10)`,
      [
        opts.memberId,
        vac.name,
        vac.disease || vac.name,
        doseOrder,
        `Mũi ${doseOrder}`,
        opts.examinationDate,
        opts.facility.slice(0, 200),
        vac.lotNumber || null,
        notes,
        opts.recordId,
      ]
    );
  }
};
