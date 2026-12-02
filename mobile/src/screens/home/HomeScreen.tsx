import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Modal,
  Image,
  TouchableWithoutFeedback,
  Alert,
  Platform,
} from 'react-native';
import { navigate } from '../../navigation/navigationRef';
import { useFocusEffect } from '@react-navigation/native';
import { Header } from '../../components/common/Header';
import { LoadingState, EmptyState } from '../../components/common/LoadingState';
import { MemberSelectorBar } from '../../components/common/MemberSelectorBar';
import { VitalHistoryCard } from '../../components/vitals/VitalHistoryCard';
import { FamilyModal } from '../family/FamilyModal';
import { AddVitalModal } from '../vitals/AddVitalModal';
import { AddExpenseModal } from '../expenses/AddExpenseModal';
import { ExpensesScreen } from '../expenses/ExpensesScreen';
import { useFamily } from '../../context/FamilyContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useNotifications } from '../../context/NotificationContext';
import { vitalsService } from '../../api/vitals.service';
import { VitalSign, MainTabParamList, UpcomingVaccineItem, Reminder } from '../../types';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useSeniorMode } from '../../context/SeniorModeContext';
import { SymptomCheckerModal } from '../../components/common/SymptomCheckerModal';
import { SOSModal } from '../../components/common/SOSModal';
import { SOSHoldingOverlay } from '../../components/common/SOSHoldingOverlay';
import { startHoldVibration, stopHoldVibration, executeEmergencySOS } from '../../utils/sosHelper';
import { confirmDialog } from '../../utils/confirmDialog';
import { VoiceHealthLoggerModal } from '../../components/ai/VoiceHealthLoggerModal';
import { DoctorVisitSummaryModal } from '../../components/ai/DoctorVisitSummaryModal';
import { EmergencyMedicalIDModal } from '../../components/common/EmergencyMedicalIDModal';
import { vaccineService } from '../../api/vaccine.service';
import { remindersService } from '../../api/reminders.service';
import { isReminderActiveOnDate } from '../../utils/datetime';
import { VitalsTrendInsightCard } from '../../components/insights/VitalsTrendInsightCard';
import { AdherenceReportCard } from '../../components/insights/AdherenceReportCard';

import { AppIcon, withIcons } from '../../components/common/AppIcon';
type Props = BottomTabScreenProps<MainTabParamList, 'HomeTab'>;

export const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const { user } = useAuth();
  const { activeMember, selfMember, families, refreshFamilies, canOperateActiveMember, setActiveMember } = useFamily();
  const { showSuccess, showError } = useToast();
  const { scaleFont } = useSeniorMode();
  const { addAppNotification } = useNotifications();
  const [vitals, setVitals] = useState<VitalSign[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showFamilyModal, setShowFamilyModal] = useState(false);
  const [showAddVitalModal, setShowAddVitalModal] = useState(false);
  const [showAddExpenseModal, setShowAddExpenseModal] = useState(false);
  const [showExpensesModal, setShowExpensesModal] = useState(false);
  const [editingVital, setEditingVital] = useState<VitalSign | null>(null);

  // Tiện ích chuyên sâu (Mở theo nhu cầu, không bày tràn lan trên trang chủ)
  const [showSymptomModal, setShowSymptomModal] = useState(false);
  const [showSOSModal, setShowSOSModal] = useState(false);
  const [showVoiceLoggerModal, setShowVoiceLoggerModal] = useState(false);
  const [showDoctorVisitSummaryModal, setShowDoctorVisitSummaryModal] = useState(false);
  const [showMedicalIDModal, setShowMedicalIDModal] = useState(false);

  // Trạng thái nhấn giữ nút SOS 2-3s kèm hiệu ứng rung & hiển thị đếm ngược
  const [holdingSOS, setHoldingSOS] = useState(false);
  const [sosProgress, setSosProgress] = useState(0);
  const [sosCountdown, setSosCountdown] = useState(3);
  const [sosTriggered, setSosTriggered] = useState(false);
  const holdStartTimeRef = useRef<number>(0);
  const holdIntervalRef = useRef<any>(null);

  const handleSOSPressIn = () => {
    holdStartTimeRef.current = Date.now();
    // Lớp phủ đếm ngược chỉ hiện khi đã giữ quá 400ms: nếu hiện ngay, trên web lớp phủ chặn sự kiện thả tay
    // nên chạm nhanh không mở được hộp thoại SOS.
    setSosProgress(0);
    setSosCountdown(3);
    setSosTriggered(false);

    startHoldVibration();

    const HOLD_DURATION = 2500; // 2.5 giây
    const INTERVAL_STEP = 50;

    holdIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - holdStartTimeRef.current;
      if (elapsed >= 400) setHoldingSOS(true);
      const progressRatio = Math.min(1, elapsed / HOLD_DURATION);
      setSosProgress(progressRatio);

      const remainingSecs = Math.max(1, Math.ceil((HOLD_DURATION - elapsed) / 1000));
      setSosCountdown(remainingSecs);

      if (elapsed >= HOLD_DURATION) {
        if (holdIntervalRef.current) {
          clearInterval(holdIntervalRef.current);
          holdIntervalRef.current = null;
        }
        triggerFinalSOS();
      }
    }, INTERVAL_STEP);
  };

  const handleSOSPressOut = () => {
    stopHoldVibration();
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    const elapsed = Date.now() - holdStartTimeRef.current;
    setHoldingSOS(false);

    // Nếu nhấp nhanh dưới 400ms -> mở hộp thoại SOS bình thường
    if (elapsed < 400 && !sosTriggered) {
      setShowSOSModal(true);
    }
  };

  const triggerFinalSOS = async () => {
    setSosTriggered(true);
    stopHoldVibration();

    try {
      await executeEmergencySOS({
        familyId: activeMember?.familyId,
        memberId: activeMember?.memberId,
        senderName: activeMember?.displayName || user?.full_name,
        user,
        families,
        addAppNotification,
      });
      showSuccess('Đã gửi vị trí khẩn cấp & kích hoạt cuộc gọi người thân!');
    } catch (e) {
      console.warn('Lỗi kích hoạt SOS:', e);
      showError('Không thể kích hoạt SOS. Đang kết nối 115...');
    }

    setTimeout(() => {
      setHoldingSOS(false);
      setSosTriggered(false);
    }, 1800);
  };

  const [upcomingVaccines, setUpcomingVaccines] = useState<UpcomingVaccineItem[]>([]);
  const [memberReminders, setMemberReminders] = useState<Reminder[]>([]);

  const fetchLatestVitals = useCallback(async () => {
    if (!activeMember?.memberId) return;
    setLoading(true);
    try {
      const data = await vitalsService.getMemberVitalSigns(activeMember.memberId);
      setVitals(data);
    } catch (e) {
      console.warn('Lỗi lấy chỉ số sinh hiệu:', e);
    } finally {
      setLoading(false);
    }
  }, [activeMember]);

  const fetchMemberReminders = useCallback(async () => {
    if (!activeMember?.memberId) {
      setMemberReminders([]);
      return;
    }
    try {
      const data = await remindersService.getMemberReminders(activeMember.memberId);
      setMemberReminders(Array.isArray(data) ? data : []);
    } catch (e) {
      console.warn('Lỗi lấy danh sách lịch nhắc trên HomeScreen:', e);
      setMemberReminders([]);
    }
  }, [activeMember?.memberId]);

  useFocusEffect(
    useCallback(() => {
      fetchLatestVitals();
      fetchMemberReminders();
    }, [fetchLatestVitals, fetchMemberReminders])
  );

  useEffect(() => {
    const fetchUpcomingVaccines = async () => {
      if (!activeMember?.familyId) return;
      try {
        const items = await vaccineService.getUpcomingForFamily(activeMember.familyId);
        setUpcomingVaccines(items.filter((v) => v.is_dependent));
      } catch {
        setUpcomingVaccines([]);
      }
    };
    fetchUpcomingVaccines();
  }, [activeMember?.familyId]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      refreshFamilies(),
      fetchLatestVitals(),
      fetchMemberReminders(),
    ]);
    setRefreshing(false);
  };

  const latestBP = vitals.find((v) => {
    const sys = v.systolic_bp ?? v.systolicBp;
    return sys != null && Number(sys) > 0;
  });

  const latestGlucose = vitals.find((v) => {
    const glu = v.blood_glucose ?? v.bloodGlucose;
    return glu != null && Number(glu) > 0;
  });

  const latestHeartRate = vitals.find((v) => {
    const hr = v.heart_rate ?? v.heartRate;
    return hr != null && Number(hr) > 0;
  });

  const latestTemp = vitals.find((v) => {
    const temp = v.temperature;
    return temp != null && Number(temp) > 0;
  });

  const latestVitalWarning = vitals[0]?.warning_level || vitals[0]?.warningLevel || 'normal';

  const handleDeleteVital = (target: VitalSign) => {
    confirmDialog(
      'Xác nhận xóa',
      'Bạn có chắc chắn muốn xóa bản ghi sinh hiệu này không?',
      async () => {
        try {
          await vitalsService.deleteVitalSign(target.id);
          showSuccess('Đã xóa bản ghi sinh hiệu thành công!');
          fetchLatestVitals();
        } catch (e: any) {
          showError(e?.response?.data?.message || 'Không thể xóa bản ghi sinh hiệu.');
        }
      },
      'Xóa'
    );
  };

  // Lịch nhắc hoạt động trong ngày hôm nay của thành viên đang chọn
  const todayReminders = useMemo(() => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const getDateKey = (date: Date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const getClockTime = (date: Date) =>
      `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

    return memberReminders
      .filter((r) => r.is_active !== false && isReminderActiveOnDate(r, now))
      .flatMap((reminder) =>
        (reminder.reminder_times?.length ? reminder.reminder_times : ['08:00']).map((time) => {
          const reminderTime = time.match(/\d{1,2}:\d{2}/)?.[0] || '08:00';
          const log = (reminder.recent_logs || []).find((item) => {
            const scheduledAt = new Date(item.scheduled_time || item.action_time);
            return (
              !isNaN(scheduledAt.getTime()) &&
              getDateKey(scheduledAt) === todayStr &&
              getClockTime(scheduledAt) === reminderTime
            );
          });

          return {
            ...reminder,
            itemKey: `${reminder.id}_${reminderTime}`,
            reminderTime,
            isCompletedToday: log?.status === 'completed',
            isSkippedToday: log?.status === 'skipped',
          };
        })
      )
      .sort((a, b) => {
        const aPriority = a.isCompletedToday ? 2 : a.isSkippedToday ? 1 : 0;
        const bPriority = b.isCompletedToday ? 2 : b.isSkippedToday ? 1 : 0;
        return aPriority - bPriority || a.reminderTime.localeCompare(b.reminderTime);
      });
  }, [memberReminders]);

  const bpText = latestBP
    ? `${latestBP.systolic_bp ?? latestBP.systolicBp}/${latestBP.diastolic_bp ?? latestBP.diastolicBp}`
    : '--/--';
  const hrOrGluText = latestHeartRate
    ? `${latestHeartRate.heart_rate ?? latestHeartRate.heartRate} bpm`
    : latestGlucose
    ? `${latestGlucose.blood_glucose ?? latestGlucose.bloodGlucose} mmol/L`
    : '--';
  const completedTodayCount = todayReminders.filter((r) => r.isCompletedToday).length;

  return (
    <View style={styles.container}>
      <Header
        title="Family Health"
        showMemberSelector
        onMemberSelectorPress={() => setShowFamilyModal(true)}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Thanh chọn thành viên gia đình */}
        <MemberSelectorBar style={{ marginBottom: spacing.sm }} />

        {/* 2. Thẻ Tổng quan Sức khỏe Thành viên (Gọn gàng, tập trung thông tin cốt lõi) */}
        <View style={styles.overviewCard}>
          <View style={styles.overviewTopRow}>
            <View style={styles.overviewMemberAvatarCircle}>
              {((activeMember as any)?.avatar_url || (user as any)?.avatar_url) ? (
                <Image
                  source={{ uri: (activeMember as any)?.avatar_url || (user as any)?.avatar_url }}
                  style={styles.overviewMemberAvatarImg}
                />
              ) : (
                <Text style={styles.overviewMemberAvatarLetter}>
                  {(activeMember?.displayName || user?.full_name || 'T').trim().charAt(0).toUpperCase()}
                </Text>
              )}
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={[styles.memberLabel, { fontSize: scaleFont(12) }]}>
                Hồ sơ đang theo dõi
              </Text>
              <Text style={[styles.memberName, { fontSize: scaleFont(18) }]} numberOfLines={1}>
                {activeMember?.displayName || user?.full_name || 'Thành viên'}
              </Text>
            </View>

            <View style={styles.overviewBadges}>
              <TouchableOpacity
                style={styles.summaryBadge}
                onPress={() => setShowDoctorVisitSummaryModal(true)}
                activeOpacity={0.8}
              >
                <Text style={styles.summaryBadgeText}>
                  Tóm tắt khám
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 3 chỉ số cốt lõi trên 1 hàng */}
          <View style={styles.metricsRow}>
            <TouchableOpacity
              style={styles.metricBox}
              onPress={() => navigation.navigate('VitalsTab')}
              activeOpacity={0.75}
            >
              <Text style={styles.metricLabel}>Huyết áp</Text>
              <Text style={[styles.metricValue, { fontSize: scaleFont(15) }]}>{bpText}</Text>
              <Text style={styles.metricUnit}>mmHg</Text>
            </TouchableOpacity>

            <View style={styles.metricDivider} />

            <TouchableOpacity
              style={styles.metricBox}
              onPress={() => navigation.navigate('VitalsTab')}
              activeOpacity={0.75}
            >
              <Text style={styles.metricLabel}>{latestHeartRate ? 'Nhịp tim' : 'Đường huyết'}</Text>
              <Text style={[styles.metricValue, { fontSize: scaleFont(15) }]}>{hrOrGluText}</Text>
              <Text style={styles.metricUnit}>Gần nhất</Text>
            </TouchableOpacity>

            <View style={styles.metricDivider} />

            <TouchableOpacity
              style={styles.metricBox}
              onPress={() => navigation.navigate('RemindersTab', { stream: 'daily' })}
              activeOpacity={0.75}
            >
              <Text style={styles.metricLabel}>Lịch hôm nay</Text>
              <Text style={[styles.metricValue, { fontSize: scaleFont(15), color: '#0D9488' }]}>
                {todayReminders.length > 0 ? `${completedTodayCount}/${todayReminders.length}` : '0'}
              </Text>
              <Text style={styles.metricUnit}>Đã hoàn thành</Text>
            </TouchableOpacity>
          </View>

          {/* Chỉ hiện cảnh báo gọn khi chỉ số gần nhất có dấu hiệu bất thường */}
          {(latestVitalWarning === 'danger' || latestVitalWarning === 'warning') && (
            <TouchableOpacity
              style={[
                styles.alertBanner,
                latestVitalWarning === 'danger' ? styles.alertBannerDanger : styles.alertBannerWarning,
              ]}
              onPress={() => navigation.navigate('AITab')}
              activeOpacity={0.85}
            >
              <Text style={styles.alertIcon}>
                {latestVitalWarning === 'danger' ? <AppIcon name="alarm-light-outline" color="#DC2626" /> : <AppIcon name="alert-outline" color="#D97706" />}
              </Text>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.alertText,
                    latestVitalWarning === 'danger' ? { color: '#991B1B' } : { color: '#92400E' },
                  ]}
                  numberOfLines={2}
                >
                  {latestVitalWarning === 'danger'
                    ? 'Chỉ số sinh hiệu gần nhất vượt ngưỡng an toàn. Chạm để hỏi Bác sĩ AI ngay.'
                    : 'Chỉ số sinh hiệu gần nhất cần lưu ý theo dõi. Chạm để xem tư vấn từ Bác sĩ AI.'}
                </Text>
              </View>
              <Text style={styles.alertArrow}>›</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* 3. Lối tắt Thao tác nhanh */}
        <View style={styles.quickActionsHeader}>
          <Text style={[styles.sectionTitle, { fontSize: scaleFont(15) }]}>Chức năng nhanh</Text>
        </View>
        <View style={styles.quickActionsRow}>
          <TouchableOpacity
            style={styles.quickActionBtn}
            onPress={() => navigation.navigate('RecordsTab')}
            activeOpacity={0.8}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#E0F2FE' }]}>
              <AppIcon name="folder-outline" style={styles.quickActionEmoji} standalone />
            </View>
            <Text style={[styles.quickActionLabel, { fontSize: scaleFont(11) }]} numberOfLines={1}>
              Bệnh án
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickActionBtn}
            onPress={() => navigation.navigate('RemindersTab')}
            activeOpacity={0.8}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#FEF3C7' }]}>
              <AppIcon name="alarm" style={styles.quickActionEmoji} standalone />
            </View>
            <Text style={[styles.quickActionLabel, { fontSize: scaleFont(11) }]} numberOfLines={1}>
              Lịch nhắc
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickActionBtn}
            onPress={() => navigate('VaccineSchedule')}
            activeOpacity={0.8}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#F3E8FF' }]}>
              <AppIcon name="needle" style={styles.quickActionEmoji} standalone />
            </View>
            <Text style={[styles.quickActionLabel, { fontSize: scaleFont(11) }]} numberOfLines={1}>
              Tiêm chủng
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickActionBtn}
            onPress={() => setShowSymptomModal(true)}
            activeOpacity={0.8}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#FEE2E2' }]}>
              <AppIcon name="stethoscope" style={styles.quickActionEmoji} standalone />
            </View>
            <Text style={[styles.quickActionLabel, { fontSize: scaleFont(11) }]} numberOfLines={1}>
              Khám AI
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickActionBtn}
            onPress={() => setShowExpensesModal(true)}
            activeOpacity={0.8}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#E0F2FE' }]}>
              <AppIcon name="credit-card-outline" style={styles.quickActionEmoji} standalone />
            </View>
            <Text style={[styles.quickActionLabel, { fontSize: scaleFont(11) }]} numberOfLines={1}>
              Chi phí
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickActionBtn}
            onPress={() => navigate('Reports')}
            activeOpacity={0.8}
          >
            <View style={[styles.quickActionIcon, { backgroundColor: '#EDE9FE' }]}>
              <AppIcon name="chart-bar" style={styles.quickActionEmoji} standalone />
            </View>
            <Text style={[styles.quickActionLabel, { fontSize: scaleFont(11) }]} numberOfLines={1}>
              Báo cáo
            </Text>
          </TouchableOpacity>
        </View>

        {/* 4. Lịch nhắc y tế trong ngày của thành viên (Dữ liệu thật) */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { fontSize: scaleFont(15) }]}>
            Lịch nhắc hôm nay ({todayReminders.length})
          </Text>
          <TouchableOpacity onPress={() => navigation.navigate('RemindersTab', { stream: 'daily' })}>
            <Text style={[styles.linkText, { fontSize: scaleFont(12) }]}>Quản lý lịch ›</Text>
          </TouchableOpacity>
        </View>

        {todayReminders.length === 0 ? (
          <TouchableOpacity
            style={styles.emptyReminderCard}
            onPress={() => navigation.navigate('RemindersTab', { stream: 'daily' })}
            activeOpacity={0.8}
          >
            <AppIcon name="alarm" style={styles.emptyReminderIcon} standalone />
            <View style={{ flex: 1 }}>
              <Text style={styles.emptyReminderTitle}>Chưa có lịch nhắc nào trong hôm nay</Text>
              <Text style={styles.emptyReminderSub}>Chạm để thêm lịch uống thuốc hoặc tái khám</Text>
            </View>
            <Text style={styles.linkText}>+ Thêm</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.todayReminderList}>
            {todayReminders.slice(0, 3).map((rem) => {
              const typeIcon =
                rem.reminder_type === 'medication'
                  ? '💊'
                  : rem.reminder_type === 'appointment' || rem.reminder_type === 'checkup'
                  ? '🏥'
                  : rem.reminder_type === 'vital_check'
                  ? '📊'
                  : '📌';
              return (
                <TouchableOpacity
                  key={rem.itemKey}
                  style={styles.todayReminderItem}
                  onPress={() =>
                    rem.reminder_type === 'vaccination'
                      ? navigate('VaccineSchedule')
                      : navigation.navigate('RemindersTab', { stream: 'daily' })
                  }
                  activeOpacity={0.8}
                >
                  <AppIcon name={typeIcon} style={styles.todayReminderEmoji} standalone />
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={styles.todayReminderTitle} numberOfLines={1}>
                      {withIcons(rem.title)}
                    </Text>
                    <Text style={styles.todayReminderTime}>
                      <AppIcon name="clock-outline" /> {rem.reminderTime} {rem.notes ? `• ${rem.notes}` : ''}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.todayReminderBadge,
                      rem.isCompletedToday
                        ? { backgroundColor: '#DCFCE7' }
                        : rem.isSkippedToday
                        ? { backgroundColor: '#F1F5F9' }
                        : { backgroundColor: '#FEF3C7' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.todayReminderBadgeText,
                        rem.isCompletedToday
                          ? { color: '#15803D' }
                          : rem.isSkippedToday
                          ? { color: '#64748B' }
                          : { color: '#B45309' },
                      ]}
                    >
                      {rem.isCompletedToday ? (
                        <><AppIcon name="check" />{" Đã xong"}</>
                      ) : rem.isSkippedToday ? (
                        'Đã bỏ qua'
                      ) : (
                        'Chưa xong'
                      )}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* 4b. AI chủ động: xu hướng sinh hiệu & tuân thủ uống thuốc của thành viên đang chọn */}
        {activeMember?.memberId && (
          <View style={{ marginHorizontal: 0 }}>
            <VitalsTrendInsightCard memberId={activeMember.memberId} refreshKey={vitals[0]?.id || vitals.length} compact />
            <AdherenceReportCard memberId={activeMember.memberId} compact />
          </View>
        )}

        {/* 5. Thông báo gọn nếu có mũi tiêm sắp đến hạn */}
        {upcomingVaccines.length > 0 && (
          <TouchableOpacity
            style={styles.vaccineCompactCard}
            onPress={() => navigate('VaccineSchedule')}
            activeOpacity={0.85}
          >
            <AppIcon name="needle" style={{ fontSize: 20 }} standalone />
            <View style={{ flex: 1 }}>
              <Text style={styles.vaccineCompactTitle}>
                Có {upcomingVaccines.length} mũi tiêm chủng sắp đến lịch
              </Text>
              <Text style={styles.vaccineCompactSub} numberOfLines={1}>
                Gần nhất: {upcomingVaccines[0].vaccine_name} ({upcomingVaccines[0].member_name})
              </Text>
            </View>
            <Text style={styles.linkText}>Xem sổ ›</Text>
          </TouchableOpacity>
        )}

        {/* 6. Sinh hiệu ghi nhận gần nhất (Tối đa 2 bản ghi để trang chủ gọn thoáng) */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { fontSize: scaleFont(15) }]}>Sinh hiệu gần nhất</Text>
          <TouchableOpacity onPress={() => navigation.navigate('VitalsTab')}>
            <Text style={[styles.linkText, { fontSize: scaleFont(12) }]}>Xem tất cả ›</Text>
          </TouchableOpacity>
        </View>

        {loading && !refreshing ? (
          <LoadingState message="Đang tải chỉ số sinh hiệu..." />
        ) : vitals.length === 0 ? (
          <EmptyState
            title="Chưa có dữ liệu sinh hiệu"
            description="Hãy ghi nhận Huyết áp, Đường huyết, Nhịp tim để theo dõi sức khỏe."
            actionTitle="+ Nhập chỉ số ngay"
            onAction={() => {
              setEditingVital(null);
              setShowAddVitalModal(true);
            }}
          />
        ) : (
          <View style={{ marginTop: 2 }}>
            {vitals.slice(0, 2).map((item) => (
              <VitalHistoryCard
                key={item.id}
                item={item}
                onPressCard={(vital) => {
                  setEditingVital(vital);
                  setShowAddVitalModal(true);
                }}
                onDelete={handleDeleteVital}
              />
            ))}
          </View>
        )}
      </ScrollView>

      {/* Modals */}
      <FamilyModal visible={showFamilyModal} onClose={() => setShowFamilyModal(false)} />

      <AddVitalModal
        visible={showAddVitalModal}
        initialData={editingVital}
        onClose={() => {
          setShowAddVitalModal(false);
          setEditingVital(null);
        }}
        onSuccess={() => {
          setEditingVital(null);
          fetchLatestVitals();
        }}
      />

      <AddExpenseModal
        visible={showAddExpenseModal}
        onClose={() => setShowAddExpenseModal(false)}
        onSuccess={() => fetchLatestVitals()}
      />

      <Modal
        visible={showExpensesModal}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setShowExpensesModal(false)}
      >
        <ExpensesScreen
          onClose={() => setShowExpensesModal(false)}
          onOpenRecord={(recordId, memberId) => {
            setShowExpensesModal(false);
            // Chuyển sang đúng thành viên sở hữu bệnh án trước khi mở
            const m = families.find((f) => f.member_id === memberId);
            if (m && m.member_id !== activeMember?.memberId) {
              setActiveMember({
                memberId: m.member_id,
                displayName: m.display_name,
                familyId: m.family_id,
                familyName: m.family_name,
                role: m.role,
                relationship: m.relationship,
                userId: m.user_id,
                dateOfBirth: m.date_of_birth,
                isDependent: m.is_dependent,
                managedBy: m.managed_by,
                managerIds: m.manager_ids || m.managerIds,
              });
            }
            navigation.navigate('RecordsTab', { focusRecordId: recordId });
          }}
        />
      </Modal>

      <SymptomCheckerModal
        visible={showSymptomModal}
        onClose={() => setShowSymptomModal(false)}
        onOpenChatWithIntent={() => navigation.navigate('AITab')}
      />

      <SOSModal
        visible={showSOSModal}
        onClose={() => setShowSOSModal(false)}
        familyId={activeMember?.familyId}
        memberId={activeMember?.memberId}
        memberName={activeMember?.displayName}
      />

      <VoiceHealthLoggerModal
        visible={showVoiceLoggerModal}
        onClose={() => setShowVoiceLoggerModal(false)}
        memberId={activeMember?.memberId}
        memberName={activeMember?.displayName}
        onSuccess={() => {
          fetchLatestVitals();
        }}
      />

      <DoctorVisitSummaryModal
        visible={showDoctorVisitSummaryModal}
        onClose={() => setShowDoctorVisitSummaryModal(false)}
        memberId={activeMember?.memberId}
        memberName={activeMember?.displayName}
      />

      <EmergencyMedicalIDModal
        visible={showMedicalIDModal}
        onClose={() => setShowMedicalIDModal(false)}
        memberName={activeMember?.displayName || user?.full_name || 'Trưởng nhóm'}
        relationship={activeMember?.relationship || activeMember?.role || 'Chủ tài khoản'}
        bloodType={user?.blood_type || 'Chưa cập nhật'}
        allergies={user?.allergies || 'Chưa ghi nhận dị ứng'}
        underlyingConditions={user?.underlying_conditions || 'Chưa ghi nhận'}
        emergencyContactName="Trung tâm Cấp cứu 115"
        emergencyContactPhone="115"
      />

      {/* Nút SOS Khẩn cấp (Trên Web: click mở ngay hộp thoại SOS; trên Mobile: hỗ trợ nhấn giữ 2-3s hoặc chạm nhanh) */}
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={Platform.OS === 'web' ? () => setShowSOSModal(true) : undefined}
        onPressIn={Platform.OS === 'web' ? undefined : handleSOSPressIn}
        onPressOut={Platform.OS === 'web' ? undefined : handleSOSPressOut}
        style={styles.floatingSosBtn}
      >
        <AppIcon color="#FFFFFF" name="alarm-light-outline" style={styles.floatingSosIcon} />
        <Text style={styles.floatingSosText}>SOS</Text>
      </TouchableOpacity>

      {/* Hiệu ứng hiển thị đếm ngược & tiến trình khi nhấn giữ nút SOS */}
      <SOSHoldingOverlay
        visible={holdingSOS}
        progress={sosProgress}
        countdownSeconds={sosCountdown}
        isTriggered={sosTriggered}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    paddingHorizontal: 0,
    paddingTop: spacing.sm,
    paddingBottom: 90,
  },
  overviewCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.soft,
  },
  overviewTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 8,
  },
  overviewMemberAvatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  overviewMemberAvatarImg: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  overviewMemberAvatarLetter: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  memberLabel: {
    color: colors.textSecondary,
    fontWeight: '500',
    marginBottom: 2,
  },
  memberName: {
    color: colors.textPrimary,
    fontWeight: '800',
  },
  overviewBadges: {
    alignItems: 'flex-end',
    gap: 6,
  },
  summaryBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    backgroundColor: '#E0F2FE',
  },
  summaryBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  metricBox: {
    flex: 1,
    alignItems: 'center',
  },
  metricDivider: {
    width: 1,
    height: 32,
    backgroundColor: '#E2E8F0',
  },
  metricLabel: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 2,
    fontWeight: '600',
  },
  metricValue: {
    fontWeight: '800',
    color: '#0F172A',
  },
  metricUnit: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 1,
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  alertBannerDanger: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  alertBannerWarning: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  alertIcon: {
    fontSize: 18,
  },
  alertText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  alertArrow: {
    fontSize: 20,
    fontWeight: '700',
    color: '#64748B',
  },
  quickActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    marginBottom: spacing.md,
    gap: 8,
  },
  quickActionsHeader: {
    marginBottom: spacing.xs,
  },
  quickActionBtn: {
    width: '31%',
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.soft,
  },
  quickActionIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  quickActionEmoji: {
    fontSize: 18,
  },
  quickActionLabel: {
    color: colors.textPrimary,
    fontWeight: '600',
    textAlign: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  linkText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
  },
  emptyReminderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  emptyReminderIcon: {
    fontSize: 24,
  },
  emptyReminderTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  emptyReminderSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  todayReminderList: {
    marginBottom: spacing.md,
    gap: 8,
  },
  todayReminderItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  todayReminderEmoji: {
    fontSize: 20,
  },
  todayReminderTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  todayReminderTime: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  todayReminderBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  todayReminderBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  vaccineCompactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDFA',
    borderRadius: 12,
    padding: 12,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: '#99F6E4',
    gap: 10,
  },
  vaccineCompactTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  vaccineCompactSub: {
    fontSize: 11,
    color: '#115E59',
    marginTop: 1,
  },
  floatingSosBtn: {
    position: 'absolute',
    bottom: 24,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#DC2626',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 8,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    zIndex: 999,
  },
  floatingSosIcon: {
    fontSize: 16,
  },
  floatingSosText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 10,
    letterSpacing: 0.8,
    marginTop: -2,
  },

});
