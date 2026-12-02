/**
 * Utility functions for Vietnamese Date & Time formatting (UTC+7 / Asia/Ho_Chi_Minh)
 * Chuẩn định dạng: giờ:phút:giây ngày tháng năm
 */

export const parseVietnamDate = (dateInput?: string | Date | number | null): Date | null => {
  if (!dateInput) return null;
  if (dateInput instanceof Date) {
    return isNaN(dateInput.getTime()) ? null : dateInput;
  }
  const str = String(dateInput).trim();
  if (!str) return null;
  // 1. Nếu chuỗi có định dạng DD/MM/YYYY HH:mm(:ss)?
  const dmyTimeMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
  if (dmyTimeMatch) {
    return new Date(
      Number(dmyTimeMatch[3]),
      Number(dmyTimeMatch[2]) - 1,
      Number(dmyTimeMatch[1]),
      Number(dmyTimeMatch[4]),
      Number(dmyTimeMatch[5]),
      dmyTimeMatch[6] ? Number(dmyTimeMatch[6]) : 0
    );
  }

  // 2. Nếu chuỗi CHỈ CÓ ngày (không có phần giờ phút) -> dùng 12:00 để tránh trôi ngày do lệch múi giờ
  const ymdOnlyMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (ymdOnlyMatch) {
    return new Date(Number(ymdOnlyMatch[1]), Number(ymdOnlyMatch[2]) - 1, Number(ymdOnlyMatch[3]), 12, 0, 0);
  }

  const dmyOnlyMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmyOnlyMatch) {
    return new Date(Number(dmyOnlyMatch[3]), Number(dmyOnlyMatch[2]) - 1, Number(dmyOnlyMatch[1]), 12, 0, 0);
  }

  // 3. Chuỗi ISO hoặc timestamp tiêu chuẩn đầy đủ thời gian (VD: 2026-10-21T14:35:00.000Z)
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
};

export const getVietnamDate = (dateInput?: string | Date | number | null): Date => {
  const parsed = parseVietnamDate(dateInput);
  return parsed || new Date();
};

/**
 * Định dạng: HH:mm DD/MM/YYYY (Ví dụ: 11:16 03/10/2026)
 */
export const formatDateTimeVN = (dateInput?: string | Date | number | null): string => {
  if (!dateInput) return '';
  const d = parseVietnamDate(dateInput);
  if (!d) return '';

  try {
    const formatter = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour12: false,
    });
    return formatter.format(d).replace(',', '');
  } catch (e) {
    const utc = d.getTime() + d.getTimezoneOffset() * 60000;
    const vnDate = new Date(utc + 7 * 3600000);
    const hh = String(vnDate.getHours()).padStart(2, '0');
    const mm = String(vnDate.getMinutes()).padStart(2, '0');
    const DD = String(vnDate.getDate()).padStart(2, '0');
    const MM = String(vnDate.getMonth() + 1).padStart(2, '0');
    const YYYY = vnDate.getFullYear();
    return `${hh}:${mm} ${DD}/${MM}/${YYYY}`;
  }
};

/**
 * Định dạng có từ nối: HH:mm ngày DD/MM/YYYY (Ví dụ: 11:16 ngày 03/10/2026)
 */
export const formatDateTimeVNWithText = (dateInput?: string | Date | number | null): string => {
  if (!dateInput) return '';
  const d = parseVietnamDate(dateInput);
  if (!d) return '';

  try {
    const timeFormatter = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    return `${timeFormatter.format(d)} ngày ${dateFormatter.format(d)}`;
  } catch (e) {
    const utc = d.getTime() + d.getTimezoneOffset() * 60000;
    const vnDate = new Date(utc + 7 * 3600000);
    const hh = String(vnDate.getHours()).padStart(2, '0');
    const mm = String(vnDate.getMinutes()).padStart(2, '0');
    const DD = String(vnDate.getDate()).padStart(2, '0');
    const MM = String(vnDate.getMonth() + 1).padStart(2, '0');
    const YYYY = vnDate.getFullYear();
    return `${hh}:${mm} ngày ${DD}/${MM}/${YYYY}`;
  }
};

/**
 * Định dạng chỉ ngày: DD/MM/YYYY (Ví dụ: 03/10/2026)
 */
export const formatDateVN = (dateInput?: string | Date | number | null): string => {
  if (!dateInput) return '';
  const d = parseVietnamDate(dateInput);
  if (!d) return '';

  try {
    const formatter = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    return formatter.format(d);
  } catch (e) {
    const utc = d.getTime() + d.getTimezoneOffset() * 60000;
    const vnDate = new Date(utc + 7 * 3600000);
    const DD = String(vnDate.getDate()).padStart(2, '0');
    const MM = String(vnDate.getMonth() + 1).padStart(2, '0');
    const YYYY = vnDate.getFullYear();
    return `${DD}/${MM}/${YYYY}`;
  }
};

/**
 * Định dạng ngày chi tiết: ngày DD tháng MM, YYYY (Ví dụ: ngày 15 tháng 05, 1982)
 */
export const formatDateVNDetailed = (dateInput?: string | Date | number | null): string => {
  if (!dateInput) return '';
  const d = parseVietnamDate(dateInput);
  if (!d) return '';

  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `ngày ${pad(d.getDate())} tháng ${pad(d.getMonth() + 1)}, ${d.getFullYear()}`;
};

/**
 * Định dạng chỉ giờ: HH:mm (Ví dụ: 11:16)
 */
export const formatTimeVN = (dateInput?: string | Date | number | null): string => {
  if (!dateInput) return '';
  const d = parseVietnamDate(dateInput);
  if (!d) return '';

  try {
    const formatter = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return formatter.format(d);
  } catch (e) {
    const utc = d.getTime() + d.getTimezoneOffset() * 60000;
    const vnDate = new Date(utc + 7 * 3600000);
    const hh = String(vnDate.getHours()).padStart(2, '0');
    const mm = String(vnDate.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
};

/**
 * Định dạng giờ ngắn: HH:mm (Ví dụ: 11:16)
 */
export const formatTimeShortVN = (dateInput?: string | Date | number | null): string => {
  if (!dateInput) return '';
  const d = parseVietnamDate(dateInput);
  if (!d) return '';

  try {
    const formatter = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return formatter.format(d);
  } catch (e) {
    const utc = d.getTime() + d.getTimezoneOffset() * 60000;
    const vnDate = new Date(utc + 7 * 3600000);
    const hh = String(vnDate.getHours()).padStart(2, '0');
    const mm = String(vnDate.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
};

/**
 * Định dạng thời gian linh hoạt cho thông báo & nội dung:
 * - Thời gian < 24 giờ: Hiển thị dạng thời gian tương đối (ví dụ: "Vừa xong", "15 phút trước", "2 giờ trước", "5 giờ trước")
 * - Thời gian ≥ 24 giờ (Hơn 1 ngày): Chuyển sang định dạng ngày tháng năm cụ thể (ví dụ: "DD/MM/YYYY" hoặc "DD/MM/YYYY HH:mm")
 */
export const formatSmartRelativeTimeVN = (
  dateInput?: string | Date | number | null,
  includeTimeIfAbsolute: boolean = false
): string => {
  if (!dateInput) return '';
  const d = parseVietnamDate(dateInput);
  if (!d) return '';

  const now = new Date();
  const diffMs = now.getTime() - d.getTime();

  // Nếu thời điểm là trong tương lai
  if (diffMs < 0) {
    const diffFutureMs = Math.abs(diffMs);
    if (diffFutureMs < 60 * 1000) return 'Vừa xong';
    if (diffFutureMs < 60 * 60 * 1000) {
      const minutes = Math.floor(diffFutureMs / (60 * 1000));
      return `sau ${minutes} phút`;
    }
    if (diffFutureMs < 24 * 60 * 60 * 1000) {
      const hours = Math.floor(diffFutureMs / (60 * 60 * 1000));
      return `sau ${hours} giờ`;
    }
    return formatDateVN(d);
  }

  // < 24 giờ: Thời gian tương đối
  const ONE_MINUTE = 60 * 1000;
  const ONE_HOUR = 60 * ONE_MINUTE;
  const ONE_DAY = 24 * ONE_HOUR;

  if (diffMs < ONE_MINUTE) {
    return 'Vừa xong';
  }

  if (diffMs < ONE_HOUR) {
    const minutes = Math.floor(diffMs / ONE_MINUTE);
    return `${minutes} phút trước`;
  }

  if (diffMs < ONE_DAY) {
    const hours = Math.floor(diffMs / ONE_HOUR);
    return `${hours} giờ trước`;
  }

  // ≥ 24 giờ (Hơn 1 ngày): Định dạng ngày tháng năm cụ thể DD/MM/YYYY hoặc DD/MM/YYYY HH:mm
  if (includeTimeIfAbsolute) {
    return formatDateTimeVN(d);
  }
  return formatDateVN(d);
};

export interface ReminderDateRange {
  startDate?: Date;
  endDate?: Date;
}

const toCalendarDate = (d: Date): Date =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);

const calendarKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const getReminderDateRange = (rem: any): ReminderDateRange => {
  if (!rem) return {};
  let startDate: Date | undefined = undefined;
  let endDate: Date | undefined = undefined;

  const parsedStart = parseVietnamDate(rem.start_date || rem.startDate);
  if (parsedStart) startDate = toCalendarDate(parsedStart);

  const parsedEnd = parseVietnamDate(rem.end_date || rem.endDate);
  if (parsedEnd) endDate = toCalendarDate(parsedEnd);

  if (rem.notes) {
    const match = rem.notes.match(/\[Hạn:\s*([^~\]\s]+)(?:\s*~\s*([^\]\s]+))?\]/);
    if (match) {
      const sStr = match[1]?.trim();
      const eStr = match[2]?.trim();
      if (sStr && sStr !== 'Hôm nay' && !startDate) {
        const p = parseVietnamDate(sStr);
        if (p) startDate = toCalendarDate(p);
      }
      if (eStr && !endDate) {
        const p = parseVietnamDate(eStr);
        if (p) endDate = toCalendarDate(p);
      }
    }
  }

  if (!startDate && rem.created_at) {
    const created = new Date(rem.created_at);
    if (!isNaN(created.getTime())) startDate = toCalendarDate(created);
  }

  return { startDate, endDate };
};

export const isDateWithinRange = (targetDate: Date, startDate?: Date, endDate?: Date): boolean => {
  const targetDay = toCalendarDate(targetDate).getTime();

  if (startDate) {
    if (targetDay < toCalendarDate(startDate).getTime()) return false;
  }

  if (endDate) {
    if (targetDay > toCalendarDate(endDate).getTime()) return false;
  }

  return true;
};

export const isReminderActiveOnDate = (rem: any, targetDate: Date): boolean => {
  if (!rem) return false;
  if (rem.is_active === false) return false;

  const isAppointment = rem.reminder_type === 'appointment' || rem.reminder_type === 'checkup';
  const { startDate, endDate } = getReminderDateRange(rem);

  // Lịch khám bệnh: Luôn là sự kiện chỉ diễn ra vào đúng ngày đặt lịch (không lặp lại các ngày khác)
  if (isAppointment) {
    const oneDay = startDate || endDate;
    if (!oneDay) return false;
    return calendarKey(targetDate) === calendarKey(oneDay);
  }

  const freq = rem.frequency_type || 'daily';

  if (freq === 'none') {
    const oneDay = startDate || endDate;
    if (!oneDay) return false;
    return calendarKey(targetDate) === calendarKey(oneDay);
  }

  if (!isDateWithinRange(targetDate, startDate, endDate)) {
    return false;
  }

  if (freq === 'daily') {
    return true;
  }

  if (freq === 'weekly') {
    if (!startDate) return false;
    return targetDate.getDay() === startDate.getDay();
  }

  if (freq === 'monthly') {
    if (!startDate) return false;
    return targetDate.getDate() === startDate.getDate();
  }

  if (freq === 'custom') {
    const customDays: number[] = rem.custom_days || rem.customDays || [];
    if (customDays.length === 0) return false;
    return customDays.includes(targetDate.getDay());
  }

  return true;
};

/**
 * Tính tuổi và định dạng ngày sinh chuẩn y tế Việt Nam
 * Hỗ trợ:
 * - Dưới 1 tuổi: "X tháng" hoặc "Sơ sinh"
 * - Từ 1 tuổi trở lên: "X tuổi"
 * - Kèm ngày sinh định dạng DD/MM/YYYY
 */
export interface AgeAndDobInfo {
  ageText: string;
  dobFormatted: string;
  displaySummary: string; // VD: "46 tuổi (12/05/1980)"
}

export const formatAgeAndDob = (dateInput?: string | Date | number | null): AgeAndDobInfo | null => {
  if (!dateInput) return null;
  const d = parseVietnamDate(dateInput);
  if (!d) return null;

  const today = getVietnamDate();
  let years = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) {
    years--;
  }

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const dobFormatted = `${day}/${month}/${year}`;

  let ageText = '';
  if (years <= 0) {
    const totalMonths = (today.getFullYear() - d.getFullYear()) * 12 + (today.getMonth() - d.getMonth());
    ageText = totalMonths > 0 ? `${totalMonths} tháng` : 'Sơ sinh';
  } else {
    ageText = `${years} tuổi`;
  }

  return {
    ageText,
    dobFormatted,
    displaySummary: `${ageText} (${dobFormatted})`,
  };
};



