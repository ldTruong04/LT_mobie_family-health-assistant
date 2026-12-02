import axios, { InternalAxiosRequestConfig, AxiosResponse, AxiosError } from 'axios';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import Constants from 'expo-constants';

const TOKEN_KEY = 'user_token';
const RAILWAY_PRODUCTION_API = 'https://family-health-assistant-production-9491b214.up.railway.app/api';

export const getCandidateBaseUrls = (): string[] => {
  const urls: string[] = [];
  const addUrl = (u?: string | null) => {
    if (!u) return;
    const cleaned = u.replace(/\/+$/, '');
    if (cleaned && !urls.includes(cleaned)) {
      urls.push(cleaned);
    }
  };

  if (process.env.EXPO_PUBLIC_API_URL) {
    addUrl(process.env.EXPO_PUBLIC_API_URL);
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
    const { hostname, origin } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      addUrl('http://localhost:5001/api');
      if (origin) addUrl(`${origin}/api`);
    } else if (origin) {
      addUrl(`${origin}/api`);
    }
  } else {
    // Trên điện thoại (Expo Go LAN hoặc Tunnel): lấy hostUri của Metro bundler
    const hostUri =
      Constants.expoConfig?.hostUri ||
      (Constants as any).manifest2?.extra?.expoClient?.hostUri ||
      (Constants as any).manifest?.debuggerHost ||
      '';

    if (hostUri) {
      const cleanHost = hostUri.replace(/^https?:\/\//, '').replace(/^exp:\/\//, '').split('/')[0];
      const hostOnly = cleanHost.split(':')[0];

      // 1. Qua Metro Proxy (/api) cho tunnel; với LAN ưu tiên gọi thẳng backend
      // để tránh Expo dev server trả 403 cho các request API.
      if (
        cleanHost.includes('.on.expo.app') ||
        cleanHost.includes('.expo.app') ||
        cleanHost.includes('.exp.direct') ||
        cleanHost.includes('.ngrok') ||
        cleanHost.includes('.loca.lt')
      ) {
        addUrl(`https://${hostOnly}/api`);
        addUrl(`http://${cleanHost}/api`);
      } else {
        if (hostOnly) {
          addUrl(`http://${hostOnly}:5001/api`);
        }
        addUrl(`http://${cleanHost}/api`);
      }
    }
  }

  addUrl(RAILWAY_PRODUCTION_API);
  return urls;
};

const getBaseUrl = (): string => {
  // 1. Ưu tiên biến môi trường public nếu được cấu hình
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  // 2. Khi chạy trên trình duyệt Web public / Cloud deploy (cùng domain với backend)
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
    const { hostname, origin } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return 'http://localhost:5001/api';
    }
    if (
      origin &&
      !origin.includes(':8081') &&
      !origin.includes(':19006')
    ) {
      return `${origin}/api`;
    }
    return RAILWAY_PRODUCTION_API;
  }

  // 3. Trên điện thoại: nếu đang kết nối qua Metro (LAN hoặc Tunnel), ưu tiên Metro Proxy / Local Backend,
  // tự động fallback sang Railway Cloud 24/7 nếu máy tính tắt
  const candidates = getCandidateBaseUrls();
  return candidates[0] || RAILWAY_PRODUCTION_API;
};

export const apiClient = axios.create({
  baseURL: getBaseUrl(),
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Helper lưu trữ đa nền tảng (Web localStorage & Mobile SecureStore)
export const storage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      try {
        return localStorage.getItem(key);
      } catch (e) {
        return null;
      }
    }
    try {
      return await SecureStore.getItemAsync(key);
    } catch (e) {
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        localStorage.setItem(key, value);
      } catch (e) {}
      return;
    }
    try {
      await SecureStore.setItemAsync(key, value);
    } catch (e) {}
  },
  async deleteItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        localStorage.removeItem(key);
      } catch (e) {}
      return;
    }
    try {
      await SecureStore.deleteItemAsync(key);
    } catch (e) {}
  },
};

// Request Interceptor: Tự động đính kèm token JWT
apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    try {
      const token = await storage.getItem(TOKEN_KEY);
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (error) {
      console.warn('Lỗi đọc user_token:', error);
    }
    return config;
  },
  (error: AxiosError) => Promise.reject(error)
);

type UnauthorizedHandler = () => void;
let onUnauthorizedCallback: UnauthorizedHandler | null = null;

export const setUnauthorizedHandler = (handler: UnauthorizedHandler) => {
  onUnauthorizedCallback = handler;
};

// Response Interceptor: Xử lý tập trung lỗi HTTP 401 & tự động thử các máy chủ dự phòng (Metro Proxy -> Local Backend -> Railway Cloud)
apiClient.interceptors.response.use(
  (response: AxiosResponse) => response,
  async (error: AxiosError) => {
    const originalConfig = error.config as
      | (InternalAxiosRequestConfig & { _triedUrls?: string[] })
      | undefined;

    const status = error.response?.status;
    const rawData =
      typeof error.response?.data === 'string'
        ? error.response.data
        : JSON.stringify(error.response?.data || '');
    const isRouteMissing404 =
      status === 404 && /Cannot\s+(POST|GET|PUT|DELETE|PATCH)/i.test(rawData);
    const isMutatingAuthRequest =
      originalConfig?.url?.includes('/auth/register') ||
      originalConfig?.url?.includes('/auth/verify-register-otp');
    const isTimeoutError = error.code === 'ECONNABORTED' || /timeout/i.test(error.message || '');
    const isGatewayOrNetworkError =
      (!error.response && !(isMutatingAuthRequest && isTimeoutError)) ||
      status === 502 ||
      status === 503 ||
      status === 504;

    if (originalConfig && (isGatewayOrNetworkError || isRouteMissing404)) {
      const currentBase = (originalConfig.baseURL || apiClient.defaults.baseURL || '').replace(/\/+$/, '');
      const tried = originalConfig._triedUrls || (currentBase ? [currentBase] : []);
      const candidates = getCandidateBaseUrls();
      const nextBase = candidates.find((u) => !tried.includes(u));

      if (nextBase) {
        originalConfig._triedUrls = [...tried, nextBase];
        originalConfig.baseURL = nextBase;
        apiClient.defaults.baseURL = nextBase;
        return apiClient.request(originalConfig);
      }
    }

    if (error.response && error.response.status === 401) {
      try {
        await storage.deleteItem(TOKEN_KEY);
      } catch (e) {
        console.warn('Lỗi xoá token:', e);
      }
      if (onUnauthorizedCallback) {
        onUnauthorizedCallback();
      }
    }
    return Promise.reject(error);
  }
);

export { TOKEN_KEY };
