import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { CalendarPicker } from '../../components/common/CalendarPicker';

import { AppIcon } from '../../components/common/AppIcon';
interface BirthDateInputModalProps {
    visible: boolean;
    memberName: string;
    initialBirthDate?: string;
    isCreatingProfile?: boolean;
    onConfirm: (birthDate: string) => Promise<void>;
    onCancel: () => void;
}

const showAppAlert = (title: string, message: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(`${title}\n${message}`);
    } else {
        Alert.alert(title, message);
    }
};

const formatVNDate = (value?: string): string => {
  if (!value) return '';
  const clean = value.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return value;
};

/**
 * Modal chọn/xác nhận ngày sinh cho sổ tiêm chủng.
 * - Tự động đồng bộ với ngày sinh trang cá nhân nếu đã có.
 * - Tái sử dụng CalendarPicker chuẩn giống hệt trang cá nhân.
 * - Không bắt buộc: Người dùng có thể nhấn "Để sau" để xem trước danh mục trọn đời.
 */
export const BirthDateInputModal: React.FC<BirthDateInputModalProps> = ({
    visible,
    memberName,
    initialBirthDate,
    isCreatingProfile = false,
    onConfirm,
    onCancel,
}) => {
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (initialBirthDate) {
      setSelectedDate(initialBirthDate.slice(0, 10));
    } else {
      setSelectedDate('2000-01-01');
    }
  }, [visible, initialBirthDate]);

  const handleConfirm = async () => {
    if (!selectedDate) {
      showAppAlert('Chưa chọn ngày sinh', 'Vui lòng chọn ngày sinh để thiết lập hồ sơ tiêm chủng.');
      return;
    }

    const testDate = new Date(selectedDate);
    if (isNaN(testDate.getTime())) {
      showAppAlert('Ngày không hợp lệ', 'Vui lòng chọn lại ngày sinh.');
      return;
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    if (selectedDate > todayStr) {
      showAppAlert('Ngày không hợp lệ', 'Ngày sinh không thể ở tương lai.');
      return;
    }

    const performConfirm = async () => {
      setLoading(true);
      try {
        await onConfirm(selectedDate);
      } finally {
        setLoading(false);
      }
    };

    if (isCreatingProfile) {
      const formatted = formatVNDate(selectedDate);
      const confirmMsg = `Bạn có chắc chắn muốn thiết lập hồ sơ tiêm chủng cho "${memberName}" với ngày sinh ${formatted}?`;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        if (window.confirm(`Xác nhận tạo hồ sơ\n${confirmMsg}`)) {
          await performConfirm();
        }
      } else {
        Alert.alert(
          'Xác nhận tạo hồ sơ',
          confirmMsg,
          [
            { text: 'Kiểm tra lại', style: 'cancel' },
            {
              text: 'Xác nhận tạo 💉',
              onPress: performConfirm,
            },
          ]
        );
      }
    } else {
      await performConfirm();
    }
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onCancel}
        />
        <TouchableWithoutFeedback>
          <View style={styles.card}>
            {/* Header */}
            <View style={styles.headerRow}>
              <View style={styles.titleWrap}>
                <AppIcon name="cake-variant-outline" style={styles.icon} standalone />
                <View>
                  <Text style={styles.title}>
                    {isCreatingProfile
                      ? (initialBirthDate ? 'Xác nhận ngày sinh' : 'Chọn ngày sinh')
                      : 'Chọn ngày sinh'}
                  </Text>
                  <Text style={styles.optionalBadge}>
                    {isCreatingProfile ? 'Thiết lập hồ sơ tiêm chủng chuẩn Y tế' : 'Không bắt buộc • Tự động đồng bộ'}
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={onCancel} style={styles.closeBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <AppIcon name="close" style={styles.closeBtnText} standalone />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
              <Text style={styles.subtitle}>
                {initialBirthDate
                  ? `Hồ sơ của ${memberName} đã có ngày sinh ghi nhận bên dưới. Vui lòng kiểm tra và xác nhận để hệ thống thiết lập lộ trình tiêm phòng chuẩn.`
                  : `Ngày sinh của ${memberName} giúp hệ thống tính số tuổi hiện tại và gợi ý các mũi tiêm đã đến độ tuổi tiêm phòng.`}
              </Text>

              {/* Nếu đã có ngày sinh trong hồ sơ: Hiện nổi bật để người dùng kiểm tra & xác nhận */}
              {initialBirthDate ? (
                <View style={styles.existingDateBox}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    <AppIcon name="clipboard-text-outline" style={{ fontSize: 16 }} standalone />
                    <Text style={styles.existingDateTitle}>Ngày sinh trong hồ sơ:</Text>
                    <Text style={styles.existingDateHighlight}>{formatVNDate(initialBirthDate)}</Text>
                  </View>
                  <Text style={styles.existingDateNote}>
                    Hệ thống sẽ dùng ngày này để tính mốc tuổi tiêm phòng. Bạn có thể bấm xác nhận ngay để tạo lịch tiêm hoặc chọn lại ngày khác ở lịch bên dưới.
                  </Text>
                </View>
              ) : (
                <View style={styles.noDateGuideBox}>
                  <AppIcon name="calendar-month-outline" style={{ fontSize: 16 }} standalone />
                  <Text style={styles.noDateGuideText}>
                    Chưa có ngày sinh trong hồ sơ. Vui lòng chọn ngày sinh bên dưới để tạo lộ trình tiêm phòng chuẩn.
                  </Text>
                </View>
              )}

              {/* Ô hiển thị ngày đã chọn */}
              <View style={styles.selectedDateBadge}>
                <Text style={styles.selectedDateLabel}>Ngày sinh được chọn:</Text>
                <Text style={styles.selectedDateValue}>
                  {selectedDate ? formatVNDate(selectedDate) : 'Chưa chọn'}
                </Text>
              </View>

              {/* Tái sử dụng CalendarPicker chuẩn */}
              <View style={styles.calendarContainer}>
                <CalendarPicker
                  value={selectedDate || undefined}
                  maxDate={todayIso}
                  minDate="1930-01-01"
                  locale="vi"
                  onDateChange={(newDate) => {
                    setSelectedDate(newDate);
                  }}
                />
              </View>

              <View style={styles.syncNote}>
                <Text style={styles.syncNoteText}>
                  <AppIcon name="lightbulb-on-outline" /> <Text style={{ fontWeight: '700' }}>Tự động đồng bộ 2 chiều:</Text> Ngày sinh cập nhật tại đây sẽ tự động đồng bộ với trang cá nhân và ngược lại. Bạn có thể cập nhật lại bất kỳ lúc nào.
                </Text>
              </View>
            </ScrollView>

            {/* Footer Buttons */}
            <View style={styles.footer}>
              <TouchableOpacity style={styles.btnCancel} onPress={onCancel} activeOpacity={0.8}>
                <Text style={styles.btnCancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btnConfirm, loading && styles.btnDisabled]}
                onPress={handleConfirm}
                disabled={loading}
                activeOpacity={0.8}
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.btnConfirmText}>
                    {isCreatingProfile
                      ? (initialBirthDate ? <>{"Xác nhận & Tạo hồ sơ "}<AppIcon name="needle" /></> : <>{"Lưu & Tạo hồ sơ "}<AppIcon name="needle" /></>)
                      : <>{"Lưu & Cập nhật "}<AppIcon name="needle" /></>}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 18,
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    maxHeight: '90%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  icon: {
    fontSize: 28,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  optionalBadge: {
    fontSize: 11,
    color: '#0D9488',
    fontWeight: '600',
    marginTop: 1,
  },
  closeBtn: {
    padding: 6,
    backgroundColor: '#F1F5F9',
    borderRadius: 16,
  },
  closeBtnText: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '700',
  },
  scrollContent: {
    paddingVertical: 6,
  },
  subtitle: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 12,
  },
  existingDateBox: {
    backgroundColor: '#F0FDF4',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    marginBottom: 14,
  },
  existingDateTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#166534',
  },
  existingDateHighlight: {
    fontSize: 14,
    fontWeight: '800',
    color: '#15803D',
  },
  existingDateNote: {
    fontSize: 11,
    color: '#15803D',
    lineHeight: 16,
    marginTop: 2,
  },
  noDateGuideBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 14,
  },
  noDateGuideText: {
    flex: 1,
    fontSize: 11,
    color: '#92400E',
    lineHeight: 16,
    fontWeight: '500',
  },
  selectedDateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0FDFA',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#99F6E4',
    marginBottom: 12,
  },
  selectedDateLabel: {
    fontSize: 12,
    color: '#0F766E',
    fontWeight: '600',
  },
  selectedDateValue: {
    fontSize: 16,
    color: '#0D9488',
    fontWeight: '800',
  },
  calendarContainer: {
    backgroundColor: '#FAFAFA',
    borderRadius: 16,
    padding: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  syncNote: {
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginBottom: 12,
  },
  syncNoteText: {
    fontSize: 11,
    color: '#1E40AF',
    lineHeight: 16,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 8,
  },
  btnCancel: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  btnCancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  btnConfirm: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#0D9488',
    alignItems: 'center',
    shadowColor: '#0D9488',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  btnConfirmText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
