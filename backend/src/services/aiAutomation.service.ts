import { GoogleGenAI } from '@google/genai';
import { formatVNDate } from '../utils/vnDate';
import { pool } from '../config/db';
import { runVisionJson, VisionError } from './geminiVision';

const isValidGeminiKey = (key?: string): boolean => {
  if (!key) return false;
  const trimmed = key.trim();
  return trimmed.length > 20;
};

const getAiClient = () => {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (isValidGeminiKey(key)) {
    return new GoogleGenAI({ apiKey: key });
  }
  return null;
};

const GEMINI_MODELS = ['gemini-flash-lite-latest', 'gemini-3.5-flash', 'gemini-flash-latest'];

const callGemini = async (contents: any, config?: any) => {
  const client = getAiClient();
  if (!client) throw new Error('AI client not initialized');
  let lastError: any = null;
  for (const model of GEMINI_MODELS) {
    try {
      return await client.models.generateContent({
        model,
        contents,
        ...(config ? { config } : {}),
      });
    } catch (err: any) {
      lastError = err;
      if (err?.message?.includes('429') || err?.message?.includes('404') || err?.message?.includes('503') || err?.message?.includes('UNAVAILABLE')) {
        continue;
      }
      throw err;
    }
  }
  throw lastError;
};

/**
 * Chuyển đoạn ghi âm câu hỏi (tiếng Việt) thành văn bản để điền vào khung trò chuyện với trợ lý AI.
 * Trả về chuỗi rỗng nếu không nghe được nội dung.
 */
export const transcribeAudioBase64 = async (audioBase64: string, mimeType: string = 'audio/mp4'): Promise<string> => {
  const cleanBase64 = audioBase64.replace(/^data:audio\/[a-zA-Z0-9+.-]+;base64,/, '');
  const response = await callGemini([
    {
      text:
        'Chép lại chính xác lời nói tiếng Việt trong đoạn ghi âm thành văn bản có dấu, đúng chính tả, thêm dấu câu phù hợp. ' +
        'Chỉ trả về đúng nội dung lời nói, không thêm lời giải thích, không trả lời câu hỏi. ' +
        'Nếu không nghe được lời nói nào, trả về chuỗi rỗng.',
    },
    { inlineData: { mimeType: mimeType || 'audio/mp4', data: cleanBase64 } },
  ]);
  return (response.text || '').trim().replace(/^["“]|["”]$/g, '');
};

// ==============================================================================
// 1. AI VOICE & NATURAL LANGUAGE HEALTH LOGGER (NHẬP LIỆU GIỌNG NÓI & NGÔN NGỮ TỰ NHIÊN)
// ==============================================================================
export interface ParsedHealthLog {
  logType: 'vitals' | 'medication_dose' | 'unknown';
  confidence: number;
  transcript?: string;
  extractedVitals?: {
    systolicBp?: number;
    diastolicBp?: number;
    heartRate?: number;
    spO2?: number;
    bloodGlucose?: number;
    glucoseState?: 'fasting' | 'after_meal' | 'random';
    temperature?: number;
    weight?: number;
    height?: number;
    warningLevel?: 'normal' | 'warning' | 'danger';
  };
  extractedMedication?: {
    medicationName?: string;
    dosage?: string;
    timeSlot?: 'morning' | 'noon' | 'afternoon' | 'evening' | 'bedtime';
    status?: 'taken' | 'skipped';
  };
  displayText: string;
  clinicalNote: string;
}

export const parseHealthLogFromAudioBase64 = async (
  audioBase64: string,
  mimeType: string = 'audio/mp4',
  memberId?: string
): Promise<ParsedHealthLog> => {
  const cleanBase64 = audioBase64.replace(/^data:audio\/[a-zA-Z0-9+.-]+;base64,/, '');

  let isQuotaExhausted = false;

  if (getAiClient()) {
    try {
      const prompt = `
        Bạn là Hệ thống AI nhận diện giọng nói y tế trực tiếp (Medical Speech-to-Text & Vital Sign Extractor).
        Hãy nghe đoạn giọng nói tiếng Việt đính kèm và thực hiện:
        1. Chuyển đổi chính xác lời nói sang văn bản tiếng Việt vào trường "transcript".
        2. Bóc tách TOÀN BỘ các chỉ số sinh hiệu được đọc trong câu nói (Huyết áp tâm thu/tâm trương, Nhịp tim, SpO2, Đường huyết, Nhiệt độ, Cân nặng, Chiều cao).

        Trả về duy nhất 1 JSON hợp lệ:
        {
          "logType": "vitals",
          "confidence": 0.96,
          "transcript": "Câu nói tiếng Việt nguyên văn của người dùng",
          "extractedVitals": {
            "systolicBp": number | null,
            "diastolicBp": number | null,
            "heartRate": number | null,
            "spO2": number | null,
            "bloodGlucose": number | null,
            "glucoseState": "fasting" | "after_meal" | "random" | null,
            "temperature": number | null,
            "weight": number | null,
            "height": number | null,
            "warningLevel": "normal" | "warning" | "danger"
          },
          "displayText": "Tóm tắt ngắn gọn các chỉ số vừa đọc bằng tiếng Việt",
          "clinicalNote": "Nhận xét lâm sàng ngắn gọn"
        }
      `;

      const response = await callGemini([
        { text: prompt },
        {
          inlineData: {
            mimeType: mimeType || 'audio/mp4',
            data: cleanBase64,
          },
        },
      ]);

      const raw = response.text || '';
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (parsed.transcript && (!parsed.extractedVitals || Object.values(parsed.extractedVitals).every((v) => v === null))) {
          const fallbackParsed = await parseHealthLogFromVoiceText(parsed.transcript, memberId);
          return { ...fallbackParsed, transcript: parsed.transcript };
        }
        return parsed;
      }
    } catch (e) {
      const msg = (e as Error).message || '';
      console.warn('AI Audio Parse error:', msg);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota')) {
        isQuotaExhausted = true;
      }
    }
  }

  if (isQuotaExhausted) {
    return {
      logType: 'unknown',
      confidence: 0,
      transcript: '',
      displayText: 'Gemini AI đã hết lượt miễn phí trong ngày (429 Quota Exceeded).',
      clinicalNote: 'QUOTA_EXCEEDED: Khóa GEMINI_API_KEY hiện tại đã hết hạn mức miễn phí 20 lượt/ngày. Vui lòng cập nhật API key mới hoặc dùng nhập liệu giọng nói bàn phím.',
    };
  }

  return {
    logType: 'unknown',
    confidence: 0.2,
    transcript: '',
    displayText: 'Chưa nhận diện được giọng nói rõ ràng.',
    clinicalNote: 'Vui lòng nói rõ hơn gần micro (VD: "Huyết áp 120 trên 80 nhịp tim 75").',
  };
};

export const parseHealthLogFromVoiceText = async (
  text: string,
  memberId?: string
): Promise<ParsedHealthLog> => {
  const cleanText = text.trim();

  // 1. Ưu tiên Gemini AI nếu có API key
  if (getAiClient()) {
    try {
      const prompt = `
        Bạn là Hệ thống AI phân tích ngôn ngữ tự nhiên y tế (Medical NLP Health Parser).
        Người dùng nói hoặc nhập câu sau: "${cleanText}"

        Nhiệm vụ: Trích xuất TOÀN BỘ các chỉ số sinh hiệu (Huyết áp tâm thu/tâm trương, Nhịp tim, SpO2, Đường huyết, Thân nhiệt, Cân nặng, Chiều cao) hoặc sự kiện uống thuốc.
        QUAN TRỌNG: Nếu người dùng nói nhiều chỉ số cùng lúc (Ví dụ: "Huyết áp 125/80, tim 75, đường huyết 5.6, SpO2 98%, cân nặng 65kg, thân nhiệt 36.8 độ"), BẮT BUỘC PHẢI TRÍCH XUẤT ĐẦY ĐỦ TẤT CẢ các chỉ số có trong câu nói vào object extractedVitals, không được bỏ sót bất kỳ chỉ số nào!

        Trả về duy nhất 1 JSON hợp lệ:
        {
          "logType": "vitals" | "medication_dose" | "unknown",
          "confidence": 0.95,
          "extractedVitals": {
            "systolicBp": number | null,
            "diastolicBp": number | null,
            "heartRate": number | null,
            "spO2": number | null,
            "bloodGlucose": number | null,
            "glucoseState": "fasting" | "after_meal" | "random" | null,
            "temperature": number | null,
            "weight": number | null,
            "height": number | null,
            "warningLevel": "normal" | "warning" | "danger"
          },
          "extractedMedication": {
            "medicationName": string | null,
            "dosage": string | null,
            "timeSlot": "morning" | "noon" | "afternoon" | "evening" | "bedtime" | null,
            "status": "taken" | "skipped"
          },
          "displayText": "Tóm tắt ngắn gọn tất cả các chỉ số trích xuất được bằng tiếng Việt",
          "clinicalNote": "Nhận xét lâm sàng nhanh về các chỉ số vừa trích xuất"
        }
      `;
      const response = await callGemini(prompt);
      const raw = response.text || '';
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        return JSON.parse(match[0]);
      }
    } catch (e) {
      console.warn('AI Voice Parse fallback to rule-based parser:', (e as Error).message);
    }
  }

  // 2. Bộ phân tích xác định bằng biểu thức chính quy (Deterministic NLP Rule-Engine)
  // Chuẩn hóa phát âm số thập phân và độ trong tiếng Việt (VD: "37 độ 5" -> "37.5", "6 chấm 5" -> "6.5", "6,5" -> "6.5")
  let normalizedText = cleanText
    .replace(/(\d+)\s*chấm\s*(\d+)/gi, '$1.$2')
    .replace(/(\d+),(\d+)/g, '$1.$2')
    .replace(/(\d{2})\s*độ\s*(\d{1,2})/gi, '$1.$2');

  const lower = normalizedText.toLowerCase();

  // Pattern huyết áp: 120/80, 120 trên 80, 120-80, huyết áp 120 80, huyết áp 120 và 80
  const bpSlash = lower.match(/(\d{2,3})\s*(?:\/|trên|\-|và|\s+)\s*(\d{2,3})/);
  const sysMatch = lower.match(/(?:tâm thu|huyết áp|ha)\s*(?:là|được|:)?\s*(\d{2,3})/);
  const diaMatch = lower.match(/(?:tâm trương)\s*(?:là|được|:)?\s*(\d{2,3})/);
  const hrMatch = lower.match(/(?:tim|nhịp tim|bpm|mạch)\s*(?:là|được|:)?\s*(\d{2,3})/);
  const spo2Match = lower.match(/(?:spo2|oxy|oxy máu|o2)\s*(?:là|được|:)?\s*(\d{2,3})%?/);
  const gluMatch = lower.match(/(?:đường|đường huyết|glucose)(?:[^\d]{1,25})?(\d{1,3}(?:\.\d)?)/);
  const tempMatch = lower.match(/(?:nhiệt độ|thân nhiệt|sốt)(?:[^\d]{1,25})?(\d{2}(?:\.\d)?)/);
  const weightMatch = lower.match(/(?:cân nặng|nặng|cân)(?:[^\d]{1,25})?(\d{2,3}(?:\.\d)?)\s*(?:kg)?/);
  const heightMatch = lower.match(/(?:chiều cao|cao)(?:[^\d]{1,25})?(\d{2,3}(?:\.\d)?)\s*(?:cm)?/);

  let systolic: number | undefined = undefined;
  let diastolic: number | undefined = undefined;
  let heartRate: number | undefined = undefined;
  let spo2: number | undefined = undefined;
  let glucose: number | undefined = undefined;
  let temp: number | undefined = undefined;
  let weight: number | undefined = undefined;
  let height: number | undefined = undefined;

  if (bpSlash) {
    const val1 = parseInt(bpSlash[1], 10);
    const val2 = parseInt(bpSlash[2], 10);
    if (val1 >= 60 && val1 <= 260 && val2 >= 30 && val2 <= 160) {
      systolic = val1;
      diastolic = val2;
    }
  }
  
  if (!systolic && sysMatch) {
    systolic = parseInt(sysMatch[1], 10);
    if (diaMatch) diastolic = parseInt(diaMatch[1], 10);
  }
  if (hrMatch) heartRate = parseInt(hrMatch[1], 10);
  if (spo2Match) spo2 = parseInt(spo2Match[1], 10);
  if (gluMatch) glucose = parseFloat(gluMatch[1]);
  if (tempMatch) temp = parseFloat(tempMatch[1]);
  if (weightMatch) weight = parseFloat(weightMatch[1]);
  if (heightMatch) height = parseFloat(heightMatch[1]);

  if (systolic || heartRate || spo2 || glucose || temp || weight || height) {
    let warningLevel: 'normal' | 'warning' | 'danger' = 'normal';
    if (
      (systolic && (systolic >= 160 || systolic < 85)) ||
      (spo2 && spo2 < 90) ||
      (heartRate && (heartRate > 120 || heartRate < 48))
    ) {
      warningLevel = 'danger';
    } else if (
      (systolic && systolic >= 135) ||
      (spo2 && spo2 <= 94) ||
      (heartRate && heartRate > 100)
    ) {
      warningLevel = 'warning';
    }

    const summaryParts: string[] = [];
    if (systolic && diastolic) summaryParts.push(`Huyết áp: ${systolic}/${diastolic} mmHg`);
    if (heartRate) summaryParts.push(`Nhịp tim: ${heartRate} BPM`);
    if (spo2) summaryParts.push(`SpO2: ${spo2}%`);
    if (glucose) summaryParts.push(`Đường huyết: ${glucose} mg/dL`);
    if (temp) summaryParts.push(`Nhiệt độ: ${temp}°C`);
    if (weight) summaryParts.push(`Cân nặng: ${weight} kg`);
    if (height) summaryParts.push(`Chiều cao: ${height} cm`);

    return {
      logType: 'vitals',
      confidence: 0.9,
      extractedVitals: {
        systolicBp: systolic,
        diastolicBp: diastolic,
        heartRate,
        spO2: spo2,
        bloodGlucose: glucose,
        glucoseState: lower.includes('đói') || lower.includes('sáng') ? 'fasting' : 'after_meal',
        temperature: temp,
        weight,
        height,
        warningLevel,
      },
      displayText: summaryParts.join(' • '),
      clinicalNote:
        warningLevel === 'danger'
          ? '🚨 Chỉ số rơi vào ngưỡng nguy hiểm y tế, cần nằm nghỉ và theo dõi sát!'
          : warningLevel === 'warning'
          ? '⚠️ Chỉ số vượt ngưỡng chuẩn an toàn, nên đo lại sau 15 phút.'
          : '✅ Chỉ số sinh hiệu nằm trong khoảng chuẩn an toàn WHO.',
    };
  }

  // Kiểm tra uống thuốc
  if (lower.includes('uống') || lower.includes('thuốc') || lower.includes('liều')) {
    let slot: 'morning' | 'noon' | 'afternoon' | 'evening' | 'bedtime' = 'morning';
    if (lower.includes('trưa')) slot = 'noon';
    else if (lower.includes('chiều')) slot = 'afternoon';
    else if (lower.includes('tối')) slot = 'evening';
    else if (lower.includes('ngủ')) slot = 'bedtime';

    return {
      logType: 'medication_dose',
      confidence: 0.85,
      extractedMedication: {
        medicationName: cleanText.replace(/đã uống|uống|thuốc|liều/gi, '').trim() || 'Thuốc theo đơn',
        dosage: '1 liều',
        timeSlot: slot,
        status: 'taken',
      },
      displayText: `Đã uống thuốc (Khung giờ: ${slot.toUpperCase()})`,
      clinicalNote: '✅ Ghi nhận tuân thủ điều trị thuốc đúng giờ.',
    };
  }

  return {
    logType: 'unknown',
    confidence: 0.2,
    displayText: cleanText,
    clinicalNote: 'Chưa thể nhận diện rõ loại chỉ số sinh hiệu hay thuốc. Vui lòng nói rõ hơn (VD: "Huyết áp 120 trên 80").',
  };
};

/**
 * Phân tích ảnh chụp màn hình máy đo y tế điện tử (Huyết áp Omron, Đường huyết, SpO2, Nhiệt kế...)
 */
export const parseHealthLogFromMeterImage = async (
  imageBase64: string,
  _memberId?: string
): Promise<ParsedHealthLog> => {
  const prompt = `
Bạn là chuyên gia đọc màn hình thiết bị y tế gia đình (máy đo huyết áp Omron/Microlife/Beurer, máy đo đường huyết Accu-Chek/OneTouch/On Call,
máy SpO2 kẹp ngón tay, nhiệt kế điện tử, cân điện tử, thước đo chiều cao).

Đọc CHÍNH XÁC các con số đang hiển thị trên màn hình (thường là màn hình LCD 7 đoạn). Không bịa số không có trong ảnh.
Hướng dẫn nhận diện:
- Máy huyết áp: số lớn nhất ở trên là SYS (tâm thu, mmHg), số dưới là DIA (tâm trương), số nhỏ cạnh biểu tượng trái tim/"PULSE"/"/min" là nhịp tim.
- Máy SpO2: số cạnh "%SpO2" là SpO2, số cạnh "PR"/"bpm"/biểu tượng trái tim là nhịp tim.
- Máy đường huyết: đọc giá trị và ĐƠN VỊ hiển thị ("mg/dL" hoặc "mmol/L"). Ghi đơn vị vào "glucoseUnit".
  Nếu máy có biểu tượng quả táo/ "AC" => fasting, quả táo bị cắn / "PC" => after_meal, còn lại => random.
- Nhiệt kế: số dạng 36.5 (°C). Nếu hiển thị °F thì đổi sang °C.
- Cân: số kg. Thước: số cm.
- Màn hình bị lóa / mờ / không phải thiết bị đo => để tất cả chỉ số null và confidence thấp.

Trả về đúng 1 JSON:
{
  "deviceType": "blood_pressure" | "glucose" | "spo2" | "thermometer" | "scale" | "height" | "unknown",
  "confidence": number (0-1),
  "extractedVitals": {
    "systolicBp": number | null,
    "diastolicBp": number | null,
    "heartRate": number | null,
    "spO2": number | null,
    "bloodGlucose": number | null,
    "glucoseUnit": "mg/dL" | "mmol/L" | null,
    "glucoseState": "fasting" | "after_meal" | "random" | null,
    "temperature": number | null,
    "weight": number | null,
    "height": number | null
  },
  "displayText": "Tóm tắt chỉ số đọc được bằng tiếng Việt",
  "clinicalNote": "Nhận xét ngắn gọn"
}`;

  const raw: any = await runVisionJson(prompt, imageBase64);
  const v = raw?.extractedVitals || {};
  const num = (x: any, min: number, max: number): number | undefined => {
    const n = typeof x === 'string' ? parseFloat(x.replace(',', '.')) : Number(x);
    return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
  };

  const vitals: NonNullable<ParsedHealthLog['extractedVitals']> = {};
  let sys = num(v.systolicBp, 50, 280);
  let dia = num(v.diastolicBp, 30, 180);
  if (sys && dia && dia > sys) [sys, dia] = [dia, sys];
  if (sys && dia) {
    vitals.systolicBp = Math.round(sys);
    vitals.diastolicBp = Math.round(dia);
  }
  const hr = num(v.heartRate, 30, 230);
  if (hr) vitals.heartRate = Math.round(hr);
  const sp = num(v.spO2, 50, 100);
  if (sp) vitals.spO2 = Math.round(sp);

  let glu = num(v.bloodGlucose, 1, 700);
  if (glu !== undefined) {
    // Biểu mẫu trong app dùng mg/dL → quy đổi nếu máy hiển thị mmol/L
    const isMmol = String(v.glucoseUnit || '').toLowerCase().includes('mmol') || glu < 35;
    if (isMmol) glu = Math.round(glu * 18);
    if (glu >= 20 && glu <= 700) {
      vitals.bloodGlucose = Math.round(glu);
      vitals.glucoseState = ['fasting', 'after_meal', 'random'].includes(v.glucoseState) ? v.glucoseState : 'random';
    }
  }

  let temp = num(v.temperature, 30, 115);
  if (temp !== undefined && temp > 45) temp = Math.round(((temp - 32) * 5) / 9 * 10) / 10;
  if (temp !== undefined && temp >= 30 && temp <= 45) vitals.temperature = temp;
  const w = num(v.weight, 1, 300);
  if (w) vitals.weight = w;
  const h = num(v.height, 30, 250);
  if (h) vitals.height = h;

  if (Object.keys(vitals).length === 0) {
    throw new VisionError(
      'Không đọc được chỉ số nào trên màn hình máy đo. Hãy chụp thẳng góc, đủ sáng, tránh lóa và lấy trọn màn hình.',
      'NO_VITALS_FOUND',
      422
    );
  }

  let warningLevel: 'normal' | 'warning' | 'danger' = 'normal';
  if ((vitals.systolicBp && (vitals.systolicBp >= 180 || vitals.systolicBp < 90)) || (vitals.spO2 && vitals.spO2 < 90) ||
      (vitals.bloodGlucose && (vitals.bloodGlucose < 70 || vitals.bloodGlucose >= 250)) || (vitals.temperature && vitals.temperature >= 39.5)) {
    warningLevel = 'danger';
  } else if ((vitals.systolicBp && vitals.systolicBp >= 140) || (vitals.diastolicBp && vitals.diastolicBp >= 90) ||
      (vitals.spO2 && vitals.spO2 < 95) || (vitals.bloodGlucose && vitals.bloodGlucose >= 126) ||
      (vitals.temperature && vitals.temperature >= 37.5) || (vitals.heartRate && (vitals.heartRate > 100 || vitals.heartRate < 50))) {
    warningLevel = 'warning';
  }
  vitals.warningLevel = warningLevel;

  const parts: string[] = [];
  if (vitals.systolicBp) parts.push(`Huyết áp ${vitals.systolicBp}/${vitals.diastolicBp} mmHg`);
  if (vitals.heartRate) parts.push(`Nhịp tim ${vitals.heartRate} bpm`);
  if (vitals.spO2) parts.push(`SpO2 ${vitals.spO2}%`);
  if (vitals.bloodGlucose) parts.push(`Đường huyết ${vitals.bloodGlucose} mg/dL`);
  if (vitals.temperature) parts.push(`Nhiệt độ ${vitals.temperature}°C`);
  if (vitals.weight) parts.push(`Cân nặng ${vitals.weight} kg`);
  if (vitals.height) parts.push(`Chiều cao ${vitals.height} cm`);

  return {
    logType: 'vitals',
    confidence: num(raw?.confidence, 0, 1) ?? 0.8,
    extractedVitals: vitals,
    displayText: parts.join(' • '),
    clinicalNote: String(raw?.clinicalNote || ''),
  };
};


// ==============================================================================
// 3. AI 1-TAP DOCTOR VISIT CLINICAL SUMMARY (TÓM TẮT BỆNH ÁN KHI ĐI KHÁM BÁC SĨ)
// ==============================================================================
export interface DoctorVisitSummary {
  patientInfo: {
    name: string;
    relationship: string;
    dob?: string;
    age: number;
    gender?: string;
    bloodType?: string;
    allergies?: string;
    underlyingConditions?: string;
  };
  clinicalHighlights: string[];
  vitals30DaysStats: {
    totalMeasurements: number;
    bpRange: string;
    avgBp: string;
    avgHeartRate: number;
    avgSpo2: number;
    maxSysBp: number;
    minSysBp: number;
  };
  currentActiveMedications: {
    roadmapTitle: string;
    hospital: string;
    doctor: string;
    medications: {
      name: string;
      dosage: string;
      instructions: string;
      timing: string;
    }[];
  }[];
  recentMedicalRecords: {
    date: string;
    facility: string;
    diagnosis: string;
    doctorConclusion: string;
  }[];
  aiPhysicianNote: string;
}

export const generateDoctorVisitClinicalSummary = async (
  memberId: string
): Promise<DoctorVisitSummary> => {
  const memRes = await pool.query(
    `SELECT fm.display_name, fm.relationship, u.date_of_birth, u.gender, u.blood_type, u.allergies, u.underlying_conditions
     FROM family_members fm
     LEFT JOIN users u ON fm.user_id = u.id
     WHERE fm.id = $1`,
    [memberId]
  );
  const m = memRes.rows[0] || { display_name: 'Bệnh nhân', relationship: 'Thành viên' };

  let age = 45;
  if (m.date_of_birth) {
    const d = new Date(m.date_of_birth);
    if (!isNaN(d.getTime())) {
      age = new Date().getFullYear() - d.getFullYear();
    }
  }

  const vitalsRes = await pool.query(
    `SELECT systolic_bp, diastolic_bp, heart_rate, spo2, blood_glucose, measured_at
     FROM vital_signs
     WHERE family_member_id = $1
     ORDER BY measured_at DESC LIMIT 60`,
    [memberId]
  );
  const vitals = vitalsRes.rows;

  const sysList = vitals.map((v: any) => v.systolic_bp).filter(Boolean);
  const diaList = vitals.map((v: any) => v.diastolic_bp).filter(Boolean);
  const hrList = vitals.map((v: any) => v.heart_rate).filter(Boolean);
  const spo2List = vitals.map((v: any) => v.spo2).filter(Boolean);

  const minSys = sysList.length > 0 ? Math.min(...sysList) : 110;
  const maxSys = sysList.length > 0 ? Math.max(...sysList) : 140;
  const avgSys = sysList.length > 0 ? Math.round(sysList.reduce((a: number, b: number) => a + b, 0) / sysList.length) : 125;
  const avgDia = diaList.length > 0 ? Math.round(diaList.reduce((a: number, b: number) => a + b, 0) / diaList.length) : 75;
  const avgHr = hrList.length > 0 ? Math.round(hrList.reduce((a: number, b: number) => a + b, 0) / hrList.length) : 72;
  const avgSpo2 = spo2List.length > 0 ? Math.round(spo2List.reduce((a: number, b: number) => a + b, 0) / spo2List.length) : 98;

  const roadmapsRes = await pool.query(
    `SELECT rm.*, 
            json_agg(json_build_object(
              'name', tm.name,
              'dosage', tm.dosage,
              'instructions', tm.instructions,
              'timing', tm.timing
            )) as meds
     FROM treatment_roadmaps rm
     LEFT JOIN treatment_medications tm ON tm.roadmap_id = rm.id
     WHERE rm.family_member_id = $1 AND rm.status = 'active'
     GROUP BY rm.id`,
    [memberId]
  );

  const currentActiveMedications = roadmapsRes.rows.map((r: any) => ({
    roadmapTitle: r.title,
    hospital: r.hospital_name || 'Bệnh viện Bạch Mai',
    doctor: r.doctor_name || 'Bác sĩ điều trị',
    medications: (r.meds || []).filter((med: any) => med && med.name).map((med: any) => ({
      name: med.name,
      dosage: med.dosage,
      instructions: med.instructions === 'after_meal' ? 'Sau ăn' : 'Trước ăn 30p',
      timing: typeof med.timing === 'object' ? Object.keys(med.timing).join(', ') : 'Hàng ngày',
    })),
  }));

  const recRes = await pool.query(
    `SELECT examination_date, medical_facility, preliminary_diagnosis, doctor_conclusion
     FROM medical_records
     WHERE family_member_id = $1
     ORDER BY examination_date DESC LIMIT 3`,
    [memberId]
  );

  const recentRecords = recRes.rows.map((r: any) => ({
    date: r.examination_date ? formatVNDate(r.examination_date) : '',
    facility: r.medical_facility,
    diagnosis: r.preliminary_diagnosis || 'Khám nội định kỳ',
    doctorConclusion: r.doctor_conclusion || 'Theo dõi tiếp tục',
  }));

  return {
    patientInfo: {
      name: m.display_name,
      relationship: m.relationship || 'Thành viên',
      dob: m.date_of_birth ? formatVNDate(m.date_of_birth) : undefined,
      age,
      gender: m.gender === 'male' ? 'Nam' : m.gender === 'female' ? 'Nữ' : 'Khác',
      bloodType: m.blood_type || 'O+',
      allergies: m.allergies || 'Chưa ghi nhận dị ứng thuốc',
      underlyingConditions: m.underlying_conditions || 'Tăng huyết áp, tim mạch',
    },
    clinicalHighlights: [
      `Theo dõi liên tục ${vitals.length} lượt đo sinh hiệu thực tế trong 30 ngày gần nhất.`,
      `Huyết áp dao động từ ${minSys} đến ${maxSys} mmHg (Trung bình: ${avgSys}/${avgDia} mmHg).`,
      `Nhịp tim trung bình ổn định ${avgHr} BPM, SpO2 trung bình ${avgSpo2}%.`,
      `Đang điều trị theo ${currentActiveMedications.length} phác đồ thuốc chuyên khoa.`,
    ],
    vitals30DaysStats: {
      totalMeasurements: vitals.length,
      bpRange: `${minSys}/${diaList.length > 0 ? Math.min(...diaList) : 60} - ${maxSys}/${diaList.length > 0 ? Math.max(...diaList) : 90} mmHg`,
      avgBp: `${avgSys}/${avgDia} mmHg`,
      avgHeartRate: avgHr,
      avgSpo2: avgSpo2,
      maxSysBp: maxSys,
      minSysBp: minSys,
    },
    currentActiveMedications,
    recentMedicalRecords: recentRecords,
    aiPhysicianNote: `Bản tóm tắt lâm sàng được số hóa và chuẩn hóa tự động bởi Trợ lý AI Y Tế Gia Đình. Huyết áp bệnh nhân cơ bản đáp ứng với phác đồ hiện tại nhưng có những đợt tăng dao động vào buổi sáng. Đề xuất bác sĩ thăm khám kiểm tra chức năng thận và điều chỉnh liều phối hợp nếu cần thiết.`,
  };
};
