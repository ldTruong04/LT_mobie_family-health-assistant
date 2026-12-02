import { apiClient } from './client';
import { MedicalExpense, ExpenseSummary, FamilyExpenseStats } from '../types';

export interface AddExpensePayload {
  familyMemberId?: string;
  family_member_id?: string;
  medicalRecordId?: string;
  category?: string;
  amount?: number;
  consultationFee?: number;
  consultation_fee?: number;
  labTestFee?: number;
  lab_test_fee?: number;
  medicineFee?: number;
  medicine_fee?: number;
  expenseDate?: string;
  expense_date?: string;
  notes?: string;
  receiptUrl?: string;
  receipt_url?: string;
}

export const expensesService = {
  async createExpense(payload: AddExpensePayload): Promise<{ message: string; expense: MedicalExpense }> {
    const formatted = {
      familyMemberId: payload.familyMemberId || payload.family_member_id,
      medicalRecordId: payload.medicalRecordId,
      category: payload.category || 'Khám bệnh',
      amount: payload.amount,
      consultationFee: payload.consultationFee ?? payload.consultation_fee,
      labTestFee: payload.labTestFee ?? payload.lab_test_fee,
      medicineFee: payload.medicineFee ?? payload.medicine_fee,
      expenseDate: payload.expenseDate || payload.expense_date,
      notes: payload.notes,
      receiptUrl: payload.receiptUrl || payload.receipt_url,
    };
    const response = await apiClient.post('/expenses', formatted);
    return response.data;
  },

  async getMemberExpenses(familyMemberId: string): Promise<{ summary: ExpenseSummary; expenses: MedicalExpense[] }> {
    const response = await apiClient.get<{ summary: ExpenseSummary; expenses: MedicalExpense[] }>(`/expenses/member/${familyMemberId}`);
    return response.data;
  },

  async getFamilyExpensesStats(familyId: string): Promise<FamilyExpenseStats> {
    const response = await apiClient.get<FamilyExpenseStats>(`/expenses/family-stats/${familyId}`);
    return response.data;
  },

  async deleteExpense(id: string): Promise<{ message: string }> {
    const response = await apiClient.delete<{ message: string }>(`/expenses/${id}`);
    return response.data;
  },
};
