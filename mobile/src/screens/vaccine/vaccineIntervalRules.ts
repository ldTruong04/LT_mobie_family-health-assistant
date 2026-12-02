/**
 * QUY TẮC GIÃN CÁCH GIỮA CÁC MŨI TIÊM & THỜI GIAN BẢO VỆ CỦA VẮC-XIN
 *
 * Tham khảo: Lịch TCMR Bộ Y tế Việt Nam, khuyến cáo WHO / CDC (Minimum Ages and Intervals).
 * Giá trị chỉ mang tính tham khảo cho người dùng gia đình — luôn ưu tiên chỉ định của bác sĩ.
 *
 * LƯU Ý: File này được dùng chung cho mobile (mobile/src/screens/vaccine) và backend
 * (backend/src/utils). Khi sửa một bên, hãy chép y nguyên sang bên còn lại.
 */

export interface VaccineIntervalRule {
  key: string;
  label: string;
  /** Từ khoá (đã bỏ dấu, chữ thường) để nhận diện bệnh / tên vắc-xin */
  keywords: string[];
  /** Khoảng cách TỐI THIỂU (ngày) từ mũi n → n+1. Phần tử cuối được dùng cho các mũi sau đó. */
  minIntervalsDays: number[];
  /** Khoảng cách KHUYẾN NGHỊ (ngày) từ mũi n → n+1 (dùng để gợi ý ngày hẹn). */
  recommendedIntervalsDays: number[];
  /** Số mũi cơ bản của phác đồ */
  totalDoses: number;
  /** Mô tả thời gian bảo vệ / hiệu lực sau khi tiêm đủ */
  protection: string;
  /** Nhắc lại định kỳ (ngày) sau mũi cuối, nếu có */
  boosterDays?: number;
  boosterText?: string;
  /** Mô tả phác đồ ngắn gọn để hiển thị */
  scheduleText: string;
}

export const DEFAULT_MIN_INTERVAL_DAYS = 28;

export const VACCINE_INTERVAL_RULES: VaccineIntervalRule[] = [
  {
    key: 'dai',
    label: 'Dại',
    keywords: ['dai', 'rabies', 'verorab', 'abhayrab', 'indirab', 'speeda'],
    minIntervalsDays: [3, 4, 7, 14],
    recommendedIntervalsDays: [3, 4, 7, 14],
    totalDoses: 5,
    protection: 'Kháng thể bảo vệ khoảng 1–2 năm; nếu bị cắn lại cần tiêm nhắc theo chỉ định.',
    scheduleText: 'Sau phơi nhiễm: ngày 0 – 3 – 7 – 14 – 28. Dự phòng trước phơi nhiễm: ngày 0 – 7 – 21/28.',
  },
  {
    key: 'cum',
    label: 'Cúm mùa',
    keywords: ['cum', 'influenza', 'flu', 'vaxigrip', 'influvac', 'ivacflu'],
    minIntervalsDays: [28],
    recommendedIntervalsDays: [28],
    totalDoses: 1,
    protection: 'Hiệu lực bảo vệ khoảng 6–12 tháng (chủng virus thay đổi mỗi năm).',
    boosterDays: 365,
    boosterText: 'Tiêm nhắc 1 mũi mỗi năm, tốt nhất trước mùa cúm.',
    scheduleText: 'Trẻ 6 tháng – 8 tuổi tiêm lần đầu: 2 mũi cách nhau ≥ 4 tuần. Sau đó 1 mũi/năm.',
  },
  {
    key: 'covid',
    label: 'COVID-19',
    keywords: ['covid', 'sars-cov', 'pfizer covid', 'moderna', 'astrazeneca', 'comirnaty'],
    minIntervalsDays: [21, 56],
    recommendedIntervalsDays: [28, 120],
    totalDoses: 2,
    protection: 'Bảo vệ khỏi bệnh nặng giảm dần sau khoảng 6–12 tháng.',
    boosterDays: 365,
    boosterText: 'Tiêm nhắc theo khuyến cáo hằng năm cho nhóm nguy cơ.',
    scheduleText: 'Mũi cơ bản cách nhau 3–8 tuần, mũi nhắc theo hướng dẫn của Bộ Y tế.',
  },
  {
    key: 'viem_gan_b',
    label: 'Viêm gan B',
    keywords: ['viem gan b', 'hepatitis b', 'engerix', 'euvax', 'heberbiovac', 'gene-hbvax', 'hbvax'],
    minIntervalsDays: [28, 56],
    recommendedIntervalsDays: [30, 150],
    totalDoses: 3,
    protection: 'Tiêm đủ 3 mũi bảo vệ lâu dài (≥ 20 năm, có thể suốt đời).',
    boosterText: 'Không cần nhắc thường quy; xét nghiệm anti-HBs, tiêm nhắc nếu < 10 mIU/ml.',
    scheduleText: 'Phác đồ 0 – 1 – 6 tháng (mũi 3 cách mũi 1 tối thiểu 16 tuần).',
  },
  {
    key: 'viem_gan_a',
    label: 'Viêm gan A',
    keywords: ['viem gan a', 'hepatitis a', 'avaxim', 'havrix'],
    minIntervalsDays: [180],
    recommendedIntervalsDays: [180],
    totalDoses: 2,
    protection: 'Tiêm đủ 2 mũi bảo vệ ít nhất 20–25 năm.',
    scheduleText: 'Mũi 2 cách mũi 1 từ 6–12 tháng (Twinrix A+B: 0 – 1 – 6 tháng).',
  },
  {
    key: 'hpv',
    label: 'HPV',
    keywords: ['hpv', 'gardasil', 'cervarix', 'ung thu co tu cung'],
    minIntervalsDays: [28, 84],
    recommendedIntervalsDays: [60, 120],
    totalDoses: 3,
    protection: 'Bảo vệ lâu dài (dữ liệu theo dõi > 10 năm), chưa cần tiêm nhắc.',
    scheduleText: '9–14 tuổi: 2 mũi cách 6–12 tháng. Từ 15 tuổi: 0 – 2 – 6 tháng.',
  },
  {
    key: 'bach_hau_ho_ga',
    label: 'Bạch hầu – Ho gà – Uốn ván (phối hợp)',
    keywords: ['bach hau', 'ho ga', 'hexaxim', 'infanrix', 'pentaxim', 'tetraxim', 'adacel', 'boostrix', 'dtp', 'tdap', '6 trong 1', '5 trong 1', '4 trong 1', 'quinvaxem', 'combe five'],
    minIntervalsDays: [28, 28, 180],
    recommendedIntervalsDays: [30, 30, 365],
    totalDoses: 4,
    protection: 'Miễn dịch giảm dần sau 5–10 năm.',
    boosterDays: 3650,
    boosterText: 'Nhắc lúc 4–6 tuổi, sau đó Tdap mỗi 10 năm (phụ nữ mang thai nhắc mỗi thai kỳ).',
    scheduleText: '3 mũi cơ bản cách nhau ≥ 4 tuần (2 – 3 – 4 tháng), nhắc lúc 16–18 tháng.',
  },
  {
    key: 'uon_van',
    label: 'Uốn ván',
    keywords: ['uon van', 'tetanus', 'vat', 'tetavax'],
    minIntervalsDays: [28, 180, 365, 365],
    recommendedIntervalsDays: [30, 180, 365, 365],
    totalDoses: 5,
    protection: 'Mũi 2 bảo vệ ~3 năm, mũi 3 ~5 năm, mũi 4 ~10 năm, đủ 5 mũi bảo vệ suốt thời kỳ sinh đẻ.',
    boosterDays: 3650,
    boosterText: 'Tiêm nhắc mỗi 10 năm hoặc khi có vết thương nguy cơ.',
    scheduleText: 'VAT1 → VAT2 ≥ 1 tháng → VAT3 ≥ 6 tháng → VAT4 ≥ 1 năm → VAT5 ≥ 1 năm.',
  },
  {
    key: 'bai_liet',
    label: 'Bại liệt',
    keywords: ['bai liet', 'polio', 'opv', 'ipv', 'imovax polio'],
    minIntervalsDays: [28, 28],
    recommendedIntervalsDays: [30, 30],
    totalDoses: 3,
    protection: 'Đủ liều cơ bản bảo vệ lâu dài.',
    scheduleText: 'Các liều cách nhau tối thiểu 4 tuần.',
  },
  {
    key: 'hib',
    label: 'Hib',
    keywords: ['hib', 'haemophilus'],
    minIntervalsDays: [28, 28, 56],
    recommendedIntervalsDays: [30, 30, 365],
    totalDoses: 4,
    protection: 'Bảo vệ trong giai đoạn trẻ dưới 5 tuổi (nguy cơ cao nhất).',
    scheduleText: '3 mũi cách ≥ 4 tuần, nhắc lúc 12–18 tháng.',
  },
  {
    key: 'soi',
    label: 'Sởi – Quai bị – Rubella',
    keywords: ['soi', 'quai bi', 'rubella', 'mmr', 'priorix', 'mvvac', 'mrvac'],
    minIntervalsDays: [28],
    recommendedIntervalsDays: [90],
    totalDoses: 2,
    protection: 'Tiêm đủ 2 mũi bảo vệ gần như suốt đời.',
    scheduleText: 'Mũi 1 từ 9–12 tháng, mũi 2 cách mũi 1 tối thiểu 4 tuần (thường lúc 18 tháng hoặc 4–6 tuổi).',
  },
  {
    key: 'thuy_dau',
    label: 'Thủy đậu',
    keywords: ['thuy dau', 'varicella', 'varivax', 'varilrix'],
    minIntervalsDays: [28],
    recommendedIntervalsDays: [90],
    totalDoses: 2,
    protection: 'Bảo vệ lâu dài (10–20 năm hoặc hơn).',
    scheduleText: 'Trẻ 12 tháng – 12 tuổi: 2 mũi cách ≥ 3 tháng. Từ 13 tuổi: cách ≥ 4 tuần.',
  },
  {
    key: 'zona',
    label: 'Zona thần kinh',
    keywords: ['zona', 'shingrix', 'herpes zoster'],
    minIntervalsDays: [28],
    recommendedIntervalsDays: [60],
    totalDoses: 2,
    protection: 'Hiệu quả > 90%, duy trì ít nhất 7–10 năm.',
    scheduleText: 'Mũi 2 cách mũi 1 từ 2–6 tháng.',
  },
  {
    key: 'viem_nao_nhat_ban',
    label: 'Viêm não Nhật Bản',
    keywords: ['viem nao nhat ban', 'japanese encephalitis', 'jevax', 'imojev', 'jeev'],
    minIntervalsDays: [7, 330],
    recommendedIntervalsDays: [14, 365],
    totalDoses: 3,
    protection: 'Vắc-xin bất hoạt: bảo vệ ~3 năm sau mỗi lần nhắc. Imojev (sống): bảo vệ lâu dài sau 2 mũi.',
    boosterDays: 1095,
    boosterText: 'Jevax: nhắc mỗi 3 năm đến 15 tuổi.',
    scheduleText: 'Jevax: mũi 2 sau mũi 1 1–2 tuần, mũi 3 sau 1 năm. Imojev: mũi 2 sau 12–24 tháng.',
  },
  {
    key: 'phe_cau',
    label: 'Phế cầu',
    keywords: ['phe cau', 'pneumococcal', 'prevenar', 'synflorix', 'pneumovax', 'vaxneuvance'],
    minIntervalsDays: [28, 28, 56],
    recommendedIntervalsDays: [60, 60, 180],
    totalDoses: 4,
    protection: 'Bảo vệ nhiều năm; người lớn nguy cơ cao có thể cần nhắc sau 5 năm.',
    scheduleText: 'Trẻ nhỏ: 3 mũi cách ≥ 4–8 tuần, nhắc lúc 11–15 tháng.',
  },
  {
    key: 'nao_mo_cau',
    label: 'Não mô cầu',
    keywords: ['nao mo cau', 'meningococcal', 'bexsero', 'menactra', 'mengoc', 'menquadfi', 'nimenrix'],
    minIntervalsDays: [56],
    recommendedIntervalsDays: [60],
    totalDoses: 2,
    protection: 'Bảo vệ khoảng 3–5 năm tuỳ loại vắc-xin.',
    boosterDays: 1825,
    boosterText: 'Có thể cần nhắc lại sau 3–5 năm với người nguy cơ cao.',
    scheduleText: 'Các mũi cách nhau tối thiểu 8 tuần (Mengoc BC: 6–8 tuần).',
  },
  {
    key: 'rota',
    label: 'Rota virus',
    keywords: ['rota', 'rotarix', 'rotateq', 'rotavin'],
    minIntervalsDays: [28, 28],
    recommendedIntervalsDays: [30, 30],
    totalDoses: 2,
    protection: 'Bảo vệ trẻ trong 2–3 năm đầu đời (giai đoạn nguy cơ cao nhất).',
    scheduleText: 'Các liều uống cách nhau ≥ 4 tuần, hoàn thành trước 24–32 tuần tuổi.',
  },
  {
    key: 'thuong_han',
    label: 'Thương hàn',
    keywords: ['thuong han', 'typhoid', 'typhim', 'typhoid vi'],
    minIntervalsDays: [1095],
    recommendedIntervalsDays: [1095],
    totalDoses: 1,
    protection: 'Hiệu lực bảo vệ khoảng 3 năm.',
    boosterDays: 1095,
    boosterText: 'Tiêm nhắc mỗi 3 năm nếu còn nguy cơ.',
    scheduleText: '1 mũi duy nhất, nhắc lại sau 3 năm.',
  },
  {
    key: 'ta',
    label: 'Tả',
    keywords: ['benh ta', 'cholera', 'morcvax', 'vac xin ta', 'vaccine ta'],
    minIntervalsDays: [7],
    recommendedIntervalsDays: [14],
    totalDoses: 2,
    protection: 'Bảo vệ khoảng 2 năm.',
    boosterDays: 730,
    boosterText: 'Uống nhắc sau 2 năm nếu còn nguy cơ.',
    scheduleText: '2 liều uống cách nhau 1–2 tuần.',
  },
  {
    key: 'sot_xuat_huyet',
    label: 'Sốt xuất huyết',
    keywords: ['sot xuat huyet', 'dengue', 'qdenga'],
    minIntervalsDays: [90],
    recommendedIntervalsDays: [90],
    totalDoses: 2,
    protection: 'Bảo vệ ít nhất 4–5 năm sau 2 mũi.',
    scheduleText: '2 mũi cách nhau 3 tháng.',
  },
  {
    key: 'lao',
    label: 'Lao (BCG)',
    keywords: ['lao', 'bcg', 'tuberculosis'],
    minIntervalsDays: [DEFAULT_MIN_INTERVAL_DAYS],
    recommendedIntervalsDays: [DEFAULT_MIN_INTERVAL_DAYS],
    totalDoses: 1,
    protection: 'Bảo vệ trẻ khỏi lao thể nặng (lao màng não, lao kê) trong 10–15 năm.',
    scheduleText: '1 mũi duy nhất trong tháng đầu sau sinh.',
  },
  {
    key: 'rsv',
    label: 'Virus hợp bào hô hấp (RSV)',
    keywords: ['rsv', 'hop bao ho hap', 'arexvy', 'abrysvo'],
    minIntervalsDays: [365],
    recommendedIntervalsDays: [730],
    totalDoses: 1,
    protection: 'Bảo vệ khoảng 2 mùa dịch (người cao tuổi).',
    scheduleText: '1 mũi duy nhất cho người ≥ 60 tuổi hoặc phụ nữ mang thai 32–36 tuần.',
  },
];

export const normalizeVaccineText = (s: string): string =>
  (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();

/** Tìm quy tắc phù hợp với tên bệnh / tên vắc-xin. */
export const findVaccineIntervalRule = (...names: (string | undefined | null)[]): VaccineIntervalRule | null => {
  const text = ` ${normalizeVaccineText(names.filter(Boolean).join(' '))} `;
  if (!text.trim()) return null;
  for (const rule of VACCINE_INTERVAL_RULES) {
    // Từ khoá ngắn (VD "lao", "ta", "soi") phải khớp nguyên từ để tránh nhầm
    if (rule.keywords.some((k) => (k.length <= 4 ? new RegExp(`[^a-z0-9]${k}[^a-z0-9]`).test(text) : text.includes(k)))) {
      return rule;
    }
  }
  return null;
};

const pickInterval = (list: number[], fromDoseOrder: number): number => {
  if (!list.length) return DEFAULT_MIN_INTERVAL_DAYS;
  const idx = Math.max(0, Math.min(list.length - 1, fromDoseOrder - 1));
  return list[idx];
};

/** Khoảng cách tối thiểu (ngày) giữa mũi `fromDoseOrder` và mũi kế tiếp. */
export const getMinIntervalDays = (rule: VaccineIntervalRule | null, fromDoseOrder: number): number =>
  rule ? pickInterval(rule.minIntervalsDays, fromDoseOrder) : DEFAULT_MIN_INTERVAL_DAYS;

/** Khoảng cách khuyến nghị (ngày) giữa mũi `fromDoseOrder` và mũi kế tiếp (sau mũi cuối dùng chu kỳ nhắc lại). */
export const getRecommendedIntervalDays = (rule: VaccineIntervalRule | null, fromDoseOrder: number): number => {
  if (!rule) return DEFAULT_MIN_INTERVAL_DAYS;
  if (fromDoseOrder >= rule.totalDoses && rule.boosterDays) return rule.boosterDays;
  return pickInterval(rule.recommendedIntervalsDays, fromDoseOrder);
};

export const formatIntervalDays = (days: number): string => {
  if (days >= 365 && days % 365 === 0) return `${days / 365} năm`;
  if (days >= 330 && days < 400) return '1 năm';
  if (days >= 28 && days % 30 === 0) return `${days / 30} tháng`;
  if (days === 28) return '4 tuần';
  if (days === 56) return '8 tuần';
  if (days === 84) return '12 tuần';
  if (days % 7 === 0 && days < 60) return `${days / 7} tuần`;
  return `${days} ngày`;
};

const toUtcDay = (iso: string): number => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1) / 86400000;
};

export const addDaysIso = (iso: string, days: number): string => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days)).toISOString().slice(0, 10);
};

export interface ExistingDoseInfo {
  id?: string;
  doseOrder: number;
  doseName?: string;
  date: string; // YYYY-MM-DD (ngày đã tiêm hoặc ngày hẹn)
  status?: string;
}

export interface DoseIntervalCheckResult {
  ok: boolean;
  /** Mũi bị vi phạm khoảng cách */
  conflictDose?: ExistingDoseInfo;
  requiredDays?: number;
  actualDays?: number;
  /** Ngày sớm nhất hợp lệ nếu mũi mới nằm sau mũi bị vi phạm */
  earliestValidDate?: string;
  message?: string;
}

/**
 * Kiểm tra mũi mới (ngày + thứ tự mũi) có đảm bảo khoảng cách tối thiểu với các mũi đã có
 * của cùng một bệnh hay không.
 */
export const checkDoseInterval = (
  rule: VaccineIntervalRule | null,
  existing: ExistingDoseInfo[],
  newDate: string,
  newDoseOrder: number
): DoseIntervalCheckResult => {
  if (!newDate) return { ok: true };
  const newDay = toUtcDay(newDate);
  const doses = existing.filter((d) => d.date && d.status !== 'skipped');

  for (const d of doses) {
    const diff = newDay - toUtcDay(d.date);
    const isAfter = diff > 0 || (diff === 0 && newDoseOrder > d.doseOrder);
    const earlierOrder = isAfter ? d.doseOrder : newDoseOrder;
    const required = getMinIntervalDays(rule, Math.max(1, earlierOrder));
    const actual = Math.abs(diff);
    if (actual < required) {
      const earliestValidDate = isAfter ? addDaysIso(d.date, required) : undefined;
      return {
        ok: false,
        conflictDose: d,
        requiredDays: required,
        actualDays: actual,
        earliestValidDate,
        message:
          `Mũi này chỉ cách ${d.doseName || `mũi ${d.doseOrder}`} (${d.date.split('-').reverse().join('/')}) ${actual} ngày. ` +
          `${rule ? rule.label : 'Vắc-xin này'} cần giãn cách tối thiểu ${formatIntervalDays(required)} giữa các mũi.`,
      };
    }
  }
  return { ok: true };
};
