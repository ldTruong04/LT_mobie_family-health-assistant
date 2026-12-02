export const REMINDER_COLORS = {
  medication: '#10B981',
  appointment: '#F59E0B',
  vital: '#8B5CF6',
  vaccine: '#0284C7',
  other: '#6B7280',
} as const;

export type ReminderColorCategory = keyof typeof REMINDER_COLORS;

export const getReminderColorCategory = (item: {
  reminder_type?: string;
  title?: string;
  custom_type_label?: string;
}): ReminderColorCategory => {
  const type = item.reminder_type || '';
  const title = (item.title || '').toLowerCase();

  if (type === 'medication') return 'medication';
  if (type === 'appointment' || type === 'checkup') return 'appointment';
  if (
    type === 'vital_check' ||
    type === 'lab_test' ||
    title.includes('xét nghiệm') ||
    title.includes('đo chỉ số')
  ) return 'vital';
  if (type === 'vaccination') return 'vaccine';
  return 'other';
};
