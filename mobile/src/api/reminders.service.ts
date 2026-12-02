import { apiClient } from './client';
import { Reminder, ReminderType, FrequencyType, ReminderStatus, ReminderLog } from '../types';

export interface CreateReminderPayload {
  familyMemberId: string;
  reminderType: ReminderType;
  title: string;
  notes?: string;
  frequencyType: FrequencyType;
  reminderTimes: string[];
  startDate?: string;
  endDate?: string;
  customDays?: number[];
  enableNotification?: boolean;
  customTypeLabel?: string;
}

export const remindersService = {
  async createReminder(payload: CreateReminderPayload): Promise<{ message: string; reminder: Reminder }> {
    const response = await apiClient.post('/reminders', payload);
    return response.data;
  },

  async getMemberReminders(familyMemberId: string): Promise<Reminder[]> {
    const response = await apiClient.get<{ reminders: Reminder[] }>(`/reminders/member/${familyMemberId}`);
    return response.data.reminders;
  },

  async logReminderAction(reminderId: string, scheduledTime: string, status: ReminderStatus): Promise<{ message: string; log: ReminderLog }> {
    const response = await apiClient.post(`/reminders/${reminderId}/log`, {
      scheduledTime,
      status,
    });
    return response.data;
  },

  async updateReminder(reminderId: string, payload: Partial<CreateReminderPayload> & { isActive?: boolean }): Promise<{ message: string; reminder: Reminder }> {
    const response = await apiClient.put(`/reminders/${reminderId}`, payload);
    return response.data;
  },

  async deleteReminder(reminderId: string): Promise<{ message: string }> {
    const response = await apiClient.delete(`/reminders/${reminderId}`);
    return response.data;
  },
};
