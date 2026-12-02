import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  TouchableOpacity,
  Platform,
  SafeAreaView,
} from 'react-native';
import { colors, typography, spacing, borderRadius, shadows } from '../theme';

import { AppIcon } from '../components/common/AppIcon';
export type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastOptions {
  duration?: number;
}

interface ToastContextType {
  showToast: (message: string, type?: ToastType, options?: ToastOptions) => void;
  showSuccess: (message: string) => void;
  showError: (message: string) => void;
  showWarning: (message: string) => void;
  showInfo: (message: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    type: ToastType;
  } | null>(null);

  const translateY = useRef(new Animated.Value(-100)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const timerRef = useRef<any>(null);

  const hideToast = useCallback(() => {
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -100,
        duration: 250,
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start(() => {
      setToast(null);
    });
  }, [translateY, opacity]);

  const showToast = useCallback(
    (message: string, type: ToastType = 'info', options?: ToastOptions) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }

      const id = Date.now();
      setToast({ id, message, type });

      translateY.setValue(-80);
      opacity.setValue(0);

      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 12,
          friction: 7,
          tension: 40,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 250,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start();

      const duration = options?.duration || 3500;
      timerRef.current = setTimeout(() => {
        hideToast();
      }, duration);
    },
    [translateY, opacity, hideToast]
  );

  const showSuccess = useCallback((msg: string) => showToast(msg, 'success'), [showToast]);
  const showError = useCallback((msg: string) => showToast(msg, 'error'), [showToast]);
  const showWarning = useCallback((msg: string) => showToast(msg, 'warning'), [showToast]);
  const showInfo = useCallback((msg: string) => showToast(msg, 'info'), [showToast]);

  const getToastStyle = (type: ToastType) => {
    switch (type) {
      case 'success':
        return {
          bg: '#ECFDF5',
          border: '#10B981',
          icon: '✅',
          textColor: '#065F46',
        };
      case 'error':
        return {
          bg: '#FEF2F2',
          border: '#EF4444',
          icon: '❌',
          textColor: '#991B1B',
        };
      case 'warning':
        return {
          bg: '#FFFBEB',
          border: '#F59E0B',
          icon: '⚠️',
          textColor: '#92400E',
        };
      case 'info':
      default:
        return {
          bg: '#EFF6FF',
          border: '#3B82F6',
          icon: 'ℹ️',
          textColor: '#1E40AF',
        };
    }
  };

  return (
    <ToastContext.Provider value={{ showToast, showSuccess, showError, showWarning, showInfo }}>
      {children}
      {toast && (
        <SafeAreaView pointerEvents="box-none" style={styles.toastContainer}>
          <Animated.View
            style={[
              styles.toastBanner,
              shadows.medium,
              {
                backgroundColor: getToastStyle(toast.type).bg,
                borderColor: getToastStyle(toast.type).border,
                transform: [{ translateY }],
                opacity,
              },
            ]}
          >
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={hideToast}
              style={styles.toastInner}
            >
              <AppIcon name={getToastStyle(toast.type).icon} style={styles.toastIcon} standalone />
              <Text
                style={[
                  styles.toastMessage,
                  { color: getToastStyle(toast.type).textColor },
                ]}
                numberOfLines={3}
              >
                {toast.message}
              </Text>
              <AppIcon name="close" style={styles.closeBtn} standalone />
            </TouchableOpacity>
          </Animated.View>
        </SafeAreaView>
      )}
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

const styles = StyleSheet.create({
  toastContainer: {
    position: 'absolute',
    top: Platform.OS === 'web' ? 20 : 40,
    left: 0,
    right: 0,
    zIndex: 99999,
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  toastBanner: {
    width: '100%',
    maxWidth: 440,
    borderRadius: borderRadius.md,
    borderLeftWidth: 5,
    borderWidth: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    overflow: 'hidden',
  },
  toastInner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  toastIcon: {
    fontSize: 18,
    marginRight: spacing.sm,
  },
  toastMessage: {
    flex: 1,
    ...typography.caption,
    fontWeight: '600',
    lineHeight: 18,
  },
  closeBtn: {
    fontSize: 14,
    color: colors.textSecondary,
    paddingLeft: spacing.sm,
    fontWeight: 'bold',
  },
});
