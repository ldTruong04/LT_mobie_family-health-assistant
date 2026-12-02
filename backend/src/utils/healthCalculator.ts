import { GlucoseState, WarningLevel } from '../types';

export interface HealthAssessmentInput {
  systolicBp?: number;
  diastolicBp?: number;
  bloodGlucose?: number;
  glucoseState?: GlucoseState;
  heartRate?: number;
  temperature?: number;
  spO2?: number;
  height?: number; // cm
  weight?: number; // kg
}

export const calculateBMI = (heightCm?: number, weightKg?: number): number | undefined => {
  if (!heightCm || !weightKg || heightCm <= 0 || weightKg <= 0) return undefined;
  const heightM = heightCm / 100;
  return parseFloat((weightKg / (heightM * heightM)).toFixed(2));
};

export const assessVitalWarningLevel = (data: HealthAssessmentInput): WarningLevel => {
  let level: WarningLevel = 'normal';

  // 1. Đánh giá Huyết áp theo tiêu chuẩn AHA
  if (data.systolicBp && data.diastolicBp) {
    if (data.systolicBp >= 180 || data.diastolicBp >= 120) {
      return 'danger'; // Cơn tăng huyết áp khẩn cấp
    }
    if (
      (data.systolicBp >= 130 && data.systolicBp < 180) ||
      (data.diastolicBp >= 80 && data.diastolicBp < 120)
    ) {
      level = 'warning';
    }
  }

  // 2. Đánh giá Đường huyết (hỗ trợ cả mmol/L và mg/dL) theo ADA
  if (data.bloodGlucose) {
    const rawGlucose = Number(data.bloodGlucose);
    const glucose = rawGlucose >= 35 ? rawGlucose / 18 : rawGlucose;
    if (data.glucoseState === 'fasting') {
      if (glucose >= 5.7 || glucose < 3.9) level = 'warning';
      if (glucose >= 7.0 || glucose < 3.0) return 'danger';
    } else {
      if (glucose >= 7.8 || glucose < 3.9) level = 'warning';
      if (glucose >= 11.1 || glucose < 3.0) return 'danger';
    }
  }

  // 3. Đánh giá Nhịp tim lúc nghỉ ngơi (BPM)
  if (data.heartRate) {
    if (data.heartRate > 100 || data.heartRate < 60) {
      if (level === 'normal') level = 'warning';
    }
    if (data.heartRate > 130 || data.heartRate < 48) {
      return 'danger';
    }
  }

  // 4. Đánh giá SpO2 (%)
  if ((data as any).spO2 !== undefined && (data as any).spO2 !== null) {
    const spo2 = Number((data as any).spO2);
    if (spo2 < 90) return 'danger';
    if (spo2 <= 94) {
      if (level === 'normal') level = 'warning';
    }
  }

  // 5. Đánh giá Thân nhiệt (°C)
  if ((data as any).temperature !== undefined && (data as any).temperature !== null) {
    const temp = Number((data as any).temperature);
    if (temp >= 39.5 || temp < 35.0) return 'danger';
    if (temp >= 38.0 || temp <= 35.5) {
      if (level === 'normal') level = 'warning';
    }
  }

  return level;
};