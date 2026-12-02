import { apiClient } from './client';

export interface FamilySummaryReport {
  months: number;
  generatedAt: string;
  overview: {
    totalExpense: number;
    visits: number;
    abnormalLabs: number;
    totalLabs: number;
    avgAdherence: number | null;
    membersNeedAttention: number;
  };
  expenses: {
    monthly: { month: string; total: number }[];
    byCategory: { category: string; count: number; total: number }[];
  };
  visits: {
    byType: { record_type: string; count: number }[];
    monthly: { month: string; count: number }[];
    topDiagnoses: { diagnosis: string; icd_code: string | null; count: number }[];
  };
  vaccines: { completed: number; upcoming: number; overdue: number };
  upcomingAppointments: { id: string; title: string; type: string; date: string; memberName: string }[];
  members: {
    memberId: string;
    name: string;
    relationship?: string;
    vitalsStatus: 'good' | 'watch' | 'concern' | 'no_data';
    alerts: { level: 'info' | 'warning' | 'danger'; title: string }[];
    measurements: number;
    adherenceRate: number | null;
    adherenceLabel: string | null;
    expenseTotal: number;
  }[];
}

export const reportsService = {
  async getFamilySummary(familyId: string, months = 6): Promise<FamilySummaryReport> {
    const response = await apiClient.get<{ data: FamilySummaryReport }>(`/reports/family-summary/${familyId}`, {
      params: { months },
      timeout: 60000,
    });
    return response.data.data;
  },
};
