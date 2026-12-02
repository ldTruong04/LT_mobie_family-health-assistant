import { apiClient } from './client';
import { FamilyMember, MyFamilyItem } from '../types';

export interface CreateFamilyPayload {
  familyName: string;
  memberDisplayName: string;
  relationship?: string;
}

export interface JoinFamilyPayload {
  inviteCode: string;
  displayName: string;
  relationship?: string;
}

export interface CreateDependentPayload {
  familyId: string;
  displayName: string;
  relationship?: string;
  dateOfBirth?: string; // YYYY-MM-DD — ngày sinh riêng cho trẻ phụ thuộc
  managerIds?: string[]; // Danh sách ID các thành viên có tài khoản chịu trách nhiệm quản lý
  account?: string; // Tùy chọn: Email / SĐT / Tên đăng nhập nếu tạo kèm tài khoản ngay
  password?: string; // Tùy chọn: Mật khẩu đăng nhập
}

export interface UpdateMemberPayload {
  memberId: string;
  displayName: string;
  relationship?: string;
  dateOfBirth?: string | null; // YYYY-MM-DD hoặc null để xóa
}

export interface GraduateDependentPayload {
  familyId: string;
  targetMemberId: string;
  account: string; // Email hoặc số điện thoại
  password: string;
  fullName?: string;
}

export const familyService = {
  async updateMember(payload: UpdateMemberPayload): Promise<{ message: string; member: FamilyMember }> {
    const response = await apiClient.post('/family/update-member', payload);
    return response.data;
  },

  async createFamily(payload: CreateFamilyPayload): Promise<{ message: string; family: any; membership: FamilyMember }> {
    const response = await apiClient.post('/family/create', payload);
    return response.data;
  },

  async joinFamily(payload: JoinFamilyPayload): Promise<{ message: string; family: any; membership: FamilyMember }> {
    const response = await apiClient.post('/family/join', payload);
    return response.data;
  },

  async scanQRCode(payload: { imageBase64?: string; imageUrl?: string }): Promise<{ success: boolean; inviteCode: string; rawPayload?: string }> {
    const response = await apiClient.post('/family/scan-qr', payload);
    return response.data;
  },

  async getMyFamilies(): Promise<MyFamilyItem[]> {
    const response = await apiClient.get<{ families: MyFamilyItem[] }>('/family/my-families');
    return response.data.families;
  },

  async getFamilyMembers(familyId: string): Promise<FamilyMember[]> {
    const response = await apiClient.get<{ members: FamilyMember[] }>(`/family/${familyId}/members`);
    return response.data.members;
  },

  async createDependent(payload: CreateDependentPayload): Promise<{ message: string; member: FamilyMember }> {
    const response = await apiClient.post('/family/dependent', payload);
    return response.data;
  },

  async assignRole(familyId: string, targetMemberId: string, newRole: string): Promise<{ message: string }> {
    const response = await apiClient.post('/family/assign-role', { familyId, targetMemberId, newRole });
    return response.data;
  },

  async removeMember(familyId: string, targetMemberId: string): Promise<{ message: string }> {
    const response = await apiClient.post('/family/remove-member', { familyId, targetMemberId });
    return response.data;
  },

  async transferOwner(familyId: string, targetMemberId: string): Promise<{ message: string }> {
    const response = await apiClient.post('/family/transfer-owner', { familyId, targetMemberId });
    return response.data;
  },

  async transferDependentManager(familyId: string, targetMemberId: string, newManagerUserId: string): Promise<{ message: string }> {
    const response = await apiClient.post('/family/transfer-manager', { familyId, targetMemberId, newManagerUserId });
    return response.data;
  },

  async dissolveFamily(familyId: string): Promise<{ message: string; familyDeleted?: boolean }> {
    const response = await apiClient.post('/family/dissolve', { familyId });
    return response.data;
  },

  async leaveFamily(familyId: string, successorMemberId?: string): Promise<{ message: string; familyDeleted?: boolean; successorName?: string }> {
    const response = await apiClient.post('/family/leave', { familyId, successorMemberId });
    return response.data;
  },

  async graduateDependent(payload: GraduateDependentPayload): Promise<{ message: string; user: any; member: FamilyMember }> {
    const response = await apiClient.post('/family/graduate-dependent', payload);
    return response.data;
  },

  /**
   * Cập nhật ngày sinh cho thành viên phụ thuộc.
   * Gọi riêng khi phụ huynh nhập ngày sinh trong luồng tiêm chủng.
   */
  async updateMemberBirthDate(
    memberId: string,
    displayName: string,
    dateOfBirth: string
  ): Promise<{ message: string; member: any }> {
    const response = await apiClient.post('/family/update-member', {
      memberId,
      displayName,
      dateOfBirth,
    });
    return response.data;
  },
};
