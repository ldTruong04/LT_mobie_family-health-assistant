import { apiClient } from './client';

export interface SOSAlertPayload {
  familyId: string;
  familyMemberId: string;
  latitude?: number;
  longitude?: number;
  address?: string;
  message?: string;
}

export const emergencyService = {
  async triggerSOS(payload: SOSAlertPayload) {
    const response = await apiClient.post<{ success: boolean; message: string; sosAlert: any }>(
      '/emergency/sos',
      payload
    );
    return response.data.sosAlert;
  },

  async getEmergencyMedicalId(memberId: string) {
    const response = await apiClient.get<{ success: boolean; medicalId: any }>(
      `/emergency/medical-id/${memberId}`
    );
    return response.data.medicalId;
  },

  async getActiveAlerts(familyId: string) {
    const response = await apiClient.get<{ success: boolean; alerts: any[] }>(
      `/emergency/alerts/${familyId}`
    );
    return response.data.alerts;
  },
};
