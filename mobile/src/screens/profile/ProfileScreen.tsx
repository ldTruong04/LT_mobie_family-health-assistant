import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Modal,
  TouchableWithoutFeedback,
  Image,
  Switch,
  Linking,
  Platform,
  Alert,
} from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useFamily } from '../../context/FamilyContext';
import { useToast } from '../../context/ToastContext';
import { useSeniorMode } from '../../context/SeniorModeContext';
import { useThemeMode } from '../../context/ThemeContext';
import { authService } from '../../api/auth.service';
import { familyService } from '../../api/family.service';
import { Button } from '../../components/common/Button';
import { Header } from '../../components/common/Header';
import { FamilyModal } from '../family/FamilyModal';
import { ChangePasswordModal } from './ChangePasswordModal';
import { UserAvatar, pickAvatarImage } from '../../components/common/UserAvatar';
import { CalendarPicker } from '../../components/common/CalendarPicker';
import { BMIGaugeChart } from '../../components/profile/BMIGaugeChart';
import { navigate } from '../../navigation/navigationRef';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { formatDateVN, parseVietnamDate } from '../../utils/datetime';
import { confirmDialog } from '../../utils/confirmDialog';

import { AppIcon } from '../../components/common/AppIcon';
const normalizeBloodType = (bt?: string | null): string => {
  if (!bt) return 'O+';
  const trimmed = bt.trim().toUpperCase();
  if (['A', 'B', 'AB', 'O'].includes(trimmed)) return `${trimmed}+`;
  return trimmed;
};

/** Tiêu đề một mục thu gọn: chạm để mở hoặc đóng nội dung. */
const SectionToggle: React.FC<{ title: string; subtitle?: string; icon: string; expanded: boolean; onPress: () => void }> = ({
  title,
  subtitle,
  icon,
  expanded,
  onPress,
}) => (
  <TouchableOpacity style={[styles.sectionToggle, expanded && styles.sectionToggleOpen]} onPress={onPress} activeOpacity={0.8}>
    <View style={styles.sectionToggleIcon}>
      <AppIcon name={icon} size={20} color={colors.primary} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={styles.sectionToggleTitle}>{title}</Text>
      {subtitle ? <Text style={styles.sectionToggleSub}>{subtitle}</Text> : null}
    </View>
    <AppIcon name={expanded ? 'chevron-up' : 'chevron-down'} size={22} color="#64748B" />
  </TouchableOpacity>
);

export const ProfileScreen: React.FC = () => {
  const { user, refreshProfile, logout } = useAuth();
  const { activeMember, selfMember } = useFamily();
  const { showSuccess, showError } = useToast();
  const { isSeniorMode, toggleSeniorMode, scaleFont } = useSeniorMode();
  const { isDarkMode, toggleDarkMode, colors: themeColors } = useThemeMode();
  const [loading, setLoading] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showDatePickerModal, setShowDatePickerModal] = useState(false);
  const [showFamilyModal, setShowFamilyModal] = useState(false);
  const [avatarUri, setAvatarUri] = useState<string | null>(user?.avatarUrl || null);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [openSections, setOpenSections] = useState({ info: false, history: false, settings: false, account: false });
  const toggleSection = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  // Trạng thái xóa tài khoản
  const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
  const [showDeleteOtpModal, setShowDeleteOtpModal] = useState(false);
  const [deleteOtpCode, setDeleteOtpCode] = useState('');
  const [deleteOtpPreview, setDeleteOtpPreview] = useState('');
  const [deleteAccountTarget, setDeleteAccountTarget] = useState('');
  const [isDeletingLoading, setIsDeletingLoading] = useState(false);

  // Form fields
  const [fullName, setFullName] = useState(user?.fullName || user?.full_name || '');
  const [dateOfBirth, setDateOfBirth] = useState(() => {
    const raw = user?.dateOfBirth || user?.date_of_birth;
    const parsed = parseVietnamDate(raw);
    if (parsed) {
      const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
      return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
    }
    return '';
  });
  // Restrict gender to 2 options: 'male' | 'female'
  const [gender, setGender] = useState<'male' | 'female'>(
    user?.gender === 'female' ? 'female' : 'male'
  );
  const [bloodType, setBloodType] = useState(user?.bloodType || user?.blood_type || 'O');
  const [height, setHeight] = useState(user?.height ? String(user.height) : '');
  const [weight, setWeight] = useState(user?.weight ? String(user.weight) : '');
  const [allergies, setAllergies] = useState(user?.allergies || '');
  const [underlyingConditions, setUnderlyingConditions] = useState(
    user?.underlyingConditions || user?.underlying_conditions || ''
  );
  const [emergencyPhone, setEmergencyPhone] = useState(
    user?.emergencyPhone || user?.emergency_phone || ''
  );
  const [emergencyContactName, setEmergencyContactName] = useState(
    user?.emergencyContactName || user?.emergency_contact_name || ''
  );

  // Date Picker Modal State
  const [calendarViewMode, setCalendarViewMode] = useState<'days' | 'years'>('days');
  const [quickYearInput, setQuickYearInput] = useState('');

  const [dobDateObj, setDobDateObj] = useState<Date>(() => {
    const rawDob = user?.dateOfBirth || user?.date_of_birth;
    const parsed = parseVietnamDate(rawDob);
    return parsed || new Date(1995, 0, 1);
  });
  const [calMonth, setCalMonth] = useState(dobDateObj.getMonth() + 1);
  const [calYear, setCalYear] = useState(dobDateObj.getFullYear());

  useEffect(() => {
    if (user) {
      setFullName(user.fullName || user.full_name || '');
      const rawDob = user.dateOfBirth || user.date_of_birth;
      if (rawDob) {
        const parsed = parseVietnamDate(rawDob);
        if (parsed) {
          const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
          const iso = `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
          setDateOfBirth(iso);
          setDobDateObj(parsed);
          setCalYear(parsed.getFullYear());
          setCalMonth(parsed.getMonth() + 1);
        }
      }
      setGender(user.gender === 'female' ? 'female' : 'male');
      setBloodType(normalizeBloodType(user.bloodType || user.blood_type));
      setHeight(user.height ? String(user.height) : '');
      setWeight(user.weight ? String(user.weight) : '');
      setAllergies(user.allergies || '');
      setUnderlyingConditions(user.underlyingConditions || user.underlying_conditions || '');
      setEmergencyPhone(user.emergencyPhone || user.emergency_phone || '');
      setEmergencyContactName(user.emergencyContactName || user.emergency_contact_name || '');
      setAvatarUri(user.avatarUrl || null);
    }
  }, [user]);

  const targetSelfMemberId = selfMember?.member_id || activeMember?.memberId;

  const handleChangeAvatar = async () => {
    try {
      const dataUri = await pickAvatarImage();
      if (!dataUri) return;
      setAvatarSaving(true);
      await authService.updateAvatar(dataUri);
      setAvatarUri(dataUri);
      showSuccess('Đã cập nhật ảnh đại diện.');
      await refreshProfile();
    } catch (e: any) {
      showError(e?.response?.data?.message || e?.message || 'Không thể cập nhật ảnh đại diện.');
    } finally {
      setAvatarSaving(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarSaving(true);
    try {
      await authService.updateAvatar(null);
      setAvatarUri(null);
      showSuccess('Đã chuyển về ảnh đại diện mặc định.');
      await refreshProfile();
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Không thể gỡ ảnh đại diện.');
    } finally {
      setAvatarSaving(false);
    }
  };

  // Format date display (DD/MM/YYYY)
  const formatDateDisplay = (dateStrOrObj: Date | string) => {
    if (!dateStrOrObj) return '';
    return formatDateVN(dateStrOrObj);
  };

  // Format date for API (YYYY-MM-DD)
  const formatDateISO = (d: Date) => {
    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  const openDatePickerModal = () => {
    setCalMonth(dobDateObj.getMonth() + 1);
    setCalYear(dobDateObj.getFullYear());
    setQuickYearInput(String(dobDateObj.getFullYear()));
    setCalendarViewMode('days');
    setShowDatePickerModal(true);
  };

  // Calculate BMI
  const hM = Number(height) > 0 ? Number(height) / 100 : 0;
  const wKg = Number(weight) > 0 ? Number(weight) : 0;
  const calculatedBmi = hM > 0 && wKg > 0 ? (wKg / (hM * hM)).toFixed(1) : null;

  const handleCallEmergencyContact = () => {
    const clean = emergencyPhone.replace(/\s+/g, '');
    if (!clean) {
      showError('Vui lòng nhập số điện thoại người thân để có thể gọi khẩn cấp.');
      return;
    }
    const url = `tel:${clean}`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url);
    } else {
      Linking.openURL(url).catch(() => {
        showError('Không thể thực hiện cuộc gọi trên thiết bị này.');
      });
    }
  };

  const handleUpdateProfile = async () => {
    if (!fullName.trim()) {
      showError('Họ và tên không được để trống.');
      return;
    }

    setLoading(true);
    try {
      await authService.updateProfile({
        fullName: fullName.trim(),
        dateOfBirth: dateOfBirth.trim() || undefined,
        gender,
        bloodType: bloodType.trim() || undefined,
        height: height ? Number(height) : undefined,
        weight: weight ? Number(weight) : undefined,
        allergies: allergies.trim(),
        underlyingConditions: underlyingConditions.trim(),
        emergencyPhone: emergencyPhone.trim(),
        emergencyContactName: emergencyContactName.trim(),
      });

      // Tự động đồng bộ ngày sinh sang hồ sơ thành viên gia đình và sổ tiêm chủng
      if (dateOfBirth.trim() && targetSelfMemberId) {
        try {
          await familyService.updateMemberBirthDate(targetSelfMemberId, fullName.trim(), dateOfBirth.trim());
        } catch (err) {
          console.warn('Lỗi đồng bộ ngày sinh sang thành viên gia đình:', err);
        }
      }

      showSuccess('Đã cập nhật hồ sơ cá nhân thành công!');
      await refreshProfile();
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Không thể cập nhật hồ sơ.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setShowLogoutModal(true);
  };

  const confirmLogout = async () => {
    setShowLogoutModal(false);
    await logout();
  };

  const handleRequestDeleteAccount = async () => {
    setIsDeletingLoading(true);
    try {
      const res = await authService.requestDeleteAccount();
      setShowDeleteConfirmModal(false);
      setDeleteAccountTarget(res.account || user?.email || user?.phone || '');
      setDeleteOtpPreview(res.previewOtp || '');
      setDeleteOtpCode('');
      setShowDeleteOtpModal(true);
      showSuccess('Mã xác thực OTP đã được gửi!');
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Không thể gửi yêu cầu xóa tài khoản.');
    } finally {
      setIsDeletingLoading(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deleteOtpCode.trim()) {
      showError('Vui lòng nhập mã OTP xác thực.');
      return;
    }

    setIsDeletingLoading(true);
    try {
      const res = await authService.confirmDeleteAccount(deleteOtpCode.trim());
      setShowDeleteOtpModal(false);
      Alert.alert(
        'Tài khoản đang chờ xóa',
        res.message || 'Tài khoản của bạn đã được đưa vào trạng thái chờ xóa và sẽ bị xóa hoàn toàn sau 30 ngày. Trong vòng 30 ngày này, bạn có thể đăng nhập lại bất kỳ lúc nào để khôi phục tài khoản.',
        [
          {
            text: 'Đã hiểu',
            onPress: async () => {
              await logout();
            },
          },
        ]
      );
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Mã OTP không chính xác hoặc đã hết hạn.');
    } finally {
      setIsDeletingLoading(false);
    }
  };

  // Visual Calendar Matrix Generator with Fast Year Selection
  const renderCalendarMatrix = () => {
    const firstDay = new Date(calYear, calMonth - 1, 1).getDay(); // 0 = Sun
    const totalDays = new Date(calYear, calMonth, 0).getDate();

    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= totalDays; d++) {
      cells.push(d);
    }

    const handlePrevMonth = () => {
      if (calMonth === 1) {
        setCalMonth(12);
        setCalYear(calYear - 1);
      } else {
        setCalMonth(calMonth - 1);
      }
    };

    const handleNextMonth = () => {
      if (calMonth === 12) {
        setCalMonth(1);
        setCalYear(calYear + 1);
      } else {
        setCalMonth(calMonth + 1);
      }
    };

    const handleSelectDay = (dayNum: number) => {
      const selected = new Date(calYear, calMonth - 1, dayNum);
      setDobDateObj(selected);
      setDateOfBirth(formatDateISO(selected));
      setShowDatePickerModal(false);
    };

    return (
      <View style={styles.calendarContainer}>
        {/* Nav tháng năm */}
        <View style={styles.calHeaderNav}>
          <TouchableOpacity onPress={handlePrevMonth} style={styles.calNavArrow}>
            <Text style={styles.calNavArrowText}>‹</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.calTitleDropdownBtn}
            onPress={() => setCalendarViewMode(calendarViewMode === 'days' ? 'years' : 'days')}
            activeOpacity={0.7}
          >
            <Text style={styles.calHeaderTitle}>
              Tháng {calMonth}, {calYear}
            </Text>
            <Text style={styles.calHeaderChevron}> {calendarViewMode === 'days' ? '▾' : '▴'}</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={handleNextMonth} style={styles.calNavArrow}>
            <Text style={styles.calNavArrowText}>›</Text>
          </TouchableOpacity>
        </View>

        {/* Thanh phím tắt nhảy năm nhanh (-10năm, -1năm, Chọn nhanh năm, +1năm, +10năm) */}
        <View style={styles.quickYearStepRow}>
          <TouchableOpacity onPress={() => setCalYear((prev) => Math.max(1930, prev - 10))} style={styles.yearStepChip}>
            <Text style={styles.yearStepChipText}>-10 năm</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setCalYear((prev) => Math.max(1930, prev - 1))} style={styles.yearStepChip}>
            <Text style={styles.yearStepChipText}>-1 năm</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setCalendarViewMode(calendarViewMode === 'days' ? 'years' : 'days')}
            style={[styles.yearStepChip, styles.yearStepChipActive]}
          >
            <Text style={styles.yearStepChipTextActive}>
              {calendarViewMode === 'days' ? <><AppIcon name="lightning-bolt-outline" />{" Chọn năm"}</> : <><AppIcon name="calendar-month-outline" />{" Chọn ngày"}</>}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setCalYear((prev) => Math.min(new Date().getFullYear(), prev + 1))} style={styles.yearStepChip}>
            <Text style={styles.yearStepChipText}>+1 năm</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setCalYear((prev) => Math.min(new Date().getFullYear(), prev + 10))} style={styles.yearStepChip}>
            <Text style={styles.yearStepChipText}>+10 năm</Text>
          </TouchableOpacity>
        </View>

        {calendarViewMode === 'years' ? (
          /* CHẾ ĐỘ CHỌN NĂM NHANH */
          <View style={styles.yearsViewContainer}>
            {/* Nhập năm trực tiếp */}
            <View style={styles.quickInputYearRow}>
              <Text style={styles.quickInputYearLabel}>Nhập số năm sinh:</Text>
              <TextInput
                style={styles.quickInputYearBox}
                keyboardType="numeric"
                maxLength={4}
                placeholder="VD: 1990"
                placeholderTextColor={colors.textMuted}
                value={quickYearInput}
                onChangeText={(text) => {
                  setQuickYearInput(text);
                  if (text.length === 4) {
                    const yr = parseInt(text, 10);
                    if (yr >= 1930 && yr <= new Date().getFullYear()) {
                      setCalYear(yr);
                    }
                  }
                }}
              />
            </View>

            {/* Chọn thập niên */}
            <Text style={styles.decadeTitle}>Chọn nhanh thập niên:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.decadeScroll}>
              {[1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020].map((decade) => (
                <TouchableOpacity
                  key={decade}
                  style={[styles.decadeChip, calYear >= decade && calYear < decade + 10 && styles.decadeChipActive]}
                  onPress={() => {
                    setCalYear(decade + 5);
                    setQuickYearInput(String(decade + 5));
                  }}
                >
                  <Text style={[styles.decadeChipText, calYear >= decade && calYear < decade + 10 && styles.decadeChipTextActive]}>
                    {decade}s
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Lưới chọn danh sách các năm */}
            <Text style={styles.decadeTitle}>Hoặc chạm chọn 1 năm cụ thể:</Text>
            <ScrollView style={styles.yearsGridScroll} nestedScrollEnabled>
              <View style={styles.yearsGrid}>
                {Array.from({ length: new Date().getFullYear() - 1935 + 1 }, (_, i) => new Date().getFullYear() - i).map(
                  (yr) => (
                    <TouchableOpacity
                      key={yr}
                      style={[styles.yearCellPill, calYear === yr && styles.yearCellPillActive]}
                      onPress={() => {
                        setCalYear(yr);
                        setQuickYearInput(String(yr));
                        setCalendarViewMode('days');
                      }}
                    >
                      <Text style={[styles.yearCellText, calYear === yr && styles.yearCellTextActive]}>
                        {yr}
                      </Text>
                    </TouchableOpacity>
                  )
                )}
              </View>
            </ScrollView>
          </View>
        ) : (
          /* CHẾ ĐỘ CHỌN NGÀY THƯỜNG */
          <>
            <View style={styles.calWeekDaysRow}>
              {['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'].map((w, idx) => (
                <Text key={idx} style={styles.calWeekDayText}>
                  {w}
                </Text>
              ))}
            </View>

            <View style={styles.calGrid}>
              {cells.map((dayNum, idx) => {
                if (dayNum === null) {
                  return <View key={idx} style={styles.calCellEmpty} />;
                }

                const isSelected =
                  dobDateObj.getDate() === dayNum &&
                  dobDateObj.getMonth() + 1 === calMonth &&
                  dobDateObj.getFullYear() === calYear;

                return (
                  <TouchableOpacity
                    key={idx}
                    style={[styles.calCell, isSelected && styles.calCellSelected]}
                    onPress={() => handleSelectDay(dayNum)}
                  >
                    <Text style={[styles.calCellText, isSelected && styles.calCellTextSelected]}>
                      {dayNum}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}
      </View>
    );
  };

  const dynHeaderTitle = { fontSize: scaleFont(20) };
  const dynHeaderSub = { fontSize: scaleFont(12) };
  const dynUserName = { fontSize: scaleFont(20) };
  const dynUserEmail = { fontSize: scaleFont(12) };
  const dynSectionLabel = { fontSize: scaleFont(12) };
  const dynLabel = { fontSize: scaleFont(14) };
  const dynValueHighlight = { fontSize: scaleFont(15) };
  const dynInputSubLabel = { fontSize: scaleFont(12) };
  const dynTextInput = { fontSize: scaleFont(14) };
  const dynActionText = { fontSize: scaleFont(14) };
  const dynSettingSubText = { fontSize: scaleFont(12) };

  return (
    <View style={styles.container}>
      {/* Header bar đồng bộ có nút ? hướng dẫn sử dụng */}
      <Header
        title="Hồ sơ Cá nhân & Cài đặt"
        showMemberSelector
        onMemberSelectorPress={() => setShowFamilyModal(true)}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Ảnh đại diện & tóm tắt người dùng */}
        <View style={styles.avatarSection}>
          <TouchableOpacity onPress={handleChangeAvatar} activeOpacity={0.8} disabled={avatarSaving}>
            <View style={styles.avatarWrap}>
              <UserAvatar uri={avatarUri} size={88} />
              <View style={styles.cameraBadge}>
                {avatarSaving ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <AppIcon name="camera-outline" style={styles.cameraIcon} standalone />
                )}
              </View>
            </View>
          </TouchableOpacity>
          {Boolean(avatarUri) && (
            <TouchableOpacity onPress={handleRemoveAvatar} disabled={avatarSaving} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
              <Text style={styles.removeAvatarText}>Dùng ảnh mặc định</Text>
            </TouchableOpacity>
          )}
          <Text style={[styles.userName, dynUserName]}>{fullName || 'Người dùng'}</Text>
          <Text style={[styles.userEmail, dynUserEmail]}>{user?.email || user?.phone || 'Chưa cập nhật tài khoản'}</Text>

          {/* Biểu đồ nửa hình tròn chỉ số BMI */}
          <BMIGaugeChart bmi={calculatedBmi} height={height} weight={weight} />
        </View>

        {/* MỤC 1: THÔNG TIN CÁ NHÂN (gồm chỉ số thể trạng và nhóm máu) */}
        <SectionToggle
          title="Thông tin cá nhân"
          icon="account-outline"
          subtitle="Họ tên, ngày sinh, giới tính, chiều cao, cân nặng, nhóm máu"
          expanded={openSections.info}
          onPress={() => toggleSection('info')}
        />
        {openSections.info && (
          <View style={styles.infoCard}>
            <View style={styles.inlineRowContainer}>
              <Text style={[styles.infoLabel, dynLabel]}>
                Họ và tên <Text style={styles.requiredStar}>*</Text>
              </Text>
              <TextInput
                style={[styles.inlineTextInput, dynTextInput]}
                placeholder="Nhập họ và tên..."
                placeholderTextColor={themeColors.textMuted}
                value={fullName}
                onChangeText={setFullName}
                textAlign="right"
              />
            </View>

            <View style={styles.hairlineDivider} />

            <TouchableOpacity style={styles.infoRow} onPress={openDatePickerModal} activeOpacity={0.7}>
              <Text style={styles.infoLabel}>Ngày sinh</Text>
              <View style={styles.infoValueContainer}>
                <Text style={styles.infoValueHighlight}>
                  {dateOfBirth ? formatDateDisplay(dateOfBirth) : 'Chọn ngày sinh'}
                </Text>
                <Text style={styles.dropdownChevron}>›</Text>
              </View>
            </TouchableOpacity>

            <View style={styles.hairlineDivider} />

            <View style={styles.inputRow}>
              <Text style={styles.inputSubLabel}>Giới tính *</Text>
              <View style={styles.genderRow}>
                <TouchableOpacity
                  style={[styles.genderPill, gender === 'male' && styles.genderPillActive]}
                  onPress={() => setGender('male')}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.genderText, gender === 'male' && styles.genderTextActive]}>
                    <AppIcon name="gender-male" /> Nam
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.genderPill, gender === 'female' && styles.genderPillActive]}
                  onPress={() => setGender('female')}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.genderText, gender === 'female' && styles.genderTextActive]}>
                    <AppIcon name="gender-female" /> Nữ
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.hairlineDivider} />

            <View style={styles.compactDualRow}>
              <View style={styles.compactInputCol}>
                <Text style={[styles.inputSubLabel, dynInputSubLabel]}>Chiều cao (cm)</Text>
                <View style={styles.compactUnderlineBox}>
                  <TextInput
                    style={[styles.compactInput, dynTextInput]}
                    placeholder="172"
                    placeholderTextColor={themeColors.textMuted}
                    keyboardType="numeric"
                    value={height}
                    onChangeText={setHeight}
                  />
                </View>
              </View>
              <View style={styles.compactVerticalDivider} />
              <View style={styles.compactInputCol}>
                <Text style={[styles.inputSubLabel, dynInputSubLabel]}>Cân nặng (kg)</Text>
                <View style={styles.compactUnderlineBox}>
                  <TextInput
                    style={[styles.compactInput, dynTextInput]}
                    placeholder="65"
                    placeholderTextColor={themeColors.textMuted}
                    keyboardType="numeric"
                    value={weight}
                    onChangeText={setWeight}
                  />
                </View>
              </View>
            </View>

            <View style={styles.hairlineDivider} />

            <View style={styles.inputRow}>
              <Text style={[styles.inputSubLabel, dynInputSubLabel]}>Nhóm máu</Text>
              <View style={[styles.bloodRow, { flexWrap: 'wrap', gap: 6 }]}>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => (
                  <TouchableOpacity
                    key={b}
                    style={[styles.bloodPill, { minWidth: '22%', marginBottom: 4 }, bloodType === b && styles.bloodPillActive]}
                    onPress={() => setBloodType(b)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.bloodText, bloodType === b && styles.bloodTextActive]}>{b}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.hairlineDivider} />

            <View style={styles.inlineRowContainer}>
              <Text style={[styles.infoLabel, dynLabel]}>Số điện thoại khẩn cấp</Text>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
                <TextInput
                  style={[styles.inlineTextInput, dynTextInput, { textAlign: 'right', marginRight: 4 }]}
                  placeholder="Số người thân..."
                  placeholderTextColor={themeColors.textMuted}
                  keyboardType="phone-pad"
                  value={emergencyPhone}
                  onChangeText={setEmergencyPhone}
                />
                {Boolean(emergencyPhone.trim()) && (
                  <TouchableOpacity
                    style={styles.btnQuickCall}
                    onPress={handleCallEmergencyContact}
                    activeOpacity={0.8}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.btnQuickCallText}><AppIcon name="phone-outline" /> Gọi</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>
        )}

        {/* MỤC 2: TIỀN SỬ BỆNH & DỊ ỨNG */}
        <SectionToggle
          title="Tiền sử bệnh và dị ứng"
          icon="clipboard-pulse-outline"
          subtitle="Bệnh nền, dị ứng thuốc và thực phẩm"
          expanded={openSections.history}
          onPress={() => toggleSection('history')}
        />
        {openSections.history && (
          <View style={styles.infoCard}>
            <View style={styles.inputRow}>
              <Text style={[styles.inputSubLabel, dynInputSubLabel]}>Bệnh nền, tiền sử bệnh</Text>
              <View style={styles.underlineInputContainer}>
                <TextInput
                  style={[styles.underlineInput, dynTextInput]}
                  placeholder="VD: Tăng huyết áp nhẹ, viêm dạ dày..."
                  placeholderTextColor={themeColors.textMuted}
                  value={underlyingConditions}
                  onChangeText={setUnderlyingConditions}
                />
              </View>
            </View>
            <View style={styles.hairlineDivider} />
            <View style={styles.inputRow}>
              <Text style={[styles.inputSubLabel, dynInputSubLabel]}>Dị ứng thuốc và thực phẩm</Text>
              <View style={styles.underlineInputContainer}>
                <TextInput
                  style={[styles.underlineInput, dynTextInput]}
                  placeholder="VD: Dị ứng Penicillin, tôm cua..."
                  placeholderTextColor={themeColors.textMuted}
                  value={allergies}
                  onChangeText={setAllergies}
                />
              </View>
            </View>
          </View>
        )}

        {(openSections.info || openSections.history) && (
          <Button title="Lưu thay đổi hồ sơ" onPress={handleUpdateProfile} loading={loading} style={styles.saveBtn} />
        )}

        {/* MỤC 3: CÀI ĐẶT */}
        <SectionToggle
          title="Cài đặt"
          icon="cog-outline"
          subtitle="Chế độ người cao tuổi, giao diện tối, báo cáo, hướng dẫn"
          expanded={openSections.settings}
          onPress={() => toggleSection('settings')}
        />
        {openSections.settings && (
          <View style={styles.infoCard}>
            <TouchableOpacity style={styles.settingActionRow} onPress={toggleSeniorMode} activeOpacity={0.8}>
              <View style={styles.settingTextContainer}>
                <Text style={[styles.actionRowText, dynActionText]}><AppIcon name="human-cane" /> Chế độ người cao tuổi</Text>
                <Text style={[styles.settingSubLabel, dynSettingSubText]}>Tăng kích thước chữ toàn bộ giao diện dễ đọc hơn</Text>
              </View>
              <Switch
                value={isSeniorMode}
                onValueChange={toggleSeniorMode}
                trackColor={{ false: '#CBD5E1', true: themeColors.primaryLight }}
                thumbColor={isSeniorMode ? themeColors.primary : '#94A3B8'}
              />
            </TouchableOpacity>

            <View style={styles.hairlineDivider} />

            <TouchableOpacity style={styles.settingActionRow} onPress={toggleDarkMode} activeOpacity={0.8}>
              <View style={styles.settingTextContainer}>
                <Text style={[styles.actionRowText, dynActionText]}>
                  <AppIcon name={isDarkMode ? 'weather-night' : 'white-balance-sunny'} />
                  {isDarkMode ? ' Giao diện tối' : ' Giao diện sáng'}
                </Text>
                <Text style={[styles.settingSubLabel, dynSettingSubText]}>
                  {isDarkMode ? 'Đang bật chế độ nền tối dịu mắt' : 'Đang bật chế độ nền sáng tiêu chuẩn'}
                </Text>
              </View>
              <Switch
                value={isDarkMode}
                onValueChange={toggleDarkMode}
                trackColor={{ false: '#CBD5E1', true: themeColors.primaryLight }}
                thumbColor={isDarkMode ? themeColors.primary : '#94A3B8'}
              />
            </TouchableOpacity>

            <View style={styles.hairlineDivider} />

            <TouchableOpacity style={styles.actionRow} onPress={() => navigate('Reports')} activeOpacity={0.7}>
              <View style={styles.settingTextContainer}>
                <Text style={[styles.actionRowText, dynActionText]}><AppIcon name="chart-bar" /> Báo cáo và thống kê</Text>
                <Text style={[styles.settingSubLabel, dynSettingSubText]}>
                  Chi phí, lượt khám, tuân thủ thuốc, sinh hiệu, tiêm chủng theo 3, 6, 12 tháng
                </Text>
              </View>
              <Text style={styles.actionRowChevron}>›</Text>
            </TouchableOpacity>

            <View style={styles.hairlineDivider} />

            <TouchableOpacity style={styles.actionRow} onPress={() => navigate('UserGuide')} activeOpacity={0.7}>
              <View style={styles.settingTextContainer}>
                <Text style={[styles.actionRowText, dynActionText]}><AppIcon name="book-open-page-variant-outline" /> Hướng dẫn sử dụng</Text>
                <Text style={[styles.settingSubLabel, dynSettingSubText]}>Cẩm nang toàn bộ chức năng và mẹo sử dụng</Text>
              </View>
              <Text style={styles.actionRowChevron}>›</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* MỤC 4: TÀI KHOẢN & BẢO MẬT */}
        <SectionToggle
          title="Tài khoản và bảo mật"
          icon="shield-account-outline"
          subtitle="Đổi mật khẩu, đăng xuất, xóa tài khoản"
          expanded={openSections.account}
          onPress={() => toggleSection('account')}
        />
        {openSections.account && (
          <View style={styles.infoCard}>
            <TouchableOpacity style={styles.actionRow} onPress={() => setShowPasswordModal(true)} activeOpacity={0.7}>
              <Text style={[styles.actionRowText, dynActionText]}><AppIcon name="key-outline" /> Đổi mật khẩu đăng nhập</Text>
              <Text style={styles.actionRowChevron}>›</Text>
            </TouchableOpacity>
            <View style={styles.hairlineDivider} />
            <TouchableOpacity style={styles.actionRow} onPress={handleLogout} activeOpacity={0.7}>
              <Text style={[styles.actionRowText, dynActionText, { color: colors.error }]}><AppIcon name="door-open" /> Đăng xuất</Text>
              <Text style={[styles.actionRowChevron, { color: colors.error }]}>›</Text>
            </TouchableOpacity>
            <View style={styles.hairlineDivider} />
            <TouchableOpacity style={styles.actionRow} onPress={() => setShowDeleteConfirmModal(true)} activeOpacity={0.7}>
              <Text style={[styles.actionRowText, dynActionText, { color: colors.error }]}><AppIcon name="trash-can-outline" /> Xóa tài khoản</Text>
              <Text style={[styles.actionRowChevron, { color: colors.error }]}>›</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      <FamilyModal visible={showFamilyModal} onClose={() => setShowFamilyModal(false)} />

      <ChangePasswordModal
        visible={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
      />

      {/* Date Picker Modal for DOB */}
      <Modal
        visible={showDatePickerModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDatePickerModal(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowDatePickerModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.pickerSheetCard}>
              <View style={styles.pickerSheetHeader}>
                <Text style={styles.pickerSheetTitle}>Chọn ngày sinh (Lịch trực quan)</Text>
                <TouchableOpacity onPress={() => setShowDatePickerModal(false)}>
                  <Text style={styles.pickerCloseText}>Xong</Text>
                </TouchableOpacity>
              </View>
              <CalendarPicker
                value={dateOfBirth || '1995-01-01'}
                onDateChange={(dateStr) => {
                  setDateOfBirth(dateStr);
                  const parts = dateStr.split('-').map(Number);
                  setDobDateObj(new Date(parts[0], parts[1] - 1, parts[2]));
                  setShowDatePickerModal(false);
                }}
              />
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* In-app Logout Confirmation Modal */}
      <Modal visible={showLogoutModal} animationType="fade" transparent onRequestClose={() => setShowLogoutModal(false)}>
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowLogoutModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={[styles.logoutModalCard, shadows.medium]}>
              <Text style={styles.logoutTitle}>Đăng xuất tài khoản</Text>
              <Text style={styles.logoutSub}>
                Bạn có chắc chắn muốn đăng xuất khỏi tài khoản này không?
              </Text>
              <View style={styles.logoutActions}>
                <Button
                  title="Hủy"
                  variant="outline"
                  onPress={() => setShowLogoutModal(false)}
                  style={{ flex: 1, marginRight: spacing.xs }}
                />
                <Button
                  title="Đăng xuất"
                  onPress={confirmLogout}
                  style={{ flex: 1, marginLeft: spacing.xs, backgroundColor: colors.error }}
                />
              </View>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* Modal Cảnh báo yêu cầu Xóa tài khoản */}
      <Modal visible={showDeleteConfirmModal} animationType="fade" transparent onRequestClose={() => { if (!isDeletingLoading) setShowDeleteConfirmModal(false); }}>
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => !isDeletingLoading && setShowDeleteConfirmModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={[styles.logoutModalCard, shadows.medium]}>
              <View style={styles.deleteModalIconBadge}>
                <AppIcon name="alert-outline" color="#D97706" style={{ fontSize: 28 }} standalone />
              </View>
              <Text style={[styles.logoutTitle, { color: colors.error }]}>Xóa tài khoản cá nhân</Text>
              <Text style={styles.logoutSub}>
                Tài khoản của bạn sẽ được đưa vào trạng thái <Text style={{ fontWeight: '700', color: colors.textPrimary }}>chờ xóa và sẽ bị xóa hoàn toàn sau 30 ngày</Text>.
              </Text>
              <View style={styles.deleteWarningBox}>
                <Text style={styles.deleteWarningText}>
                  <AppIcon name="shield-check-outline" /> <Text style={{ fontWeight: '700' }}>Khôi phục an toàn:</Text> Trong vòng 30 ngày này, bạn có thể đăng nhập lại bất kỳ lúc nào để khôi phục tài khoản nguyên vẹn.
                </Text>
                <Text style={[styles.deleteWarningText, { marginTop: 6 }]}>
                  <AppIcon name="email-outline" /> Hệ thống sẽ gửi một <Text style={{ fontWeight: '700' }}>mã xác thực OTP</Text> đến email/số điện thoại của bạn để xác nhận yêu cầu này.
                </Text>
              </View>
              <View style={styles.logoutActions}>
                <Button
                  title="Hủy"
                  variant="outline"
                  onPress={() => setShowDeleteConfirmModal(false)}
                  disabled={isDeletingLoading}
                  style={{ flex: 1, marginRight: spacing.xs }}
                />
                <Button
                  title={isDeletingLoading ? 'Đang gửi...' : 'Gửi mã OTP'}
                  onPress={handleRequestDeleteAccount}
                  loading={isDeletingLoading}
                  style={{ flex: 1.3, marginLeft: spacing.xs, backgroundColor: colors.error }}
                />
              </View>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* Modal Nhập mã OTP Xác nhận Xóa tài khoản */}
      <Modal visible={showDeleteOtpModal} animationType="fade" transparent onRequestClose={() => { if (!isDeletingLoading) setShowDeleteOtpModal(false); }}>
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => !isDeletingLoading && setShowDeleteOtpModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={[styles.logoutModalCard, shadows.medium]}>
              <View style={[styles.deleteModalIconBadge, { backgroundColor: '#FEE2E2' }]}>
                <AppIcon name="lock-outline" style={{ fontSize: 28 }} standalone />
              </View>
              <Text style={[styles.logoutTitle, { color: colors.error }]}>Xác nhận OTP xóa tài khoản</Text>
              <Text style={styles.logoutSub}>
                Mã xác thực OTP 6 chữ số đã được gửi đến: <Text style={{ fontWeight: '700', color: colors.textPrimary }}>{deleteAccountTarget}</Text>.
              </Text>

              <TextInput
                style={styles.otpInput}
                placeholder="Nhập 6 số OTP"
                placeholderTextColor={colors.textSecondary}
                value={deleteOtpCode}
                onChangeText={setDeleteOtpCode}
                keyboardType="numeric"
                maxLength={6}
                autoFocus
              />

              <Text style={styles.otpNoticeSmall}>
                <AppIcon name="timer-sand" /> Sau khi xác nhận, tài khoản sẽ được chuyển sang trạng thái chờ xóa hoàn toàn sau 30 ngày.
              </Text>

              <View style={styles.logoutActions}>
                <Button
                  title="Hủy"
                  variant="outline"
                  onPress={() => setShowDeleteOtpModal(false)}
                  disabled={isDeletingLoading}
                  style={{ flex: 1, marginRight: spacing.xs }}
                />
                <Button
                  title={isDeletingLoading ? 'Đang xác nhận...' : 'Xác nhận xóa 🗑️'}
                  onPress={handleConfirmDeleteAccount}
                  loading={isDeletingLoading}
                  style={{ flex: 1.4, marginLeft: spacing.xs, backgroundColor: colors.error }}
                />
              </View>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  cardImageLinkContainer: {
    marginTop: 6,
  },
  cardImageLinkText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#059669',
    textDecorationLine: 'underline',
  },
  imageModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  imageModalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
  },
  imageModalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 14,
  },
  fullCardImage: {
    width: '100%',
    height: 200,
    borderRadius: 8,
    marginBottom: 14,
  },
  noCardImageText: {
    fontSize: 14,
    color: '#6B7280',
    fontStyle: 'italic',
    marginVertical: 20,
  },
  closeImageModalBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
  },
  closeImageModalText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#374151',
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    backgroundColor: colors.surface,
    paddingTop: spacing.md + 8,
    paddingBottom: spacing.sm + 4,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  headerSub: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  scrollContent: {
    padding: spacing.md,
    paddingBottom: spacing.xl * 2,
  },
  avatarWrap: {
    position: 'relative',
  },
  removeAvatarText: {
    marginTop: 6,
    fontSize: 12,
    color: colors.primary,
    fontWeight: '600',
  },
  sectionToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sectionToggleOpen: {
    borderColor: colors.primary,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    marginBottom: 0,
  },
  sectionToggleIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionToggleTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  sectionToggleSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  avatarSection: {
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: spacing.xs,
  },
  avatarText: {
    ...typography.h1,
    color: colors.textInverted,
  },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: colors.surface,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.border,
  },
  cameraIcon: {
    fontSize: 12,
  },
  userName: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  userEmail: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  bmiBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    marginTop: spacing.xs,
    borderWidth: 1,
    borderColor: colors.primary + '30',
  },
  bmiBadgeText: {
    ...typography.caption,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  sectionHeaderContainer: {
    paddingHorizontal: spacing.xs,
    paddingTop: spacing.sm,
    paddingBottom: 6,
  },
  sectionHeaderLabel: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
    letterSpacing: 0.5,
  },
  infoCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
    overflow: 'hidden',
    ...shadows.soft,
  },
  inlineRowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 48,
  },
  inlineTextInput: {
    flex: 1,
    height: 38,
    ...typography.bodyBold,
    color: colors.textPrimary,
    paddingVertical: 2,
    marginLeft: spacing.sm,
    fontSize: 15,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    minHeight: 48,
  },
  infoLabel: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  infoValueContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoValueHighlight: {
    ...typography.bodyBold,
    color: colors.primaryDark,
    fontSize: 15,
  },
  dropdownChevron: {
    fontSize: 18,
    color: colors.textSecondary,
    marginLeft: 6,
    fontWeight: '300',
  },
  inputRow: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  inputSubLabel: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 4,
  },
  requiredStar: {
    color: colors.error,
    fontWeight: '700',
  },
  underlineInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  underlineInput: {
    flex: 1,
    height: 38,
    ...typography.bodyRegular,
    color: colors.textPrimary,
    paddingVertical: 2,
  },
  unitSuffix: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
    marginLeft: 4,
  },
  hairlineDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginLeft: spacing.md,
  },
  genderRow: {
    flexDirection: 'row',
    marginTop: 4,
  },
  genderPill: {
    flex: 1,
    paddingVertical: spacing.xs + 4,
    alignItems: 'center',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    marginHorizontal: 4,
  },
  genderPillActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  genderText: {
    ...typography.bodyBold,
    color: colors.textSecondary,
  },
  genderTextActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  compactDualRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 2,
  },
  compactInputCol: {
    flex: 1,
    paddingHorizontal: spacing.xs,
  },
  compactVerticalDivider: {
    width: 1,
    height: 36,
    backgroundColor: colors.border,
  },
  compactUnderlineBox: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  compactInput: {
    flex: 1,
    height: 36,
    ...typography.bodyBold,
    color: colors.textPrimary,
    paddingVertical: 2,
    fontSize: 15,
  },
  bloodRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  bloodPill: {
    flex: 1,
    paddingVertical: spacing.xs + 4,
    alignItems: 'center',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    marginHorizontal: 2,
  },
  bloodPillActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  bloodText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  bloodTextActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  saveBtn: {
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  actionRowText: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  actionRowChevron: {
    fontSize: 20,
    color: colors.textSecondary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  pickerSheetCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.surface,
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
  calendarContainer: {
    paddingVertical: spacing.xs,
  },
  calHeaderNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  calNavArrow: {
    padding: 6,
  },
  calNavArrowText: {
    fontSize: 22,
    color: colors.primary,
    fontWeight: '300',
  },
  calHeaderTitle: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  calTitleDropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceSecondary,
  },
  calHeaderChevron: {
    fontSize: 14,
    color: colors.primary,
    fontWeight: '700',
  },
  quickYearStepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    paddingVertical: 4,
  },
  yearStepChip: {
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  yearStepChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  yearStepChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  yearStepChipTextActive: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  yearsViewContainer: {
    paddingVertical: spacing.xs,
  },
  quickInputYearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.md,
    marginBottom: spacing.xs,
  },
  quickInputYearLabel: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  quickInputYearBox: {
    width: 80,
    height: 34,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    textAlign: 'center',
    ...typography.bodyBold,
    color: colors.textPrimary,
    paddingVertical: 0,
  },
  decadeTitle: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
    marginTop: spacing.xs,
    marginBottom: 4,
  },
  decadeScroll: {
    flexDirection: 'row',
    marginBottom: spacing.xs,
  },
  decadeChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
  },
  decadeChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  decadeChipText: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  decadeChipTextActive: {
    color: colors.textInverted,
    fontWeight: '700',
  },
  yearsGridScroll: {
    maxHeight: 180,
    marginTop: 4,
  },
  yearsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  yearCellPill: {
    width: '23%',
    paddingVertical: 8,
    marginVertical: 3,
    alignItems: 'center',
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  yearCellPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  yearCellText: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  yearCellTextActive: {
    color: colors.textInverted,
    fontWeight: '700',
  },
  calWeekDaysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  calWeekDayText: {
    width: 38,
    textAlign: 'center',
    ...typography.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  calGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  calCellEmpty: {
    width: '14.28%',
    height: 36,
  },
  calCell: {
    width: '14.28%',
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calCellSelected: {
    backgroundColor: colors.primary,
    borderRadius: 18,
  },
  calCellText: {
    ...typography.bodyRegular,
    color: colors.textPrimary,
  },
  calCellTextSelected: {
    color: colors.textInverted,
    fontWeight: '700',
  },
  logoutModalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    alignItems: 'center',
  },
  logoutIcon: {
    fontSize: 40,
    marginBottom: spacing.xs,
  },
  logoutTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
    textAlign: 'center',
  },
  logoutSub: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  logoutActions: {
    flexDirection: 'row',
    width: '100%',
  },
  deleteModalIconBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
    alignSelf: 'center',
  },
  deleteWarningBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: spacing.md,
    width: '100%',
  },
  deleteWarningText: {
    fontSize: 12,
    color: '#92400E',
    lineHeight: 18,
  },
  otpPreviewBadge: {
    backgroundColor: '#ECFDF5',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    marginBottom: spacing.sm,
    alignSelf: 'center',
  },
  otpPreviewText: {
    fontSize: 12,
    color: '#065F46',
  },
  otpInput: {
    width: '100%',
    height: 50,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: borderRadius.md,
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 6,
    color: '#0F172A',
    marginBottom: spacing.xs,
  },
  otpNoticeSmall: {
    fontSize: 11,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 16,
    marginBottom: spacing.md,
  },
  settingActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    minHeight: 56,
  },
  settingTextContainer: {
    flex: 1,
    paddingRight: spacing.sm,
  },
  settingSubLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
    fontSize: 12,
  },
  // Emergency Contact Styles
  emergencyCardSection: {
    paddingTop: 12,
    paddingBottom: 4,
  },
  btnQuickCall: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  btnQuickCallText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
});
