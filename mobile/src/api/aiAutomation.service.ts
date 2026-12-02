import { apiClient } from './client';

export interface ParsedHealthLogResult {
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

export const extractVitalsFromTextLocal = (rawText: string): ParsedHealthLogResult['extractedVitals'] => {
  const lower = rawText.toLowerCase().replace(/,/g, '.');
  const vitals: NonNullable<ParsedHealthLogResult['extractedVitals']> = {};

  const bpMatch =
    lower.match(/(?:huyết áp|ha|bp)?\s*(\d{2,3})\s*(?:\/|trên|phần|-)\s*(\d{2,3})/) ||
    lower.match(/tâm thu\s*(\d{2,3}).*?tâm trương\s*(\d{2,3})/);
  if (bpMatch) {
    const sys = parseInt(bpMatch[1], 10);
    const dia = parseInt(bpMatch[2], 10);
    if (sys >= 60 && sys <= 260 && dia >= 35 && dia <= 160) {
      vitals.systolicBp = sys;
      vitals.diastolicBp = dia;
    }
  }

  const hrMatch = lower.match(/(?:nhịp tim|mạch|tim|bpm|hr)\s*(?:là|:)?\s*(\d{2,3})/);
  if (hrMatch) {
    const hr = parseInt(hrMatch[1], 10);
    if (hr >= 35 && hr <= 220) vitals.heartRate = hr;
  }

  const spo2Match = lower.match(/(?:spo2|oxy|ô xy|nồng độ oxy)\s*(?:máu)?\s*(?:là|:)?\s*(\d{2,3})/);
  if (spo2Match) {
    const sp = parseInt(spo2Match[1], 10);
    if (sp >= 50 && sp <= 100) vitals.spO2 = sp;
  }

  const gluMatch = lower.match(/(?:đường huyết|đường máu|tiểu đường|glucose)\s*(?:lúc đói|sau ăn|trước ăn)?\s*(?:là|:)?\s*(\d{1,3}(?:\.\d{1,2})?)/);
  if (gluMatch) {
    const g = parseFloat(gluMatch[1]);
    if (g >= 1.5 && g <= 600) {
      vitals.bloodGlucose = g;
      vitals.glucoseState = lower.includes('sau ăn') ? 'after_meal' : 'fasting';
    }
  }

  const tempMatch =
    lower.match(/(?:nhiệt độ|thân nhiệt|sốt)\s*(?:là|:)?\s*(\d{2}(?:\.\d{1,2})?)/) ||
    lower.match(/(\d{2}\.\d{1})\s*(?:độ|°c|c\b)/);
  if (tempMatch) {
    const t = parseFloat(tempMatch[1]);
    if (t >= 34 && t <= 43) vitals.temperature = t;
  }

  const weightMatch =
    lower.match(/(?:cân nặng|nặng)\s*(?:là|:)?\s*(\d{1,3}(?:\.\d{1,2})?)/) ||
    lower.match(/(\d{1,3}(?:\.\d{1,2})?)\s*(?:kg|ký|kí|kilogram)\b/);
  if (weightMatch) {
    const w = parseFloat(weightMatch[1]);
    if (w >= 2 && w <= 250) vitals.weight = w;
  }

  const heightMatch =
    lower.match(/(?:chiều cao|cao)\s*(?:là|:)?\s*(\d{2,3}(?:\.\d{1,2})?)/) ||
    lower.match(/(\d{2,3}(?:\.\d{1,2})?)\s*cm\b/);
  if (heightMatch) {
    const h = parseFloat(heightMatch[1]);
    if (h >= 30 && h <= 240) vitals.height = h;
  }

  return vitals;
};

export interface DoctorVisitSummaryData {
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

export const aiAutomationService = {
  async parseVoiceOrTextHealthLog(text: string, memberId?: string): Promise<ParsedHealthLogResult> {
    const res = await apiClient.post<{ success: boolean; data: ParsedHealthLogResult }>('/ai/voice-health-parse', {
      text,
      memberId,
    });
    return res.data.data;
  },

  async parseAudioHealthLog(audioBase64: string, mimeType: string = 'audio/mp4', memberId?: string): Promise<ParsedHealthLogResult> {
    try {
      const res = await apiClient.post<{ success: boolean; data: ParsedHealthLogResult }>('/ai/voice-health-parse', {
        audioBase64,
        mimeType,
        memberId,
      }, { timeout: 60000 });
      return res.data.data;
    } catch {
      // Fallback sang local backend khi đang kiểm thử trước khi push lên Railway
      const localUrls = [
        'http://localhost:5001/api/ai/voice-health-parse',
        'http://10.125.220.127:5001/api/ai/voice-health-parse',
      ];
      for (const url of localUrls) {
        try {
          const res = await apiClient.post<{ success: boolean; data: ParsedHealthLogResult }>(url, {
            audioBase64,
            mimeType,
            memberId,
          }, { timeout: 30000 });
          if (res?.data?.data) return res.data.data;
        } catch {}
      }
      throw new Error('Audio parse failed');
    }
  },

  async parseMeterImageHealthLog(imageBase64: string, memberId?: string): Promise<ParsedHealthLogResult> {
    const res = await apiClient.post<{ success: boolean; data: ParsedHealthLogResult }>('/ai/meter-image-parse', {
      imageBase64,
      memberId,
    }, { timeout: 90000 });
    return res.data.data;
  },

  async getDoctorVisitSummary(memberId: string): Promise<DoctorVisitSummaryData> {
    const res = await apiClient.get<{ success: boolean; data: DoctorVisitSummaryData }>(`/ai/doctor-visit-summary/${memberId}`);
    return res.data.data;
  },
};
