import { apiClient } from './client';
import { MedicalRecord, RecordType, MedicationItem, MedicalRecordDetails, LabResultItem } from '../types';

export interface CreateMedicalRecordPayload {
  familyMemberId: string;
  medicalFacility: string;
  recordType: RecordType;
  reasonForVisit: string;
  preliminaryDiagnosis?: string;
  doctorConclusion?: string;
  documentImageUrl?: string;
  documentImages?: string[];
  examinationDate: string;
  prescription?: {
    prescriptionName?: string;
    medications: MedicationItem[];
  };
  expenses?: Array<{
    category: string;
    amount: number;
    notes?: string;
    receiptUrl?: string;
  }>;
  // Trường theo giấy tờ y tế VN
  department?: string | null;
  doctorName?: string | null;
  icdCode?: string | null;
  followUpDate?: string | null;
  admissionDate?: string | null;
  dischargeDate?: string | null;
  details?: MedicalRecordDetails | null;
  labResults?: LabResultItem[];
}

export const recordsService = {
  async createMedicalRecord(payload: CreateMedicalRecordPayload): Promise<{ message: string; medicalRecord: MedicalRecord }> {
    const response = await apiClient.post('/medical-records', payload);
    return response.data;
  },

  async getMemberRecords(familyMemberId: string): Promise<MedicalRecord[]> {
    const response = await apiClient.get<{ medicalRecords: MedicalRecord[] }>(`/medical-records/member/${familyMemberId}`);
    return response.data.medicalRecords;
  },

  async updateMedicalRecord(recordId: string, payload: Partial<CreateMedicalRecordPayload>): Promise<{ message: string; medicalRecord: MedicalRecord }> {
    const response = await apiClient.put(`/medical-records/${recordId}`, payload);
    return response.data;
  },

  async deleteMedicalRecord(recordId: string): Promise<{ message: string }> {
    const response = await apiClient.delete(`/medical-records/${recordId}`);
    return response.data;
  },
};
