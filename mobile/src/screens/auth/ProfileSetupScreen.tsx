import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  TextInput,
  Modal,
  TouchableWithoutFeedback,
} from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { UserProfile } from '../../types';
import { CalendarPicker } from '../../components/common/CalendarPicker';

import { AppIcon, withIcons } from '../../components/common/AppIcon';
const BLOOD_TYPES = ['A+', 'B+', 'O+', 'AB+', 'A-', 'B-', 'O-', 'AB-', 'Chưa rõ'];

export const ProfileSetupScreen: React.FC = () => {
  const { user, skipProfileSetup, completeProfileSetup } = useAuth();
  const { showSuccess, showError, showWarning } = useToast();

  const [fullName, setFullName] = useState(user?.fullName || user?.full_name || '');
  const [gender, setGender] = useState<'male' | 'female' | 'other'>(user?.gender || 'male');
  
  // Ngày sinh state
  const initialDobDate = user?.dateOfBirth || user?.date_of_birth
    ? new Date(user?.dateOfBirth || user?.date_of_birth || '')
    : new Date(1995, 0, 1);
  const [dobObj, setDobObj] = useState<Date>(isNaN(initialDobDate.getTime()) ? new Date(1995, 0, 1) : initialDobDate);
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Thể trạng
  const [height, setHeight] = useState(user?.height ? String(user.height) : '');
  const [weight, setWeight] = useState(user?.weight ? String(user.weight) : '');
  const [bloodType, setBloodType] = useState(user?.bloodType || user?.blood_type || 'Chưa rõ');
  const [allergies, setAllergies] = useState(user?.allergies || '');
  const [underlyingConditions, setUnderlyingConditions] = useState(user?.underlyingConditions || user?.underlying_conditions || '');
  const [loading, setLoading] = useState(false);

  // Tính chỉ số BMI tự động
  const hNum = parseFloat(height);
  const wNum = parseFloat(weight);
  let bmiValue: number | null = null;
  let bmiCategory = { label: '', color: '#6B7280' };

  if (!isNaN(hNum) && hNum > 50 && !isNaN(wNum) && wNum > 10) {
    const hMeter = hNum / 100;
    bmiValue = parseFloat((wNum / (hMeter * hMeter)).toFixed(1));
    if (bmiValue < 18.5) {
      bmiCategory = { label: 'Thiếu cân (Gầy)', color: '#0EA5E9' };
    } else if (bmiValue < 23.0) {
      bmiCategory = { label: 'Thể trạng chuẩn (Lý tưởng)', color: '#10B981' };
    } else if (bmiValue < 25.0) {
      bmiCategory = { label: 'Tiền béo phì (Thừa cân)', color: '#F59E0B' };
    } else {
      bmiCategory = { label: 'Béo phì (Cần chú ý)', color: '#EF4444' };
    }
  }

  // Format ngày sinh DD/MM/YYYY
  const formatDobDisplay = (d: Date) => {
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  };

  // Format ISO YYYY-MM-DD gửi backend
  const formatDobISO = (d: Date) => {
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${year}-${month}-${day}`;
  };

  const handleSkip = async () => {
    showWarning('Bạn có thể cập nhật lại thông tin cá nhân bất kỳ lúc nào trong mục Tài khoản.');
    await skipProfileSetup();
  };

  const handleComplete = async () => {
    if (!fullName.trim()) {
      showError('Vui lòng nhập họ và tên của bạn.');
      return;
    }

    setLoading(true);
    try {
      const payload: Partial<UserProfile> = {
        fullName: fullName.trim(),
        dateOfBirth: formatDobISO(dobObj),
        gender,
        bloodType: bloodType === 'Chưa rõ' ? undefined : bloodType,
        height: hNum && !isNaN(hNum) ? hNum : undefined,
        weight: wNum && !isNaN(wNum) ? wNum : undefined,
        allergies: allergies.trim() || undefined,
        underlyingConditions: underlyingConditions.trim() || undefined,
      };

      await completeProfileSetup(payload);
      showSuccess('Thiết lập thông tin cá nhân thành công! Chào mừng bạn đến với ứng dụng.');
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Không thể lưu thông tin. Vui lòng thử lại.';
      showError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Banner giới thiệu hồ sơ y tế */}
        <View style={styles.headerCard}>
          <View style={styles.iconCircle}>
            <AppIcon name="stethoscope" style={styles.headerIcon} standalone />
          </View>
          <Text style={styles.headerTitle}>Thiết lập hồ sơ sức khỏe</Text>
          <Text style={styles.headerSubtitle}>
            Vui lòng điền thông tin cá nhân cơ bản để trợ lý y tế theo dõi các chỉ số sinh hiệu và đặt lịch nhắc chính xác nhất cho bạn.
          </Text>
          <View style={styles.stepBadge}>
            <Text style={styles.stepBadgeText}>Bước khởi đầu · Hoàn tất thông tin cá nhân</Text>
          </View>
        </View>

        {/* NHÓM 1: THÔNG TIN CƠ BẢN */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeaderText}>1. THÔNG TIN CƠ BẢN</Text>
        </View>
        <View style={styles.cardBox}>
          {/* Họ và tên */}
          <Text style={styles.fieldLabel}>Họ và tên *</Text>
          <TextInput
            style={styles.textInput}
            value={fullName}
            onChangeText={setFullName}
            placeholder="Ví dụ: Nguyễn Văn An"
            placeholderTextColor="#9CA3AF"
          />

          {/* Ngày sinh */}
          <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>Ngày sinh *</Text>
          <TouchableOpacity
            style={styles.datePickerBtn}
            activeOpacity={0.7}
            onPress={() => setShowDatePicker(true)}
          >
            <View style={styles.datePickerBtnLeft}>
              <AppIcon name="calendar-month-outline" style={styles.dateIcon} standalone />
              <Text style={styles.dateText}>{formatDobDisplay(dobObj)}</Text>
            </View>
            <Text style={styles.chevronText}>Thay đổi ›</Text>
          </TouchableOpacity>

          {/* Giới tính */}
          <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>Giới tính *</Text>
          <View style={styles.genderRow}>
            {[
              { key: 'male', label: '👨 Nam' },
              { key: 'female', label: '👩 Nữ' },
              { key: 'other', label: '⚧ Khác' },
            ].map((g) => {
              const isSelected = gender === g.key;
              return (
                <TouchableOpacity
                  key={g.key}
                  style={[styles.genderChip, isSelected && styles.genderChipActive]}
                  onPress={() => setGender(g.key as any)}
                >
                  <Text style={[styles.genderChipText, isSelected && styles.genderChipTextActive]}>
                    {withIcons(g.label)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* NHÓM 2: THỂ TRẠNG & SINH HIỆU CƠ BẢN */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeaderText}>2. THỂ TRẠNG & CHỈ SỐ SINH HỌC</Text>
        </View>
        <View style={styles.cardBox}>
          <View style={styles.twoColRow}>
            <View style={{ flex: 1, marginRight: spacing.sm }}>
              <Text style={styles.fieldLabel}>Chiều cao (cm)</Text>
              <TextInput
                style={styles.textInput}
                value={height}
                onChangeText={setHeight}
                placeholder="Ví dụ: 170"
                placeholderTextColor="#9CA3AF"
                keyboardType="numeric"
              />
            </View>
            <View style={{ flex: 1, marginLeft: spacing.sm }}>
              <Text style={styles.fieldLabel}>Cân nặng (kg)</Text>
              <TextInput
                style={styles.textInput}
                value={weight}
                onChangeText={setWeight}
                placeholder="Ví dụ: 65"
                placeholderTextColor="#9CA3AF"
                keyboardType="numeric"
              />
            </View>
          </View>

          {/* Card tính chỉ số BMI tự động */}
          {bmiValue !== null ? (
            <View style={[styles.bmiCard, { borderColor: bmiCategory.color + '40' }]}>
              <View style={styles.bmiLeft}>
                <Text style={styles.bmiTitle}>Chỉ số khối cơ thể (BMI):</Text>
                <Text style={[styles.bmiValue, { color: bmiCategory.color }]}>
                  {bmiValue} kg/m²
                </Text>
              </View>
              <View style={[styles.bmiBadge, { backgroundColor: bmiCategory.color + '15' }]}>
                <Text style={[styles.bmiBadgeText, { color: bmiCategory.color }]}>
                  {withIcons(bmiCategory.label)}
                </Text>
              </View>
            </View>
          ) : null}

          {/* Nhóm máu */}
          <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>Nhóm máu</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bloodTypeScroll}>
            {BLOOD_TYPES.map((bt) => {
              const isSelected = bloodType === bt;
              return (
                <TouchableOpacity
                  key={bt}
                  style={[styles.bloodChip, isSelected && styles.bloodChipActive]}
                  onPress={() => setBloodType(bt)}
                >
                  <Text style={[styles.bloodChipText, isSelected && styles.bloodChipTextActive]}>
                    {bt}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* NHÓM 3: TIỀN SỬ Y TẾ */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeaderText}>3. TIỀN SỬ DỊ ỨNG & BỆNH NỀN</Text>
        </View>
        <View style={styles.cardBox}>
          <Text style={styles.fieldLabel}>Dị ứng (nếu có)</Text>
          <TextInput
            style={[styles.textInput, styles.multilineInput]}
            value={allergies}
            onChangeText={setAllergies}
            placeholder="Ví dụ: Dị ứng Penicillin, tôm cua, phấn hoa..."
            placeholderTextColor="#9CA3AF"
            multiline
            numberOfLines={2}
          />

          <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>Bệnh nền / Bệnh lý mạn tính</Text>
          <TextInput
            style={[styles.textInput, styles.multilineInput]}
            value={underlyingConditions}
            onChangeText={setUnderlyingConditions}
            placeholder="Ví dụ: Tăng huyết áp nhẹ, viêm dạ dày..."
            placeholderTextColor="#9CA3AF"
            multiline
            numberOfLines={2}
          />
        </View>

        {/* Khoảng trống để không bị nút đáy che khuất */}
        <View style={{ height: 100 }} />
      </ScrollView>

      {/* FOOTER BAR: 2 NÚT BẤM (BỎ QUA & HOÀN THÀNH) */}
      <View style={styles.footerBar}>
        <TouchableOpacity
          style={styles.skipBtn}
          onPress={handleSkip}
          disabled={loading}
          activeOpacity={0.7}
        >
          <Text style={styles.skipBtnText}>Bỏ qua</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.completeBtn, loading && styles.completeBtnDisabled]}
          onPress={handleComplete}
          disabled={loading}
          activeOpacity={0.8}
        >
          <Text style={styles.completeBtnText}>
            {loading ? 'Đang lưu...' : <><AppIcon name="check" />{" Hoàn thành"}</>}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Modal chọn ngày sinh - Tái sử dụng CalendarPicker đồng bộ với các màn hình đo sinh hiệu, hồ sơ */}
      <Modal
        visible={showDatePicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDatePicker(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowDatePicker(false)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.pickerSheetCard}>
              <View style={styles.pickerSheetHeader}>
                <Text style={styles.pickerSheetTitle}>Chọn ngày sinh (Lịch trực quan)</Text>
                <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                  <Text style={styles.pickerCloseText}>Đóng</Text>
                </TouchableOpacity>
              </View>
              <CalendarPicker
                value={formatDobISO(dobObj)}
                maxDate={formatDobISO(new Date())}
                locale="vi"
                onDateChange={(dateStr) => {
                  const parts = dateStr.split('-').map(Number);
                  setDobObj(new Date(parts[0], parts[1] - 1, parts[2]));
                  setShowDatePicker(false);
                }}
              />
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    padding: spacing.md,
    paddingTop: Platform.OS === 'ios' ? 50 : 36,
  },
  headerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    marginBottom: spacing.lg,
    ...shadows.medium,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#E0F2FE',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  headerIcon: {
    fontSize: 32,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
    textAlign: 'center',
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  stepBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  stepBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
  },
  sectionHeaderRow: {
    marginBottom: 8,
    marginLeft: 4,
  },
  sectionHeaderText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  cardBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.lg,
    ...shadows.small,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1E293B',
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: 15,
    color: '#0F172A',
  },
  multilineInput: {
    height: 68,
    textAlignVertical: 'top',
  },
  datePickerBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  datePickerBtnLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dateIcon: {
    fontSize: 18,
    marginRight: 8,
  },
  dateText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  chevronText: {
    fontSize: 13,
    color: '#0284C7',
    fontWeight: '600',
  },
  genderRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  genderChip: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: borderRadius.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  genderChipActive: {
    backgroundColor: '#E0F2FE',
    borderColor: '#0284C7',
  },
  genderChipText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  genderChipTextActive: {
    color: '#0284C7',
    fontWeight: '800',
  },
  twoColRow: {
    flexDirection: 'row',
  },
  bmiCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  bmiLeft: {
    flex: 1,
  },
  bmiTitle: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
    marginBottom: 2,
  },
  bmiValue: {
    fontSize: 18,
    fontWeight: '800',
  },
  bmiBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  bmiBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  bloodTypeScroll: {
    flexDirection: 'row',
    marginTop: 4,
  },
  bloodChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginRight: 8,
  },
  bloodChipActive: {
    backgroundColor: '#FEE2E2',
    borderColor: '#EF4444',
  },
  bloodChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  bloodChipTextActive: {
    color: '#DC2626',
    fontWeight: '800',
  },
  footerBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: Platform.OS === 'ios' ? 32 : spacing.md,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: spacing.md,
    ...shadows.medium,
  },
  skipBtn: {
    flex: 1,
    height: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  skipBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#64748B',
  },
  completeBtn: {
    flex: 2,
    height: 50,
    borderRadius: 14,
    backgroundColor: '#0D9488',
    justifyContent: 'center',
    alignItems: 'center',
  },
  completeBtnDisabled: {
    opacity: 0.6,
  },
  completeBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  pickerSheetCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    ...shadows.medium,
  },
  pickerSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  pickerSheetTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    flex: 1,
  },
  pickerCloseText: {
    ...typography.bodyBold,
    color: colors.primary,
    marginLeft: spacing.sm,
  },
});
