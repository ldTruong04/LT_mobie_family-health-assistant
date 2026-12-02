import { apiClient } from './client';
import { VaccineScheduleItem, VaccineScheduleResponse, UpcomingVaccineItem } from '../types';

export interface VaccineDiseaseInfo {
  disease_key: string;
  summary: string;
  transmission: string;
  concern: string;
  causative_agent?: string;
  recommended_age?: string;
  vaccine_schedule_detail?: string;
  source_url?: string;
  strain_details?: string;
  catalog_templates?: Array<{
    id: string;
    plan_key: string;
    disease_name: string;
    vaccine_label: string;
    dose_order: number;
    dose_count: number;
    dose_name: string;
    target_age_months: number;
    target_age_days: number;
    target_age_group: string;
    route: 'injection' | 'oral' | 'nasal' | 'other';
    recurrence_months: number | null;
    is_active: boolean;
  }>;
}

let cachedDiseaseInfo: VaccineDiseaseInfo[] | null = null;
let cachedCatalog: any[] | null = null;
const memberScheduleCache = new Map<string, { data: VaccineScheduleResponse; time: number }>();

export const clearVaccineClientCache = () => {
  cachedDiseaseInfo = null;
  cachedCatalog = null;
  memberScheduleCache.clear();
};

export const vaccineService = {
  async getDiseaseInfo(force = false): Promise<VaccineDiseaseInfo[]> {
    if (!force && cachedDiseaseInfo) {
      return cachedDiseaseInfo;
    }
    const res = await apiClient.get<{ diseases: VaccineDiseaseInfo[] }>('/vaccine/diseases');
    cachedDiseaseInfo = res.data.diseases || [];
    return cachedDiseaseInfo;
  },

  /**
   * Lấy toàn bộ danh mục phác đồ tiêm chủng chuẩn trong database (master catalog).
   * Dùng để hiển thị danh mục các mũi tiêm một người phải tiêm trong đời.
   */
  async getCatalog(force = false): Promise<any[]> {
    if (!force && cachedCatalog) {
      return cachedCatalog;
    }
    const res = await apiClient.get<{ templates: any[] }>('/vaccine/catalog');
    cachedCatalog = res.data.templates || [];
    return cachedCatalog;
  },
  /**
   * Lấy lịch tiêm chủng của thành viên.
   * Response mới có thêm needsBirthDate flag.
   */
  async getMemberSchedule(memberId: string, force = false): Promise<VaccineScheduleResponse> {
    const cached = memberScheduleCache.get(memberId);
    if (!force && cached && Date.now() - cached.time < 15000) {
      return cached.data;
    }
    const res = await apiClient.get<VaccineScheduleResponse>(`/vaccine/schedule/${memberId}`);
    const data: VaccineScheduleResponse = {
      vaccines: res.data.vaccines || [],
      hasProfile: res.data.hasProfile ?? ((res.data.vaccines || []).length > 0),
      needsBirthDate: res.data.needsBirthDate ?? false,
      hiddenDiseases: res.data.hiddenDiseases || [],
      memberName: res.data.memberName,
      birthDate: res.data.birthDate,
      message: res.data.message,
    };
    memberScheduleCache.set(memberId, { data, time: Date.now() });
    return data;
  },

  /**
   * Sinh lại lịch tiêm chủng theo ngày sinh.
   * Bắt buộc phải truyền birthDate (YYYY-MM-DD).
   * Bảo toàn các mũi đã completed.
   */
  /** Lưu danh sách bệnh không theo dõi trong sổ tiêm chủng của thành viên. */
  async setTracking(memberId: string, hiddenDiseases: string[]): Promise<string[]> {
    memberScheduleCache.delete(memberId);
    const res = await apiClient.put<{ hiddenDiseases: string[] }>(`/vaccine/tracking/${memberId}`, { hiddenDiseases });
    return res.data.hiddenDiseases || [];
  },

  async generateSchedule(memberId: string, birthDate: string): Promise<VaccineScheduleItem[]> {
    memberScheduleCache.delete(memberId);
    const res = await apiClient.post<{ message: string; vaccines: VaccineScheduleItem[]; preservedCount: number }>(
      `/vaccine/generate/${memberId}`,
      { birthDate }
    );
    return res.data.vaccines || [];
  },

  /**
   * Ghi nhận mũi tiêm thực tế.
   * administeredDate là bắt buộc.
   */
  async recordShot(
    id: string,
    payload: {
      administeredDate?: string;
      administeredLocation?: string;
      batchNumber?: string;
      notes?: string;
      status?: 'completed' | 'upcoming' | 'overdue' | 'skipped';
      vaccineName?: string;
    }
  ): Promise<VaccineScheduleItem> {
    memberScheduleCache.clear();
    const res = await apiClient.put<{ message: string; vaccine: VaccineScheduleItem }>(`/vaccine/record/${id}`, payload);
    return res.data.vaccine;
  },

  /**
   * Thêm mũi tiêm tùy chỉnh ngoài phác đồ hoặc theo hãng/liều lượng cụ thể.
   */
  async addCustomVaccine(payload: {
    familyMemberId: string;
    vaccineName: string;
    diseasePrevented?: string;
    doseName?: string;
    doseOrder?: number;
    targetAgeGroup?: string;
    scheduledDate: string;
    administeredDate?: string;
    administeredLocation?: string;
    batchNumber?: string;
    notes?: string;
    status?: 'completed' | 'upcoming' | 'scheduled' | 'skipped';
    applyToAll?: boolean;
    /** Thành viên khác cùng áp dụng (chỉ trưởng nhóm, phó nhóm). */
    memberIds?: string[];
    /** Bật kiểm tra thời gian giãn cách tối thiểu với các mũi đã có (server trả 409 nếu quá gần) */
    checkInterval?: boolean;
  }): Promise<VaccineScheduleItem> {
    memberScheduleCache.clear();
    const res = await apiClient.post<{ message: string; vaccine: VaccineScheduleItem }>('/vaccine/custom', payload);
    return res.data.vaccine;
  },

  /**
   * Lấy danh sách mũi tiêm sắp đến hạn (≤30 ngày) của tất cả trẻ trong gia đình.
   * Dùng cho widget trang chủ.
   */
  async getUpcomingForFamily(familyId: string): Promise<UpcomingVaccineItem[]> {
    const res = await apiClient.get<{ upcoming: UpcomingVaccineItem[] }>(
      `/vaccine/upcoming/family/${familyId}`
    );
    return res.data.upcoming || [];
  },
};
