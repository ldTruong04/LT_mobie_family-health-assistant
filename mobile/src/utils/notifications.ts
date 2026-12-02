import { Platform } from 'react-native';
import { Reminder } from '../types';
import { isReminderActiveOnDate } from './datetime';

let Notifications: any = null;
try {
  Notifications = require('expo-notifications');
  if (Notifications && Notifications.setNotificationHandler) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  }
} catch (e) {
  console.log('expo-notifications module not loaded, using fallback notification handler');
}

// Khởi tạo kênh thông báo Android với độ ưu tiên cao nhất (Báo thức, Rung, Âm thanh lớn)
export const initNotificationChannels = async () => {
  if (Platform.OS === 'android' && Notifications?.setNotificationChannelAsync) {
    try {
      await Notifications.setNotificationChannelAsync('medical-reminders', {
        name: 'Báo thức & Nhắc nhở y tế',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 500, 200, 500],
        lightColor: '#10B981',
        sound: 'default',
        enableVibrate: true,
        showBadge: true,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility?.PUBLIC ?? 1,
        bypassDnd: true,
      });
    } catch (e) {
      console.warn('Lỗi khởi tạo kênh thông báo Android:', e);
    }
  }
};

// 1. Đăng ký quyền thông báo & lấy Token FCM
export const registerForPushNotificationsAsync = async (): Promise<string | null> => {
  if (Platform.OS === 'web' || !Notifications) return null;

  try {
    await initNotificationChannels();
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.warn('Người dùng chưa cấp quyền nhận thông báo.');
      return null;
    }

    const tokenData = await Notifications.getExpoPushTokenAsync();
    return tokenData.data;
  } catch (error) {
    console.warn('Lỗi lấy push token thông báo:', error);
    return null;
  }
};

// 2. Đặt lịch thông báo nhắc uống thuốc Offline (Local Notification)
export const scheduleMedicationReminder = async ({
  title,
  body,
  hour,
  minute,
  reminderId,
}: {
  title: string;
  body: string;
  hour: number;
  minute: number;
  reminderId?: string;
}): Promise<string | null> => {
  if (Platform.OS === 'web' || !Notifications) return null;

  try {
    await initNotificationChannels();
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: `⏰ ${title}`,
        body: body,
        sound: true,
        priority: Notifications.AndroidNotificationPriority?.MAX,
        channelId: 'medical-reminders',
        data: reminderId ? { reminderId } : {},
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes?.DAILY,
        hour,
        minute,
      },
    });
    return id;
  } catch (error) {
    console.warn('Lỗi lên lịch nhắc nhở:', error);
    return null;
  }
};

// 3. Gửi thông báo cảnh báo tức thì khi sinh hiệu vượt ngưỡng
export const sendVitalWarningNotification = async ({
  title,
  body,
}: {
  title: string;
  body: string;
}): Promise<void> => {
  // Web Notification fallback
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        if (Notification.permission === 'granted') {
          new Notification(`🚨 ${title}`, { body });
        }
      } catch {}
    }
    return;
  }

  if (!Notifications) return;

  try {
    await initNotificationChannels();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `🚨 ${title}`,
        body: body,
        sound: true,
        priority: Notifications.AndroidNotificationPriority?.MAX,
        channelId: 'medical-reminders',
      },
      trigger: null,
    });
  } catch (error) {
    console.warn('Lỗi gửi cảnh báo sinh hiệu:', error);
  }
};

// 3b. Gửi thông báo khi có thành viên mới tham gia nhóm gia đình
export const sendNewMemberNotification = async ({
  title,
  body,
  data,
}: {
  title: string;
  body: string;
  data?: any;
}): Promise<void> => {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        if (Notification.permission === 'granted') {
          new Notification(title, { body });
        }
      } catch {}
    }
    return;
  }

  if (!Notifications) return;

  try {
    await initNotificationChannels();
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        priority: Notifications.AndroidNotificationPriority?.HIGH,
        channelId: 'medical-reminders',
        data,
      },
      trigger: null,
    });
  } catch (error) {
    console.warn('Lỗi gửi thông báo thành viên mới:', error);
  }
};

/** Đồng bộ nhắc tiêm cục bộ trên thiết bị của người chăm sóc chính. */
export const syncVaccineReminders = async (
  vaccines: Array<{ id: string; vaccine_name: string; dose_name: string; scheduled_date: string; status: string; target_age_group?: string; advance_alert_days?: number }>,
  memberName: string,
  memberId: string,
): Promise<void> => {
  if (Platform.OS === 'web' || !Notifications) return;
  try {
    await initNotificationChannels();
    const permission = await Notifications.getPermissionsAsync();
    if (permission.status !== 'granted') return;

    const existing = await Notifications.getAllScheduledNotificationsAsync();
    for (const notification of existing) {
      if (notification.content?.data?.kind === 'vaccine-reminder' && notification.content?.data?.memberId === memberId) {
        await Notifications.cancelScheduledNotificationAsync(notification.identifier);
      }
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const items = vaccines
      .filter((v) => v.status !== 'completed' && !/lựa chọn|dịch vụ|tham khảo|không phải lịch thường quy/i.test(v.target_age_group || ''))
      .map((v) => ({ ...v, due: new Date(`${v.scheduled_date.slice(0, 10)}T09:00:00`) }))
      .filter((v) => !Number.isNaN(v.due.getTime()) && v.due.getTime() >= today.getTime() && v.due.getTime() <= today.getTime() + 180 * 86400000);

    for (const v of items) {
      const daysBefore = Math.max(1, Math.min(v.advance_alert_days ?? 3, 30));
      const remind = new Date(v.due);
      remind.setDate(remind.getDate() - daysBefore);
      const points = [remind, v.due].filter((d) => d.getTime() > Date.now());
      for (const [i, date] of points.entries()) {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: i === 0 ? 'Sắp đến lịch tiêm' : 'Hôm nay đến lịch tiêm',
            body: `${memberName}: ${v.vaccine_name} — ${v.dose_name}`,
            sound: true,
            channelId: 'medical-reminders',
            data: { kind: 'vaccine-reminder', vaccineId: v.id, memberId },
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
        });
      }
    }
  } catch (error) {
    console.warn('Lỗi đồng bộ nhắc lịch tiêm:', error);
  }
};

/** Đồng bộ tất cả lịch nhắc của thành viên lên thanh thông báo hệ thống thiết bị (Android & iOS). */
export const syncMemberRemindersToSystem = async (
  reminders: Reminder[],
  memberName: string
): Promise<void> => {
  if (Platform.OS === 'web' || !Notifications) return;

  try {
    await initNotificationChannels();
    const permission = await Notifications.getPermissionsAsync();
    let isGranted = permission.status === 'granted';
    if (!isGranted) {
      const req = await Notifications.requestPermissionsAsync();
      isGranted = req.status === 'granted';
    }
    if (!isGranted) return;

    // Hủy các lịch nhắc cục bộ đã lên trước đó
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const notif of scheduled) {
      if (notif.content?.data?.kind === 'member-reminder') {
        await Notifications.cancelScheduledNotificationAsync(notif.identifier);
      }
    }

    const now = new Date();
    const nowTime = now.getTime();

    for (const rem of reminders) {
      if (rem.is_active === false) continue;
      const times = rem.reminder_times || [];
      if (times.length === 0) continue;

      const isMed = rem.reminder_type === 'medication';
      const typeLabel = isMed
        ? '💊 Lịch uống thuốc'
        : rem.reminder_type === 'vital_check'
        ? '📊 Lịch đo chỉ số'
        : rem.reminder_type === 'checkup' || rem.reminder_type === 'appointment'
        ? '🩺 Lịch khám bệnh'
        : '⏰ Lịch nhắc y tế';

      // Lên lịch cho 7 ngày tới trên hệ điều hành thiết bị
      for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
        const targetDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
        if (!isReminderActiveOnDate(rem, targetDay)) continue;

        for (const timeStr of times) {
          const shortTime = timeStr.length >= 5 ? timeStr.substring(0, 5) : timeStr;
          const [hStr, mStr] = shortTime.split(':');
          const h = parseInt(hStr, 10);
          const m = parseInt(mStr, 10);
          if (isNaN(h) || isNaN(m)) continue;

          const scheduleDate = new Date(targetDay.getFullYear(), targetDay.getMonth(), targetDay.getDate(), h, m, 0);

          // Chỉ lên lịch cho các mốc thời gian sắp tới (ít nhất 30 giây sau hiện tại)
          if (scheduleDate.getTime() <= nowTime + 30000) continue;

          await Notifications.scheduleNotificationAsync({
            content: {
              title: `${typeLabel}: ${rem.title}`,
              body: `Đã đến giờ ${shortTime}: ${rem.notes || 'Vui lòng thực hiện và xác nhận'} (${memberName})`,
              sound: true,
              priority: Notifications.AndroidNotificationPriority?.MAX,
              channelId: 'medical-reminders',
              data: {
                kind: 'member-reminder',
                reminderId: rem.id,
                scheduledTime: shortTime,
                title: rem.title,
                notes: rem.notes,
                memberName,
              },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: scheduleDate,
            },
          });
        }
      }
    }
  } catch (error) {
    console.warn('Lỗi đồng bộ lịch nhắc lên thanh thông báo thiết bị:', error);
  }
};

export const requestLocalNotificationPermission = async (): Promise<boolean> => {
  // Hỗ trợ xin quyền thông báo trên Web Desktop & Mobile Web
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        if (Notification.permission === 'granted') return true;
        const res = await Notification.requestPermission();
        return res === 'granted';
      } catch (e) {
        console.warn('Lỗi xin quyền thông báo web:', e);
        return false;
      }
    }
    return false;
  }

  if (!Notifications) return false;
  try {
    await initNotificationChannels();
    const current = await Notifications.getPermissionsAsync();
    const result = current.status === 'granted' ? current : await Notifications.requestPermissionsAsync();
    return result.status === 'granted';
  } catch (error) {
    console.warn('Lỗi xin quyền thông báo:', error);
    return false;
  }
};

// 4. Gửi thông báo hệ thống ra màn hình chính thiết bị (đầy đủ cho Mobile & Web)
export const sendReminderSystemNotification = async ({
  title,
  body,
  reminderId,
  data,
}: {
  title: string;
  body: string;
  reminderId?: string;
  data?: any;
}): Promise<void> => {
  // Gửi thông báo trên Web (màn hình chính máy tính/điện thoại duyệt web)
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        if (Notification.permission === 'granted') {
          const notif = new Notification(title, {
            body,
            icon: '/favicon.ico',
            tag: reminderId || 'reminder',
          });
          notif.onclick = () => {
            window.focus();
            notif.close();
          };
        } else if (Notification.permission !== 'denied') {
          Notification.requestPermission().then((perm) => {
            if (perm === 'granted') {
              const notif = new Notification(title, {
                body,
                icon: '/favicon.ico',
                tag: reminderId || 'reminder',
              });
              notif.onclick = () => {
                window.focus();
                notif.close();
              };
            }
          });
        }
      } catch (e) {
        console.warn('Lỗi gửi Web Notification:', e);
      }
    }
    return;
  }

  // Gửi thông báo hệ thống ra màn hình chính trên Android & iOS
  if (!Notifications) return;

  try {
    await initNotificationChannels();
    const permission = await Notifications.getPermissionsAsync();
    let isGranted = permission.status === 'granted';
    if (!isGranted) {
      const req = await Notifications.requestPermissionsAsync();
      isGranted = req.status === 'granted';
    }
    if (!isGranted) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        priority: Notifications.AndroidNotificationPriority?.MAX,
        channelId: 'medical-reminders',
        data: data ? data : (reminderId ? { reminderId } : {}),
      },
      trigger: null,
    });
  } catch (error) {
    console.warn('Lỗi gửi thông báo hệ thống cho lịch nhắc:', error);
  }
};

// Lắng nghe khi người dùng chạm vào thông báo trên màn hình chính
export const subscribeNotificationClick = (callback: (data: any) => void) => {
  if (Platform.OS === 'web' || !Notifications?.addNotificationResponseReceivedListener) {
    return () => {};
  }
  try {
    const subscription = Notifications.addNotificationResponseReceivedListener((response: any) => {
      const data = response?.notification?.request?.content?.data;
      if (data) {
        callback(data);
      }
    });
    return () => {
      subscription.remove();
    };
  } catch {
    return () => {};
  }
};
