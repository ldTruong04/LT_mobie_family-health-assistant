export type GlucoseState = 'fasting' | 'after_meal' | 'random';
export type WarningLevel = 'normal' | 'warning' | 'danger';

export interface MedicationItem {
  id?: string;
  name: string;
  dosage: string;
  frequency: string;
  timing: {
    morning: boolean;
    noon: boolean;
    evening: boolean;
  };
  instructions: 'before_meal' | 'after_meal' | 'with_meal';
  /** Tổng số lượng kê trong đơn, VD "14 viên" */
  quantity?: string;
  /** Cách dùng ghi trong đơn, VD "Uống sáng 1 viên, tối 1 viên sau ăn" */
  usage?: string;
  startDate: string;
  endDate?: string;
}
