import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Linking, Platform } from 'react-native';
import { navigate } from '../navigation/navigationRef';
import { useFamily } from './FamilyContext';
import { useAuth } from './AuthContext';
import { remindersService } from '../api/reminders.service';
import { recordsService } from '../api/records.service';
import { vitalsService } from '../api/vitals.service';
import { treatmentService } from '../api/treatment.service';
import { vaccineService } from '../api/vaccine.service';
import { emergencyService } from '../api/emergency.service';
import { storage } from '../api/client';
import { Reminder, MedicalRecord, VitalSign, TreatmentRoadmap, VaccineScheduleItem } from '../types';
import { formatDateVN, formatDateTimeVN, formatSmartRelativeTimeVN, getReminderDateRange, isDateWithinRange, isReminderActiveOnDate } from '../utils/datetime';
import {
  sendReminderSystemNotification,
  requestLocalNotificationPermission,
  subscribeNotificationClick,
  syncMemberRemindersToSystem,
} from '../utils/notifications';

const READ_IDS_KEY = 'notification_read_ids';
const COMPLETED_IDS_KEY = 'notification_completed_ids';

export type NotificationCategory = 'all' | 'reminders' | 'medical' | 'group';

export interface AppNotification {
  id: string;
  type: 'reminder_due' | 'medical_exam' | 'new_member' | 'group_info' | 'vitals_warning' | 'treatment_roadmap' | 'vaccine_schedule' | 'sos_emergency';
  category: 'reminders' | 'medical' | 'group';
  title: string;
  description: string;
  timeLabel: string;
  icon: string;
  memberName?: string;
  isRead: boolean;
  rawDate?: Date;
  data?: any;
}

interface NotificationContextType {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  showModal: boolean;
  activeCategory: NotificationCategory;
  setActiveCategory: (cat: NotificationCategory) => void;
  openModal: () => void;
  closeModal: () => void;
  refreshNotifications: () => Promise<void>;
  addAppNotification: (notif: AppNotification) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  completeReminderNotif: (notifId: string, reminderId: string, scheduledTime: string, status?: 'completed' | 'skipped') => Promise<void>;
  dismissNotification: (id: string) => void;
  activeAlarm: any | null;
  triggerAlarm: (data: any) => void;
  closeAlarm: () => void;
  checkInAlarm: (data: any, status?: 'completed' | 'skipped') => Promise<void>;
  skipAlarm: (data: any) => Promise<void>;
  snoozeAlarm: (data: any) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { activeMember, families, selfMember } = useFamily();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [completedNotifIds, setCompletedNotifIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [activeCategory, setActiveCategory] = useState<NotificationCategory>('all');
  const [activeAlarm, setActiveAlarm] = useState<any | null>(null);
  const [memberReminders, setMemberReminders] = useState<Reminder[]>([]);
  const alarmedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const loadStoredNotificationState = async () => {
      try {
        const storedRead = await storage.getItem(READ_IDS_KEY);
        if (storedRead) {
          const parsed = JSON.parse(storedRead);
          if (Array.isArray(parsed)) setReadIds(parsed);
        }
        const storedCompleted = await storage.getItem(COMPLETED_IDS_KEY);
        if (storedCompleted) {
          const parsed = JSON.parse(storedCompleted);
          if (Array.isArray(parsed)) setCompletedNotifIds(parsed);
        }
      } catch (e) {
        console.warn('Lỗi đọc trạng thái thông báo từ bộ nhớ:', e);
      }
    };
    loadStoredNotificationState();
    requestLocalNotificationPermission();
  }, []);

  // Lắng nghe khi người dùng bấm vào thông báo hệ thống trên màn hình chính
  useEffect(() => {
    const unsubscribe = subscribeNotificationClick((data: any) => {
      if (data?.mapUrl) {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.open(data.mapUrl, '_blank');
        } else {
          Linking.openURL(data.mapUrl).catch(() => {});
        }
      }
      if (data?.kind === 'vaccine-reminder' || data?.vaccineId) {
        navigate('VaccineSchedule');
      }
      if (data?.reminderId) {
        const found = memberReminders.find((r) => r.id === data.reminderId);
        if (found) {
          const isMed = found.reminder_type === 'medication';
          const targetFam = families?.find((f) => f.member_id === (found as any).family_member_id);
          setActiveAlarm({
            id: `rem_${found.id}`,
            reminderId: found.id,
            title: found.title,
            time: data.scheduledTime || found.reminder_times?.[0] || '08:00',
            type: found.reminder_type || 'medication',
            dosage: found.notes || (isMed ? 'Đã đến giờ uống thuốc theo đơn' : 'Đã đến giờ thực hiện'),
            memberName: targetFam?.display_name || activeMember?.displayName || 'Thành viên',
          });
        }
      }
    });
    return () => {
      unsubscribe();
    };
  }, [memberReminders, activeMember, families]);

  const refreshNotifications = useCallback(async () => {
    // Thu thập danh sách các thành viên cần nhận thông báo cho tài khoản đang đăng nhập:
    // 1. Chính bản thân tài khoản đang đăng nhập (selfMember)
    // 2. Các thành viên phụ thuộc mà tài khoản đang đăng nhập chịu trách nhiệm quản lý / chăm sóc (managed_by hoặc manager_ids)
    // (KHÔNG lấy thông báo của các thành viên khác khi người dùng chỉ đang bấm xem hồ sơ của họ)
    const targets: { memberId: string; displayName: string; isDependent: boolean; isSelf: boolean }[] = [];
    const addedIds = new Set<string>();

    const myUserId = user?.id ? String(user.id).toLowerCase() : '';
    const myMemberId = selfMember?.member_id ? String(selfMember.member_id).toLowerCase() : '';

    // 1. Thêm chính bản thân người dùng đang đăng nhập
    if (selfMember?.member_id) {
      targets.push({
        memberId: selfMember.member_id,
        displayName: selfMember.display_name || user?.fullName || user?.full_name || 'Bạn',
        isDependent: false,
        isSelf: true,
      });
      addedIds.add(selfMember.member_id);
    } else if (
      activeMember?.memberId &&
      (!activeMember.familyId ||
        (myUserId && activeMember.userId && String(activeMember.userId).toLowerCase() === myUserId))
    ) {
      targets.push({
        memberId: activeMember.memberId,
        displayName: activeMember.displayName || user?.fullName || user?.full_name || 'Bạn',
        isDependent: false,
        isSelf: true,
      });
      addedIds.add(activeMember.memberId);
    }

    // 2. Thêm các thành viên phụ thuộc mà tài khoản đang đăng nhập trực tiếp chịu trách nhiệm quản lý
    if (families && families.length > 0) {
      families.forEach((fam) => {
        if (!fam.is_dependent) return;
        const managedBy = String(fam.managed_by || '').toLowerCase();
        const mgrIds: string[] = (fam.manager_ids || fam.managerIds || []).map((id: any) =>
          String(id).toLowerCase()
        );
        const isManager =
          (myUserId && managedBy === myUserId) ||
          (myMemberId && managedBy === myMemberId) ||
          (myUserId && mgrIds.includes(myUserId)) ||
          (myMemberId && mgrIds.includes(myMemberId));

        if (isManager && !addedIds.has(fam.member_id)) {
          targets.push({
            memberId: fam.member_id,
            displayName: fam.display_name || 'Người phụ thuộc',
            isDependent: true,
            isSelf: false,
          });
          addedIds.add(fam.member_id);
        }
      });
    }

    if (targets.length === 0) {
      setNotifications([]);
      return;
    }

    setLoading(true);
    const aggregated: AppNotification[] = [];
    const allReminders: Reminder[] = [];
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const nowHHmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const tomorrowStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    const tomorrowDisplay = `${String(tomorrow.getDate()).padStart(2, '0')}/${String(tomorrow.getMonth() + 1).padStart(2, '0')}`;

    const normalizeDateStr = (rawDate?: string): string => {
      if (!rawDate) return todayStr;
      if (rawDate.includes('/')) {
        const parts = rawDate.split('/');
        if (parts.length === 3) {
          return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
        }
      }
      return rawDate.substring(0, 10);
    };

    const cleanTimeLabel = (rawTime?: string): string => {
      if (!rawTime) return '';
      const s = String(rawTime).trim();
      if (s.includes('T')) {
        const d = new Date(s);
        if (!isNaN(d.getTime())) {
          const hh = String(d.getHours()).padStart(2, '0');
          const mm = String(d.getMinutes()).padStart(2, '0');
          return `${hh}:${mm}`;
        }
      }
      const stripped = s.replace(/z$/i, '').trim();
      const m = stripped.match(/^(\d{1,2}):(\d{2})/);
      if (m) {
        return `${m[1].padStart(2, '0')}:${m[2]}`;
      }
      return stripped.substring(0, 5);
    };

    for (const target of targets) {
      const namePrefix = target.isSelf ? '' : `[${target.displayName}] `;
      const targetMemberName = target.displayName;

      try {
        // 1. Lịch nhắc: Phân loại thời gian thông báo theo loại lịch
        const reminderList = await remindersService.getMemberReminders(target.memberId);
        allReminders.push(...reminderList);
        syncMemberRemindersToSystem(reminderList, targetMemberName);

        reminderList.forEach((rem: Reminder) => {
          if (rem.is_active === false) return;

          const { startDate } = getReminderDateRange(rem);
          const isTodayActive = isReminderActiveOnDate(rem, now);

          const times = rem.reminder_times || [];
          const remYMD = startDate
            ? `${startDate.getFullYear()}-${String(startDate.getMonth() + 1).padStart(2, '0')}-${String(startDate.getDate()).padStart(2, '0')}`
            : normalizeDateStr(rem.start_date || (rem as any).startDate);
          const isMedOrVital = rem.reminder_type === 'medication' || rem.reminder_type === 'vital_check';

          times.forEach((timeStr: string) => {
            const shortTime = cleanTimeLabel(timeStr);
            if (!shortTime) return;
            const notifId = `rem_${rem.id}_${shortTime}`;

            // Nếu đã xác nhận hoàn thành/bỏ qua trong phiên này -> Bỏ thông báo
            if (completedNotifIds.includes(notifId)) return;

            // Kiểm tra xem lịch nhắc này hôm nay đã được ghi nhận hoàn tất ở backend chưa
            const isDoneToday = (rem.recent_logs || []).some((log) => {
              if (log.status !== 'completed' && log.status !== 'skipped') return false;
              const logTime = log.scheduled_time || log.action_time || '';
              if (!logTime) return false;

              if (logTime.includes(todayStr) && (logTime.includes(shortTime) || shortTime.startsWith(logTime.substring(11, 16)))) {
                return true;
              }

              const d = new Date(logTime);
              if (!isNaN(d.getTime())) {
                const logYMD = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                const logHHmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
                if (logYMD === todayStr && (logHHmm === shortTime || shortTime.startsWith(logHHmm.substring(0, 2)))) {
                  return true;
                }
              }
              return false;
            });

            // Nếu ĐÃ xác nhận hoàn tất -> BỎ THÔNG BÁO NÀY
            if (isDoneToday) return;

            if (isMedOrVital) {
              // Lịch uống thuốc & đo chỉ số: Gửi thông báo vào ĐÚNG KHUNG GIỜ đã thiết lập trong ngày
              if (!isTodayActive) return;

              if (shortTime <= nowHHmm) {
                const isMed = rem.reminder_type === 'medication';
                aggregated.push({
                  id: notifId,
                  type: 'reminder_due',
                  category: 'reminders',
                  title: `${namePrefix}${isMed ? 'Lịch uống thuốc' : 'Lịch đo sinh hiệu'}: ${rem.title}`,
                  description: `Khung giờ ${shortTime} - ${rem.notes || 'Vui lòng xác nhận sau khi thực hiện'}`,
                  timeLabel: `Hôm nay ${shortTime}`,
                  icon: isMed ? '💊' : '📊',
                  memberName: targetMemberName,
                  isRead: readIds.includes(notifId),
                  data: { reminderId: rem.id, scheduledTime: shortTime },
                });
              }
            } else {
              // Lịch tái khám, khám bệnh, tiêm chủng, mua thuốc... -> Thông báo BÁO TRƯỚC 1 NGÀY & thông báo HÔM NAY
              const isVaccine = rem.reminder_type === 'vaccination';
              const isAppt = rem.reminder_type === 'appointment';
              const isBuyMed = rem.reminder_type === 'buy_medicine';
              const iconStr = isVaccine ? '💉' : isAppt ? '🏥' : isBuyMed ? '🛒' : '📌';
              const typeLabel = isVaccine ? 'Lịch tiêm chủng' : isAppt ? 'Lịch tái khám' : isBuyMed ? 'Lịch mua thuốc' : 'Lịch nhắc';

              if (remYMD === tomorrowStr) {
                aggregated.push({
                  id: notifId,
                  type: 'reminder_due',
                  category: 'reminders',
                  title: `${namePrefix}[Nhắc trước 1 ngày] ${typeLabel}: ${rem.title}`,
                  description: `Sự kiện diễn ra vào NGÀY MAI (${tomorrowDisplay}) lúc ${shortTime}. ${rem.notes ? 'Ghi chú: ' + rem.notes : 'Vui lòng chuẩn bị trước.'}`,
                  timeLabel: `Ngày mai ${shortTime}`,
                  icon: iconStr,
                  memberName: targetMemberName,
                  isRead: readIds.includes(notifId),
                  rawDate: tomorrow,
                  data: { reminderId: rem.id, scheduledTime: shortTime },
                });
              } else if (isTodayActive && (remYMD === todayStr || rem.frequency_type === 'daily' || rem.frequency_type === 'none')) {
                if (shortTime <= nowHHmm) {
                  const dueDateTime = new Date();
                  const [hh, mm] = shortTime.split(':').map(Number);
                  dueDateTime.setHours(hh || 8, mm || 0, 0, 0);

                  aggregated.push({
                    id: notifId,
                    type: 'reminder_due',
                    category: 'reminders',
                    title: `${namePrefix}${typeLabel} hôm nay: ${rem.title}`,
                    description: `Khung giờ ${shortTime} - ${rem.notes || 'Vui lòng xác nhận sau khi thực hiện'}`,
                    timeLabel: formatSmartRelativeTimeVN(dueDateTime),
                    icon: iconStr,
                    memberName: targetMemberName,
                    isRead: readIds.includes(notifId),
                    rawDate: dueDateTime,
                    data: { reminderId: rem.id, scheduledTime: shortTime },
                  });
                }
              }
            }
          });
        });
      } catch (e) {
        console.warn('Lỗi tải thông báo lịch nhắc:', e);
      }

      try {
        // 2. Lịch khám y tế
        const recordList = await recordsService.getMemberRecords(target.memberId);
        recordList.forEach((rec: MedicalRecord) => {
          const examDate = rec.examination_date || rec.examinationDate || '';
          if (examDate.startsWith(todayStr) || examDate === todayStr) {
            const notifId = `rec_${rec.id}`;
            if (completedNotifIds.includes(notifId)) return;

            const recDate = new Date(examDate || new Date());
            aggregated.push({
              id: notifId,
              type: 'medical_exam',
              category: 'medical',
              title: `${namePrefix}Lịch khám y tế hôm nay`,
              description: `${rec.medical_facility || rec.medicalFacility} - Lý do: ${rec.reason_for_visit || rec.reasonForVisit}`,
              timeLabel: formatSmartRelativeTimeVN(recDate),
              icon: '🩺',
              memberName: targetMemberName,
              isRead: readIds.includes(notifId),
              rawDate: recDate,
              data: { recordId: rec.id },
            });
          }
        });
      } catch (e) {
        console.warn('Lỗi tải thông báo bệnh án:', e);
      }

      try {
        // 3. Cảnh báo sinh hiệu bất thường trong ngày (24 giờ qua)
        const vitalList = await vitalsService.getMemberVitalSigns(target.memberId);
        const warningVitals = vitalList.filter((v: VitalSign) => {
          const level = v.warning_level || v.warningLevel;
          if (level !== 'warning' && level !== 'danger') return false;
          const vitDate = new Date(v.measured_at || v.measuredAt || 0);
          if (isNaN(vitDate.getTime())) return false;
          return now.getTime() - vitDate.getTime() <= 24 * 60 * 60 * 1000 && now.getTime() - vitDate.getTime() >= 0;
        });

        warningVitals.slice(0, 3).forEach((v: VitalSign) => {
          const notifId = `vit_${v.id}`;
          if (completedNotifIds.includes(notifId)) return;

          const isDanger = (v.warning_level || v.warningLevel) === 'danger';
          const vitDate = new Date(v.measured_at || v.measuredAt || new Date());
          aggregated.push({
            id: notifId,
            type: 'vitals_warning',
            category: 'group',
            title: `${namePrefix}${isDanger ? 'Cảnh báo sinh hiệu nguy hiểm' : 'Cảnh báo sinh hiệu bất thường'}`,
            description: `Chỉ số đo lúc ${formatDateTimeVN(vitDate)} cần được theo dõi sát sao.`,
            timeLabel: formatSmartRelativeTimeVN(vitDate),
            icon: isDanger ? '🚨' : '⚠️',
            memberName: targetMemberName,
            isRead: readIds.includes(notifId),
            rawDate: vitDate,
            data: { vitalId: v.id },
          });
        });
      } catch (e) {
        console.warn('Lỗi tải thông báo sinh hiệu:', e);
      }

      try {
        // 4. Lộ trình điều trị thuốc (Treatment Roadmaps)
        const roadmaps = await treatmentService.getMemberRoadmaps(target.memberId);
        for (const rm of roadmaps) {
          if (rm.start_date === todayStr) {
            const notifId = `rm_start_${rm.id}`;
            if (!completedNotifIds.includes(notifId)) {
              aggregated.push({
                id: notifId,
                type: 'treatment_roadmap',
                category: 'reminders',
                title: `${namePrefix}🎉 [Bắt đầu đợt điều trị] ${rm.title}`,
                description: `Hôm nay là ngày bắt đầu phác đồ điều trị (${formatDateVN(rm.start_date)} - ${formatDateVN(rm.end_date)}). Vui lòng uống thuốc đúng liều và giờ quy định!`,
                timeLabel: 'Hôm nay',
                icon: '🚀',
                memberName: targetMemberName,
                isRead: readIds.includes(notifId),
                rawDate: new Date(),
                data: { roadmapId: rm.id },
              });
            }
          }

          if (rm.end_date === todayStr) {
            const notifId = `rm_end_${rm.id}`;
            if (!completedNotifIds.includes(notifId)) {
              aggregated.push({
                id: notifId,
                type: 'treatment_roadmap',
                category: 'reminders',
                title: `${namePrefix}🏁 [Hoàn thành lộ trình] ${rm.title}`,
                description: `Đợt điều trị đã hoàn tất theo kế hoạch. Hãy kiểm tra lại sức khỏe và tái khám theo chỉ định bác sĩ.`,
                timeLabel: 'Hôm nay',
                icon: '🏆',
                memberName: targetMemberName,
                isRead: readIds.includes(notifId),
                rawDate: new Date(),
                data: { roadmapId: rm.id },
              });
            }
          }

          if (rm.cycleStatus) {
            const cs = rm.cycleStatus;
            if (cs.phase === 'on' && cs.currentDayInCycle === 1) {
              const notifId = `rm_cycle_on_${rm.id}_${todayStr}`;
              if (!completedNotifIds.includes(notifId)) {
                aggregated.push({
                  id: notifId,
                  type: 'treatment_roadmap',
                  category: 'reminders',
                  title: `${namePrefix}🔄 [Kích hoạt chu kỳ mới] ${rm.title}`,
                  description: `Bắt đầu chu kỳ uống thuốc mới: Uống liên tục ${rm.cycle_days_on || 7} ngày trước đợt nghỉ tiếp theo.`,
                  timeLabel: 'Hôm nay',
                  icon: '💊',
                  memberName: targetMemberName,
                  isRead: readIds.includes(notifId),
                  rawDate: new Date(),
                  data: { roadmapId: rm.id },
                });
              }
            }
          }
        }
      } catch (e) {
        console.warn('Lỗi tải thông báo lộ trình điều trị:', e);
      }

      try {
        // 5. Sổ tiêm chủng (Vaccine Schedules)
        const res = await vaccineService.getMemberSchedule(target.memberId);
        const vaccines = res.vaccines || [];

        // Lấy thời điểm tạo tài khoản / tham gia nhóm gia đình / tạo hồ sơ tiêm chủng
        const famMember = families?.find((f) => f.member_id === target.memberId);
        const memberCreationDateStr =
          famMember?.joined_at ||
          (famMember as any)?.created_at ||
          (target.isSelf && ((user as any)?.created_at || (user as any)?.createdAt));

        let creationThreshold: number | null = null;
        if (memberCreationDateStr) {
          const d = new Date(memberCreationDateStr);
          if (!isNaN(d.getTime())) {
            creationThreshold = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
          }
        }

        // Chỉ hiển thị thông báo quá hạn đối với những mũi tiêm tính từ độ tuổi lúc tạo tài khoản trở về sau
        // Các mũi tiêm khuyến nghị thuộc về quá khứ trước khi dùng ứng dụng sẽ không phát thông báo nhắc nhở
        const overdueList = vaccines
          .filter((v: any) => {
            if (v.status !== 'overdue' || !v.scheduled_date) return false;

            const schedTime = new Date(v.scheduled_date).getTime();
            if (isNaN(schedTime)) return false;

            if (creationThreshold && schedTime < creationThreshold) {
              return false;
            }

            if (!creationThreshold && v.created_at) {
              const vCreated = new Date(v.created_at);
              if (!isNaN(vCreated.getTime())) {
                const vCreatedThreshold = new Date(vCreated.getFullYear(), vCreated.getMonth(), vCreated.getDate()).getTime();
                if (schedTime < vCreatedThreshold) {
                  return false;
                }
              }
            }

            return true;
          })
          .slice(0, 3);

        for (const v of overdueList) {
          const notifId = `vac_overdue_${v.id}`;
          if (!completedNotifIds.includes(notifId)) {
            const dateDisplay = formatDateVN(v.scheduled_date);
            aggregated.push({
              id: notifId,
              type: 'vaccine_schedule',
              category: 'medical',
              title: `${namePrefix}🚨 [Quá hạn tiêm chủng] ${v.vaccine_name}`,
              description: `Mũi tiêm ${v.dose_name}${dateDisplay ? ` (Khuyến nghị: ${dateDisplay})` : ''} đã quá hạn. Vui lòng cho ${targetMemberName} đi tiêm bổ sung.`,
              timeLabel: dateDisplay ? `Quá hạn (${dateDisplay})` : 'Quá hạn',
              icon: '💉',
              memberName: targetMemberName,
              isRead: readIds.includes(notifId),
              rawDate: v.scheduled_date ? new Date(v.scheduled_date) : new Date(),
              data: { vaccineId: v.id },
            });
          }
        }

        for (const v of vaccines) {
          if (v.status === 'completed' || v.status === 'overdue' || !v.scheduled_date) continue;
          const vDateStr = String(v.scheduled_date).slice(0, 10);

          if (vDateStr === tomorrowStr) {
            const notifId = `vac_tomorrow_${v.id}`;
            if (!completedNotifIds.includes(notifId)) {
              aggregated.push({
                id: notifId,
                type: 'vaccine_schedule',
                category: 'medical',
                title: `${namePrefix}💉 [Nhắc trước 1 ngày] Lịch tiêm: ${v.vaccine_name}`,
                description: `Ngày mai (${tomorrowDisplay}) có lịch tiêm mũi ${v.dose_name} phòng ${v.disease_prevented}. Hãy chuẩn bị sổ tiêm chủng.`,
                timeLabel: 'Ngày mai',
                icon: '🗓️',
                memberName: targetMemberName,
                isRead: readIds.includes(notifId),
                rawDate: tomorrow,
                data: { vaccineId: v.id },
              });
            }
          } else if (vDateStr === todayStr) {
            const notifId = `vac_today_${v.id}`;
            if (!completedNotifIds.includes(notifId)) {
              aggregated.push({
                id: notifId,
                type: 'vaccine_schedule',
                category: 'medical',
                title: `${namePrefix}💉 [Lịch tiêm hôm nay] ${v.vaccine_name}`,
                description: `Hôm nay là ngày khuyến nghị tiêm chủng mũi ${v.dose_name}. Sau khi tiêm xong hãy cập nhật sổ tiêm chủng.`,
                timeLabel: 'Hôm nay',
                icon: '🏥',
                memberName: targetMemberName,
                isRead: readIds.includes(notifId),
                rawDate: new Date(),
                data: { vaccineId: v.id },
              });
            }
          }
        }
      } catch (e) {
        console.warn('Lỗi tải thông báo tiêm chủng:', e);
      }
    }

    setMemberReminders(allReminders);

    try {
      // 6. Thông báo thành viên mới gia nhập nhóm gần đây
      if (families && families.length > 0) {
        const myJoinedAt = (selfMember as any)?.joined_at || (selfMember as any)?.joinedAt || (selfMember as any)?.created_at;
        const myJoinedDate = myJoinedAt ? new Date(myJoinedAt) : null;

        // 1. Thông báo cho chính người dùng khi tham gia nhóm gia đình thành công
        if (selfMember && selfMember.family_id && myJoinedDate && !isNaN(myJoinedDate.getTime())) {
          const myDiffMs = now.getTime() - myJoinedDate.getTime();
          // Hiển thị thông báo tham gia nhóm trong vòng 7 ngày
          if (myDiffMs >= 0 && myDiffMs <= 7 * 24 * 60 * 60 * 1000) {
            const myNotifId = `my_joined_${selfMember.family_id}_${selfMember.member_id}`;
            if (!completedNotifIds.includes(myNotifId)) {
              aggregated.push({
                id: myNotifId,
                type: 'group_info',
                category: 'group',
                title: `🎉 Bạn đã tham gia nhóm ${selfMember.family_name || 'gia đình'}`,
                description: `Bạn đã tham gia thành công vào nhóm "${selfMember.family_name || 'Gia đình'}" với vai trò ${selfMember.relationship || (selfMember.role === 'owner' ? 'Trưởng nhóm' : 'Thành viên')}.`,
                timeLabel: formatSmartRelativeTimeVN(myJoinedDate),
                icon: '🎉',
                memberName: selfMember.display_name || 'Tôi',
                isRead: readIds.includes(myNotifId),
                rawDate: myJoinedDate,
                data: { familyId: selfMember.family_id },
              });
            }
          }
        }

        // 2. Thông báo khi có thành viên KHÁC mới tham gia nhóm
        families.forEach((mem) => {
          const joinedAt = (mem as any).joined_at || (mem as any).joinedAt || (mem as any).created_at;
          if (!joinedAt) return;
          const memDate = new Date(joinedAt);
          if (isNaN(memDate.getTime())) return;
          const diffMs = now.getTime() - memDate.getTime();
          if (diffMs > 7 * 24 * 60 * 60 * 1000 || diffMs < 0) return;
          // Bỏ qua chính bản thân mình
          if (mem.member_id === selfMember?.member_id || (mem.user_id && mem.user_id === user?.id)) return;

          // QUAN TRỌNG: Chỉ hiện thông báo "Thành viên mới gia nhập" nếu thành viên này gia nhập SAU KHI chính người dùng đã ở trong nhóm.
          // Tránh bị ngược: người mới vào lại thấy người cũ trong nhóm là "vừa tham gia nhóm của bạn".
          if (myJoinedDate && !isNaN(myJoinedDate.getTime()) && selfMember?.role !== 'owner') {
            if (memDate.getTime() < myJoinedDate.getTime() - 60000) {
              return;
            }
          }

          const notifId = `mem_joined_${mem.member_id}`;
          if (completedNotifIds.includes(notifId)) return;

          aggregated.push({
            id: notifId,
            type: 'new_member',
            category: 'group',
            title: `Thành viên mới: ${mem.display_name}`,
            description: `${mem.display_name} vừa tham gia nhóm với vai trò ${mem.relationship || mem.role}.`,
            timeLabel: formatSmartRelativeTimeVN(memDate),
            icon: '👋',
            memberName: mem.display_name || 'Gia đình',
            isRead: readIds.includes(notifId),
            rawDate: memDate,
            data: { memberId: mem.member_id },
          });
        });
      }
    } catch (e) {
      console.warn('Lỗi tải thông báo gia đình:', e);
    }

    // Kiểm tra các tín hiệu cảnh báo cấp cứu SOS đang hoạt động trong gia đình
    if (activeMember?.familyId) {
      try {
        const sosAlerts = await emergencyService.getActiveAlerts(activeMember.familyId);
        if (Array.isArray(sosAlerts) && sosAlerts.length > 0) {
          for (const alert of sosAlerts) {
            const notifId = `sos_${alert.alertId || alert.triggeredAt}`;
            const mapUrl =
              alert.mapUrl ||
              (alert.location
                ? `https://www.google.com/maps/dir/?api=1&destination=${alert.location.latitude},${alert.location.longitude}`
                : undefined);
            aggregated.push({
              id: notifId,
              type: 'sos_emergency',
              category: 'group',
              title: `🚨 BÁO ĐỘNG SOS: ${alert.senderName || 'Người thân'}`,
              description: `Vị trí: ${alert.location?.address || 'Đã định vị GPS'}. Chạm vào để mở Google Maps dẫn đường ngay!`,
              timeLabel: formatSmartRelativeTimeVN(new Date(alert.triggeredAt || Date.now())),
              icon: '🚨',
              memberName: alert.senderName,
              isRead: readIds.includes(notifId),
              rawDate: new Date(alert.triggeredAt || Date.now()),
              data: {
                mapUrl,
                alert,
              },
            });
          }
        }
      } catch (err) {}
    }

    // Lọc trùng lặp id
    const seenIds = new Set<string>();
    const uniqueList = aggregated.filter((item) => {
      if (seenIds.has(item.id)) return false;
      seenIds.add(item.id);
      return true;
    });

    // Sắp xếp thông minh & gọn gàng:
    // 1. Chưa đọc lên trước đã đọc
    // 2. Mức độ ưu tiên khẩn cấp
    // 3. Thời gian mới nhất lên đầu
    uniqueList.sort((a, b) => {
      if (!a.isRead && b.isRead) return -1;
      if (a.isRead && !b.isRead) return 1;

      const getPriority = (item: AppNotification) => {
        if (item.type === 'sos_emergency') return 10;
        if (item.type === 'vitals_warning') return 4;
        if (item.type === 'reminder_due' && item.timeLabel.includes('Hôm nay')) return 3;
        if (item.type === 'vaccine_schedule' && item.timeLabel.includes('Hôm nay')) return 3;
        if (item.timeLabel.includes('Ngày mai')) return 2;
        return 0;
      };

      const prioDiff = getPriority(b) - getPriority(a);
      if (prioDiff !== 0) return prioDiff;

      const timeA = a.rawDate ? new Date(a.rawDate).getTime() : 0;
      const timeB = b.rawDate ? new Date(b.rawDate).getTime() : 0;
      return timeB - timeA;
    });

    setNotifications(uniqueList);
    setLoading(false);
  }, [activeMember, families, selfMember, user?.id, readIds, completedNotifIds]);

  useEffect(() => {
    refreshNotifications();
    const syncInterval = setInterval(() => {
      refreshNotifications();
    }, 8000);
    return () => clearInterval(syncInterval);
  }, [refreshNotifications]);

  // TỰ ĐỘNG RUNG VÀ ĐỔ CHUÔNG BÁO THỨC Y TẾ KHI TỚI GIỜ (TỰ ĐỘNG RUNG CHUÔNG, KHÔNG CẦN BẤM)
  useEffect(() => {
    const checkAndTriggerAutoAlarm = () => {
      // Nếu đang có chuông báo đang đổ thì không đè chuông mới
      if (activeAlarm) return;

      const now = new Date();
      const currentHours = now.getHours();
      const currentMinutes = now.getMinutes();
      const nowTotalMin = currentHours * 60 + currentMinutes;
      const todayYMD = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

      // Duyệt qua tất cả lịch nhắc của thành viên đang chọn
      for (const rem of memberReminders) {
        if (rem.is_active === false) continue;

        if (!isReminderActiveOnDate(rem, now)) continue;

        const times = rem.reminder_times || [];

        for (const timeStr of times) {
          const shortTime = timeStr.length >= 5 ? timeStr.substring(0, 5) : timeStr;
          const [shStr, smStr] = shortTime.split(':');
          const sh = parseInt(shStr, 10);
          const sm = parseInt(smStr, 10);
          if (isNaN(sh) || isNaN(sm)) continue;

          const schedTotalMin = sh * 60 + sm;
          const diffMin = nowTotalMin - schedTotalMin;

          const notifId = `rem_${rem.id}_${shortTime}`;
          const alarmKey = `${notifId}_${todayYMD}_${shortTime}`;

          // Nếu đã hoàn thành trong phiên hoặc đã rung chuông cho khung giờ này hôm nay -> Bỏ qua
          if (completedNotifIds.includes(notifId) || alarmedKeysRef.current.has(alarmKey)) continue;

          // Kiểm tra xem lịch nhắc này hôm nay đã hoàn tất ở backend chưa
          const isDoneToday = (rem.recent_logs || []).some((log) => {
            if (log.status !== 'completed' && log.status !== 'skipped') return false;
            const logTime = log.scheduled_time || log.action_time || '';
            return logTime.includes(todayYMD) && (logTime.includes(shortTime) || shortTime.startsWith(logTime.substring(11, 16)));
          });
          if (isDoneToday) continue;

          // Tự động kích hoạt nếu đúng phút hiện tại hoặc vừa đến hạn trong vòng 10 phút qua
          if (diffMin >= 0 && diffMin <= 10) {
            alarmedKeysRef.current.add(alarmKey);

            const remMemberId = (rem as any).family_member_id || (rem as any).familyMemberId;
            const remMember = families?.find((f) => f.member_id === remMemberId);
            const isMed = rem.reminder_type === 'medication';
            const alarmPayload = {
              id: notifId,
              reminderId: rem.id,
              title: rem.title,
              time: shortTime,
              type: rem.reminder_type || 'medication',
              dosage: rem.notes || (isMed ? 'Đã đến giờ uống thuốc theo đơn' : 'Đã đến giờ thực hiện'),
              memberName: remMember?.display_name || selfMember?.display_name || 'Bạn',
            };

            // 1. Kích hoạt thông báo thẳng ra màn hình như báo thức
            setActiveAlarm(alarmPayload);

            // 2. Gửi thông báo hệ thống ra màn hình chính của thiết bị
            sendReminderSystemNotification({
              title: `⏰ [Báo thức y tế] ${rem.title}`,
              body: `Đã đến giờ ${shortTime}: ${alarmPayload.dosage}`,
              reminderId: rem.id,
            });
            break;
          }
        }
      }
    };

    // Quét kiểm tra liên tục mỗi 5 giây
    const intervalTimer = setInterval(checkAndTriggerAutoAlarm, 5000);
    // Chạy kiểm tra ngay khi mở ứng dụng hoặc khi danh sách lịch nhắc cập nhật
    checkAndTriggerAutoAlarm();

    return () => clearInterval(intervalTimer);
  }, [memberReminders, activeAlarm, completedNotifIds, activeMember]);

  const markAsRead = (id: string) => {
    setReadIds((prev) => {
      const updated = prev.includes(id) ? prev : [...prev, id];
      storage.setItem(READ_IDS_KEY, JSON.stringify(updated));
      return updated;
    });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
  };

  const markAllAsRead = () => {
    const allIds = notifications.map((n) => n.id);
    setReadIds((prev) => {
      const merged = Array.from(new Set([...prev, ...allIds]));
      storage.setItem(READ_IDS_KEY, JSON.stringify(merged));
      return merged;
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const completeReminderNotif = async (notifId: string, reminderId: string, scheduledTimeStr: string, status: 'completed' | 'skipped' = 'completed') => {
    setCompletedNotifIds((prev) => {
      const updated = prev.includes(notifId) ? prev : [...prev, notifId];
      storage.setItem(COMPLETED_IDS_KEY, JSON.stringify(updated));
      return updated;
    });
    setNotifications((prev) => prev.filter((n) => n.id !== notifId));

    try {
      const now = new Date();
      const todayYMD = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const timeClean = scheduledTimeStr.length === 5 ? `${scheduledTimeStr}:00` : scheduledTimeStr;
      const fullScheduledTime = `${todayYMD}T${timeClean}`;
      await remindersService.logReminderAction(reminderId, fullScheduledTime, status);
    } catch (e) {
      console.warn('Lỗi ghi nhận hành động lịch nhắc từ thông báo:', e);
    }
  };

  const dismissNotification = (id: string) => {
    setCompletedNotifIds((prev) => {
      const updated = prev.includes(id) ? prev : [...prev, id];
      storage.setItem(COMPLETED_IDS_KEY, JSON.stringify(updated));
      return updated;
    });
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const triggerAlarm = (data: any) => {
    if (data?.reminderId && data?.title) {
      sendReminderSystemNotification({
        title: data.title,
        body: `Đến giờ ${data.time || 'hôm nay'} - ${data.dosage || 'Vui lòng xác nhận'}`,
        reminderId: data.reminderId,
      });
    }
    setActiveAlarm(data);
  };

  const closeAlarm = () => {
    setActiveAlarm(null);
  };

  const checkInAlarm = async (data: any, status: 'completed' | 'skipped' = 'completed') => {
    if (data?.reminderId) {
      const now = new Date();
      const todayYMD = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const timeClean = (data.time || '08:00').substring(0, 5) + ':00';
      const fullScheduledTime = `${todayYMD}T${timeClean}`;
      const shortTime = (data.time || '08:00').substring(0, 5);

      // Đánh dấu alarmKey đã xử lý để không trigger lại trong ngày
      const alarmKey = `${data.id}_${todayYMD}_${shortTime}`;
      alarmedKeysRef.current.add(alarmKey);

      try {
        await remindersService.logReminderAction(data.reminderId, fullScheduledTime, status);
      } catch (e) {
        console.warn('Lỗi ghi nhận trạng thái lịch nhắc từ báo thức:', e);
      }

      // Ẩn khỏi danh sách thông báo
      if (data.id) {
        dismissNotification(data.id);
      }
    }
    setActiveAlarm(null);
    await refreshNotifications();
  };

  const skipAlarm = async (data: any) => {
    // Bỏ qua = ghi nhận 'skipped' vào DB giống như checkInAlarm
    await checkInAlarm(data, 'skipped');
  };

  const snoozeAlarm = (data: any) => {
    // Tắt alarm ngay
    setActiveAlarm(null);

    if (!data) return;

    // Block auto-trigger trong vòng 11 phút để tránh báo lại ngay
    const now = new Date();
    const todayYMD = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const shortTime = (data.time || '08:00').substring(0, 5);
    const snoozeBlockKey = `${data.id}_${todayYMD}_${shortTime}_snooze`;
    alarmedKeysRef.current.add(snoozeBlockKey);
    // Dùng alarmKey gốc để block auto-trigger trong 10 phút
    const originalAlarmKey = `${data.id}_${todayYMD}_${shortTime}`;
    alarmedKeysRef.current.add(originalAlarmKey);

    // Sau 10 phút: xóa block key để auto-trigger hoạt động lại, rồi hiện alarm
    setTimeout(() => {
      // Xóa block để alarm có thể trigger lại
      alarmedKeysRef.current.delete(originalAlarmKey);
      alarmedKeysRef.current.delete(snoozeBlockKey);

      // Gửi system notification ra màn hình chính (nếu app đang ở màn hình chính/khoá)
      if (data?.reminderId && data?.title) {
        sendReminderSystemNotification({
          title: `⏰ [Báo lại sau 10 phút] ${data.title}`,
          body: `Đã đến giờ nhắc lại sau 10 phút (${data.time || 'lịch nhắc'}) - ${data.dosage || 'Vui lòng xác nhận'}`,
          reminderId: data.reminderId,
        });
      }

      // Hiện thông báo thẳng ra màn hình như báo thức
      setActiveAlarm({ ...data, _snoozed: true });
    }, 10 * 60 * 1000);
  };

  const addAppNotification = useCallback((notif: AppNotification) => {
    setNotifications((prev) => [notif, ...prev.filter((n) => n.id !== notif.id)]);
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        showModal,
        activeCategory,
        setActiveCategory,
        openModal: () => setShowModal(true),
        closeModal: () => setShowModal(false),
        refreshNotifications,
        addAppNotification,
        markAsRead,
        markAllAsRead,
        completeReminderNotif,
        dismissNotification,
        activeAlarm,
        triggerAlarm,
        closeAlarm,
        checkInAlarm,
        skipAlarm,
        snoozeAlarm,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};
