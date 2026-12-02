import { GoogleGenAI } from '@google/genai';
import { pool } from '../config/db';
import { formatVNDate, VN_DATE_RULE, vnDatesInText } from '../utils/vnDate';

/**
 * PHÂN TÍCH SỨC KHỎE CHỦ ĐỘNG (HEALTH INSIGHTS)
 *  1. Xu hướng sinh hiệu: hồi quy tuyến tính theo thời gian, so sánh nửa đầu/nửa sau kỳ, độ dao động,
 *     số lần vượt ngưỡng WHO/ADA → sinh cảnh báo & khuyến nghị.
 *  2. Tuân thủ dùng thuốc: so sánh số ngày cần uống theo lịch nhắc với nhật ký "Đã uống / Bỏ qua".
 * Phần tính toán là thuật toán xác định (không phụ thuộc AI) để kết quả ổn định & giải thích được;
 * Gemini (nếu có) chỉ viết đoạn tóm tắt dễ hiểu từ các số liệu đã tính.
 */

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 86400000;

/** Khoá ngày theo giờ Việt Nam (UTC+7) */
const vnDateKey = (d: Date): string => new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
const vnToday = (): string => vnDateKey(new Date());
const addDaysKey = (key: string, days: number): string => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;

const getAiClient = () => {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key && key.length > 20 ? new GoogleGenAI({ apiKey: key }) : null;
};

const generateShortText = async (prompt: string, timeoutMs = 12000): Promise<string | null> => {
  const client = getAiClient();
  if (!client) return null;
  for (const model of ['gemini-flash-latest', 'gemini-flash-lite-latest']) {
    try {
      const res: any = await Promise.race([
        client.models.generateContent({ model, contents: prompt, config: { temperature: 0.3, systemInstruction: VN_DATE_RULE } }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
      ]);
      const text = vnDatesInText(String(res?.text || '').trim());
      if (text) return text;
    } catch (e) {
      console.warn(`[Insights] ${model} lỗi:`, (e as Error).message?.slice(0, 150));
    }
  }
  return null;
};

// ==============================================================================
// 1. XU HƯỚNG SINH HIỆU
// ==============================================================================
export type MetricKey = 'systolic' | 'diastolic' | 'heart_rate' | 'glucose_fasting' | 'glucose' | 'spo2' | 'weight' | 'temperature';
export type TrendDirection = 'up' | 'down' | 'stable';
export type TrendAssessment = 'improving' | 'stable' | 'worsening' | 'insufficient';

export interface MetricTrend {
  key: MetricKey;
  label: string;
  unit: string;
  count: number;
  latest: number | null;
  latestAt: string | null;
  average: number | null;
  min: number | null;
  max: number | null;
  /** Thay đổi trung bình mỗi tuần theo hồi quy tuyến tính */
  slopePerWeek: number | null;
  /** Chênh lệch trung bình nửa sau so với nửa đầu kỳ */
  changeVsPrevious: number | null;
  /** Hệ số biến thiên (%) – đo độ dao động */
  variabilityPct: number | null;
  outOfRangeCount: number;
  direction: TrendDirection;
  assessment: TrendAssessment;
  normalRange: string;
  series: { date: string; value: number }[];
}

export interface TrendAlert {
  level: 'info' | 'warning' | 'danger';
  metric: MetricKey | 'general';
  title: string;
  detail: string;
  recommendation: string;
}

export interface VitalsTrendResult {
  memberId: string;
  memberName: string;
  periodDays: number;
  fromDate: string;
  toDate: string;
  totalMeasurements: number;
  metrics: MetricTrend[];
  alerts: TrendAlert[];
  overallStatus: 'good' | 'watch' | 'concern' | 'no_data';
  summary: string;
  isAiSummary: boolean;
  generatedAt: string;
}

interface MetricDef {
  key: MetricKey;
  label: string;
  unit: string;
  /** Chiều "tốt hơn" khi giá trị đang ngoài ngưỡng: lower = càng thấp càng tốt (trong giới hạn an toàn) */
  better: 'lower' | 'higher' | 'middle';
  low: number;
  high: number;
  normalRange: string;
  /** Ngưỡng thay đổi/tuần được coi là xu hướng rõ */
  slopeThreshold: number;
}

const METRICS: MetricDef[] = [
  { key: 'systolic', label: 'Huyết áp tâm thu', unit: 'mmHg', better: 'lower', low: 90, high: 139, normalRange: '90 – 139 mmHg', slopeThreshold: 3 },
  { key: 'diastolic', label: 'Huyết áp tâm trương', unit: 'mmHg', better: 'lower', low: 60, high: 89, normalRange: '60 – 89 mmHg', slopeThreshold: 2 },
  { key: 'heart_rate', label: 'Nhịp tim', unit: 'bpm', better: 'middle', low: 50, high: 100, normalRange: '50 – 100 bpm', slopeThreshold: 4 },
  { key: 'glucose_fasting', label: 'Đường huyết lúc đói', unit: 'mg/dL', better: 'lower', low: 70, high: 125, normalRange: '70 – 125 mg/dL', slopeThreshold: 5 },
  { key: 'glucose', label: 'Đường huyết sau ăn / bất kỳ', unit: 'mg/dL', better: 'lower', low: 70, high: 179, normalRange: '70 – 179 mg/dL', slopeThreshold: 8 },
  { key: 'spo2', label: 'SpO2', unit: '%', better: 'higher', low: 95, high: 100, normalRange: '≥ 95%', slopeThreshold: 0.7 },
  { key: 'weight', label: 'Cân nặng', unit: 'kg', better: 'middle', low: 0, high: 999, normalRange: 'Ổn định (dao động < 2%/tháng)', slopeThreshold: 0.5 },
  { key: 'temperature', label: 'Thân nhiệt', unit: '°C', better: 'middle', low: 36, high: 37.5, normalRange: '36.0 – 37.5 °C', slopeThreshold: 0.3 },
];

const linearSlopePerDay = (points: { t: number; v: number }[]): number => {
  const n = points.length;
  if (n < 2) return 0;
  const mt = points.reduce((s, p) => s + p.t, 0) / n;
  const mv = points.reduce((s, p) => s + p.v, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.t - mt) * (p.v - mv);
    den += (p.t - mt) ** 2;
  }
  return den === 0 ? 0 : num / den;
};

const toNum = (v: any): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const analyzeMetric = (def: MetricDef, raw: { at: Date; v: number }[]): MetricTrend => {
  const pts = raw.slice().sort((a, b) => a.at.getTime() - b.at.getTime());
  const base: MetricTrend = {
    key: def.key,
    label: def.label,
    unit: def.unit,
    count: pts.length,
    latest: pts.length ? pts[pts.length - 1].v : null,
    latestAt: pts.length ? pts[pts.length - 1].at.toISOString() : null,
    average: null,
    min: null,
    max: null,
    slopePerWeek: null,
    changeVsPrevious: null,
    variabilityPct: null,
    outOfRangeCount: 0,
    direction: 'stable',
    assessment: 'insufficient',
    normalRange: def.normalRange,
    series: pts.map((p) => ({ date: p.at.toISOString(), value: p.v })),
  };
  if (pts.length === 0) return base;

  const values = pts.map((p) => p.v);
  const avg = values.reduce((s, v) => s + v, 0) / values.length;
  const sd = Math.sqrt(values.reduce((s, v) => s + (v - avg) ** 2, 0) / values.length);
  base.average = round(avg);
  base.min = Math.min(...values);
  base.max = Math.max(...values);
  base.variabilityPct = avg ? round((sd / avg) * 100) : null;
  base.outOfRangeCount = def.key === 'weight' ? 0 : values.filter((v) => v < def.low || v > def.high).length;

  if (pts.length < 3) return base;

  const t0 = pts[0].at.getTime();
  const slopeDay = linearSlopePerDay(pts.map((p) => ({ t: (p.at.getTime() - t0) / DAY_MS, v: p.v })));
  // Kỳ quá ngắn (< 2 ngày) thì hồi quy không có ý nghĩa
  const spanDays = (pts[pts.length - 1].at.getTime() - t0) / DAY_MS;
  base.slopePerWeek = spanDays >= 2 ? round(slopeDay * 7, 2) : 0;

  const half = Math.floor(values.length / 2);
  const firstAvg = values.slice(0, half).reduce((s, v) => s + v, 0) / half;
  const secondAvg = values.slice(half).reduce((s, v) => s + v, 0) / (values.length - half);
  base.changeVsPrevious = round(secondAvg - firstAvg);

  const threshold = def.key === 'weight' ? Math.max(def.slopeThreshold, avg * 0.005) : def.slopeThreshold;
  const slope = base.slopePerWeek || 0;
  base.direction = slope > threshold ? 'up' : slope < -threshold ? 'down' : 'stable';

  if (base.direction === 'stable') {
    base.assessment = 'stable';
  } else if (def.better === 'lower') {
    // Huyết áp/đường huyết đi xuống chỉ là "cải thiện" khi chưa chạm ngưỡng thấp
    base.assessment =
      base.direction === 'down' ? (secondAvg < def.low ? 'worsening' : 'improving') : secondAvg > def.high * 0.95 ? 'worsening' : 'stable';
  } else if (def.better === 'higher') {
    base.assessment = base.direction === 'up' ? 'improving' : 'worsening';
  } else {
    const mid = (def.low + def.high) / 2;
    const movingAway = (base.direction === 'up' && secondAvg > mid) || (base.direction === 'down' && secondAvg < mid);
    base.assessment = def.key === 'weight' ? 'stable' : movingAway ? 'worsening' : 'improving';
  }
  return base;
};

const buildAlerts = (metrics: Record<MetricKey, MetricTrend>, recentDays = 7): TrendAlert[] => {
  const alerts: TrendAlert[] = [];
  const recentCut = Date.now() - recentDays * DAY_MS;
  const recent = (m: MetricTrend) => m.series.filter((p) => new Date(p.date).getTime() >= recentCut).map((p) => p.value);

  const sys = metrics.systolic;
  const dia = metrics.diastolic;
  if (sys.count > 0) {
    const r = recent(sys);
    if (r.some((v) => v >= 180) || recent(dia).some((v) => v >= 120)) {
      alerts.push({
        level: 'danger',
        metric: 'systolic',
        title: 'Huyết áp ở mức nguy hiểm',
        detail: `Có lần đo ≥ 180/120 mmHg trong ${recentDays} ngày qua (cao nhất ${Math.max(...r, 0)} mmHg).`,
        recommendation: 'Nghỉ ngơi, đo lại sau 5 phút. Nếu vẫn cao hoặc kèm đau ngực, khó thở, nhìn mờ, yếu tay chân → gọi 115 ngay.',
      });
    } else if (r.filter((v) => v >= 140).length >= 2 || (sys.average ?? 0) >= 140) {
      alerts.push({
        level: 'warning',
        metric: 'systolic',
        title: 'Huyết áp cao kéo dài',
        detail: `Huyết áp tâm thu trung bình ${sys.average} mmHg, ${r.filter((v) => v >= 140).length} lần ≥ 140 mmHg trong ${recentDays} ngày.`,
        recommendation: 'Giảm muối (< 5g/ngày), hạn chế rượu bia, uống thuốc huyết áp đúng giờ và đặt lịch tái khám tim mạch.',
      });
    }
    if (sys.direction === 'up' && sys.count >= 4 && (sys.slopePerWeek ?? 0) >= 3) {
      alerts.push({
        level: 'warning',
        metric: 'systolic',
        title: 'Huyết áp có xu hướng tăng',
        detail: `Tâm thu tăng trung bình ${sys.slopePerWeek} mmHg/tuần (nửa sau kỳ cao hơn ${sys.changeVsPrevious} mmHg).`,
        recommendation: 'Đo đều đặn sáng – tối cùng giờ để theo dõi sát, ghi chú thay đổi thuốc/sinh hoạt gần đây.',
      });
    }
    if (r.some((v) => v < 90)) {
      alerts.push({
        level: 'warning',
        metric: 'systolic',
        title: 'Có lần huyết áp thấp',
        detail: 'Huyết áp tâm thu dưới 90 mmHg trong tuần qua.',
        recommendation: 'Uống đủ nước, đứng dậy từ từ. Nếu choáng/ngất, báo bác sĩ để xem lại liều thuốc hạ áp.',
      });
    }
  }

  const gluF = metrics.glucose_fasting;
  const gluAll = [...metrics.glucose_fasting.series, ...metrics.glucose.series].map((p) => p.value);
  if (gluAll.some((v) => v < 70)) {
    alerts.push({
      level: 'danger',
      metric: 'glucose',
      title: 'Có cơn hạ đường huyết',
      detail: `Ghi nhận đường huyết < 70 mg/dL (thấp nhất ${Math.min(...gluAll)} mg/dL).`,
      recommendation: 'Khi run tay, vã mồ hôi: ăn ngay 15g đường nhanh (nửa ly nước ngọt), đo lại sau 15 phút. Báo bác sĩ điều chỉnh thuốc.',
    });
  }
  if (gluF.count >= 2 && (gluF.average ?? 0) >= 126) {
    alerts.push({
      level: 'warning',
      metric: 'glucose_fasting',
      title: 'Đường huyết lúc đói cao',
      detail: `Trung bình lúc đói ${gluF.average} mg/dL (ngưỡng đái tháo đường ≥ 126).`,
      recommendation: 'Giảm tinh bột nhanh & đồ ngọt, vận động 30 phút/ngày, xét nghiệm HbA1c khi tái khám.',
    });
  }
  if (gluF.count >= 4 && (gluF.variabilityPct ?? 0) >= 25) {
    alerts.push({
      level: 'warning',
      metric: 'glucose_fasting',
      title: 'Đường huyết dao động mạnh',
      detail: `Độ dao động ${gluF.variabilityPct}% (từ ${gluF.min} đến ${gluF.max} mg/dL).`,
      recommendation: 'Ăn uống đúng bữa, đều giờ; kiểm tra lại cách dùng thuốc/insulin và mang nhật ký đo đi khám.',
    });
  }

  const sp = metrics.spo2;
  if (sp.count > 0) {
    const r = recent(sp);
    if (r.some((v) => v < 92)) {
      alerts.push({
        level: 'danger',
        metric: 'spo2',
        title: 'SpO2 thấp',
        detail: `Có lần SpO2 < 92% (thấp nhất ${Math.min(...r)}%).`,
        recommendation: 'Ngồi nghỉ, đo lại ở ngón tay ấm. Nếu vẫn < 92% hoặc khó thở, tím môi → đến cơ sở y tế ngay.',
      });
    } else if (sp.direction === 'down' && sp.count >= 4) {
      alerts.push({
        level: 'warning',
        metric: 'spo2',
        title: 'SpO2 đang giảm dần',
        detail: `SpO2 giảm ${Math.abs(sp.slopePerWeek ?? 0)}%/tuần, trung bình ${sp.average}%.`,
        recommendation: 'Theo dõi triệu chứng hô hấp (ho, khó thở). Người có bệnh phổi/tim nên báo bác sĩ sớm.',
      });
    }
  }

  const hr = metrics.heart_rate;
  if (hr.count >= 3 && ((hr.average ?? 0) > 100 || (hr.average ?? 99) < 50)) {
    alerts.push({
      level: 'warning',
      metric: 'heart_rate',
      title: (hr.average ?? 0) > 100 ? 'Nhịp tim nghỉ nhanh' : 'Nhịp tim chậm',
      detail: `Nhịp tim trung bình ${hr.average} bpm.`,
      recommendation: 'Đo lúc nghỉ ngơi 5 phút. Nếu kèm hồi hộp, choáng, đau ngực → khám tim mạch (điện tâm đồ).',
    });
  }

  const w = metrics.weight;
  if (w.count >= 2 && w.min && w.max) {
    const first = w.series[0].value;
    const last = w.series[w.series.length - 1].value;
    const pct = ((last - first) / first) * 100;
    if (Math.abs(pct) >= 5) {
      alerts.push({
        level: 'warning',
        metric: 'weight',
        title: pct > 0 ? 'Tăng cân nhanh' : 'Sụt cân nhanh',
        detail: `Cân nặng thay đổi ${round(pct)}% (${first} → ${last} kg) trong kỳ theo dõi.`,
        recommendation:
          pct > 0
            ? 'Tăng cân nhanh kèm phù chân/khó thở có thể do giữ nước (tim, thận) — nên đi khám.'
            : 'Sụt cân không chủ ý > 5% cần được bác sĩ kiểm tra nguyên nhân.',
      });
    }
  }

  const tp = metrics.temperature;
  if (recent(tp).filter((v) => v >= 38).length >= 2) {
    alerts.push({
      level: recent(tp).some((v) => v >= 39.5) ? 'danger' : 'warning',
      metric: 'temperature',
      title: 'Sốt nhiều lần',
      detail: `${recent(tp).filter((v) => v >= 38).length} lần đo ≥ 38°C trong tuần qua.`,
      recommendation: 'Hạ sốt bằng Paracetamol đúng liều, bù nước. Sốt > 3 ngày hoặc ≥ 39.5°C cần đi khám.',
    });
  }

  const order = { danger: 0, warning: 1, info: 2 };
  return alerts.sort((a, b) => order[a.level] - order[b.level]);
};

export const analyzeVitalsTrend = async (memberId: string, periodDays = 30, withAiSummary = true): Promise<VitalsTrendResult> => {
  const days = Math.min(180, Math.max(7, Math.round(periodDays)));
  const memberRes = await pool.query(`SELECT display_name FROM family_members WHERE id = $1`, [memberId]);
  const memberName = memberRes.rows[0]?.display_name || 'Thành viên';

  const vitalsRes = await pool.query(
    `SELECT systolic_bp, diastolic_bp, heart_rate, blood_glucose, glucose_state, spo2, weight, temperature, measured_at
     FROM vital_signs
     WHERE family_member_id = $1 AND measured_at >= NOW() - ($2 || ' days')::interval
     ORDER BY measured_at ASC`,
    [memberId, String(days)]
  );

  const buckets: Record<MetricKey, { at: Date; v: number }[]> = {
    systolic: [], diastolic: [], heart_rate: [], glucose_fasting: [], glucose: [], spo2: [], weight: [], temperature: [],
  };
  for (const row of vitalsRes.rows) {
    const at = new Date(row.measured_at);
    const push = (k: MetricKey, v: number | null, min: number, max: number) => {
      if (v !== null && v >= min && v <= max) buckets[k].push({ at, v });
    };
    push('systolic', toNum(row.systolic_bp), 50, 280);
    push('diastolic', toNum(row.diastolic_bp), 30, 180);
    push('heart_rate', toNum(row.heart_rate), 25, 250);
    let glu = toNum(row.blood_glucose);
    if (glu !== null && glu < 35) glu = round(glu * 18, 0); // dữ liệu cũ nhập theo mmol/L
    push(row.glucose_state === 'fasting' ? 'glucose_fasting' : 'glucose', glu, 20, 700);
    push('spo2', toNum(row.spo2), 50, 100);
    push('weight', toNum(row.weight), 1, 300);
    push('temperature', toNum(row.temperature), 30, 45);
  }

  const metricMap = {} as Record<MetricKey, MetricTrend>;
  for (const def of METRICS) metricMap[def.key] = analyzeMetric(def, buckets[def.key]);
  const metrics = METRICS.map((d) => metricMap[d.key]).filter((m) => m.count > 0);
  const alerts = buildAlerts(metricMap);

  const overallStatus: VitalsTrendResult['overallStatus'] =
    vitalsRes.rows.length === 0
      ? 'no_data'
      : alerts.some((a) => a.level === 'danger')
        ? 'concern'
        : alerts.length > 0 || metrics.some((m) => m.assessment === 'worsening')
          ? 'watch'
          : 'good';

  const ruleSummary = (() => {
    if (vitalsRes.rows.length === 0) return `Chưa có số đo sinh hiệu nào của ${memberName} trong ${days} ngày qua. Hãy đo và ghi lại ít nhất 3 lần/tuần để AI theo dõi xu hướng.`;
    const parts: string[] = [];
    const trendWord = (m: MetricTrend) =>
      m.assessment === 'insufficient' ? 'chưa đủ dữ liệu xu hướng' : m.direction === 'up' ? 'đang tăng' : m.direction === 'down' ? 'đang giảm' : 'ổn định';
    for (const m of metrics.slice(0, 4)) parts.push(`${m.label} TB ${m.average} ${m.unit} (${trendWord(m)})`);
    const head = `Trong ${days} ngày qua ${memberName} có ${vitalsRes.rows.length} lần đo: ${parts.join('; ')}.`;
    if (alerts.length === 0) return `${head} Chưa phát hiện dấu hiệu bất thường, hãy duy trì thói quen đo đều đặn.`;
    return `${head} Cần chú ý: ${alerts.slice(0, 2).map((a) => a.title.toLowerCase()).join(', ')}.`;
  })();

  let summary = ruleSummary;
  let isAiSummary = false;
  if (withAiSummary && vitalsRes.rows.length >= 3) {
    const compact = metrics.map((m) => ({
      chiSo: m.label, soLan: m.count, trungBinh: m.average, thapNhat: m.min, caoNhat: m.max,
      xuHuongMoiTuan: m.slopePerWeek, vuotNguong: m.outOfRangeCount, danhGia: m.assessment, nguongBinhThuong: m.normalRange,
    }));
    const ai = await generateShortText(
      `Bạn là bác sĩ gia đình. Viết nhận xét NGẮN (tối đa 4 câu, tiếng Việt, giọng ân cần, không dùng markdown) về xu hướng sinh hiệu ${days} ngày của "${memberName}" dựa CHÍNH XÁC trên số liệu sau, không bịa thêm số:
${JSON.stringify(compact)}
Cảnh báo hệ thống đã phát hiện: ${JSON.stringify(alerts.map((a) => a.title))}.
Nêu điều đáng chú ý nhất và 1-2 việc nên làm. Không chẩn đoán bệnh. Không mở đầu bằng lời chào, không dùng đại từ xưng hô (chú/bác/anh/chị/ông/bà/em); nhắc tới người bệnh bằng họ tên.`
    );
    if (ai) {
      summary = ai.replace(/[*#]/g, '').trim();
      isAiSummary = true;
    }
  }

  return {
    memberId,
    memberName,
    periodDays: days,
    fromDate: addDaysKey(vnToday(), -days),
    toDate: vnToday(),
    totalMeasurements: vitalsRes.rows.length,
    metrics,
    alerts,
    overallStatus,
    summary,
    isAiSummary,
    generatedAt: new Date().toISOString(),
  };
};

// ==============================================================================
// 2. TUÂN THỦ DÙNG THUỐC
// ==============================================================================
export interface MedicationAdherenceItem {
  reminderId: string;
  title: string;
  reminderTimes: string[];
  expectedDays: number;
  takenDays: number;
  skippedDays: number;
  missedDays: number;
  adherenceRate: number; // 0-100
  currentStreak: number; // số ngày liên tiếp gần nhất đã uống
  lastTakenAt: string | null;
  missedDates: string[];
}

export interface AdherenceReport {
  memberId: string;
  memberName: string;
  periodDays: number;
  fromDate: string;
  toDate: string;
  overallRate: number | null;
  rating: 'excellent' | 'good' | 'fair' | 'poor' | 'no_data';
  ratingLabel: string;
  totals: { expected: number; taken: number; skipped: number; missed: number };
  weekly: { weekStart: string; expected: number; taken: number; rate: number | null }[];
  daily: { date: string; expected: number; taken: number; skipped: number }[];
  medications: MedicationAdherenceItem[];
  insights: string[];
  aiAdvice: string | null;
  generatedAt: string;
}

const dateOnly = (v: any): string | null => {
  if (!v) return null;
  if (v instanceof Date) return vnDateKey(v);
  const s = String(v);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
};

/** Nhắc nhở có hiệu lực vào ngày `key` (YYYY-MM-DD) hay không — cùng logic với mobile (utils/datetime.ts). */
const isActiveOnDay = (r: any, key: string): boolean => {
  const start = dateOnly(r.start_date) || dateOnly(r.created_at);
  const end = dateOnly(r.end_date);
  const freq = r.frequency_type || 'daily';
  if (freq === 'none') return key === (start || end);
  if (start && key < start) return false;
  if (end && key > end) return false;
  const [y, m, d] = key.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (freq === 'daily') return true;
  if (freq === 'weekly') {
    if (!start) return false;
    const [sy, sm, sd] = start.split('-').map(Number);
    return new Date(Date.UTC(sy, sm - 1, sd)).getUTCDay() === dow;
  }
  if (freq === 'monthly') return start ? Number(start.slice(8, 10)) === d : false;
  if (freq === 'custom') return Array.isArray(r.custom_days) && r.custom_days.map(Number).includes(dow);
  return true;
};

const RATING = (rate: number | null): { rating: AdherenceReport['rating']; label: string } => {
  if (rate === null) return { rating: 'no_data', label: 'Chưa có lịch uống thuốc' };
  if (rate >= 90) return { rating: 'excellent', label: 'Rất tốt' };
  if (rate >= 80) return { rating: 'good', label: 'Tốt' };
  if (rate >= 60) return { rating: 'fair', label: 'Cần cải thiện' };
  return { rating: 'poor', label: 'Kém – dễ giảm hiệu quả điều trị' };
};

export const computeMedicationAdherence = async (memberId: string, periodDays = 30, withAiAdvice = true): Promise<AdherenceReport> => {
  const days = Math.min(90, Math.max(7, Math.round(periodDays)));
  const today = vnToday();
  const fromDate = addDaysKey(today, -(days - 1));

  const memberRes = await pool.query(`SELECT display_name FROM family_members WHERE id = $1`, [memberId]);
  const memberName = memberRes.rows[0]?.display_name || 'Thành viên';

  const remRes = await pool.query(
    `SELECT id, title, frequency_type, reminder_times, start_date, end_date, custom_days, is_active, created_at
     FROM reminders
     WHERE family_member_id = $1 AND reminder_type = 'medication'`,
    [memberId]
  );
  const reminders = remRes.rows;
  const ids = reminders.map((r: any) => r.id);
  const logsRes = ids.length
    ? await pool.query(
        `SELECT reminder_id, scheduled_time, status, action_time
         FROM reminder_logs
         WHERE reminder_id = ANY($1::uuid[]) AND scheduled_time >= NOW() - ($2 || ' days')::interval - INTERVAL '1 day'`,
        [ids, String(days)]
      )
    : { rows: [] as any[] };

  // Gộp log theo (nhắc nhở, ngày VN). Lịch uống được xác nhận theo ngày trên app, nên "completed" thắng "skipped".
  const logByKey = new Map<string, { status: string; at: Date }>();
  for (const l of logsRes.rows) {
    const key = `${l.reminder_id}|${vnDateKey(new Date(l.scheduled_time))}`;
    const prev = logByKey.get(key);
    if (!prev || (prev.status !== 'completed' && l.status === 'completed')) {
      logByKey.set(key, { status: l.status, at: new Date(l.action_time || l.scheduled_time) });
    }
  }

  const nowVn = new Date(Date.now() + VN_OFFSET_MS);
  const nowMinutes = nowVn.getUTCHours() * 60 + nowVn.getUTCMinutes();
  const dailyMap = new Map<string, { expected: number; taken: number; skipped: number }>();
  const medications: MedicationAdherenceItem[] = [];

  for (const r of reminders) {
    const times: string[] = (Array.isArray(r.reminder_times) ? r.reminder_times : [])
      .map((t: any) => String(t).slice(0, 5))
      .sort();
    const firstMinutes = times.length ? Number(times[0].slice(0, 2)) * 60 + Number(times[0].slice(3, 5)) : 8 * 60;
    const item: MedicationAdherenceItem = {
      reminderId: r.id, title: r.title, reminderTimes: times,
      expectedDays: 0, takenDays: 0, skippedDays: 0, missedDays: 0,
      adherenceRate: 0, currentStreak: 0, lastTakenAt: null, missedDates: [],
    };
    const takenSeq: boolean[] = [];

    for (let i = 0; i < days; i++) {
      const key = addDaysKey(fromDate, i);
      if (!isActiveOnDay(r, key)) continue;
      const log = logByKey.get(`${r.id}|${key}`);
      // Lịch bị tắt: chỉ tính những ngày đã có nhật ký
      if (r.is_active === false && !log) continue;
      // Hôm nay: chưa tới giờ uống đầu tiên và chưa ghi nhận thì chưa tính
      if (key === today && !log && nowMinutes < firstMinutes + 60) continue;

      item.expectedDays++;
      const d = dailyMap.get(key) || { expected: 0, taken: 0, skipped: 0 };
      d.expected++;
      if (log?.status === 'completed') {
        item.takenDays++;
        d.taken++;
        takenSeq.push(true);
        if (!item.lastTakenAt || log.at.toISOString() > item.lastTakenAt) item.lastTakenAt = log.at.toISOString();
      } else if (log?.status === 'skipped') {
        item.skippedDays++;
        d.skipped++;
        takenSeq.push(false);
      } else {
        item.missedDays++;
        item.missedDates.push(key);
        // Hôm nay chưa xác nhận thì không làm đứt chuỗi ngày liên tiếp
        if (key !== today) takenSeq.push(false);
      }
      dailyMap.set(key, d);
    }
    if (item.expectedDays === 0) continue;
    item.adherenceRate = Math.round((item.takenDays / item.expectedDays) * 100);
    for (let i = takenSeq.length - 1; i >= 0 && takenSeq[i]; i--) item.currentStreak++;
    item.missedDates = item.missedDates.slice(-7);
    medications.push(item);
  }

  medications.sort((a, b) => a.adherenceRate - b.adherenceRate);
  const totals = medications.reduce(
    (t, m) => ({ expected: t.expected + m.expectedDays, taken: t.taken + m.takenDays, skipped: t.skipped + m.skippedDays, missed: t.missed + m.missedDays }),
    { expected: 0, taken: 0, skipped: 0, missed: 0 }
  );
  const overallRate = totals.expected > 0 ? Math.round((totals.taken / totals.expected) * 100) : null;
  const { rating, label } = RATING(overallRate);

  const daily = Array.from({ length: days }, (_, i) => {
    const date = addDaysKey(fromDate, i);
    const d = dailyMap.get(date) || { expected: 0, taken: 0, skipped: 0 };
    return { date, ...d };
  });

  const weekly: AdherenceReport['weekly'] = [];
  // Chia tuần ngược từ hôm nay để tuần gần nhất luôn đủ 7 ngày
  const chunks: (typeof daily)[] = [];
  for (let end = daily.length; end > 0; end -= 7) chunks.unshift(daily.slice(Math.max(0, end - 7), end));
  for (const chunk of chunks) {
    const expected = chunk.reduce((s, d) => s + d.expected, 0);
    const taken = chunk.reduce((s, d) => s + d.taken, 0);
    weekly.push({ weekStart: chunk[0].date, expected, taken, rate: expected ? Math.round((taken / expected) * 100) : null });
  }
  // Bỏ các tuần đầu chưa có lịch uống thuốc
  while (weekly.length > 1 && weekly[0].expected === 0) weekly.shift();

  // Nhận định tự động
  const insights: string[] = [];
  if (overallRate === null) {
    insights.push('Chưa có lịch nhắc uống thuốc nào trong kỳ. Thêm thuốc từ đơn thuốc hoặc Lịch nhắc để theo dõi tuân thủ.');
  } else {
    insights.push(`Tỉ lệ uống thuốc đúng lịch ${days} ngày qua: ${overallRate}% (${label}).`);
    const worst = medications.find((m) => m.adherenceRate < 80);
    if (worst) insights.push(`"${worst.title}" mới uống ${worst.takenDays}/${worst.expectedDays} ngày (${worst.adherenceRate}%).`);
    const best = [...medications].sort((a, b) => b.currentStreak - a.currentStreak)[0];
    if (best && best.currentStreak >= 3) insights.push(`Đang duy trì ${best.currentStreak} ngày liên tiếp với "${best.title}" — rất tốt!`);
    const ratedWeeks = weekly.filter((w) => w.rate !== null);
    if (ratedWeeks.length >= 2) {
      const last = ratedWeeks[ratedWeeks.length - 1].rate as number;
      const prev = ratedWeeks[ratedWeeks.length - 2].rate as number;
      if (last - prev >= 10) insights.push(`Tuần gần nhất cải thiện ${last - prev}% so với tuần trước.`);
      if (prev - last >= 10) insights.push(`Tuần gần nhất giảm ${prev - last}% so với tuần trước — dễ quên thuốc hơn.`);
    }
    // Ngày trong tuần hay quên nhất
    const missByDow = [0, 0, 0, 0, 0, 0, 0];
    const expByDow = [0, 0, 0, 0, 0, 0, 0];
    for (const d of daily) {
      const [y, m, dd] = d.date.split('-').map(Number);
      const dow = new Date(Date.UTC(y, m - 1, dd)).getUTCDay();
      expByDow[dow] += d.expected;
      missByDow[dow] += d.expected - d.taken;
    }
    const names = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
    let worstDow = -1;
    let worstRate = 0;
    expByDow.forEach((e, i) => {
      if (e >= 2 && missByDow[i] / e > worstRate) {
        worstRate = missByDow[i] / e;
        worstDow = i;
      }
    });
    if (worstDow >= 0 && worstRate >= 0.4) insights.push(`Hay quên thuốc nhất vào ${names[worstDow]} (bỏ lỡ ${Math.round(worstRate * 100)}%).`);
    if (totals.missed > 0 && totals.missed >= totals.skipped * 2) {
      insights.push('Phần lớn liều bị lỡ là do chưa bấm xác nhận — hãy bấm "Đã uống" ngay khi uống để số liệu chính xác.');
    }
  }

  let aiAdvice: string | null = null;
  if (withAiAdvice && overallRate !== null && overallRate < 90) {
    aiAdvice = await generateShortText(
      `Bạn là dược sĩ tư vấn tuân thủ điều trị. Người bệnh "${memberName}" có tỉ lệ uống thuốc đúng lịch ${overallRate}% trong ${days} ngày.
Chi tiết: ${JSON.stringify(medications.map((m) => ({ thuoc: m.title, gio: m.reminderTimes, tiLe: m.adherenceRate, boLo: m.missedDays, boQua: m.skippedDays })))}.
Nhận định: ${insights.join(' ')}
Viết 2-3 câu tiếng Việt (không markdown) gợi ý mẹo cụ thể giúp uống thuốc đều hơn, nhắc hậu quả của việc bỏ liều với loại thuốc liên quan nếu rõ ràng. Không thay đổi chỉ định của bác sĩ. Không mở đầu bằng lời chào, không dùng đại từ xưng hô (chú/bác/anh/chị/ông/bà/em); nhắc tới người bệnh bằng họ tên.`
    );
    if (aiAdvice) aiAdvice = aiAdvice.replace(/[*#]/g, '').trim();
  }

  return {
    memberId, memberName, periodDays: days, fromDate, toDate: today,
    overallRate, rating, ratingLabel: label, totals, weekly, daily, medications, insights, aiAdvice,
    generatedAt: new Date().toISOString(),
  };
};

// ==============================================================================
// 3. NGỮ CẢNH SỨC KHỎE ĐẦY ĐỦ CHO TRỢ LÝ AI (thuốc đang dùng, tiêm chủng, xu hướng, tuân thủ)
// ==============================================================================
export const buildMemberHealthContext = async (memberId: string): Promise<{ text: string; memberName: string; sources: string[] }> => {
  const sources: string[] = [];
  const lines: string[] = [];

  const memberRes = await pool.query(
    `SELECT fm.display_name, fm.relationship, COALESCE(fm.date_of_birth, u.date_of_birth) AS dob,
            u.gender, u.blood_type, u.allergies, u.underlying_conditions
     FROM family_members fm LEFT JOIN users u ON fm.user_id = u.id
     WHERE fm.id = $1`,
    [memberId]
  );
  const m = memberRes.rows[0];
  if (!m) return { text: 'Chưa có dữ liệu hồ sơ.', memberName: 'Thành viên', sources };

  let age = '';
  if (m.dob) {
    const dob = new Date(m.dob);
    const years = Math.floor((Date.now() - dob.getTime()) / (365.25 * DAY_MS));
    age = years >= 1 ? `${years} tuổi` : `${Math.max(0, Math.floor((Date.now() - dob.getTime()) / (30.44 * DAY_MS)))} tháng tuổi`;
  }
  lines.push(
    `Bệnh nhân: ${m.display_name} (${m.relationship || 'thành viên'}${age ? `, ${age}` : ''}${m.gender ? `, ${m.gender === 'male' ? 'nam' : m.gender === 'female' ? 'nữ' : m.gender}` : ''}${m.blood_type ? `, nhóm máu ${m.blood_type}` : ''}).`
  );
  lines.push(`Dị ứng: ${m.allergies || 'không ghi nhận'}. Bệnh nền: ${m.underlying_conditions || 'không ghi nhận'}.`);
  sources.push('Hồ sơ cá nhân');

  const [medsRes, recRes, vacRes] = await Promise.all([
    pool.query(
      `SELECT title, reminder_times, end_date FROM reminders
       WHERE family_member_id = $1 AND reminder_type = 'medication' AND is_active = TRUE
         AND (end_date IS NULL OR end_date >= CURRENT_DATE)
       ORDER BY created_at DESC LIMIT 12`,
      [memberId]
    ),
    pool.query(
      `SELECT examination_date, medical_facility, preliminary_diagnosis, doctor_conclusion
       FROM medical_records WHERE family_member_id = $1 ORDER BY examination_date DESC LIMIT 3`,
      [memberId]
    ),
    pool.query(
      `SELECT disease_prevented, dose_name, scheduled_date, status, administered_date
       FROM vaccine_schedules
       WHERE family_member_id = $1
         AND ((status <> 'completed' AND status <> 'skipped' AND scheduled_date <= CURRENT_DATE + INTERVAL '60 days')
              OR (status = 'completed' AND administered_date >= CURRENT_DATE - INTERVAL '365 days'))
       ORDER BY scheduled_date ASC LIMIT 8`,
      [memberId]
    ).catch(() => ({ rows: [] as any[] })),
  ]);

  if (medsRes.rows.length) {
    lines.push(
      `Thuốc đang dùng: ${medsRes.rows
        .map((r: any) => `${r.title} (${(r.reminder_times || []).map((t: any) => String(t).slice(0, 5)).join(', ')})`)
        .join('; ')}.`
    );
    sources.push('Lịch uống thuốc');
  } else {
    lines.push('Thuốc đang dùng: không có lịch uống thuốc nào đang hiệu lực.');
  }

  if (recRes.rows.length) {
    lines.push(
      `Bệnh án gần đây: ${recRes.rows
        .map((r: any) => `${formatVNDate(r.examination_date)} tại ${r.medical_facility || '?'}: ${r.preliminary_diagnosis || r.doctor_conclusion || 'không ghi chẩn đoán'}`)
        .join('; ')}.`
    );
    sources.push('Bệnh án');
  }

  // Chỉ số xét nghiệm gần nhất (có cấu trúc) + lịch hẹn tái khám sắp tới
  const [labRes, followRes] = await Promise.all([
    pool.query(
      `SELECT lr.test_name, lr.result_value, lr.unit, lr.reference_range, lr.flag, mr.examination_date
       FROM lab_results lr JOIN medical_records mr ON mr.id = lr.medical_record_id
       WHERE mr.family_member_id = $1 AND mr.examination_date >= CURRENT_DATE - INTERVAL '365 days'
       ORDER BY mr.examination_date DESC, lr.sort_order ASC LIMIT 20`,
      [memberId]
    ).catch(() => ({ rows: [] as any[] })),
    pool.query(
      `SELECT follow_up_date, medical_facility, department FROM medical_records
       WHERE family_member_id = $1 AND follow_up_date >= CURRENT_DATE
       ORDER BY follow_up_date ASC LIMIT 3`,
      [memberId]
    ).catch(() => ({ rows: [] as any[] })),
  ]);
  if (labRes.rows.length) {
    const flagText = (f: string) => (f === 'high' ? ' (CAO)' : f === 'low' ? ' (THẤP)' : '');
    lines.push(
      `Kết quả xét nghiệm gần đây: ${labRes.rows
        .map((r: any) => `${formatVNDate(r.examination_date)} ${r.test_name} ${r.result_value}${r.unit ? ' ' + r.unit : ''}${r.reference_range ? ` [tham chiếu ${r.reference_range}]` : ''}${flagText(r.flag)}`)
        .join('; ')}.`
    );
    sources.push('Kết quả xét nghiệm');
  }
  if (followRes.rows.length) {
    lines.push(
      `Lịch hẹn tái khám: ${followRes.rows
        .map((r: any) => `${formatVNDate(r.follow_up_date)} tại ${r.medical_facility}${r.department ? ` (${r.department})` : ''}`)
        .join('; ')}.`
    );
  }

  if (vacRes.rows.length) {
    const due = vacRes.rows.filter((v: any) => v.status !== 'completed');
    const done = vacRes.rows.filter((v: any) => v.status === 'completed');
    if (due.length) lines.push(`Mũi tiêm sắp tới/quá hạn: ${due.map((v: any) => `${v.disease_prevented} ${v.dose_name} (${formatVNDate(v.scheduled_date)})`).join('; ')}.`);
    if (done.length) lines.push(`Đã tiêm trong 12 tháng: ${done.map((v: any) => `${v.disease_prevented} ${v.dose_name}`).join('; ')}.`);
    sources.push('Sổ tiêm chủng');
  }

  try {
    const trend = await analyzeVitalsTrend(memberId, 30, false);
    if (trend.totalMeasurements > 0) {
      lines.push(
        `Sinh hiệu 30 ngày (${trend.totalMeasurements} lần đo): ${trend.metrics
          .map((x) => `${x.label} TB ${x.average} ${x.unit}, gần nhất ${x.latest}${x.direction !== 'stable' ? `, xu hướng ${x.direction === 'up' ? 'tăng' : 'giảm'} ${Math.abs(x.slopePerWeek || 0)}/tuần` : ''}`)
          .join('; ')}.`
      );
      if (trend.alerts.length) lines.push(`Cảnh báo sinh hiệu: ${trend.alerts.map((a) => a.title).join('; ')}.`);
      sources.push('Xu hướng sinh hiệu 30 ngày');
    }
  } catch {}

  try {
    const adh = await computeMedicationAdherence(memberId, 14, false);
    if (adh.overallRate !== null) {
      lines.push(`Tuân thủ uống thuốc 14 ngày: ${adh.overallRate}% (${adh.ratingLabel}).`);
      sources.push('Nhật ký uống thuốc');
    }
  } catch {}

  return { text: lines.join('\n'), memberName: m.display_name, sources };
};

// ==============================================================================
// ĐỐI CHIẾU KẾT QUẢ KHÁM ĐỊNH KỲ VÀ XÉT NGHIỆM QUA CÁC LẦN
// ==============================================================================

export interface PeriodicReviewResult {
  visits: number;
  summary: string | null;
}

/**
 * Gom các lần khám định kỳ và xét nghiệm của thành viên (tối đa 6 lần gần nhất),
 * nhờ AI so sánh để cho biết chỉ số nào cải thiện, chỉ số nào đang có nguy cơ.
 */
export const reviewPeriodicExams = async (memberId: string): Promise<PeriodicReviewResult> => {
  const memberRes = await pool.query(
    `SELECT fm.display_name, COALESCE(fm.date_of_birth, u.date_of_birth) AS dob, u.gender
     FROM family_members fm LEFT JOIN users u ON u.id = fm.user_id WHERE fm.id = $1`,
    [memberId]
  );
  const member = memberRes.rows[0];
  const recRes = await pool.query(
    `SELECT id, record_type, examination_date, medical_facility, reason_for_visit,
            preliminary_diagnosis, doctor_conclusion, details
     FROM medical_records
     WHERE family_member_id = $1
       AND (record_type IN ('periodic_exam', 'lab_test')
            OR record_type ILIKE '%định kỳ%' OR record_type ILIKE '%tổng quát%' OR record_type ILIKE '%xét nghiệm%')
     ORDER BY examination_date DESC
     LIMIT 6`,
    [memberId]
  );
  const records = recRes.rows.reverse();
  if (records.length === 0) return { visits: 0, summary: null };

  const labRes = await pool.query(
    `SELECT medical_record_id, test_name, result_value, unit, reference_range, flag
     FROM lab_results WHERE medical_record_id = ANY($1::uuid[]) ORDER BY sort_order, test_name`,
    [records.map((r: any) => r.id)]
  );

  const blocks = records.map((r: any, i: number) => {
    const labs = labRes.rows.filter((l: any) => l.medical_record_id === r.id);
    const v = r.details?.visitVitals || {};
    const vitals = [
      v.systolicBp && v.diastolicBp ? `huyết áp ${v.systolicBp}/${v.diastolicBp} mmHg` : '',
      v.pulse ? `mạch ${v.pulse} lần/phút` : '',
      v.weight ? `cân nặng ${v.weight} kg` : '',
      v.temperature ? `nhiệt độ ${v.temperature} độ C` : '',
      v.spo2 ? `SpO2 ${v.spo2}%` : '',
    ].filter(Boolean);
    const labLines = labs.map(
      (l: any) =>
        `  - ${l.test_name}: ${l.result_value}${l.unit ? ' ' + l.unit : ''}${l.reference_range ? ` (tham chiếu ${l.reference_range})` : ''}${
          l.flag === 'high' ? ' [cao]' : l.flag === 'low' ? ' [thấp]' : ''
        }`
    );
    return [
      `Lần ${i + 1} - ngày ${formatVNDate(r.examination_date)} tại ${r.medical_facility || 'không rõ'} (${
        r.record_type === 'lab_test' || /xét nghiệm/i.test(r.record_type) ? 'xét nghiệm' : 'khám định kỳ'
      })`,
      vitals.length ? `  Sinh hiệu: ${vitals.join(', ')}` : '',
      r.preliminary_diagnosis ? `  Chẩn đoán: ${r.preliminary_diagnosis}` : '',
      r.doctor_conclusion ? `  Kết luận bác sĩ: ${r.doctor_conclusion}` : '',
      labLines.length ? `  Xét nghiệm:\n${labLines.join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  });

  const age = member?.dob ? Math.floor((Date.now() - new Date(member.dob).getTime()) / (365.25 * 86400000)) : null;
  const prompt = `Bạn là bác sĩ nội khoa đọc kết quả khám sức khỏe định kỳ cho gia đình người Việt.
Người khám: ${member?.display_name || 'thành viên'}${age !== null ? `, ${age} tuổi` : ''}${member?.gender ? `, giới tính ${member.gender === 'male' ? 'nam' : member.gender === 'female' ? 'nữ' : member.gender}` : ''}.
Dưới đây là kết quả ${records.length} lần khám định kỳ và xét nghiệm, xếp từ cũ đến mới:

${blocks.join('\n\n')}

Hãy đối chiếu các lần với nhau và trả lời bằng tiếng Việt dễ hiểu, gọn, theo đúng 4 mục với tiêu đề in đậm:
**Tổng quan**: 1 đến 2 câu nhận xét chung sức khỏe đang cải thiện, ổn định hay xấu đi.
**Chỉ số cải thiện**: liệt kê từng chỉ số tốt lên, nêu giá trị lần trước và lần gần nhất.
**Chỉ số cần chú ý**: chỉ số vượt ngưỡng tham chiếu hoặc đang xấu dần, nêu nguy cơ có thể gặp (ví dụ tiểu đường, gan nhiễm mỡ, rối loạn mỡ máu).
**Lời khuyên**: 2 đến 4 việc nên làm, có nói rõ khi nào nên đi khám lại.
Chỉ dựa vào số liệu được cung cấp, không bịa thêm chỉ số. Nếu chỉ có 1 lần khám thì nói rõ chưa đủ dữ liệu để so sánh xu hướng và chỉ nhận xét lần đó. Không thay thế chẩn đoán của bác sĩ.`;

  const summary = await generateShortText(prompt, 30000);
  return { visits: records.length, summary };
};
