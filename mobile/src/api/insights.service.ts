import { apiClient } from './client';

export type TrendDirection = 'up' | 'down' | 'stable';
export type TrendAssessment = 'improving' | 'stable' | 'worsening' | 'insufficient';

export interface MetricTrend {
  key: string;
  label: string;
  unit: string;
  count: number;
  latest: number | null;
  latestAt: string | null;
  average: number | null;
  min: number | null;
  max: number | null;
  slopePerWeek: number | null;
  changeVsPrevious: number | null;
  variabilityPct: number | null;
  outOfRangeCount: number;
  direction: TrendDirection;
  assessment: TrendAssessment;
  normalRange: string;
  series: { date: string; value: number }[];
}

export interface TrendAlert {
  level: 'info' | 'warning' | 'danger';
  metric: string;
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

export interface MedicationAdherenceItem {
  reminderId: string;
  title: string;
  reminderTimes: string[];
  expectedDays: number;
  takenDays: number;
  skippedDays: number;
  missedDays: number;
  adherenceRate: number;
  currentStreak: number;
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

export const insightsService = {
  async getVitalsTrend(memberId: string, days = 30, ai = true): Promise<VitalsTrendResult> {
    const res = await apiClient.get<{ success: boolean; data: VitalsTrendResult }>(
      `/insights/vitals-trend/${memberId}`,
      { params: { days, ai }, timeout: 30000 }
    );
    return res.data.data;
  },

  async getAdherence(memberId: string, days = 30, ai = true): Promise<AdherenceReport> {
    const res = await apiClient.get<{ success: boolean; data: AdherenceReport }>(
      `/insights/adherence/${memberId}`,
      { params: { days, ai }, timeout: 30000 }
    );
    return res.data.data;
  },
};
