import React, { useState, useEffect, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  Switch,
  Platform,
  KeyboardAvoidingView,
  TouchableWithoutFeedback,
} from 'react-native';
import { useFamily } from '../../context/FamilyContext';
import { useToast } from '../../context/ToastContext';
import { remindersService } from '../../api/reminders.service';
import { Reminder, ReminderType, FrequencyType, MyFamilyItem } from '../../types';
import { colors, borderRadius, spacing } from '../../theme';
import { confirmDialog } from '../../utils/confirmDialog';

import { AppIcon, withIcons } from '../../components/common/AppIcon';
interface AddReminderModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialData?: Reminder | null;
}

export interface ReminderTypeOption {
  key: ReminderType;
  label: string;
  icon: string;
  color?: string;
  bg?: string;
}

const REMINDER_TYPES: ReminderTypeOption[] = [
  { key: 'medication', label: 'Uống thuốc', icon: '💊', color: '#10B981', bg: '#ECFDF5' },
  { key: 'checkup', label: 'Khám bệnh', icon: '🩺', color: '#F59E0B', bg: '#FEF3C7' },
  { key: 'vital_check', label: 'Đo chỉ số', icon: '📊', color: '#8B5CF6', bg: '#F3E8FF' },
  { key: 'other', label: 'Khác', icon: '📌', color: '#6B7280', bg: '#F3F4F6' },
];

const REPEAT_OPTIONS: { key: FrequencyType; label: string }[] = [
  { key: 'none', label: 'Không lặp lại' },
  { key: 'daily', label: 'Hàng ngày' },
  { key: 'weekly', label: 'Hàng tuần' },
  { key: 'monthly', label: 'Hàng tháng' },
  { key: 'custom', label: 'Tùy chỉnh' },
];

const DAYS_OF_WEEK = [
  { day: 1, label: 'T2' },
  { day: 2, label: 'T3' },
  { day: 3, label: 'T4' },
  { day: 4, label: 'T5' },
  { day: 5, label: 'T6' },
  { day: 6, label: 'T7' },
  { day: 0, label: 'CN' },
];

export const AddReminderModal: React.FC<AddReminderModalProps> = ({
  visible,
  onClose,
  onSuccess,
  initialData,
}) => {
  const { families, activeMember, setActiveMember, canOperateMember } = useFamily();
  const { showSuccess, showError, showWarning } = useToast();

  const operableFamilies = useMemo(() => {
    return families.filter((f) => canOperateMember(f));
  }, [families, canOperateMember]);

  // 1. Member selection
  const [selectedMember, setSelectedMember] = useState<{
    memberId: string;
    displayName: string;
  } | null>(null);

  // 2. Type selection
  const [reminderType, setReminderType] = useState<ReminderType>('medication');
  const [customTypeLabel, setCustomTypeLabel] = useState('');

  // 3. Title & Notes
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');

  // 4. Start Date & Times
  const [startDate, setStartDate] = useState<Date>(new Date());
  const [reminderTimes, setReminderTimes] = useState<string[]>(['08:00']);

  // 5. Repeat
  const [frequencyType, setFrequencyType] = useState<FrequencyType>('daily');
  const [customDays, setCustomDays] = useState<number[]>([1, 2, 3, 4, 5]); // Default Mon-Fri

  // 6. End Date Switch
  const [hasEndDate, setHasEndDate] = useState(false);
  const [endDate, setEndDate] = useState<Date>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d;
  });

  // 7. Notification Switch
  const [enableNotification, setEnableNotification] = useState(true);

  // Loading & Sub-modals
  const [loading, setLoading] = useState(false);
  const [pickerModal, setPickerModal] = useState<
    'member' | 'type' | 'repeat' | 'startDate' | 'endDate' | 'timePicker' | null
  >(null);
  const [editingTimeIndex, setEditingTimeIndex] = useState<number | null>(null);

  // Visual Calendar State
  const [calMonth, setCalMonth] = useState(new Date().getMonth() + 1);
  const [calYear, setCalYear] = useState(new Date().getFullYear());

  const openDatePicker = (modalType: 'startDate' | 'endDate') => {
    const targetDate = modalType === 'startDate' ? startDate : endDate;
    setCalMonth(targetDate.getMonth() + 1);
    setCalYear(targetDate.getFullYear());
    setPickerModal(modalType);
  };

  // Time Picker Temp State
  const [tempHour, setTempHour] = useState('08');
  const [tempMinute, setTempMinute] = useState('00');

  const openTimePicker = (index: number, initialTime?: string) => {
    const currentTime = initialTime || reminderTimes[index] || '08:00';
    const parts = currentTime.split(':');
    setTempHour(parts[0] || '08');
    setTempMinute(parts[1] || '00');
    setEditingTimeIndex(index);
    setPickerModal('timePicker');
  };

  // Auto select active user on open
  useEffect(() => {
    if (activeMember && canOperateMember(activeMember)) {
      setSelectedMember({
        memberId: activeMember.memberId,
        displayName: activeMember.displayName,
      });
    } else if (operableFamilies && operableFamilies.length > 0) {
      setSelectedMember({
        memberId: operableFamilies[0].member_id,
        displayName: operableFamilies[0].display_name,
      });
    } else {
      setSelectedMember(null);
    }
  }, [activeMember, operableFamilies, visible, canOperateMember]);

  // Populate or reset form when modal opens or initialData changes
  useEffect(() => {
    if (visible) {
      if (initialData) {
        setTitle(initialData.title || '');
        let cleanNotes = initialData.notes || '';
        cleanNotes = cleanNotes.replace(/\[Loại:.*?\]/g, '').replace(/\[Hạn:.*?\]/g, '').trim();
        setNotes(cleanNotes);
        const type = initialData.reminder_type || 'medication';
        setReminderType(type);
        setFrequencyType(
          initialData.frequency_type ||
          (type === 'checkup' || type === 'appointment' || type === 'other'
            ? 'none'
            : 'daily')
        );
        setReminderTimes(
          initialData.reminder_times && initialData.reminder_times.length > 0
            ? initialData.reminder_times.map((t) => (t.length >= 5 ? t.substring(0, 5) : t))
            : ['08:00']
        );
        if (initialData.start_date) {
          setStartDate(new Date(initialData.start_date));
        } else {
          setStartDate(new Date());
        }
        if (initialData.end_date) {
          setHasEndDate(true);
          setEndDate(new Date(initialData.end_date));
        } else {
          setHasEndDate(false);
          const defaultEnd = new Date();
          defaultEnd.setDate(defaultEnd.getDate() + 30);
          setEndDate(defaultEnd);
        }
        setEnableNotification(initialData.enable_notification !== false);
        setCustomTypeLabel(initialData.custom_type_label || '');
        if (initialData.custom_days) {
          setCustomDays(initialData.custom_days);
        }
      } else {
        setTitle('');
        setNotes('');
        setCustomTypeLabel('');
        setReminderType('medication');
        setFrequencyType('daily');
        setReminderTimes(['08:00']);
        setStartDate(new Date());
        setHasEndDate(false);
        const defaultEnd = new Date();
        defaultEnd.setDate(defaultEnd.getDate() + 30);
        setEndDate(defaultEnd);
        setEnableNotification(true);
        setCustomDays([1, 2, 3, 4, 5]);
      }
    }
  }, [visible, initialData]);

  // Handler khi người dùng chọn loại nhắc nhở:
  // Nếu chọn Khám bệnh, Khác thì tần suất lặp lại mặc định ở trạng thái không lặp lại ('none')
  const handleSelectReminderType = (typeKey: ReminderType) => {
    setReminderType(typeKey);
    if (typeKey === 'checkup' || typeKey === 'appointment' || typeKey === 'other') {
      setFrequencyType('none');
    } else if (frequencyType === 'none') {
      setFrequencyType('daily');
    }
    setPickerModal(null);
  };

  const formatDate = (d: Date) => {
    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  };

  const selectedTypeOption =
    REMINDER_TYPES.find((t) => t.key === reminderType) || REMINDER_TYPES[0];
  const selectedRepeatOption =
    REPEAT_OPTIONS.find((r) => r.key === frequencyType) || REPEAT_OPTIONS[1];

  // Time list handlers
  const handleAddTime = () => {
    const newIndex = reminderTimes.length;
    let nextTime = '12:00';
    if (reminderTimes.length === 1) nextTime = '12:00';
    else if (reminderTimes.length === 2) nextTime = '18:00';
    else if (reminderTimes.length === 3) nextTime = '21:00';
    else {
      const last = reminderTimes[reminderTimes.length - 1];
      const parts = last.split(':');
      const h = (parseInt(parts[0], 10) + 2) % 24;
      nextTime = `${h < 10 ? '0' : ''}${h}:${parts[1] || '00'}`;
    }
    const updated = [...reminderTimes, nextTime];
    setReminderTimes(updated);
    openTimePicker(newIndex, nextTime);
  };

  const handleRemoveTime = (index: number) => {
    if (reminderTimes.length <= 1) {
      Alert.alert('Thông báo', 'Lịch nhắc cần ít nhất một khung giờ.');
      return;
    }
    setReminderTimes(reminderTimes.filter((_, i) => i !== index));
  };

  const handleUpdateTimes = (index: number, newTime: string) => {
    const updated = [...reminderTimes];
    updated[index] = newTime;
    setReminderTimes(updated);
  };

  const toggleCustomDay = (day: number) => {
    if (customDays.includes(day)) {
      if (customDays.length <= 1) {
        Alert.alert('Thông báo', 'Vui lòng chọn ít nhất một ngày trong tuần.');
        return;
      }
      setCustomDays(customDays.filter((d) => d !== day));
    } else {
      setCustomDays([...customDays, day].sort());
    }
  };

  const handleSelectMember = (item: MyFamilyItem) => {
    setSelectedMember({
      memberId: item.member_id,
      displayName: item.display_name,
    });
    setActiveMember({
      memberId: item.member_id,
      displayName: item.display_name,
      familyId: item.family_id,
      familyName: item.family_name,
      role: item.role,
      relationship: item.relationship,
    });
    setPickerModal(null);
  };

  const handleEndReminder = () => {
    if (!initialData?.id) return;
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    confirmDialog(
      'Xác nhận kết thúc lịch nhắc',
      'Bạn có chắc chắn muốn kết thúc lịch nhắc nhở này từ hôm nay?\n\nLịch nhắc sẽ dừng ở ngày hiện tại và không xuất hiện ở các ngày trong tương lai. Lịch sử nhắc trong quá khứ vẫn được lưu giữ đầy đủ.',
      async () => {
        setLoading(true);
        try {
          await remindersService.updateReminder(initialData.id, {
            endDate: todayKey,
          });
          showSuccess('Đã kết thúc lịch nhắc từ hôm nay thành công!');
          onSuccess();
          onClose();
        } catch (e: any) {
          showError(e?.response?.data?.message || 'Không thể kết thúc lịch nhắc.');
        } finally {
          setLoading(false);
        }
      },
      '🛑 Kết thúc lịch nhắc',
      'Hủy'
    );
  };

  const handleSubmit = async () => {
    // 1. Check member & permission
    if (!selectedMember?.memberId) {
      showError('Vui lòng chọn thành viên cho lịch nhắc.');
      return;
    }

    if (!canOperateMember(selectedMember.memberId)) {
      showError('Chế độ chỉ xem: Bạn không có quyền thêm lịch nhắc cho thành viên này.');
      return;
    }

    // 2. Check title
    if (!title.trim()) {
      showWarning('Vui lòng nhập Tiêu đề lịch nhắc *');
      return;
    }

    // 3. Check custom type label if "Khác"
    if (reminderType === 'other' && !customTypeLabel.trim()) {
      showWarning('Vui lòng nhập tên loại nhắc tùy chỉnh.');
      return;
    }

    // 4. Check End Date vs Start Date
    if (frequencyType !== 'none' && hasEndDate && endDate.getTime() < startDate.getTime()) {
      showError('Ngày kết thúc không được nhỏ hơn ngày bắt đầu.');
      return;
    }

    // 5. Format times for API payload
    const formattedTimes = reminderTimes.map((t) => (t.length === 5 ? `${t}:00` : t));

    setLoading(true);
    try {
      const payload = {
        familyMemberId: selectedMember.memberId,
        reminderType,
        title: title.trim(),
        notes: notes.trim() || undefined,
        frequencyType,
        reminderTimes: formattedTimes,
        startDate: formatDate(startDate),
        endDate: frequencyType !== 'none' && hasEndDate ? formatDate(endDate) : undefined,
        customDays: frequencyType === 'custom' ? customDays : undefined,
        enableNotification,
        customTypeLabel: reminderType === 'other' ? customTypeLabel.trim() : undefined,
      };

      if (initialData?.id) {
        await remindersService.updateReminder(initialData.id, payload);
        showSuccess('Đã cập nhật lịch nhắc thành công!');
      } else {
        await remindersService.createReminder(payload);
        showSuccess('Đã tạo lịch nhắc thành công');
      }

      // Reset form
      setTitle('');
      setNotes('');
      setCustomTypeLabel('');
      onSuccess();
      onClose();
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Không thể lưu lịch nhắc.');
    } finally {
      setLoading(false);
    }
  };

  const renderCalendarMatrix = (modalType: 'startDate' | 'endDate') => {
    const currentSelected = modalType === 'startDate' ? startDate : endDate;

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
      if (modalType === 'startDate') {
        setStartDate(selected);
        if (hasEndDate && endDate.getTime() < selected.getTime()) {
          const newEnd = new Date(selected);
          newEnd.setDate(newEnd.getDate() + 7);
          setEndDate(newEnd);
        }
      } else {
        if (selected.getTime() < startDate.getTime()) {
          showWarning('Ngày kết thúc phải sau ngày bắt đầu.');
          return;
        }
        setEndDate(selected);
        setHasEndDate(true);
      }
      setPickerModal(null);
    };

    return (
      <View style={styles.calendarContainer}>
        {/* Month Year Nav */}
        <View style={styles.calHeaderNav}>
          <TouchableOpacity onPress={handlePrevMonth} style={styles.calNavArrow}>
            <Text style={styles.calNavArrowText}>‹</Text>
          </TouchableOpacity>
          <Text style={styles.calHeaderTitle}>
            Tháng {calMonth}, {calYear}
          </Text>
          <TouchableOpacity onPress={handleNextMonth} style={styles.calNavArrow}>
            <Text style={styles.calNavArrowText}>›</Text>
          </TouchableOpacity>
        </View>

        {/* Weekday headers */}
        <View style={styles.calWeekDaysRow}>
          {['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'].map((w, idx) => (
            <Text key={idx} style={styles.calWeekDayText}>
              {w}
            </Text>
          ))}
        </View>

        {/* Grid of days */}
        <View style={styles.calGrid}>
          {cells.map((dayNum, idx) => {
            if (dayNum === null) {
              return <View key={idx} style={styles.calCellEmpty} />;
            }

            const isSelected =
              currentSelected.getDate() === dayNum &&
              currentSelected.getMonth() + 1 === calMonth &&
              currentSelected.getFullYear() === calYear;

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
      </View>
    );
  };

  const ITEM_HEIGHT = 44;
  const hoursArray = Array.from({ length: 24 }, (_, i) => (i < 10 ? `0${i}` : `${i}`));
  const minutesArray = Array.from({ length: 60 }, (_, i) => (i < 10 ? `0${i}` : `${i}`));

  const renderiOSAlarmWheel = () => {
    const handleHourScroll = (e: any) => {
      const y = e.nativeEvent.contentOffset.y;
      const idx = Math.min(23, Math.max(0, Math.round(y / ITEM_HEIGHT)));
      setTempHour(hoursArray[idx]);
    };

    const handleMinuteScroll = (e: any) => {
      const y = e.nativeEvent.contentOffset.y;
      const idx = Math.min(59, Math.max(0, Math.round(y / ITEM_HEIGHT)));
      setTempMinute(minutesArray[idx]);
    };

    const handleConfirm = () => {
      if (editingTimeIndex !== null) {
        handleUpdateTimes(editingTimeIndex, `${tempHour}:${tempMinute}`);
      }
      setPickerModal(null);
    };

    return (
      <View style={styles.alarmWheelContainer}>
        <Text style={styles.alarmWheelTitle}>Đặt giờ nhắc nhở (Kiểu iPhone)</Text>

        {/* Time Wheel Picker Box */}
        <View style={styles.alarmWheelBox}>
          {/* Center Selection Highlight Bar */}
          <View style={styles.alarmWheelHighlight} pointerEvents="none" />

          {/* Hours Column */}
          <View style={styles.alarmWheelColumn}>
            <ScrollView
              snapToInterval={ITEM_HEIGHT}
              decelerationRate="fast"
              showsVerticalScrollIndicator={false}
              contentOffset={{ y: (parseInt(tempHour, 10) || 0) * ITEM_HEIGHT, x: 0 }}
              onMomentumScrollEnd={handleHourScroll}
              onScrollEndDrag={handleHourScroll}
              contentContainerStyle={{
                paddingVertical: ITEM_HEIGHT * 2,
              }}
            >
              {hoursArray.map((h) => (
                <TouchableOpacity
                  key={h}
                  style={styles.alarmWheelItem}
                  onPress={() => setTempHour(h)}
                >
                  <Text
                    style={[
                      styles.alarmWheelItemText,
                      tempHour === h && styles.alarmWheelItemTextSelected,
                    ]}
                  >
                    {h}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          <Text style={styles.alarmWheelSeparator}>:</Text>

          {/* Minutes Column */}
          <View style={styles.alarmWheelColumn}>
            <ScrollView
              snapToInterval={ITEM_HEIGHT}
              decelerationRate="fast"
              showsVerticalScrollIndicator={false}
              contentOffset={{ y: (parseInt(tempMinute, 10) || 0) * ITEM_HEIGHT, x: 0 }}
              onMomentumScrollEnd={handleMinuteScroll}
              onScrollEndDrag={handleMinuteScroll}
              contentContainerStyle={{
                paddingVertical: ITEM_HEIGHT * 2,
              }}
            >
              {minutesArray.map((m) => (
                <TouchableOpacity
                  key={m}
                  style={styles.alarmWheelItem}
                  onPress={() => setTempMinute(m)}
                >
                  <Text
                    style={[
                      styles.alarmWheelItemText,
                      tempMinute === m && styles.alarmWheelItemTextSelected,
                    ]}
                  >
                    {m}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>

        <TouchableOpacity style={styles.confirmAlarmBtn} onPress={handleConfirm}>
          <Text style={styles.confirmAlarmBtnText}>Xác nhận ({tempHour}:{tempMinute})</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.modalOverlay}
      >
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />

        <View style={styles.modalSheet}>
          {/* iOS Header Bar */}
          <View style={styles.navBar}>
            <TouchableOpacity onPress={onClose} style={styles.navBarBtn}>
              <Text style={styles.cancelText}>Hủy</Text>
            </TouchableOpacity>
            <Text style={styles.navBarTitle}>{initialData ? 'Chỉnh sửa lịch nhắc' : 'Thêm lịch nhắc'}</Text>
            <TouchableOpacity
              onPress={handleSubmit}
              disabled={loading}
              style={styles.navBarBtn}
            >
              <Text style={[styles.saveText, loading && styles.disabledText]}>
                {loading ? 'Lưu...' : initialData ? 'Cập nhật' : 'Lưu'}
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollBody} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            {/* GROUP 1: Thành viên & Loại nhắc */}
            <View style={styles.cardGroup}>
              {/* Thành viên */}
              <TouchableOpacity
                style={styles.cardRow}
                activeOpacity={0.7}
                onPress={() => setPickerModal('member')}
              >
                <Text style={styles.rowLabel}>
                  Thành viên <Text style={styles.asterisk}>*</Text>
                </Text>
                <View style={styles.rowRight}>
                  <Text style={styles.rowValueBold} numberOfLines={1}>
                    {selectedMember?.displayName || 'Chọn thành viên'}
                  </Text>
                  <Text style={styles.chevron}>›</Text>
                </View>
              </TouchableOpacity>

              <View style={styles.divider} />

              {/* Loại nhắc */}
              <TouchableOpacity
                style={styles.cardRow}
                activeOpacity={0.7}
                onPress={() => setPickerModal('type')}
              >
                <Text style={styles.rowLabel}>
                  Loại nhắc <Text style={styles.asterisk}>*</Text>
                </Text>
                <View style={styles.rowRight}>
                  <Text style={styles.rowValue}>
                    {withIcons(selectedTypeOption.icon)} {withIcons(selectedTypeOption.label)}
                  </Text>
                  <Text style={styles.chevron}>›</Text>
                </View>
              </TouchableOpacity>

              {/* Custom type input if "Khác" */}
              {reminderType === 'other' && (
                <View style={styles.customTypeRow}>
                  <Text style={styles.subLabel}>Tên loại nhắc tùy chỉnh *</Text>
                  <TextInput
                    style={styles.textInputInline}
                    placeholder="VD: Tập m физи therapy, Đo oxy..."
                    placeholderTextColor="#A0AEC0"
                    value={customTypeLabel}
                    onChangeText={setCustomTypeLabel}
                  />
                </View>
              )}
            </View>

            {/* GROUP 2: Tiêu đề & Nội dung */}
            <View style={styles.cardGroup}>
              <View style={styles.inputGroupRow}>
                <Text style={styles.rowLabel}>
                  Tiêu đề <Text style={styles.asterisk}>*</Text>
                </Text>
                <TextInput
                  style={styles.textInputFull}
                  placeholder="Uống thuốc huyết áp, Tái khám..."
                  placeholderTextColor="#A0AEC0"
                  value={title}
                  onChangeText={setTitle}
                />
              </View>

              <View style={styles.divider} />

              <View style={styles.inputGroupRow}>
                <Text style={styles.rowLabel}>Nội dung ghi chú</Text>
                <TextInput
                  style={[styles.textInputFull, styles.multilineInput]}
                  placeholder="Uống sau khi ăn sáng, Mang theo hồ sơ..."
                  placeholderTextColor="#A0AEC0"
                  multiline
                  numberOfLines={2}
                  value={notes}
                  onChangeText={setNotes}
                />
              </View>
            </View>

            {/* GROUP 3: LỊCH TRÌNH & THỜI HẠN ÁP DỤNG */}
            <View style={styles.groupHeaderContainer}>
              <Text style={styles.groupHeaderText}>LỊCH TRÌNH & THỜI HẠN ÁP DỤNG</Text>
            </View>
            <View style={styles.cardGroup}>
              {/* Ngày bắt đầu / Ngày nhắc nhở */}
              <TouchableOpacity
                style={styles.cardRow}
                activeOpacity={0.7}
                onPress={() => openDatePicker('startDate')}
              >
                <Text style={styles.rowLabel}>
                  {frequencyType === 'none' ? 'Ngày nhắc nhở' : 'Ngày bắt đầu'}
                </Text>
                <View style={styles.rowRight}>
                  <Text style={styles.rowValueHighlight}>{formatDate(startDate)}</Text>
                  <Text style={styles.chevron}>›</Text>
                </View>
              </TouchableOpacity>

              <View style={styles.divider} />

              {/* Tần suất lặp lại */}
              <TouchableOpacity
                style={styles.cardRow}
                activeOpacity={0.7}
                onPress={() => setPickerModal('repeat')}
              >
                <Text style={styles.rowLabel}>Tần suất lặp lại</Text>
                <View style={styles.rowRight}>
                  <Text style={styles.rowValueHighlight}>{withIcons(selectedRepeatOption.label)}</Text>
                  <Text style={styles.chevron}>›</Text>
                </View>
              </TouchableOpacity>

              {/* Custom Repeat Days nếu chọn tùy chỉnh */}
              {frequencyType === 'custom' && (
                <View style={styles.customDaysContainer}>
                  <Text style={styles.subLabel}>Chọn các ngày trong tuần:</Text>
                  <View style={styles.daysRow}>
                    {DAYS_OF_WEEK.map((item) => {
                      const isSelected = customDays.includes(item.day);
                      return (
                        <TouchableOpacity
                          key={item.day}
                          style={[styles.dayPill, isSelected && styles.dayPillActive]}
                          onPress={() => toggleCustomDay(item.day)}
                        >
                          <Text style={[styles.dayPillText, isSelected && styles.dayPillTextActive]}>
                            {withIcons(item.label)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Nếu là lịch có lặp lại: hiển thị Switch Ngày kết thúc */}
              {frequencyType !== 'none' ? (
                <>
                  <View style={styles.divider} />

                  {/* Switch Ngày kết thúc */}
                  <View style={styles.switchRow}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.rowLabel}>Ngày kết thúc</Text>
                      <Text style={styles.switchSubLabel}>
                        {hasEndDate ? 'Thiết lập ngày kết thúc cho lịch nhắc' : 'Duy trì liên tục (không có ngày kết thúc)'}
                      </Text>
                    </View>
                    <Switch
                      value={hasEndDate}
                      onValueChange={(val) => {
                        setHasEndDate(val);
                        if (val && endDate.getTime() < startDate.getTime()) {
                          const nextEnd = new Date(startDate);
                          nextEnd.setDate(nextEnd.getDate() + 7);
                          setEndDate(nextEnd);
                        }
                      }}
                      trackColor={{ false: '#E2E8F0', true: colors.primary }}
                      thumbColor="#FFFFFF"
                    />
                  </View>

                  {/* Khi bật Switch: hiện ra chọn ngày kết thúc như cách chọn ngày bắt đầu */}
                  {hasEndDate && (
                    <>
                      <View style={styles.divider} />
                      <TouchableOpacity
                        style={styles.cardRow}
                        activeOpacity={0.7}
                        onPress={() => openDatePicker('endDate')}
                      >
                        <Text style={styles.rowLabel}>Chọn ngày kết thúc</Text>
                        <View style={styles.rowRight}>
                          <Text style={styles.rowValueHighlight}>{formatDate(endDate)}</Text>
                          <Text style={styles.chevron}>›</Text>
                        </View>
                      </TouchableOpacity>

                      {/* Gợi ý nhanh thời gian liệu trình */}
                      <View style={styles.quickDurationContainer}>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.durationPresetsScroll}>
                          {[
                            { label: '3 ngày', days: 3 },
                            { label: '7 ngày', days: 7 },
                            { label: '14 ngày', days: 14 },
                            { label: '30 ngày', days: 30 },
                          ].map((preset) => {
                            const diffDays = Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
                            const isSelected = diffDays === preset.days;
                            return (
                              <TouchableOpacity
                                key={preset.label}
                                style={[styles.durationChip, isSelected && styles.durationChipActive]}
                                onPress={() => {
                                  const nextEnd = new Date(startDate);
                                  nextEnd.setDate(nextEnd.getDate() + preset.days);
                                  setEndDate(nextEnd);
                                }}
                              >
                                <Text style={[styles.durationChipText, isSelected && styles.durationChipTextActive]}>
                                  {withIcons(preset.label)}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                      </View>
                    </>
                  )}
                </>
              ) : (
                <View style={styles.oneTimeNoticeContainer}>
                  <Text style={styles.oneTimeNoticeText}>
                    <AppIcon name="information-outline" /> Lịch nhắc chỉ diễn ra 1 lần vào ngày {formatDate(startDate)}.
                  </Text>
                </View>
              )}
            </View>

            {/* GROUP 4: GIỜ NHẮC TRONG NGÀY */}
            <View style={styles.groupHeaderContainer}>
              <Text style={styles.groupHeaderText}>GIỜ NHẮC TRONG NGÀY</Text>
            </View>
            <View style={styles.cardGroup}>
              <View style={styles.timeSectionHeader}>
                <Text style={styles.rowLabel}>Khung giờ nhắc</Text>
                <TouchableOpacity onPress={handleAddTime} style={styles.addTimeChip}>
                  <Text style={styles.addTimeChipText}>+ Thêm giờ nhắc</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.timeListContainer}>
                {reminderTimes.map((timeStr, idx) => (
                  <View key={idx} style={styles.timeItemRow}>
                    <TouchableOpacity
                      style={styles.timePickerButton}
                      onPress={() => openTimePicker(idx)}
                    >
                      <AppIcon name="alarm" style={styles.clockIcon} standalone />
                      <Text style={styles.timeItemText}>{timeStr}</Text>
                    </TouchableOpacity>

                    {reminderTimes.length > 1 && (
                      <TouchableOpacity
                        onPress={() => handleRemoveTime(idx)}
                        style={styles.deleteTimeBtn}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      >
                        <AppIcon name="close" style={styles.deleteTimeText} standalone />
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
              </View>
            </View>

            {/* GROUP 5: THÔNG BÁO NHẮC NHỞ */}
            <View style={styles.groupHeaderContainer}>
              <Text style={styles.groupHeaderText}>THÔNG BÁO NHẮC NHỞ</Text>
            </View>
            <View style={styles.cardGroup}>
              <View style={styles.switchRow}>
                <View>
                  <Text style={styles.rowLabel}>Bật thông báo & Chuông báo</Text>
                  <Text style={styles.switchSubLabel}>Tự động rung chuông và thông báo khi tới giờ</Text>
                </View>
                <Switch
                  value={enableNotification}
                  onValueChange={setEnableNotification}
                  trackColor={{ false: '#E2E8F0', true: colors.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>
            </View>

            {/* Submit Button */}
            <View style={styles.footerBtnContainer}>
              <TouchableOpacity
                style={[styles.primarySaveBtn, loading && styles.disabledBtn]}
                onPress={handleSubmit}
                activeOpacity={0.8}
                disabled={loading}
              >
                <Text style={styles.primarySaveBtnText}>
                  {loading ? 'Đang lưu...' : initialData ? 'Cập nhật lịch nhắc' : 'Lưu lịch nhắc'}
                </Text>
              </TouchableOpacity>

              {initialData ? (
                <TouchableOpacity
                  style={styles.endReminderBtn}
                  onPress={handleEndReminder}
                  activeOpacity={0.8}
                  disabled={loading}
                >
                  <Text style={styles.endReminderBtnText}><AppIcon name="hand-back-right-outline" color="#DC2626" /> Kết thúc lịch nhắc nhở này</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      {/* SUB-MODAL PICKERS */}
      {pickerModal !== null && (
        <Modal transparent animationType="fade" visible={true} onRequestClose={() => setPickerModal(null)}>
          <TouchableOpacity
            style={styles.pickerOverlay}
            activeOpacity={1}
            onPress={() => setPickerModal(null)}
          >
            <TouchableWithoutFeedback>
              <View style={styles.pickerSheet}>
                <View style={styles.pickerHeader}>
                  <Text style={styles.pickerTitle}>
                    {pickerModal === 'member' && 'Chọn thành viên nhận lịch nhắc'}
                    {pickerModal === 'type' && 'Chọn loại nhắc nhở'}
                    {pickerModal === 'repeat' && 'Chọn tần suất lặp lại'}
                    {pickerModal === 'startDate' && 'Chọn ngày bắt đầu'}
                    {pickerModal === 'endDate' && 'Chọn ngày kết thúc'}
                    {pickerModal === 'timePicker' && 'Chọn khung giờ nhắc'}
                  </Text>
                  <TouchableOpacity onPress={() => setPickerModal(null)}>
                    <Text style={styles.pickerDoneText}>Xong</Text>
                  </TouchableOpacity>
                </View>

                <ScrollView style={{ maxHeight: 340 }}>
                  {/* Member Picker */}
                  {pickerModal === 'member' &&
                    operableFamilies.map((item) => (
                      <TouchableOpacity
                        key={item.member_id}
                        style={[
                          styles.pickerOption,
                          selectedMember?.memberId === item.member_id && styles.pickerOptionActive,
                        ]}
                        onPress={() => handleSelectMember(item)}
                      >
                        <Text
                          style={[
                            styles.pickerOptionText,
                            selectedMember?.memberId === item.member_id && styles.pickerOptionTextActive,
                          ]}
                        >
                          <AppIcon name="account-outline" /> {item.display_name} ({item.relationship || item.role})
                        </Text>
                        {selectedMember?.memberId === item.member_id && (
                          <AppIcon name="check" style={styles.checkmarkIcon} standalone />
                        )}
                      </TouchableOpacity>
                    ))}

                  {/* Reminder Type Picker */}
                  {pickerModal === 'type' &&
                    REMINDER_TYPES.map((typeObj) => (
                      <TouchableOpacity
                        key={typeObj.key}
                        style={[
                          styles.pickerOption,
                          reminderType === typeObj.key && styles.pickerOptionActive,
                        ]}
                        onPress={() => handleSelectReminderType(typeObj.key)}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <View
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: 16,
                              backgroundColor: typeObj.bg || '#F1F5F9',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <AppIcon name={typeObj.icon} style={{ fontSize: 16 }} standalone />
                          </View>
                          <Text
                            style={[
                              styles.pickerOptionText,
                              reminderType === typeObj.key && styles.pickerOptionTextActive,
                            ]}
                          >
                            {withIcons(typeObj.label)}
                          </Text>
                        </View>
                        {reminderType === typeObj.key && (
                          <AppIcon name="check" style={styles.checkmarkIcon} standalone />
                        )}
                      </TouchableOpacity>
                    ))}

                  {/* Repeat Frequency Picker */}
                  {pickerModal === 'repeat' &&
                    REPEAT_OPTIONS.map((rep) => (
                      <TouchableOpacity
                        key={rep.key}
                        style={[
                          styles.pickerOption,
                          frequencyType === rep.key && styles.pickerOptionActive,
                        ]}
                        onPress={() => {
                          setFrequencyType(rep.key);
                          setPickerModal(null);
                        }}
                      >
                        <Text
                          style={[
                            styles.pickerOptionText,
                            frequencyType === rep.key && styles.pickerOptionTextActive,
                          ]}
                        >
                          {withIcons(rep.label)}
                        </Text>
                        {frequencyType === rep.key && (
                          <AppIcon name="check" style={styles.checkmarkIcon} standalone />
                        )}
                      </TouchableOpacity>
                    ))}

                  {/* Start Date Picker (Visual Calendar Matrix) */}
                  {pickerModal === 'startDate' && renderCalendarMatrix('startDate')}

                  {/* End Date Picker (Visual Calendar Matrix) */}
                  {pickerModal === 'endDate' && renderCalendarMatrix('endDate')}

                  {/* Time Picker Wheel (iPhone Alarm Style) */}
                  {pickerModal === 'timePicker' && renderiOSAlarmWheel()}
                </ScrollView>
              </View>
            </TouchableWithoutFeedback>
          </TouchableOpacity>
        </Modal>
      )}
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  modalSheet: {
    backgroundColor: '#F2F2F7',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '94%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    height: 52,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5EA',
  },
  navBarBtn: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xs,
    minWidth: 50,
  },
  navBarTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#000000',
  },
  cancelText: {
    fontSize: 16,
    color: colors.textSecondary,
  },
  saveText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.primary,
    textAlign: 'right',
  },
  disabledText: {
    color: '#C7C7CC',
  },
  scrollBody: {
    flexGrow: 0,
  },
  scrollContent: {
    paddingVertical: spacing.md,
  },
  groupHeaderContainer: {
    paddingHorizontal: 32,
    paddingTop: 16,
    paddingBottom: 6,
  },
  groupHeaderText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6C6C70',
    letterSpacing: -0.2,
  },
  cardGroup: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E5EA',
    overflow: 'hidden',
    marginBottom: 12,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 48,
  },
  rowLabel: {
    fontSize: 16,
    fontWeight: '400',
    color: '#000000',
  },
  asterisk: {
    color: '#FF3B30',
    fontWeight: '600',
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowValue: {
    fontSize: 16,
    color: '#8E8E93',
  },
  rowValueBold: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.primary,
  },
  rowValueHighlight: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.primary,
  },
  chevron: {
    fontSize: 20,
    color: '#C7C7CC',
    marginLeft: 6,
    fontWeight: '300',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E5EA',
    marginLeft: 16,
  },
  customTypeRow: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: 4,
  },
  subLabel: {
    fontSize: 13,
    color: '#8E8E93',
    marginBottom: 4,
  },
  textInputInline: {
    backgroundColor: '#F2F2F7',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
    color: '#000000',
  },
  inputGroupRow: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  textInputFull: {
    fontSize: 16,
    color: '#000000',
    paddingVertical: 6,
    marginTop: 4,
  },
  multilineInput: {
    minHeight: 44,
  },
  timeSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  addTimeChip: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  addTimeChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  timeListContainer: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  timeItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  timePickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  clockIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  timeItemText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  deleteTimeBtn: {
    padding: 4,
  },
  deleteTimeText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FF3B30',
  },
  customDaysContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  daysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  dayPill: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F2F2F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayPillActive: {
    backgroundColor: colors.primary,
  },
  dayPillText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#8E8E93',
  },
  dayPillTextActive: {
    color: '#FFFFFF',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 48,
  },
  switchSubLabel: {
    fontSize: 12,
    color: '#8E8E93',
    marginTop: 2,
  },
  footerBtnContainer: {
    marginTop: 20,
    marginHorizontal: 16,
    marginBottom: 16,
  },
  primarySaveBtn: {
    backgroundColor: colors.primary,
    borderRadius: 16,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  primarySaveBtnText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
  },
  // SUB-MODAL PICKER STYLES
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    maxHeight: '60%',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5EA',
    marginBottom: 8,
  },
  pickerTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000000',
  },
  pickerDoneText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.primary,
  },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F2F2F7',
  },
  pickerOptionActive: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  pickerOptionText: {
    fontSize: 16,
    color: '#000000',
  },
  pickerOptionTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  checkmarkIcon: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.primary,
  },
  dateQuickContainer: {
    paddingVertical: 8,
  },
  pickerSectionHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: '#8E8E93',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  quickDateBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  quickDateBadge: {
    flex: 1,
    backgroundColor: '#F2F2F7',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    marginHorizontal: 3,
  },
  quickDateBadgeText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  customDateCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 6,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  stepperLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: '#0F172A',
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stepperBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.primary,
  },
  stepperValue: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    width: 85,
    textAlign: 'center',
  },
  applyCustomDateBtn: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  applyCustomDateBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  // Visual Calendar Matrix Styles
  calendarContainer: {
    paddingVertical: 8,
  },
  calHeaderNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingBottom: 12,
  },
  calHeaderTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  calNavArrow: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  calNavArrowText: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.primary,
  },
  calWeekDaysRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    marginBottom: 8,
  },
  calWeekDayText: {
    width: 36,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
    color: '#8E8E93',
  },
  calGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
  },
  calCellEmpty: {
    width: `${100 / 7}%`,
    height: 40,
  },
  calCell: {
    width: `${100 / 7}%`,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  calCellSelected: {
    backgroundColor: colors.primary,
  },
  calCellText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#0F172A',
  },
  calCellTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  // iPhone Alarm Wheel Time Picker Styles
  alarmWheelContainer: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  alarmWheelTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000000',
    marginBottom: 12,
  },
  alarmWheelBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 220, // 44 * 5
    width: '100%',
    backgroundColor: '#F2F2F7',
    borderRadius: 16,
    position: 'relative',
    overflow: 'hidden',
  },
  alarmWheelHighlight: {
    position: 'absolute',
    top: 88, // 44 * 2
    left: 16,
    right: 16,
    height: 44,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  alarmWheelColumn: {
    flex: 1,
    height: 220,
    alignItems: 'center',
  },
  alarmWheelSeparator: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.primary,
    marginHorizontal: 8,
    zIndex: 10,
  },
  alarmWheelItem: {
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  alarmWheelItemText: {
    fontSize: 20,
    fontWeight: '400',
    color: '#8E8E93',
  },
  alarmWheelItemTextSelected: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.primary,
  },
  confirmAlarmBtn: {
    backgroundColor: colors.primary,
    borderRadius: 14,
    height: 50,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  confirmAlarmBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  endReminderBtn: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  endReminderBtnText: {
    color: '#DC2626',
    fontSize: 15,
    fontWeight: '700',
  },
  oneTimeNoticeContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.secondaryLight,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#CCFBF1',
  },
  oneTimeNoticeText: {
    fontSize: 13,
    color: colors.secondary,
    fontWeight: '500',
  },
  quickDurationContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: '#FAFAFA',
  },
  quickDurationTitle: {
    fontSize: 12,
    fontWeight: '500',
    color: '#8E8E93',
    marginBottom: 6,
  },
  durationSectionBox: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  durationSectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6B7280',
    marginBottom: 8,
  },
  durationPresetsScroll: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  durationChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  durationChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  durationChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#4B5563',
  },
  durationChipTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  endDatePickRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 4,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  endDatePickLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  continuousNotice: {
    fontSize: 12,
    color: '#059669',
    fontWeight: '500',
    marginTop: 4,
  },
});
