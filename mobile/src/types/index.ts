export type StandardRelationship = 'Ông' | 'Bà' | 'Bố' | 'Mẹ' | 'Con' | 'Cháu' | 'Chắt' | string;
export const STANDARD_RELATIONSHIPS: StandardRelationship[] = ['Ông', 'Bà', 'Bố', 'Mẹ', 'Con', 'Cháu', 'Chắt'];

export type UserRole = 'owner' | 'caregiver' | 'deputy' | 'monitored_member' | 'member';
export type GlucoseState = 'fasting' | 'before_meal' | 'after_meal' | 'before_sleep' | 'random' | 'other';
export type WarningLevel = 'normal' | 'warning' | 'danger';
export type RecordType = 'new_exam' | 're_exam' | 'periodic_exam' | 'vaccination' | 'lab_test' | 'inpatient';

/** Một chỉ số trong phiếu kết quả xét nghiệm */
export interface LabResultItem {
  id?: string;
  testName: string;
  value: string;
  unit?: string;
  referenceRange?: string;
  flag?: 'high' | 'low' | 'normal' | null;
}

/** Sinh hiệu đo lúc khám (ghi trên phiếu khám) */
export interface VisitVitals {
  pulse?: number | null;
  systolicBp?: number | null;
  diastolicBp?: number | null;
  temperature?: number | null;
  weight?: number | null;
  spo2?: number | null;
}

export interface MedicalRecordDetails {
  visitVitals?: VisitVitals;
  treatmentMethod?: string;
  vaccine?: { name?: string; disease?: string; doseOrder?: number; lotNumber?: string; reaction?: string };
}
export type ReminderType = 'medication' | 'appointment' | 'checkup' | 'vital_check' | 'vaccination' | 'buy_medicine' | 'other';
export type FrequencyType = 'none' | 'daily' | 'weekly' | 'monthly' | 'custom';
export type ReminderStatus = 'pending' | 'completed' | 'skipped';

export interface UserProfile {
  id: string;
  fullName?: string;
  full_name?: string;
  email?: string;
  phone?: string;
  dateOfBirth?: string;
  date_of_birth?: string;
  gender?: 'male' | 'female' | 'other';
  bloodType?: string;
  blood_type?: string;
  height?: number;
  weight?: number;
  allergies?: string;
  underlyingConditions?: string;
  underlying_conditions?: string;
  emergencyPhone?: string;
  emergency_phone?: string;
  emergencyContactName?: string;
  emergency_contact_name?: string;
  avatarUrl?: string | null;
  created_at?: string;
}

export interface Family {
  id: string;
  name: string;
  inviteCode: string;
  createdBy: string;
  createdAt: string;
}

export interface FamilyMember {
  id: string;
  member_id?: string;
  familyId?: string;
  family_id?: string;
  userId?: string;
  user_id?: string;
  displayName?: string;
  display_name: string;
  role: UserRole;
  isDependent?: boolean;
  is_dependent?: boolean;
  managedBy?: string;
  managed_by?: string;
  manager_ids?: string[];
  managerIds?: string[];
  manager_name?: string;
  relationship?: string;
  date_of_birth?: string; // Ngày sinh riêng cho thành viên phụ thuộc
  joined_at?: string;
}

export interface MyFamilyItem {
  family_id: string;
  family_name: string;
  invite_code: string;
  member_id: string;
  user_id?: string;
  role: UserRole;
  display_name: string;
  relationship: string;
  is_dependent?: boolean;
  managed_by?: string;
  manager_ids?: string[];
  managerIds?: string[];
  manager_name?: string;
  date_of_birth?: string; // Ngày sinh riêng cho thành viên phụ thuộc
  joined_at?: string;
}

export interface VitalSign {
  id: string;
  familyMemberId?: string;
  family_member_id?: string;
  memberName?: string;
  member_name?: string;
  recordedBy?: string;
  recorded_by?: string;
  recorder_name?: string;
  systolicBp?: number;
  systolic_bp?: number;
  diastolicBp?: number;
  diastolic_bp?: number;
  bloodGlucose?: number;
  blood_glucose?: number;
  glucoseState?: GlucoseState;
  glucose_state?: GlucoseState;
  heartRate?: number;
  heart_rate?: number;
  temperature?: number;
  height?: number;
  weight?: number;
  bmi?: number;
  spO2?: number;
  spo2?: number;
  customVitalName?: string;
  custom_vital_name?: string;
  customVitalValue?: string;
  custom_vital_value?: string;
  warningLevel: WarningLevel;
  warning_level?: WarningLevel;
  notes?: string;
  measuredAt?: string;
  measured_at?: string;
}

export interface MedicationItem {
  id?: string;
  prescription_id?: string;
  name: string;
  dosage: string;
  frequency: string;
  timing: {
    morning: boolean;
    noon: boolean;
    evening: boolean;
  } | string;
  instructions: 'before_meal' | 'after_meal' | 'with_meal';
  /** Tổng số lượng kê trong đơn, VD "14 viên" */
  quantity?: string;
  total_quantity?: string | null;
  /** Cách dùng ghi trong đơn */
  usage?: string;
  usage_instructions?: string | null;
  startDate?: string;
  start_date?: string;
  endDate?: string;
  end_date?: string;
  createReminder?: boolean;
  reminderTimes?: string[];
  reminderFrequency?: FrequencyType;
  customDays?: number[];
  hasEndDate?: boolean;
  endDateDays?: number;
  enableNotification?: boolean;
}

export interface Prescription {
  id: string;
  prescription_name?: string;
  prescriptionName?: string;
  medical_record_id?: string;
  medications: MedicationItem[];
}

export interface MedicalRecordExpense {
  id?: string;
  category?: string;
  amount?: number;
  consultation_fee?: number;
  consultationFee?: number;
  lab_test_fee?: number;
  labTestFee?: number;
  medicine_fee?: number;
  medicineFee?: number;
  total_amount?: number;
  totalAmount?: number;
  notes?: string;
  receipt_url?: string;
  expense_date?: string;
}

export interface MedicalRecord {
  id: string;
  familyMemberId?: string;
  family_member_id?: string;
  recordedBy?: string;
  recorded_by?: string;
  recorder_name?: string;
  medicalFacility?: string;
  medical_facility?: string;
  recordType?: RecordType;
  record_type?: RecordType;
  reasonForVisit?: string;
  reason_for_visit?: string;
  preliminaryDiagnosis?: string;
  preliminary_diagnosis?: string;
  doctorConclusion?: string;
  doctor_conclusion?: string;
  documentImageUrl?: string;
  document_image_url?: string;
  documentImages?: string[];
  document_images?: string[];
  examinationDate?: string;
  examination_date?: string;
  prescriptions?: Prescription[];
  expense?: MedicalRecordExpense;
  expenses?: MedicalExpense[];
  created_at?: string;
  department?: string | null;
  doctor_name?: string | null;
  icd_code?: string | null;
  follow_up_date?: string | null;
  admission_date?: string | null;
  discharge_date?: string | null;
  details?: MedicalRecordDetails | null;
  lab_results?: { id?: string; test_name: string; result_value: string; unit?: string | null; reference_range?: string | null; flag?: string | null }[];
}

export interface ReminderLog {
  id: string;
  reminder_id: string;
  scheduled_time: string;
  status: ReminderStatus;
  action_time: string;
}

export interface Reminder {
  id: string;
  family_member_id?: string;
  created_by?: string;
  creator_name?: string;
  reminder_type: ReminderType;
  title: string;
  notes?: string;
  frequency_type: FrequencyType;
  reminder_times: string[];
  start_date?: string;
  end_date?: string;
  custom_days?: number[];
  enable_notification?: boolean;
  custom_type_label?: string;
  is_active: boolean;
  created_at: string;
  recent_logs?: ReminderLog[];
}

export interface TreatmentMedication {
  id?: string;
  roadmap_id?: string;
  name: string;
  dosage: string;
  timing: {
    morning?: string;
    noon?: string;
    afternoon?: string;
    evening?: string;
    bedtime?: string;
  } | string;
  instructions: 'before_meal' | 'after_meal' | 'with_meal' | 'before_sleep';
  advance_alert_minutes?: number;
}

export interface CycleStatus {
  hasCycle: boolean;
  isTodayActiveDosing: boolean;
  currentDayInCycle: number;
  totalCycleDays: number;
  phase: 'on' | 'off' | 'regular' | 'completed' | 'not_started';
  message: string;
}

export interface TreatmentRoadmap {
  id: string;
  family_member_id: string;
  created_by?: string;
  creator_name?: string;
  title: string;
  diagnosis?: string;
  start_date: string;
  end_date: string;
  cycle_days_on?: number;
  cycle_days_off?: number;
  status: 'active' | 'completed' | 'paused';
  notes?: string;
  medications?: TreatmentMedication[];
  cycleStatus?: CycleStatus;
  progressPercent?: number;
  created_at?: string;
}

export interface VaccineScheduleItem {
  id: string;
  family_member_id: string;
  member_name?: string;
  vaccine_name: string;
  disease_prevented: string;
  dose_order: number;
  dose_name: string;
  target_age_months?: number;
  target_age_group?: string;
  scheduled_date: string;
  status: 'completed' | 'upcoming' | 'overdue' | 'scheduled' | 'booster' | 'skipped';
  administered_date?: string;
  administered_location?: string;
  batch_number?: string;
  notes?: string;
  advance_alert_days?: number;
  catalog_template_id?: string;
  is_custom?: boolean;
  created_at?: string;
  updated_at?: string;
}

// Response khi lấy lịch tiêm của thành viên
export interface VaccineScheduleResponse {
  vaccines: VaccineScheduleItem[];
  hasProfile?: boolean;
  needsBirthDate: boolean;
  /** Các bệnh (tên viết thường) người dùng đã bỏ theo dõi. */
  hiddenDiseases?: string[];
  memberName?: string;
  /** Ngày sinh từ hồ sơ tài khoản hoặc hồ sơ phụ thuộc, để người dùng xác nhận. */
  birthDate?: string;
  message?: string;
}

// Mũi tiêm sắp đến hạn (dùng cho widget trang chủ)
export interface UpcomingVaccineItem {
  id: string;
  vaccine_name: string;
  dose_name: string;
  scheduled_date: string;
  status: 'upcoming' | 'overdue' | 'scheduled';
  advance_alert_days?: number;
  member_id: string;
  member_name: string;
  is_dependent: boolean;
}

export interface MedicalExpense {
  id: string;
  family_member_id: string;
  medical_record_id?: string | null;
  category?: string;
  amount?: number;
  consultation_fee: number;
  lab_test_fee: number;
  medicine_fee: number;
  total_amount: number;
  expense_date: string;
  notes?: string;
  receipt_url?: string;
  /** Tên thành viên (khi lấy theo cả gia đình). */
  member_name?: string;
  /** Thông tin lần khám nếu khoản chi lấy từ bệnh án. */
  record_facility?: string | null;
  record_type?: string | null;
  record_reason?: string | null;
  record_diagnosis?: string | null;
  record_date?: string | null;
}

export interface ExpenseSummary {
  total_consultation: number;
  total_lab_tests: number;
  total_medicine: number;
  total_amount: number;
}

export interface MemberExpenseCategoryItem {
  category: string;
  total: number;
  count: number;
}

export interface MemberExpenseBreakdownItem {
  member_id: string;
  display_name: string;
  member_total: number;
}

export interface FamilyExpenseStats {
  overall: {
    total_consultation: number;
    total_lab_tests: number;
    total_medicine: number;
    total_amount: number;
  };
  memberBreakdown: MemberExpenseBreakdownItem[];
  categoryBreakdown?: MemberExpenseCategoryItem[];
  allExpenses?: MedicalExpense[];
}

export type ScannedDocumentType = 'exam' | 'prescription' | 'lab_test' | 'discharge' | 'vaccination';

/** Kết quả AI quét giấy tờ y tế: chỉ chứa nhóm trường đúng với loại giấy tờ nhận diện được */
export interface OCRResultData {
  documentType?: ScannedDocumentType;
  documentTypeLabel?: string;
  recordType?: RecordType;
  medicalFacility?: string;
  department?: string;
  doctorName?: string;
  reasonForVisit?: string;
  preliminaryDiagnosis?: string;
  icdCode?: string;
  doctorConclusion?: string;
  examinationDate?: string;
  followUpDate?: string;
  visitVitals?: VisitVitals;
  medications?: (Partial<MedicationItem> & { name: string; quantity?: string; usage?: string })[];
  labResults?: LabResultItem[];
  admissionDate?: string;
  dischargeDate?: string;
  treatmentMethod?: string;
  vaccine?: { name?: string; disease?: string; doseOrder?: number; lotNumber?: string };
  /** Ảnh vừa quét, để tự đính kèm vào bệnh án */
  scannedImageUri?: string;
  isSample?: boolean;
}

export interface AIChatMessage {
  id?: string;
  role: 'user' | 'model' | 'assistant';
  content: string;
  intent?: string;
  created_at?: string;
  /** Nguồn dữ liệu / tri thức AI đã dùng (hồ sơ, thuốc đang dùng, sinh hiệu...) */
  sources?: string[];
  memberName?: string;
  isEmergency?: boolean;
}

export interface AIChatResponse {
  answer: string;
  intent?: string;
  disclaimer?: string;
}

// Navigation Param Lists
export type RootStackParamList = {
  Auth: undefined;
  ProfileSetup: undefined;
  Main: undefined;
  VaccineDiseaseDetails: {
    memberId: string;
    memberName: string;
    diseaseName: string;
    canEdit?: boolean;
    initialItems?: VaccineScheduleItem[];
  };
  UserGuide: undefined;
  Reports: undefined;
  VaccineSchedule: undefined;
};

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
};

export type MainTabParamList = {
  HomeTab: undefined;
  VitalsTab: undefined;
  RecordsTab: { focusRecordId?: string } | undefined;
  RemindersTab: { stream?: 'daily' | 'treatment'; selectedDate?: string } | undefined;
  ExpensesTab: undefined;
  AITab: undefined;
  ProfileTab: undefined;
};
