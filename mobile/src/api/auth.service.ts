import { apiClient, TOKEN_KEY, storage } from './client';
import { UserProfile } from '../types';

export interface RegisterPayload {
  fullName: string;
  email?: string;
  phone?: string;
  password: string;
}

export interface LoginPayload {
  account: string;
  password: string;
}

export interface AuthResponse {
  message: string;
  token?: string;
  user?: UserProfile;
  requiresOtp?: boolean;
  requireOtp?: boolean;
  requiresRestore?: boolean;
  daysRemaining?: number;
  account?: string;
  otpCode?: string;
  previewOtp?: string;
  isPermanentlyDeleted?: boolean;
  deletedAt?: string;
}

export const authService = {
  async register(payload: RegisterPayload): Promise<AuthResponse> {
    const response = await apiClient.post<AuthResponse>('/auth/register', payload);
    if (response.data.token) {
      await storage.setItem(TOKEN_KEY, response.data.token);
    }
    return response.data;
  },

  async login(payload: LoginPayload): Promise<AuthResponse> {
    const response = await apiClient.post<AuthResponse>('/auth/login', payload);
    if (response.data.token) {
      await storage.setItem(TOKEN_KEY, response.data.token);
    }
    return response.data;
  },

  async getProfile(): Promise<UserProfile> {
    const response = await apiClient.get<{ user: UserProfile }>('/auth/me');
    return response.data.user;
  },

  async updateProfile(payload: Partial<UserProfile>): Promise<UserProfile> {
    const response = await apiClient.put<{ user: UserProfile; message: string }>('/auth/profile', payload);
    return response.data.user;
  },

  /** Lưu ảnh đại diện (data URI đã thu nhỏ) hoặc truyền null để dùng ảnh mặc định. */
  async updateAvatar(avatarUrl: string | null): Promise<{ message: string; avatarUrl: string | null }> {
    const response = await apiClient.put<{ message: string; avatarUrl: string | null }>('/auth/avatar', { avatarUrl });
    return response.data;
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<{ message: string }> {
    const response = await apiClient.put<{ message: string }>('/auth/change-password', {
      currentPassword,
      newPassword,
    });
    return response.data;
  },

  async verifyRegisterOtp(account: string, otpCode: string): Promise<AuthResponse> {
    const response = await apiClient.post<AuthResponse>('/auth/verify-register-otp', {
      account,
      email: account,
      otpCode,
    });
    if (response.data.token) {
      await storage.setItem(TOKEN_KEY, response.data.token);
    }
    return response.data;
  },

  async forgotPassword(email: string, purpose?: string): Promise<{ message: string; previewOtp?: string }> {
    const response = await apiClient.post<{ message: string; previewOtp?: string }>('/auth/forgot-password', {
      email,
      account: email,
      purpose,
    });
    return response.data;
  },

  async verifyForgotPasswordOtp(email: string, otpCode: string): Promise<{ message: string }> {
    const response = await apiClient.post<{ message: string }>('/auth/verify-otp', { email, otpCode });
    return response.data;
  },

  async resetPassword(email: string, otpCode: string, newPassword: string): Promise<{ message: string }> {
    const response = await apiClient.post<{ message: string }>('/auth/reset-password', { email, otpCode, newPassword });
    return response.data;
  },

  async logout(): Promise<void> {
    await storage.deleteItem(TOKEN_KEY);
  },

  async requestDeleteAccount(): Promise<{ message: string; account?: string; previewOtp?: string }> {
    const response = await apiClient.post<{ message: string; account?: string; previewOtp?: string }>('/auth/request-delete-account');
    return response.data;
  },

  async confirmDeleteAccount(otpCode: string): Promise<{ message: string; deletedAt: string }> {
    const response = await apiClient.post<{ message: string; deletedAt: string }>('/auth/confirm-delete-account', {
      otpCode,
    });
    return response.data;
  },

  async sendRestoreOtp(account: string): Promise<{ message: string; previewOtp?: string }> {
    const response = await apiClient.post<{ message: string; previewOtp?: string }>('/auth/send-restore-otp', {
      account,
    });
    return response.data;
  },

  async restoreAccount(account: string, otpCode: string): Promise<AuthResponse> {
    const response = await apiClient.post<AuthResponse>('/auth/restore-account', {
      account,
      otpCode,
    });
    if (response.data.token) {
      await storage.setItem(TOKEN_KEY, response.data.token);
    }
    return response.data;
  },

  async getToken(): Promise<string | null> {
    return await storage.getItem(TOKEN_KEY);
  },
};
