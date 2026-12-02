import { Platform, Alert } from 'react-native';

/**
 * Hiển thị hộp thoại xác nhận đa nền tảng (chạy chuẩn trên cả React Native Web và Native iOS/Android).
 * Trên Web: Dùng window.confirm để các callback onPress hoạt động đúng.
 * Trên Native: Dùng Alert.alert.
 */
export const confirmDialog = (
  title: string,
  message: string,
  onConfirm: () => void | Promise<void>,
  confirmText: string = 'Đồng ý',
  cancelText: string = 'Hủy'
) => {
  if (Platform.OS === 'web') {
    const textPrompt = `${title}\n\n${message}`;
    const confirmed = typeof window !== 'undefined' ? window.confirm(textPrompt) : true;
    if (confirmed) {
      onConfirm();
    }
  } else {
    Alert.alert(title, message, [
      { text: cancelText, style: 'cancel' },
      { text: confirmText, style: 'destructive', onPress: onConfirm },
    ]);
  }
};

