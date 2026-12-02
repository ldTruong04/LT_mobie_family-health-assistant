import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  Modal,
  TouchableWithoutFeedback,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { Header } from '../../components/common/Header';
import { MemberSelectorBar } from '../../components/common/MemberSelectorBar';
import { LoadingState, EmptyState } from '../../components/common/LoadingState';
import { Button } from '../../components/common/Button';
import { AddReminderModal } from './AddReminderModal';
import { ReminderCard } from '../../components/reminders/ReminderCard';
import { FamilyModal } from '../family/FamilyModal';
import { useFamily } from '../../context/FamilyContext';
import { useSeniorMode } from '../../context/SeniorModeContext';
import { useNotifications } from '../../context/NotificationContext';
import { remindersService } from '../../api/reminders.service';
import { treatmentService } from '../../api/treatment.service';
import { Reminder, MainTabParamList } from '../../types';
import { colors, typography, spacing, borderRadius } from '../../theme';
import { DrugInteractionBanner } from '../../components/common/DrugInteractionBanner';
import { getReminderDateRange, isReminderActiveOnDate } from '../../utils/datetime';
import { TreatmentRoadmapView } from '../treatment/TreatmentRoadmapView';
import { vaccineService } from '../../api/vaccine.service';
import { CalendarPicker } from '../../components/common/CalendarPicker';
import { confirmDialog } from '../../utils/confirmDialog';
import { MonthCalendarView } from './MonthCalendarView';
import { AdherenceReportCard } from '../../components/insights/AdherenceReportCard';
import { REMINDER_COLORS, getReminderColorCategory } from '../../utils/reminderColors';
import {
  ReminderPeriodControl,
  ReminderPeriodMode,
} from '../../components/reminders/ReminderPeriodControl';

import { AppIcon, withIcons } from '../../components/common/AppIcon';
export type ReminderCardStatus = 'completed' | 'cancelled' | 'upcoming' | 'late';
export type StreamModule = 'daily' | 'treatment';

type Props = BottomTabScreenProps<MainTabParamList, 'RemindersTab'>;

const DAY_NAMES = ['CHỦ NHẬT', 'THỨ HAI', 'THỨ BA', 'THỨ TƯ', 'THỨ NĂM', 'THỨ SÁU', 'THỨ BẢY'];
const DAY_SHORT_NAMES = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

// Helper format time to HH:mm
const formatTimeHHMM = (timeStr?: string): string => {
  if (!timeStr) return '08:00';
  const match = timeStr.match(/\d{2}:\d{2}/);
  return match ? match[0] : timeStr.substring(0, 5);
};

const getReminderTimes = (reminder: Reminder): string[] =>
  reminder.reminder_times?.length ? reminder.reminder_times : ['08:00:00'];

const getClockTime = (date: Date): string =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

// Helper format date to DD/MM/YYYY
const formatDateVN = (dateInput?: string | Date): string => {
  if (!dateInput) return '';
  let d: Date;
  if (dateInput instanceof Date) {
    d = dateInput;
  } else {
    const clean = dateInput.split('T')[0];
    const parts = clean.split('-').map(Number);
    if (parts.length === 3) {
      d = new Date(parts[0], parts[1] - 1, parts[2]);
    } else {
      d = new Date(dateInput);
    }
  }
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

// Extract target date from reminder notes or created_at
const getReminderTargetDate = (item: Reminder): Date => {
  const { startDate } = getReminderDateRange(item);
  if (startDate) return startDate;
  return new Date(item.created_at || Date.now());
};


// Helper format date to YYYY-MM-DD
const getDateKey = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// Check if a date is strictly in the future compared to today
const isFutureDate = (targetDate: Date): boolean => {
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const startOfTarget = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate()).getTime();
  return startOfTarget > startOfToday;
};

// Check if reminder is due on baseDate or requires 1-day advance notice (Nhắc trước 1 ngày)
const isDueOrOneDayAdvance = (itemDate: Date, baseDate: Date): boolean => {
  const startOfDayBase = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate()).getTime();
  const startOfDayItem = new Date(itemDate.getFullYear(), itemDate.getMonth(), itemDate.getDate()).getTime();
  const diffDays = Math.round((startOfDayItem - startOfDayBase) / (1000 * 60 * 60 * 24));
  // Hiển thị nếu đúng ngày khám (0) hoặc trước ngày khám 1 ngày (1 - Nhắc trước 1 ngày)
  return diffDays === 0 || diffDays === 1;
};

// Helper tính toán các chấm màu sự kiện theo 4 loại: Uống thuốc, Khám bệnh, Đo chỉ số, Khác
const getEventDotsForDate = (date: Date, allReminders: Reminder[]): string[] => {
  const dots: string[] = [];
  const hasMed = allReminders.some(
    (r) => r.reminder_type === 'medication' && isReminderActiveOnDate(r, date)
  );
  if (hasMed) dots.push(REMINDER_COLORS.medication);

  const hasAppt = allReminders.some(
    (r) => (r.reminder_type === 'appointment' || r.reminder_type === 'checkup') && isReminderActiveOnDate(r, date)
  );
  if (hasAppt) dots.push(REMINDER_COLORS.appointment);

  const hasVital = allReminders.some(
    (r) => (r.reminder_type === 'vital_check' || (r.title && r.title.toLowerCase().includes('xét nghiệm'))) && isReminderActiveOnDate(r, date)
  );
  if (hasVital) dots.push(REMINDER_COLORS.vital);

  const hasOther = allReminders.some(
    (r) => (r.reminder_type === 'other' || r.reminder_type === 'buy_medicine') && isReminderActiveOnDate(r, date)
  );
  if (hasOther) dots.push(REMINDER_COLORS.other);

  const hasVaccine = allReminders.some(
    (r) => r.reminder_type === 'vaccination' && isReminderActiveOnDate(r, date)
  );
  if (hasVaccine) dots.push(REMINDER_COLORS.vaccine);

  return dots;
};

export const RemindersScreen: React.FC<Props> = ({ route }) => {
  const { activeMember, canOperateActiveMember } = useFamily();
  const { scaleFont } = useSeniorMode();
  const { refreshNotifications } = useNotifications();
  const [activeStream, setActiveStream] = useState<StreamModule>(route.params?.stream || 'daily');
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showFamilyModal, setShowFamilyModal] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    if (route.params?.selectedDate) {
      const parsed = new Date(route.params.selectedDate);
      if (!isNaN(parsed.getTime())) return parsed;
    }
    return new Date();
  });
  const [showDatePickerModal, setShowDatePickerModal] = useState(false);
  // Chế độ xem: theo ngày đang chọn hoặc toàn bộ lịch nhắc
  const [dailyViewMode, setDailyViewMode] = useState<ReminderPeriodMode>('by_date');
  const [localStatuses, setLocalStatuses] = useState<Record<string, 'completed' | 'skipped'>>({});
  const [editingReminder, setEditingReminder] = useState<Reminder | null>(null);
  const [menuReminderData, setMenuReminderData] = useState<{
    reminder: Reminder;
    targetDate: Date;
    scheduledTime: string;
    status: ReminderCardStatus;
  } | null>(null);
  // Badge số lượng chưa xác nhận hoàn thành trên 3 phân hệ
  const [uncompletedTreatmentCount, setUncompletedTreatmentCount] = useState(0);
  const [uncompletedVaccineCount, setUncompletedVaccineCount] = useState(0);
  const selectedDateRef = useRef(selectedDate);

  const routeStream = route.params?.stream;
  const routeSelectedDate = route.params?.selectedDate;

  useEffect(() => {
    selectedDateRef.current = selectedDate;
  }, [selectedDate]);

  // Lắng nghe và đồng bộ ngay khi route params thay đổi từ ngoài chuyển vào
  useEffect(() => {
    if (routeStream) {
      setActiveStream(routeStream === 'treatment' ? 'treatment' : 'daily');
    }
  }, [routeStream]);

  useEffect(() => {
    if (routeSelectedDate) {
      const parsed = new Date(routeSelectedDate);
      if (!isNaN(parsed.getTime())) {
        setSelectedDate(parsed);
      }
    }
  }, [routeSelectedDate]);

  const fetchReminders = useCallback(async () => {
    if (!activeMember?.memberId) return;
    setLoading(true);
    try {
      const data = await remindersService.getMemberReminders(activeMember.memberId);
      setReminders(data);
    } catch (e) {
      console.warn('Lỗi lấy danh sách nhắc nhở:', e);
    } finally {
      setLoading(false);
    }
  }, [activeMember]);

  // Đếm số liều thuốc trong ngày chưa xác nhận hoàn thành của Lộ trình
  const fetchTreatmentCount = useCallback(async () => {
    if (!activeMember?.memberId) {
      setUncompletedTreatmentCount(0);
      return;
    }
    try {
      const roadmaps = await treatmentService.getMemberRoadmaps(activeMember.memberId);
      const dateKey = getDateKey(selectedDateRef.current);
      let count = 0;

      (roadmaps || []).forEach((rm: any) => {
        const start = rm.start_date || rm.startDate;
        const end = rm.end_date || rm.endDate;
        if (start && dateKey < getDateKey(new Date(start))) return;
        if (end && dateKey > getDateKey(new Date(end))) return;
        if (rm.status === 'completed' || rm.status === 'cancelled') return;

        const meds = rm.medications || [];
        const logs = rm.todayLogs || rm.doseLogs || [];

        meds.forEach((m: any) => {
          const timing = m.timing || {};
          const slots = Object.keys(timing).filter((k) => Boolean(timing[k]));
          slots.forEach((slotKey) => {
            const isTaken = Array.isArray(logs) && logs.some((l: any) => {
              const logDate = l.log_date || l.logDate;
              const isMatchDate = !logDate || getDateKey(new Date(logDate)) === dateKey;
              return isMatchDate && l.time_slot === slotKey && l.status === 'taken' && (!l.medication_id || l.medication_id === m.id);
            });
            if (!isTaken) {
              count += 1;
            }
          });
        });
      });

      setUncompletedTreatmentCount(count);
    } catch {
      setUncompletedTreatmentCount(0);
    }
  }, [activeMember?.memberId]);

  // Đếm số mũi tiêm chưa xác nhận hoàn thành của Tiêm chủng (quá hạn hoặc đến hạn vào ngày này)
  const fetchVaccineCount = useCallback(async () => {
    if (!activeMember?.memberId) {
      setUncompletedVaccineCount(0);
      return;
    }
    try {
      const response = await vaccineService.getMemberSchedule(activeMember.memberId);
      const dateKey = getDateKey(selectedDateRef.current);
      const vaccines = response.vaccines || [];
      const count = vaccines.filter((v: any) => {
        if (v.status === 'completed') return false;
        if (v.status === 'overdue') return true;
        const dueStr = v.dueDate || v.due_date;
        if (dueStr && getDateKey(new Date(dueStr)) === dateKey) return true;
        return false;
      }).length;
      setUncompletedVaccineCount(count);
    } catch {
      setUncompletedVaccineCount(0);
    }
  }, [activeMember?.memberId]);

  useFocusEffect(
    useCallback(() => {
      if (route.params?.stream) {
        setActiveStream(route.params.stream === 'treatment' ? 'treatment' : 'daily');
      }
      if (route.params?.selectedDate) {
        const parsed = new Date(route.params.selectedDate);
        if (!isNaN(parsed.getTime())) {
          setSelectedDate(parsed);
        }
      }
      fetchReminders();
      fetchTreatmentCount();
      fetchVaccineCount();
    }, [route.params?.stream, route.params?.selectedDate, fetchReminders, fetchTreatmentCount, fetchVaccineCount])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      fetchReminders(),
      fetchTreatmentCount(),
      fetchVaccineCount(),
      refreshNotifications(),
    ]);
    setRefreshing(false);
  };

  const handleEditReminder = (reminder: Reminder) => {
    setEditingReminder(reminder);
    setShowAddModal(true);
  };

  const handleViewReminderDetails = (reminder: Reminder) => {
    const dateLabel = reminder.start_date || (reminder as any).startDate || 'Không có';
    const times = (reminder.reminder_times || []).map((t) => formatTimeHHMM(t)).join(', ') || 'Không có';
    const noteText = reminder.notes?.trim() || 'Không có ghi chú';

    Alert.alert(
      'Chi tiết lịch nhắc',
      `Tiêu đề: ${reminder.title}\nLoại: ${reminder.reminder_type}\nNgày bắt đầu: ${dateLabel}\nGiờ nhắc: ${times}\nGhi chú: ${noteText}`
    );
  };

  const handleDeleteReminder = (reminder: Reminder) => {
    confirmDialog(
      'Xác nhận xóa',
      `Bạn có chắc muốn xóa lịch nhắc "${reminder.title}"?`,
      async () => {
        setReminders((prev) => prev.filter((r) => r.id !== reminder.id));
        try {
          await remindersService.deleteReminder(reminder.id);
          refreshNotifications();
        } catch (e: any) {
          console.error('Lỗi khi xóa lịch nhắc:', e);
          Alert.alert('Lỗi', 'Không thể xóa lịch nhắc.');
          fetchReminders();
        }
      },
      'Xóa'
    );
  };

  const handleEndReminderFromMenu = (reminder: Reminder) => {
    const todayKey = getDateKey(new Date());
    confirmDialog(
      'Xác nhận kết thúc lịch nhắc',
      `Bạn có muốn kết thúc lịch nhắc "${reminder.title}" từ hôm nay?\n\nLịch nhắc sẽ dừng ở ngày hiện tại và không xuất hiện ở các ngày trong tương lai. Lịch sử nhắc trong quá khứ vẫn được lưu giữ đầy đủ.`,
      async () => {
        // Cập nhật endDate thành ngày hiện tại trong state cục bộ (giữ nguyên hôm nay và quá khứ, ẩn tương lai)
        setReminders((prev) =>
          prev.map((r) => {
            if (r.id !== reminder.id) return r;
            return {
              ...r,
              end_date: todayKey,
              endDate: todayKey,
            };
          })
        );
        try {
          await remindersService.updateReminder(reminder.id, {
            endDate: todayKey,
          });
          refreshNotifications();
        } catch (e: any) {
          console.error('Lỗi khi kết thúc lịch nhắc:', e);
          Alert.alert('Lỗi', 'Không thể kết thúc lịch nhắc.');
          fetchReminders();
        }
      },
      '🛑 Kết thúc lịch nhắc',
      'Hủy'
    );
  };

  const executeCheckIn = async (
    reminderId: string,
    scheduledTime: string,
    status: 'completed' | 'skipped',
    dateToUse: Date
  ) => {
    const dateKey = getDateKey(dateToUse);
    const timeClean = scheduledTime.length === 5 ? `${scheduledTime}:00` : scheduledTime;
    const fullScheduledTime = `${dateKey}T${timeClean}`;

    const timeKey = formatTimeHHMM(scheduledTime);
    const localKey = `${reminderId}_${dateKey}_${timeKey}`;
    // 1. Cập nhật ngay localStatuses để realtime thay đổi màu thẻ và số badge mà không refresh trang
    setLocalStatuses((prev) => ({ ...prev, [localKey]: status }));

    // 2. Cập nhật ngầm danh sách reminders để lưu log vào recent_logs
    setReminders((prev) =>
      prev.map((r) => {
        if (r.id !== reminderId) return r;
        const newLog = {
          id: `local_${Date.now()}`,
          reminder_id: reminderId,
          scheduled_time: fullScheduledTime,
          action_time: new Date().toISOString(),
          status,
        };
        const oldLogs = r.recent_logs || [];
        const filteredLogs = oldLogs.filter((log) => {
          const d = log.scheduled_time || log.action_time;
          if (!d) return true;
          const logDate = new Date(d);
          if (isNaN(logDate.getTime())) return true;
          return getDateKey(logDate) !== dateKey || getClockTime(logDate) !== timeKey;
        });
        return {
          ...r,
          recent_logs: [newLog, ...filteredLogs],
        };
      })
    );

    // 3. Gọi API ngầm mà KHÔNG gọi fetchReminders() (tránh hiện màn hình loading/refresh trang)
    try {
      await remindersService.logReminderAction(reminderId, fullScheduledTime, status);
      refreshNotifications();
    } catch (e: any) {
      console.warn('Lỗi ghi nhận trạng thái nhắc nhở:', e);
      Alert.alert('Lỗi', 'Không thể ghi nhận trạng thái nhắc nhở.');
      setLocalStatuses((prev) => {
        const next = { ...prev };
        delete next[localKey];
        return next;
      });
    }
  };

  const handleCheckIn = async (
    reminderId: string,
    scheduledTime: string,
    status: 'completed' | 'skipped',
    targetDate?: Date
  ) => {
    const dateToUse = targetDate || selectedDate;
    if (isFutureDate(dateToUse)) {
      Alert.alert('Thông báo', 'Chỉ có thể hoàn thành hoặc bỏ qua lịch nhắc của ngày hôm nay (hoặc ngày trong quá khứ).');
      return;
    }

    // Kiểm tra cảnh báo nếu uống thuốc sớm quá 2 tiếng so với lịch hẹn
    if (status === 'completed') {
      const reminderItem = reminders.find((r) => r.id === reminderId);
      const isMedication = reminderItem ? (reminderItem.reminder_type === 'medication' || !reminderItem.reminder_type) : true;
      const isToday = getDateKey(dateToUse) === getDateKey(new Date());

      if (isMedication && isToday) {
        const timeToParse = scheduledTime || reminderItem?.reminder_times?.[0] || '08:00';
        const parts = timeToParse.split(':');
        const schedH = parseInt(parts[0], 10);
        const schedM = parseInt(parts[1] || '0', 10);

        if (!isNaN(schedH)) {
          const now = new Date();
          const targetDateTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), schedH, schedM, 0);
          const diffMinutes = Math.round((targetDateTime.getTime() - now.getTime()) / (1000 * 60));

          // Nếu sớm hơn 2 tiếng (120 phút)
          if (diffMinutes > 120) {
            const hoursEarly = Math.floor(diffMinutes / 60);
            const minsEarly = diffMinutes % 60;
            const earlyString = minsEarly > 0 ? `${hoursEarly} tiếng ${minsEarly} phút` : `${hoursEarly} tiếng`;
            const formattedSchedTime = `${String(schedH).padStart(2, '0')}:${String(schedM).padStart(2, '0')}`;

            confirmDialog(
              '⚠️ Cảnh báo uống thuốc sớm',
              `Thời gian hiện tại đang sớm hơn ${earlyString} so với lịch nhắc uống thuốc (${formattedSchedTime}).\n\nBạn có chắc chắn muốn xác nhận hoàn thành uống thuốc lúc này không?`,
              () => {
                executeCheckIn(reminderId, scheduledTime, status, dateToUse);
              },
              'Xác nhận hoàn thành',
              'Hủy'
            );
            return;
          }
        }
      }
    }

    executeCheckIn(reminderId, scheduledTime, status, dateToUse);
  };

  const handleCardMenu = (reminder: Reminder, targetDate?: Date, scheduledTime?: string) => {
    const dateToUse = targetDate || selectedDate;
    const timeToUse = scheduledTime || getReminderTimes(reminder)[0];
    const statusToUse = getReminderCardStatus(reminder, dateToUse, timeToUse);
    setMenuReminderData({
      reminder,
      targetDate: dateToUse,
      scheduledTime: timeToUse,
      status: statusToUse,
    });
  };

  const handleToggleNotification = async (reminder: Reminder) => {
    const currentActive = reminder.is_active !== false;
    const newActive = !currentActive;
    try {
      await remindersService.updateReminder(reminder.id, { isActive: newActive });
      Alert.alert(
        'Thành công',
        newActive ? 'Đã bật thông báo cho lịch nhắc này.' : 'Đã tắt thông báo cho lịch nhắc này.'
      );
      fetchReminders();
      refreshNotifications();
    } catch (err: any) {
      Alert.alert('Lỗi', 'Không thể thay đổi cài đặt thông báo.');
    }
  };

  const getReminderCardStatus = (
    item: Reminder,
    cardTargetDate?: Date,
    scheduledTime?: string
  ): ReminderCardStatus => {
    const targetDate = cardTargetDate || selectedDate;
    const dateKey = getDateKey(targetDate);
    const timeKey = formatTimeHHMM(scheduledTime || getReminderTimes(item)[0]);
    const localKey = `${item.id}_${dateKey}_${timeKey}`;
    const localStatus = localStatuses[localKey];
    if (localStatus === 'completed') return 'completed';
    if (localStatus === 'skipped') return 'cancelled';

    const recentLogs = item.recent_logs || [];
    const logForDate = recentLogs.find((log) => {
      const dateStr = log.scheduled_time || log.action_time;
      if (!dateStr) return false;
      const logDate = new Date(dateStr);
      if (isNaN(logDate.getTime())) return false;
      return getDateKey(logDate) === dateKey && getClockTime(logDate) === timeKey;
    });

    if (logForDate?.status === 'completed') {
      return 'completed';
    }
    if (logForDate?.status === 'skipped') {
      return 'cancelled';
    }

    const now = new Date();
    const parts = timeKey.split(':');
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);

    const scheduledToday = new Date(targetDate);
    scheduledToday.setHours(isNaN(h) ? 0 : h, isNaN(m) ? 0 : m, 0, 0);

    if (now.getTime() > scheduledToday.getTime()) {
      return 'late';
    }

    return 'upcoming';
  };

  // Navigating dates
  const changeDateByDays = (days: number) => {
    const next = new Date(selectedDate);
    next.setDate(next.getDate() + days);
    setSelectedDate(next);
  };

  const openDatePicker = () => {
    setShowDatePickerModal(true);
  };

  // Chỉ kiểm tra tương tác giữa các thuốc ĐANG dùng (bỏ lịch đã tạm dừng / đã kết thúc)
  const activeMedicationNames = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const names = reminders
      .filter((r) => r.reminder_type === 'medication' && r.is_active !== false)
      .filter((r) => {
        const { endDate } = getReminderDateRange(r);
        return !endDate || endDate.getTime() >= todayStart.getTime();
      })
      .map((r) => (r.title || '').replace(/^(nhắc\s*)?(uống|dùng)\s*(thuốc)?\s*:?\s*/i, '').trim())
      .flatMap((t) => t.split(/\s*[&+,;]\s*|\s+và\s+/i))
      .map((t) => t.replace(/\(.*?\)/g, '').trim())
      .filter((t) => t.length >= 3)
      .filter(Boolean);
    return Array.from(new Set(names));
  }, [reminders]);

  // Lọc 1: Lịch dùng thuốc & đo sinh hiệu trong ngày hôm đó (theo điều kiện lặp lại frequency_type)
  const dailyReminders = reminders.filter((r) => {
    if (r.reminder_type === 'vaccination' || r.reminder_type === 'appointment' || r.reminder_type === 'checkup') return false;
    return isReminderActiveOnDate(r, selectedDate);
  });

  // Lọc 2: Lịch khám bệnh (chỉ hiển thị vào đúng ngày đặt lịch)
  const appointmentReminders = reminders.filter((r) => {
    if (r.reminder_type !== 'vaccination' && r.reminder_type !== 'appointment' && r.reminder_type !== 'checkup') return false;
    return isReminderActiveOnDate(r, selectedDate);
  });

  // Đếm số lượng lịch trong ngày hôm đó chưa xác nhận hoàn thành (Lịch ngày)
  const uncompletedDailyCount = useMemo(() => {
    const uncompletedDaily = dailyReminders.reduce(
      (count, reminder) =>
        count +
        getReminderTimes(reminder).filter(
          (time) => getReminderCardStatus(reminder, selectedDate, time) !== 'completed'
        ).length,
      0
    );

    const uncompletedAppointment = appointmentReminders.reduce((count, reminder) => {
      const targetDate = getReminderTargetDate(reminder);
      return count + getReminderTimes(reminder).filter(
        (time) => getReminderCardStatus(reminder, targetDate, time) !== 'completed'
      ).length;
    }, 0);

    return uncompletedDaily + uncompletedAppointment;
  }, [dailyReminders, appointmentReminders, localStatuses, selectedDate]);

  const formattedTodayDate = `${selectedDate.getDate()} Tháng ${selectedDate.getMonth() + 1}, ${selectedDate.getFullYear()}`;
  const dayOfWeekName = DAY_NAMES[selectedDate.getDay()];
  const formattedDayMonth = `${String(selectedDate.getDate()).padStart(2, '0')}/${String(selectedDate.getMonth() + 1).padStart(2, '0')}`;
  const getWeekStart = (date: Date) => {
    const start = new Date(date);
    const mondayOffset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - mondayOffset);
    start.setHours(12, 0, 0, 0);
    return start;
  };
  const weekStart = getWeekStart(selectedDate);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  const formattedWeekLabel = `${weekStart.getDate()}–${weekEnd.getDate()} Tháng ${weekEnd.getMonth() + 1}, ${weekEnd.getFullYear()}`;
  const formattedMonthLabel = `Tháng ${selectedDate.getMonth() + 1}/${selectedDate.getFullYear()}`;

  // Render Timeline Card cho lịch dùng thuốc & sinh hiệu hàng ngày
  const renderTimelineCards = (item: Reminder) =>
    getReminderTimes(item).map((time) => {
      const cardStatus = getReminderCardStatus(item, selectedDate, time);
      return (
        <ReminderCard
          key={`${item.id}_${formatTimeHHMM(time)}`}
          item={item}
          reminderTime={time}
          status={cardStatus}
          selectedDate={selectedDate}
          onCheckIn={canOperateActiveMember ? (st, date) => handleCheckIn(item.id, time, st, date) : undefined}
          onOpenMenu={(r, date, cardTime) => handleCardMenu(r, date || selectedDate, cardTime || time)}
          onViewDetails={handleViewReminderDetails}
          onEdit={canOperateActiveMember ? (r) => handleEditReminder(r) : undefined}
          onDelete={canOperateActiveMember ? handleDeleteReminder : undefined}
        />
      );
    });

  // Render Card cho Lịch Tiêm Chủng & Tái Khám
  const renderVaccinationCards = (item: Reminder) => {
    const targetDate = getReminderTargetDate(item);
    return getReminderTimes(item).map((time) => {
      const cardStatus = getReminderCardStatus(item, targetDate, time);
      return (
        <ReminderCard
          key={`${item.id}_${formatTimeHHMM(time)}`}
          item={item}
          reminderTime={time}
          status={cardStatus}
          targetDate={targetDate}
          selectedDate={selectedDate}
          onCheckIn={canOperateActiveMember ? (st, date) => handleCheckIn(item.id, time, st, date) : undefined}
          onOpenMenu={(r, date, cardTime) => handleCardMenu(r, date || targetDate, cardTime || time)}
          onViewDetails={handleViewReminderDetails}
          onEdit={canOperateActiveMember ? (r) => handleEditReminder(r) : undefined}
          onDelete={canOperateActiveMember ? handleDeleteReminder : undefined}
        />
      );
    });
  };

  return (
    <View style={styles.container}>
      <Header
        title="Lịch nhắc"
        showMemberSelector
        onMemberSelectorPress={() => setShowFamilyModal(true)}
        rightAction={
          activeStream === 'daily' && canOperateActiveMember ? (
            <TouchableOpacity
              style={styles.addIconBtn}
              onPress={() => {
                setEditingReminder(null);
                setShowAddModal(true);
              }}
              activeOpacity={0.8}
            >
              <Text style={styles.addIconText}>+</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      {/* Member selector bar giống các trang khác */}
      <MemberSelectorBar style={{ marginHorizontal: 0, marginBottom: spacing.xs }} />

      {/* Thông báo chế độ chỉ xem khi không có quyền thao tác */}
      {!canOperateActiveMember && (
        <View style={styles.readOnlyBanner}>
          <Text style={styles.readOnlyBannerText}>
            <AppIcon name="eye-outline" /> Chế độ chỉ xem: Bạn chỉ có quyền xem dữ liệu của thành viên này.
          </Text>
        </View>
      )}

      {/* Chuyển giữa lịch nhắc hằng ngày và lộ trình điều trị theo đợt */}
      <View style={styles.streamTabBar}>
        {([
          { key: 'daily', label: 'Lịch nhắc', count: 0 },
          { key: 'treatment', label: 'Lộ trình điều trị', count: uncompletedTreatmentCount },
        ] as const).map((tab) => (
          <TouchableOpacity
            key={tab.key}
            style={[styles.streamTabBtn, activeStream === tab.key && styles.streamTabBtnActive]}
            onPress={() => setActiveStream(tab.key)}
            activeOpacity={0.8}
          >
            <View style={styles.streamTabContent}>
              <Text style={[styles.streamTabText, activeStream === tab.key && styles.streamTabTextActive]}>
                {tab.label}
              </Text>
              {tab.count > 0 && (
                <View style={styles.streamBadge}>
                  <Text style={styles.streamBadgeText}>{tab.count > 99 ? '99+' : tab.count}</Text>
                </View>
              )}
            </View>
          </TouchableOpacity>
        ))}
      </View>

      {/* STREAM 1: LỘ TRÌNH ĐƠN THUỐC THEO ĐỢT (PRESCRIPTION ROADMAP) */}
      {activeStream === 'treatment' && (
        <View style={styles.streamContentWrapper}>
          <TreatmentRoadmapView
            memberId={activeMember?.memberId || ''}
            memberName={activeMember?.displayName || 'Thành viên'}
            canEdit={canOperateActiveMember}
          />
        </View>
      )}

      {activeStream === 'daily' && (
        <ScrollView
          style={styles.scrollBody}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#129477']} />
          }
        >
          <ReminderPeriodControl
            selectedDate={selectedDate}
            mode={dailyViewMode}
            onOpenDatePicker={openDatePicker}
            onModeChange={setDailyViewMode}
          />

          {loading && !refreshing ? (
            <LoadingState message="Đang tải lịch y tế..." />
          ) : dailyViewMode === 'month' ? (
            <>
              <View style={styles.sectionContainer}>
              <MonthCalendarView
                memberId={activeMember?.memberId}
                reminders={reminders}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                hideHeader
                onOpenDay={(d) => setSelectedDate(d)}
              />
              </View>
              <View style={styles.sectionContainer}>
                {dailyReminders.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <Text style={styles.emptyCardText}>Không có lịch dùng thuốc & đo chỉ số trong ngày {formattedDayMonth}.</Text>
                  </View>
                ) : (
                  dailyReminders.flatMap(renderTimelineCards)
                )}
              </View>
              <View style={styles.sectionContainer}>
                <View style={styles.sectionTitleRow}>
                  <Text style={styles.sectionTitle}>Lịch khám bệnh</Text>
                  <Text style={styles.sectionSubBadge}>Nhắc trước 1 ngày</Text>
                </View>
                {appointmentReminders.length > 0 ? (
                  appointmentReminders.flatMap(renderVaccinationCards)
                ) : (
                  <View style={styles.emptyCard}>
                    <Text style={styles.emptyCardText}>Không có lịch khám bệnh nào sắp tới.</Text>
                  </View>
                )}
              </View>
            </>
          ) : (
            <>
              {/* Lịch dùng thuốc hàng ngày (Daily Schedule) */}
              <View style={styles.sectionContainer}>
                <View style={styles.schedulePanel}>
                {dailyViewMode === 'week' && (
                <View style={styles.weekStripRow}>
                  <TouchableOpacity
                    style={styles.weekArrowBtn}
                    onPress={() => changeDateByDays(-7)}
                    activeOpacity={0.7}
                    accessibilityLabel="Tuần trước"
                  >
                    <Text style={styles.weekArrowText}>‹</Text>
                  </TouchableOpacity>
                  {[0, 1, 2, 3, 4, 5, 6].map((offset) => {
                    const d = new Date(weekStart);
                    d.setDate(d.getDate() + offset);
                    const isSelected = getDateKey(d) === getDateKey(selectedDate);
                    const isToday = getDateKey(d) === getDateKey(new Date());
                    const dayLabel = DAY_SHORT_NAMES[d.getDay()];
                    const dayDots = getEventDotsForDate(d, reminders);
                    return (
                      <TouchableOpacity
                        key={offset}
                        style={[
                          styles.weekStripDay,
                          isSelected && styles.weekStripDayActive,
                          isToday && !isSelected && styles.weekStripDayToday,
                        ]}
                        onPress={() => setSelectedDate(d)}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.weekStripDayName, isSelected && styles.weekStripDayNameActive]}>
                          {dayLabel}
                        </Text>
                        <Text style={[styles.weekStripDayNum, isSelected && styles.weekStripDayNumActive]}>
                          {d.getDate()}
                        </Text>
                        <View style={styles.eventDotsContainer}>
                          {dayDots.map((dotColor, dotIdx) => (
                            <View
                              key={dotIdx}
                              style={[
                                styles.eventDot,
                                { backgroundColor: isSelected ? '#FFFFFF' : dotColor }
                              ]}
                            />
                          ))}
                          {dayDots.length === 0 && isToday && (
                            <View style={[styles.weekStripDot, isSelected && styles.weekStripDotActive]} />
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    style={styles.weekArrowBtn}
                    onPress={() => changeDateByDays(7)}
                    activeOpacity={0.7}
                    accessibilityLabel="Tuần sau"
                  >
                    <Text style={styles.weekArrowText}>›</Text>
                  </TouchableOpacity>
                </View>
                )}

                {(dailyViewMode === 'week' || dailyViewMode === 'by_date') && (
                  <View style={styles.legendContainer}>
                    <View style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: REMINDER_COLORS.medication }]} />
                      <Text style={styles.legendText}>Thuốc</Text>
                    </View>
                    <View style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: REMINDER_COLORS.appointment }]} />
                      <Text style={styles.legendText}>Khám bệnh</Text>
                    </View>
                    <View style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: REMINDER_COLORS.vital }]} />
                      <Text style={styles.legendText}>Đo chỉ số</Text>
                    </View>
                    <View style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: REMINDER_COLORS.vaccine }]} />
                      <Text style={styles.legendText}>Tiêm chủng</Text>
                    </View>
                    <View style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: REMINDER_COLORS.other }]} />
                      <Text style={styles.legendText}>Khác</Text>
                    </View>
                  </View>
                )}

                </View>

                {/* BIG UPDATE: Cảnh báo Tương tác Thuốc Tự động (Medisafe Engine) */}
                <DrugInteractionBanner medicationNames={activeMedicationNames} />

                {dailyReminders.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <Text style={styles.emptyCardText}>Không có lịch dùng thuốc & đo chỉ số trong ngày {formattedDayMonth}.</Text>
                  </View>
                ) : (
                  dailyReminders.flatMap(renderTimelineCards)
                )}

              </View>

              {/* Mục Lịch khám bệnh (Nhắc trước 1 ngày) */}
              <View style={styles.sectionContainer}>
                <View style={styles.sectionTitleRow}>
                  <Text style={styles.sectionTitle}>Lịch khám bệnh</Text>
                  <Text style={styles.sectionSubBadge}>Nhắc trước 1 ngày</Text>
                </View>

                {appointmentReminders.length > 0 ? (
                  appointmentReminders.flatMap(renderVaccinationCards)
                ) : (
                  <View style={styles.emptyCard}>
                    <Text style={styles.emptyCardText}>Không có lịch khám bệnh nào sắp tới.</Text>
                  </View>
                )}
              </View>

              {/* Chân trang (Footer) */}
            </>
          )}

          {activeMember?.memberId && (
            <View style={styles.adherenceFooter}>
              <AdherenceReportCard
                memberId={activeMember.memberId}
                refreshKey={Object.keys(localStatuses).length + reminders.length + selectedDate.getTime()}
              />
            </View>
          )}
        </ScrollView>
      )}

      {/* Modal chọn lịch ma trận chuẩn y tế (Visual Calendar Matrix) */}
      <Modal visible={showDatePickerModal} transparent animationType="slide" onRequestClose={() => setShowDatePickerModal(false)}>
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowDatePickerModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.modalContentCard}>
              <View style={styles.modalCalendarHeader}>
                <View>
                  <Text style={styles.modalHeaderTitle}><AppIcon name="calendar-month-outline" /> Ma Trận Lịch Y Tế</Text>
                  <Text style={styles.modalHeaderSub}>Chọn ngày xem chi tiết lịch thuốc & khám bệnh</Text>
                </View>
                <TouchableOpacity onPress={() => setShowDatePickerModal(false)} style={styles.modalCloseBtn}>
                  <AppIcon name="close" style={styles.modalCloseBtnText} standalone />
                </TouchableOpacity>
              </View>

              <CalendarPicker
                value={getDateKey(selectedDate)}
                onDateChange={(dateStr) => {
                  const parts = dateStr.split('-');
                  if (parts.length === 3) {
                    setSelectedDate(new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10)));
                  }
                  setShowDatePickerModal(false);
                }}
              />

              <View style={styles.quickDateRow}>
                <TouchableOpacity
                  style={styles.quickDateChip}
                  onPress={() => {
                    setSelectedDate(new Date());
                    setShowDatePickerModal(false);
                  }}
                >
                  <Text style={styles.quickDateChipText}>Hôm nay</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickDateChip}
                  onPress={() => {
                    const tom = new Date();
                    tom.setDate(tom.getDate() + 1);
                    setSelectedDate(tom);
                    setShowDatePickerModal(false);
                  }}
                >
                  <Text style={styles.quickDateChipText}>Ngày mai</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickDateChip}
                  onPress={() => {
                    const yes = new Date();
                    yes.setDate(yes.getDate() - 1);
                    setSelectedDate(yes);
                    setShowDatePickerModal(false);
                  }}
                >
                  <Text style={styles.quickDateChipText}>Hôm qua</Text>
                </TouchableOpacity>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      <AddReminderModal
        visible={showAddModal}
        initialData={editingReminder}
        onClose={() => {
          setShowAddModal(false);
          setEditingReminder(null);
        }}
        onSuccess={() => {
          fetchReminders();
          refreshNotifications();
        }}
      />
      <FamilyModal visible={showFamilyModal} onClose={() => setShowFamilyModal(false)} />

      {/* MODAL 3 CHẤM: CÁC CHỨC NĂNG CẬP NHẬT TRẠNG THÁI & LỊCH NHẮC */}
      <Modal
        visible={!!menuReminderData}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuReminderData(null)}
      >
        <TouchableOpacity
          style={styles.actionMenuOverlay}
          activeOpacity={1}
          onPress={() => setMenuReminderData(null)}
        >
          <View style={styles.actionMenuCard} onStartShouldSetResponder={() => true}>
            {/* Header thông tin lịch nhắc */}
            <View style={styles.actionMenuHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.actionMenuTitle, { fontSize: scaleFont(16) }]} numberOfLines={2}>
                  {withIcons(menuReminderData?.reminder.title)}
                </Text>
                <Text style={[styles.actionMenuSubtitle, { fontSize: scaleFont(13) }]}>
                  <AppIcon name="alarm" /> {formatTimeHHMM(menuReminderData?.scheduledTime)}
                  {withIcons((menuReminderData?.reminder.reminder_type === 'checkup' || menuReminderData?.reminder.reminder_type === 'appointment')
                    ? ` · 🗓️ ${formatDateVN(menuReminderData.reminder.start_date || getReminderDateRange(menuReminderData.reminder).startDate || menuReminderData.targetDate)}`
                    : '')}
                  {menuReminderData?.reminder.notes
                    ? ` · ${menuReminderData.reminder.notes.replace(/\[Loại:.*?\]/g, '').replace(/\[Hạn:.*?\]/g, '').trim()}`
                    : ''}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setMenuReminderData(null)}
                style={styles.actionMenuCloseBtn}
              >
                <AppIcon name="close" style={styles.actionMenuCloseText} standalone />
              </TouchableOpacity>
            </View>

            {/* Trạng thái hiện tại */}
            <View style={styles.actionMenuStatusRow}>
              <Text style={[styles.actionMenuStatusLabel, { fontSize: scaleFont(13) }]}>Trạng thái hiện tại:</Text>
              {menuReminderData?.status === 'completed' && (
                <View style={styles.badgeCompleted}>
                  <Text style={styles.badgeCompletedText}><AppIcon name="check" /> Đã hoàn thành</Text>
                </View>
              )}
              {menuReminderData?.status === 'cancelled' && (
                <View style={styles.badgeSkipped}>
                  <Text style={styles.badgeSkippedText}><AppIcon name="close" /> Đã bỏ qua</Text>
                </View>
              )}
              {menuReminderData?.status === 'upcoming' && (
                <View style={styles.badgeUpcoming}>
                  <Text style={styles.badgeUpcomingText}><AppIcon name="alarm" /> Sắp tới</Text>
                </View>
              )}
              {menuReminderData?.status === 'late' && (
                <View style={styles.badgeLate}>
                  <Text style={styles.badgeLateText}><AppIcon name="alert-outline" color="#D97706" /> Trễ</Text>
                </View>
              )}
            </View>

            <View style={styles.actionMenuDivider} />

            {/* 4 Nút chức năng theo yêu cầu */}
            {canOperateActiveMember ? (
            <View style={styles.actionMenuButtons}>
              {/* 1. Hoàn thành */}
              <TouchableOpacity
                style={[
                  styles.menuActionItem,
                  styles.menuActionItemComplete,
                  menuReminderData?.status === 'completed' && styles.menuActionItemActive,
                ]}
                activeOpacity={0.7}
                onPress={() => {
                  if (!menuReminderData) return;
                  const item = menuReminderData.reminder;
                  const tDate = menuReminderData.targetDate;
                  const time = menuReminderData.scheduledTime;
                  setMenuReminderData(null);
                  handleCheckIn(item.id, time, 'completed', tDate);
                }}
              >
                <View style={[styles.menuActionIconCircle, { backgroundColor: '#DCFCE7' }]}>
                  <AppIcon name="check" style={[styles.menuActionIcon, { color: '#16A34A' }]} standalone />
                </View>
                <View style={styles.menuActionTextCol}>
                  <Text style={[styles.menuActionTitle, { color: '#15803D', fontSize: scaleFont(15) }]}>
                    Hoàn thành
                  </Text>
                  <Text style={[styles.menuActionDesc, { fontSize: scaleFont(12) }]}>
                    {menuReminderData?.status === 'completed'
                      ? 'Đã ghi nhận hoàn thành (Nhấn để cập nhật lại)'
                      : 'Đánh dấu đã thực hiện xong lịch nhắc này'}
                  </Text>
                </View>
              </TouchableOpacity>

              {/* 2. Bỏ qua */}
              <TouchableOpacity
                style={[
                  styles.menuActionItem,
                  styles.menuActionItemSkip,
                  menuReminderData?.status === 'cancelled' && styles.menuActionItemActive,
                ]}
                activeOpacity={0.7}
                onPress={() => {
                  if (!menuReminderData) return;
                  const item = menuReminderData.reminder;
                  const tDate = menuReminderData.targetDate;
                  const time = menuReminderData.scheduledTime;
                  setMenuReminderData(null);
                  handleCheckIn(item.id, time, 'skipped', tDate);
                }}
              >
                <View style={[styles.menuActionIconCircle, { backgroundColor: '#F1F5F9' }]}>
                  <AppIcon name="close" style={[styles.menuActionIcon, { color: '#64748B' }]} standalone />
                </View>
                <View style={styles.menuActionTextCol}>
                  <Text style={[styles.menuActionTitle, { color: '#334155', fontSize: scaleFont(15) }]}>
                    Bỏ qua
                  </Text>
                  <Text style={[styles.menuActionDesc, { fontSize: scaleFont(12) }]}>
                    {menuReminderData?.status === 'cancelled'
                      ? 'Đã ghi nhận bỏ qua (Nhấn để cập nhật lại)'
                      : 'Bỏ qua không thực hiện lần nhắc này'}
                  </Text>
                </View>
              </TouchableOpacity>

              {/* 3. Tắt / Bật thông báo */}
              <TouchableOpacity
                style={[styles.menuActionItem, styles.menuActionItemNotif]}
                activeOpacity={0.7}
                onPress={() => {
                  if (!menuReminderData) return;
                  const item = menuReminderData.reminder;
                  setMenuReminderData(null);
                  handleToggleNotification(item);
                }}
              >
                <View
                  style={[
                    styles.menuActionIconCircle,
                    {
                      backgroundColor:
                        menuReminderData?.reminder.is_active !== false ? '#FEF3C7' : '#EFF6FF',
                    },
                  ]}
                >
                  <Text style={styles.menuActionIcon}>
                    {menuReminderData?.reminder.is_active !== false ? <AppIcon name="bell-off-outline" /> : <AppIcon name="bell-outline" />}
                  </Text>
                </View>
                <View style={styles.menuActionTextCol}>
                  <Text style={[styles.menuActionTitle, { color: '#B45309', fontSize: scaleFont(15) }]}>
                    {menuReminderData?.reminder.is_active !== false
                      ? 'Tắt thông báo'
                      : 'Bật thông báo'}
                  </Text>
                  <Text style={[styles.menuActionDesc, { fontSize: scaleFont(12) }]}>
                    {menuReminderData?.reminder.is_active !== false
                      ? 'Tạm dừng chuông báo và thông báo đẩy'
                      : 'Kích hoạt lại thông báo nhắc nhở'}
                  </Text>
                </View>
              </TouchableOpacity>

              {/* 4. Chỉnh sửa */}
              <TouchableOpacity
                style={[styles.menuActionItem, styles.menuActionItemEdit]}
                activeOpacity={0.7}
                onPress={() => {
                  if (!menuReminderData) return;
                  const item = menuReminderData.reminder;
                  setMenuReminderData(null);
                  handleEditReminder(item);
                }}
              >
                <View style={[styles.menuActionIconCircle, { backgroundColor: '#E0F2FE' }]}>
                  <AppIcon name="pencil-outline" style={[styles.menuActionIcon, { color: '#0284C7' }]} standalone />
                </View>
                <View style={styles.menuActionTextCol}>
                  <Text style={[styles.menuActionTitle, { color: '#0369A1', fontSize: scaleFont(15) }]}>
                    Chỉnh sửa
                  </Text>
                  <Text style={[styles.menuActionDesc, { fontSize: scaleFont(12) }]}>
                    Đổi giờ nhắc, ngày uống thuốc hoặc ghi chú
                  </Text>
                </View>
              </TouchableOpacity>

              {/* 5. Kết thúc lịch nhắc */}
              <TouchableOpacity
                style={[styles.menuActionItem, styles.menuActionItemEnd]}
                activeOpacity={0.7}
                onPress={() => {
                  if (!menuReminderData) return;
                  const item = menuReminderData.reminder;
                  setMenuReminderData(null);
                  handleEndReminderFromMenu(item);
                }}
              >
                <View style={[styles.menuActionIconCircle, { backgroundColor: '#FEE2E2' }]}>
                  <AppIcon name="hand-back-right-outline" color="#DC2626" style={styles.menuActionIcon} standalone />
                </View>
                <View style={styles.menuActionTextCol}>
                  <Text style={[styles.menuActionTitle, { color: '#DC2626', fontSize: scaleFont(15) }]}>
                    Kết thúc nhắc
                  </Text>
                  <Text style={[styles.menuActionDesc, { fontSize: scaleFont(12) }]}>
                    Dừng lịch nhắc ngay lập tức, các ngày sau sẽ không còn nhắc
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
            ) : (
              <View style={[styles.actionMenuButtons, { paddingVertical: 18, alignItems: 'center' }]}>
                <Text style={{ fontSize: 13, color: '#64748B', fontWeight: '500', textAlign: 'center' }}>
                  <AppIcon name="eye-outline" /> Chế độ chỉ xem: Bạn không có quyền chỉnh sửa lịch nhắc của thành viên này.
                </Text>
              </View>
            )}

            {/* Nút đóng */}
            <TouchableOpacity
              style={styles.actionMenuCancelBtn}
              onPress={() => setMenuReminderData(null)}
              activeOpacity={0.8}
            >
              <Text style={[styles.actionMenuCancelText, { fontSize: scaleFont(15) }]}>Đóng</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  adherenceFooter: {
    marginTop: 4,
    marginBottom: spacing.md,
  },
  viewToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  periodPicker: {
    flex: 1,
    minWidth: 150,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  periodPickerIcon: {
    fontSize: 13,
    marginRight: 5,
  },
  periodPickerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  periodPickerChevron: {
    fontSize: 13,
    color: '#64748B',
    marginLeft: 4,
  },
  viewModeRow: {
    flexDirection: 'row',
    width: 210,
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 4,
    marginBottom: 12,
  },
  viewModeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  viewModeBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  viewModeText: { fontSize: 13, fontWeight: '600', color: '#64748B' },
  viewModeTextActive: { color: '#129477' },
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  addIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addIconText: {
    color: colors.textInverted,
    fontSize: 22,
    fontWeight: '600',
    lineHeight: 24,
  },
  streamTabBar: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    padding: 6,
    marginHorizontal: 0,
    marginTop: 8,
    marginBottom: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  streamTabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  streamTabBtnActive: {
    backgroundColor: '#0D9488',
    shadowColor: '#0D9488',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 2,
  },
  streamTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  streamTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  streamTabContent: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  streamBadge: {
    position: 'absolute',
    top: -8,
    right: -16,
    backgroundColor: '#EF4444',
    borderRadius: 9,
    minWidth: 17,
    height: 17,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 3,
  },
  streamBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 11,
    textAlign: 'center',
  },
  streamContentWrapper: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingTop: 8,
  },
  // BODY & SCROLL
  scrollBody: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  scrollContent: {
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 40,
  },
  sectionContainer: {
    marginBottom: 24,
  },
  schedulePanel: {
    backgroundColor: 'transparent',
  },
  // DATE HEADER WITH NAV ARROWS
  dateHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  dateNavBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateNavBtnText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#334155',
    lineHeight: 22,
  },
  dateCenterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dateHeaderTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#475569',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  // TIMELINE CARDS
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  emptyCardText: {
    fontSize: 14,
    color: '#94A3B8',
  },
  // MỤC LỊCH TIÊM CHỦNG & TÁI KHÁM
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  sectionSubBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },


  // DATE PICKER MODAL STYLES
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalContentCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 5,
  },
  modalHeaderTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  modalHeaderSub: {
    fontSize: 13,
    color: '#64748B',
    marginBottom: 14,
  },
  quickDateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  quickDateChip: {
    flex: 1,
    backgroundColor: '#E8F5E9',
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
    marginHorizontal: 3,
    borderWidth: 1,
    borderColor: '#C8E6C9',
  },
  quickDateChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  modalCalendarHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  modalCloseBtn: {
    padding: 6,
    backgroundColor: '#F1F5F9',
    borderRadius: 16,
  },
  modalCloseBtnText: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '700',
  },
  // WEEK STRIP
  weekStripRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 0,
    marginBottom: 10,
    borderWidth: 0,
  },
  weekArrowBtn: {
    width: 24,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekArrowText: {
    fontSize: 24,
    lineHeight: 26,
    color: '#64748B',
    fontWeight: '500',
  },
  weekStripDay: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 2,
    borderRadius: 12,
    marginHorizontal: 2,
  },
  weekStripDayActive: {
    backgroundColor: '#0D9488',
    shadowColor: '#0D9488',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  weekStripDayToday: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  weekStripDayName: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 4,
  },
  weekStripDayNameActive: {
    color: '#CCFBF1',
  },
  weekStripDayNum: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1E293B',
  },
  weekStripDayNumActive: {
    color: '#FFFFFF',
  },
  weekStripDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#0D9488',
    marginTop: 4,
  },
  weekStripDotActive: {
    backgroundColor: '#FFFFFF',
  },
  eventDotsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginTop: 4,
    minHeight: 6,
  },
  eventDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  legendContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
    paddingVertical: 8,
    paddingHorizontal: 0,
    marginBottom: 0,
    gap: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  // ACTION MENU MODAL (NÚT 3 CHẤM)
  actionMenuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  actionMenuCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  actionMenuHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  actionMenuTitle: {
    fontWeight: '700',
    color: colors.textPrimary,
    lineHeight: 22,
  },
  actionMenuSubtitle: {
    color: colors.textSecondary,
    marginTop: 4,
  },
  actionMenuCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionMenuCloseText: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '700',
  },
  actionMenuStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    gap: 8,
  },
  actionMenuStatusLabel: {
    color: colors.textSecondary,
    fontWeight: '500',
  },
  badgeCompleted: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeCompletedText: {
    color: '#16A34A',
    fontWeight: '700',
    fontSize: 12,
  },
  badgeSkipped: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeSkippedText: {
    color: '#64748B',
    fontWeight: '700',
    fontSize: 12,
  },
  badgeUpcoming: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeUpcomingText: {
    color: '#2563EB',
    fontWeight: '700',
    fontSize: 12,
  },
  badgeLate: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeLateText: {
    color: '#DC2626',
    fontWeight: '700',
    fontSize: 12,
  },
  actionMenuDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 14,
  },
  actionMenuButtons: {
    gap: 10,
  },
  menuActionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 12,
  },
  menuActionItemActive: {
    borderWidth: 2,
  },
  menuActionItemComplete: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
  },
  menuActionItemSkip: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  menuActionItemNotif: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  menuActionItemEdit: {
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
  },
  menuActionItemEnd: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  menuActionIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuActionIcon: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  menuActionTextCol: {
    flex: 1,
  },
  menuActionTitle: {
    fontWeight: '700',
    lineHeight: 20,
  },
  menuActionDesc: {
    color: colors.textSecondary,
    marginTop: 2,
  },
  actionMenuCancelBtn: {
    marginTop: 16,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionMenuCancelText: {
    fontWeight: '700',
    color: '#475569',
  },
  readOnlyBanner: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginHorizontal: 0,
    marginBottom: spacing.xs,
  },
  readOnlyBannerText: {
    fontSize: 12,
    color: '#92400E',
    fontWeight: '600',
    textAlign: 'center',
  },
});
