import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { UserProfile } from '../types';
import { authService, LoginPayload, RegisterPayload } from '../api/auth.service';
import { setUnauthorizedHandler, storage } from '../api/client';

interface AuthContextType {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  needsProfileSetup: boolean;
  login: (payload: LoginPayload) => Promise<any>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  skipProfileSetup: () => Promise<void>;
  completeProfileSetup: (payload: Partial<UserProfile>) => Promise<void>;
  loginWithResponse: (authRes: any) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [needsProfileSetup, setNeedsProfileSetup] = useState<boolean>(false);

  const checkNeedsProfileSetup = async (currentUser: UserProfile | null) => {
    if (!currentUser) {
      setNeedsProfileSetup(false);
      return;
    }
    try {
      const skippedKey = `profile_setup_skipped_${currentUser.id}`;
      const isSkipped = await storage.getItem(skippedKey);
      if (isSkipped === 'true') {
        setNeedsProfileSetup(false);
        return;
      }
      // Kiểm tra xem người dùng đã có thông tin cá nhân cơ bản hay chưa
      const hasDetails = Boolean(
        (currentUser.dateOfBirth || currentUser.date_of_birth) &&
        currentUser.gender &&
        (currentUser.height || currentUser.weight || currentUser.bloodType || currentUser.blood_type)
      );
      setNeedsProfileSetup(!hasDetails);
    } catch {
      setNeedsProfileSetup(false);
    }
  };

  const initAuth = async () => {
    try {
      const token = await authService.getToken();
      if (token) {
        const profile = await authService.getProfile();
        setUser(profile);
        await checkNeedsProfileSetup(profile);
      } else {
        setUser(null);
        setNeedsProfileSetup(false);
      }
    } catch (error) {
      console.warn('Xác thực ban đầu thất bại hoặc token hết hạn:', error);
      await authService.logout();
      setUser(null);
      setNeedsProfileSetup(false);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    initAuth();
    setUnauthorizedHandler(() => {
      setUser(null);
      setNeedsProfileSetup(false);
    });
  }, []);

  // Không bật isLoading toàn cục ở đây: RootNavigator sẽ gỡ LoginScreen khi isLoading = true,
  // làm mất hộp thoại khôi phục tài khoản và thông báo lỗi. LoginScreen tự hiển thị trạng thái chờ.
  const login = async (payload: LoginPayload) => {
    const res = await authService.login(payload);
    if (res.requiresRestore) {
      return res;
    }
    let profile = res.user;
    if (!profile) {
      profile = await authService.getProfile();
    }
    await checkNeedsProfileSetup(profile);
    setUser(profile);
    return res;
  };

  const loginWithResponse = async (authRes: any) => {
    setIsLoading(true);
    try {
      let profile = authRes.user;
      if (!profile) {
        profile = await authService.getProfile();
      }
      setUser(profile);
      await checkNeedsProfileSetup(profile);
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (payload: RegisterPayload) => {
    setIsLoading(true);
    try {
      const res = await authService.register(payload);
      let profile = res.user;
      if (!profile) {
        profile = await authService.getProfile();
      }
      setUser(profile);
      await checkNeedsProfileSetup(profile);
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    setIsLoading(true);
    try {
      await authService.logout();
      setUser(null);
      setNeedsProfileSetup(false);
    } finally {
      setIsLoading(false);
    }
  };

  const refreshProfile = async () => {
    try {
      const profile = await authService.getProfile();
      setUser(profile);
      await checkNeedsProfileSetup(profile);
    } catch (e) {
      console.warn('Lỗi cập nhật hồ sơ:', e);
    }
  };

  const skipProfileSetup = async () => {
    if (user?.id) {
      await storage.setItem(`profile_setup_skipped_${user.id}`, 'true');
    }
    setNeedsProfileSetup(false);
  };

  const completeProfileSetup = async (payload: Partial<UserProfile>) => {
    setIsLoading(true);
    try {
      const updatedUser = await authService.updateProfile(payload);
      setUser(updatedUser);
      if (updatedUser?.id) {
        await storage.setItem(`profile_setup_skipped_${updatedUser.id}`, 'true');
      }
      setNeedsProfileSetup(false);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        needsProfileSetup,
        login,
        register,
        logout,
        refreshProfile,
        skipProfileSetup,
        completeProfileSetup,
        loginWithResponse,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth phải được sử dụng bên trong AuthProvider');
  }
  return context;
};
