import { Response } from 'express';
import { pool } from '../config/db';
import { AuthRequest } from '../middlewares/auth.middleware';
import { checkMemberOperationPermission } from './family.controller';

const toDateOnly = (value?: string | null): string | null => {
  if (!value) return null;
  const s = String(value).trim();
  if (!s || s === 'Hôm nay') return null;

  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${month}-${day}`;
  }

  const ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymd) {
    const month = ymd[2].padStart(2, '0');
    const day = ymd[3].padStart(2, '0');
    return `${ymd[1]}-${month}-${day}`;
  }

  return null;
};

const normalizeCustomDays = (customDays: unknown): number[] | null => {
  if (!Array.isArray(customDays)) return null;
  const days = customDays
    .map((d) => Number(d))
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  return days.length > 0 ? Array.from(new Set(days)) : null;
};

const buildReminderNotes = (notes?: string, customTypeLabel?: string): string | null => {
  let formattedNotes = notes || '';
  if (customTypeLabel) {
    formattedNotes = `[Loại: ${customTypeLabel}] ${formattedNotes}`.trim();
  }
  return formattedNotes || null;
};

const resolveScheduleDates = (
  frequencyType: string,
  startDate?: string,
  endDate?: string
): { start: string | null; end: string | null } => {
  const start = toDateOnly(startDate);
  let end = toDateOnly(endDate);
  if (frequencyType === 'none') {
    end = start;
  }
  return { start, end };
};

// 1. Tạo lịch nhắc nhở mới
export const createReminder = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const {
    familyMemberId,
    reminderType,
    title,
    notes,
    frequencyType,
    reminderTimes,
    startDate,
    endDate,
    customTypeLabel,
    customDays,
  } = req.body;

  if (!familyMemberId || !reminderType || !title || !frequencyType || !reminderTimes || reminderTimes.length === 0) {
    res.status(400).json({
      message: 'Vui lòng cung cấp đầy đủ thông tin: thành viên, loại nhắc nhở, tiêu đề, tần suất và khung giờ nhắc.',
    });
    return;
  }

  if (userId && familyMemberId) {
    const perm = await checkMemberOperationPermission(userId, familyMemberId);
    if (!perm.allowed) {
      res.status(403).json({ message: perm.reason || 'Bạn không có quyền thêm lịch nhắc cho thành viên này.' });
      return;
    }
  }

  try {
    const formattedNotes = buildReminderNotes(notes, customTypeLabel);
    const { start, end } = resolveScheduleDates(frequencyType, startDate, endDate);
    const days = frequencyType === 'custom' ? normalizeCustomDays(customDays) : null;

    const result = await pool.query(
      `INSERT INTO reminders (
        family_member_id, created_by, reminder_type, title, notes, frequency_type, reminder_times,
        start_date, end_date, custom_days
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *`,
      [
        familyMemberId,
        userId,
        reminderType,
        title,
        formattedNotes,
        frequencyType,
        reminderTimes,
        start,
        end,
        days,
      ]
    );

    res.status(201).json({
      message: 'Tạo lịch nhắc nhở y tế thành công.',
      reminder: result.rows[0],
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi tạo nhắc nhở.', error: (error as Error).message });
  }
};

// 2. Lấy danh sách nhắc nhở theo thành viên gia đình
export const getMemberReminders = async (req: AuthRequest, res: Response): Promise<void> => {
  const { familyMemberId } = req.params;

  try {
    const query = `
      SELECT 
        r.*,
        u.full_name AS creator_name,
        COALESCE(
          json_agg(rl.* ORDER BY rl.action_time DESC, rl.scheduled_time DESC) FILTER (WHERE rl.id IS NOT NULL),
          '[]'::json
        ) AS recent_logs
      FROM reminders r
      JOIN users u ON r.created_by = u.id
      LEFT JOIN reminder_logs rl ON r.id = rl.reminder_id
      WHERE r.family_member_id = $1 AND r.is_active = TRUE
      GROUP BY r.id, u.full_name
      ORDER BY r.created_at DESC
    `;

    const result = await pool.query(query, [familyMemberId]);

    res.status(200).json({ reminders: result.rows });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi lấy danh sách nhắc nhở.', error: (error as Error).message });
  }
};

// 3. Ghi nhận nhật ký tuân thủ uống thuốc/khám bệnh (Log Action)
export const logReminderAction = async (req: AuthRequest, res: Response): Promise<void> => {
  const { reminderId } = req.params;
  const { scheduledTime, status } = req.body; // status: 'completed' | 'skipped'

  if (!scheduledTime || !status || !['completed', 'skipped'].includes(status)) {
    res.status(400).json({ message: 'Vui lòng cung cấp mốc giờ dự kiến và trạng thái hợp lệ (completed/skipped).' });
    return;
  }

  try {
    const userId = req.user?.userId;
    if (userId) {
      const existing = await pool.query('SELECT family_member_id FROM reminders WHERE id = $1', [reminderId]);
      if (existing.rows.length === 0) {
        res.status(404).json({ message: 'Không tìm thấy lịch nhắc nhở.' });
        return;
      }
      const perm = await checkMemberOperationPermission(userId, existing.rows[0].family_member_id);
      if (!perm.allowed) {
        res.status(403).json({ message: perm.reason || 'Bạn không có quyền ghi nhận nhắc nhở cho thành viên này.' });
        return;
      }
    }

    let timestamp: Date;
    if (typeof scheduledTime === 'string' && (scheduledTime.includes('T') || scheduledTime.includes('-'))) {
      timestamp = new Date(scheduledTime);
    } else {
      const todayStr = new Date().toISOString().split('T')[0];
      const timeClean = typeof scheduledTime === 'string' ? scheduledTime.substring(0, 8) : '00:00:00';
      timestamp = new Date(`${todayStr}T${timeClean}`);
    }

    if (isNaN(timestamp.getTime())) {
      timestamp = new Date();
    }

    // Chặn xác nhận lịch nhắc cho các ngày trong tương lai (so sánh theo múi giờ VN UTC+7)
    const vnOffsetMs = 7 * 60 * 60 * 1000;
    const todayVn = new Date(Date.now() + vnOffsetMs).toISOString().slice(0, 10);
    const targetVn = new Date(timestamp.getTime() + vnOffsetMs).toISOString().slice(0, 10);
    if (targetVn > todayVn) {
      res.status(400).json({ message: 'Không thể xác nhận lịch nhắc của các ngày trong tương lai.' });
      return;
    }

    const result = await pool.query(
      `INSERT INTO reminder_logs (reminder_id, scheduled_time, status, action_time)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
       ON CONFLICT (reminder_id, scheduled_time) DO UPDATE SET
         status = EXCLUDED.status,
         action_time = CURRENT_TIMESTAMP
       RETURNING *`,
      [reminderId, timestamp, status]
    );

    // Retention: Tự động dọn dẹp log quá 90 ngày để tránh phình dung lượng CSDL
    try {
      await pool.query(
        `DELETE FROM reminder_logs 
         WHERE reminder_id = $1 AND scheduled_time < CURRENT_TIMESTAMP - INTERVAL '90 days'`,
        [reminderId]
      );
    } catch (cleanErr) {}

    res.status(201).json({
      message: 'Cập nhật trạng thái nhắc nhở thành công.',
      log: result.rows[0],
    });
  } catch (error) {
    console.error('Error logging reminder action:', error);
    res.status(500).json({ message: 'Lỗi khi ghi nhận nhật ký nhắc nhở.', error: (error as Error).message });
  }
};

// 4. Xóa lịch nhắc nhở
export const deleteReminder = async (req: AuthRequest, res: Response): Promise<void> => {
  const { reminderId } = req.params;
  const userId = req.user?.userId;

  try {
    if (userId) {
      const existing = await pool.query('SELECT family_member_id FROM reminders WHERE id = $1', [reminderId]);
      if (existing.rows.length === 0) {
        res.status(404).json({ message: 'Không tìm thấy lịch nhắc nhở.' });
        return;
      }
      const perm = await checkMemberOperationPermission(userId, existing.rows[0].family_member_id);
      if (!perm.allowed) {
        res.status(403).json({ message: perm.reason || 'Bạn không có quyền xóa lịch nhắc của thành viên này.' });
        return;
      }
    }

    const result = await pool.query('DELETE FROM reminders WHERE id = $1 RETURNING *', [reminderId]);
    if (result.rowCount === 0) {
      await pool.query('UPDATE reminders SET is_active = FALSE WHERE id = $1', [reminderId]);
    }
    res.status(200).json({ message: 'Đã xóa lịch nhắc nhở thành công.' });
  } catch (error) {
    console.error('Error deleting reminder:', error);
    try {
      await pool.query('UPDATE reminders SET is_active = FALSE WHERE id = $1', [reminderId]);
      res.status(200).json({ message: 'Đã ẩn lịch nhắc nhở thành công.' });
    } catch (err) {
      res.status(500).json({ message: 'Lỗi khi xóa lịch nhắc nhở.', error: (err as Error).message });
    }
  }
};

// 5. Cập nhật lịch nhắc nhở
export const updateReminder = async (req: AuthRequest, res: Response): Promise<void> => {
  const { reminderId } = req.params;
  const userId = req.user?.userId;

  try {
    if (userId) {
      const existing = await pool.query('SELECT family_member_id FROM reminders WHERE id = $1', [reminderId]);
      if (existing.rows.length === 0) {
        res.status(404).json({ message: 'Không tìm thấy lịch nhắc nhở.' });
        return;
      }
      const perm = await checkMemberOperationPermission(userId, existing.rows[0].family_member_id);
      if (!perm.allowed) {
        res.status(403).json({ message: perm.reason || 'Bạn không có quyền chỉnh sửa lịch nhắc của thành viên này.' });
        return;
      }
    }

    const {
      reminderType,
      title,
      notes,
      frequencyType,
      reminderTimes,
      startDate,
      endDate,
      customTypeLabel,
      customDays,
      isActive,
    } = req.body;

    const formattedNotes = buildReminderNotes(notes, customTypeLabel);
    const freq = frequencyType;
    const { start, end } = resolveScheduleDates(freq || 'daily', startDate, endDate);
    const days = freq === 'custom' ? normalizeCustomDays(customDays) : freq ? null : undefined;

    const result = await pool.query(
      `UPDATE reminders 
       SET reminder_type = COALESCE($1, reminder_type),
           title = COALESCE($2, title),
           notes = COALESCE($3, notes),
           frequency_type = COALESCE($4, frequency_type),
           reminder_times = COALESCE($5, reminder_times),
           is_active = COALESCE($6, is_active),
           start_date = COALESCE($7, start_date),
           end_date = CASE
             WHEN $4 = 'none' THEN COALESCE($7, start_date)
             WHEN $8::date IS NOT NULL THEN $8::date
             WHEN $9 THEN NULL
             ELSE end_date
           END,
           custom_days = CASE
             WHEN $4 = 'custom' THEN $10
             WHEN $4 IS NOT NULL THEN NULL
             ELSE custom_days
           END
       WHERE id = $11
       RETURNING *`,
      [
        reminderType,
        title,
        formattedNotes,
        frequencyType,
        reminderTimes,
        isActive,
        start,
        end,
        Boolean(freq && freq !== 'none' && !endDate),
        days,
        reminderId,
      ]
    );

    res.status(200).json({ message: 'Cập nhật lịch nhắc thành công.', reminder: result.rows[0] });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi cập nhật lịch nhắc.', error: (error as Error).message });
  }
};
