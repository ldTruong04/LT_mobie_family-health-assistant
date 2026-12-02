import { apiClient } from './client';
import { TreatmentRoadmap, TreatmentMedication } from '../types';

export interface CreateRoadmapPayload {
  familyMemberId: string;
  /** Thành viên khác cùng áp dụng phác đồ (chỉ trưởng nhóm, phó nhóm). */
  extraMemberIds?: string[];
  title: string;
  diagnosis?: string;
  startDate: string;
  endDate: string;
  cycleDaysOn?: number;
  cycleDaysOff?: number;
  notes?: string;
  medications?: {
    name: string;
    dosage: string;
    timing: any;
    instructions: string;
    advanceAlertMinutes?: number;
  }[];
}

export const treatmentService = {
  async getMemberRoadmaps(memberId: string): Promise<TreatmentRoadmap[]> {
    const res = await apiClient.get<{ roadmaps: TreatmentRoadmap[] }>(`/treatment/roadmaps/${memberId}`);
    return res.data.roadmaps || [];
  },

  async createRoadmap(payload: CreateRoadmapPayload): Promise<TreatmentRoadmap> {
    const res = await apiClient.post<{ message: string; roadmap: TreatmentRoadmap }>('/treatment/roadmaps', payload);
    return res.data.roadmap;
  },

  async deleteRoadmap(id: string): Promise<void> {
    await apiClient.delete(`/treatment/roadmaps/${id}`);
  },

  async logDose(payload: { roadmapId: string; medicationId?: string; logDate: string; timeSlot: string; status?: string }): Promise<any> {
    const res = await apiClient.post('/treatment/log-dose', payload);
    return res.data;
  },

};
