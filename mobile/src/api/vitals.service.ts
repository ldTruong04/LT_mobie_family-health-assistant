import { apiClient } from './client';
import { VitalSign, GlucoseState } from '../types';

export interface AddVitalSignPayload {
  familyMemberId: string;
  vitalType?: string;
  systolicBp?: number;
  diastolicBp?: number;
  bloodGlucose?: number;
  glucoseState?: GlucoseState | string;
  temperature?: number;
  heartRate?: number;
  spO2?: number;
  spo2?: number;
  height?: number;
  weight?: number;
  customVitalName?: string;
  custom_vital_name?: string;
  customVitalValue?: string;
  custom_vital_value?: string;
  notes?: string;
  measuredAt?: string;
}

export const vitalsService = {
  async addVitalSign(payload: AddVitalSignPayload): Promise<{ message: string; vitalSign: VitalSign }> {
    const response = await apiClient.post('/vitals', payload);
    return response.data;
  },

  async getMemberVitalSigns(familyMemberId: string): Promise<VitalSign[]> {
    const response = await apiClient.get<{ vitalSigns: VitalSign[] }>(`/vitals/member/${familyMemberId}`);
    return response.data.vitalSigns;
  },

  async updateVitalSign(id: string, payload: Partial<AddVitalSignPayload>): Promise<{ message: string; vitalSign: VitalSign }> {
    const response = await apiClient.put<{ message: string; vitalSign: VitalSign }>(`/vitals/${id}`, payload);
    return response.data;
  },

  async deleteVitalSign(id: string): Promise<{ message: string }> {
    const response = await apiClient.delete<{ message: string }>(`/vitals/${id}`);
    return response.data;
  },
};
