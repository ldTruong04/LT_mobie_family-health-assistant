import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db';
import { AuthRequest } from '../middlewares/auth.middleware';
import { emailService, verifyEmailDomainExists } from '../services/email.service';

const SALT_ROUNDS = 10;
const JWT_SECRET = process.env.JWT_SECRET || 'family_health_secret_key_2026_jwt';

// Helper sinh mã OTP ngẫu nhiên 6 chữ số
const generateOtpCode = (): string => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

// Bộ nhớ đệm lưu các yêu cầu đăng ký đang chờ xác thực mã OTP (chỉ lưu vào bảng users sau khi xác thực OTP thành công)
interface PendingRegistrationData {
  fullName: string;
  email: string;
  phone: string | null;
  passwordHash: string;
  otpCode: string;
  otpExpiresAt: number;
}
const pendingRegistrations = new Map<string, PendingRegistrationData>();

const ensurePendingRegistrationsTable = async (): Promise<void> => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS pending_registrations (
        email VARCHAR(100) PRIMARY KEY,
        full_name VARCHAR(100) NOT NULL,
        phone VARCHAR(20),
        password_hash VARCHAR(255) NOT NULL,
        otp_code VARCHAR(10) NOT NULL,
        otp_expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);
  } catch (e) {
    // Bỏ qua nếu dùng in-memory fallback
  }
};

// 1. Đăng ký tài khoản (Tạo mã OTP 6 chữ số xác thực & gửi email - CHƯA lưu vào bảng users cho tới khi xác thực OTP)
export const register = async (req: Request, res: Response): Promise<void> => {
  const { fullName, email, phone, password } = req.body;
  const cleanFullName = fullName ? String(fullName).trim() : '';
  const cleanEmail = email ? String(email).trim().toLowerCase() : '';
  const cleanPhone = phone && String(phone).trim() ? String(phone).trim().replace(/[\s.-]/g, '') : null;

  if (!cleanFullName || !cleanEmail || !password) {
    res.status(400).json({ message: 'Vui lòng cung cấp đầy đủ thông tin bắt buộc: Họ tên, Email và Mật khẩu.' });
    return;
  }

  if (String(password).length < 8) {
    res.status(400).json({ message: 'Mật khẩu phải chứa ít nhất 8 ký tự.' });
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ message: 'Địa chỉ Email không hợp lệ.' });
    return;
  }

  const domainCheck = await verifyEmailDomainExists(cleanEmail);
  if (!domainCheck.valid) {
    res.status(400).json({ message: domainCheck.reason || 'Địa chỉ Email không tồn tại hoặc không hợp lệ.' });
    return;
  }

  try {
    await ensurePendingRegistrationsTable();

    const existingUser = await pool.query(
      'SELECT id, is_verified, otp_code, email, phone FROM users WHERE (email IS NOT NULL AND LOWER(email) = LOWER($1)) OR ($2::text IS NOT NULL AND phone IS NOT NULL AND phone = $2)',
      [cleanEmail, cleanPhone]
    );

    if (existingUser.rows.length > 0) {
      // Kiểm tra xem các dòng khớp có phải là tài khoản rác chưa xác thực OTP từ phiên bản cũ không
      const verifiedRows: any[] = [];
      for (const row of existingUser.rows) {
        const memRes = await pool.query('SELECT id FROM family_members WHERE user_id = $1 LIMIT 1', [row.id]);
        const isUnverifiedOrphan = memRes.rows.length === 0 && (row.is_verified === false || Boolean(row.otp_code));
        if (isUnverifiedOrphan) {
          // Dọn sạch tài khoản chưa xác thực OTP bị kẹt trong bảng users trước đây
          await pool.query('DELETE FROM users WHERE id = $1', [row.id]);
        } else {
          verifiedRows.push(row);
        }
      }

      if (verifiedRows.length > 0) {
        const isEmailTaken = verifiedRows.some((r: any) => r.email && r.email.toLowerCase() === cleanEmail);
        res.status(409).json({
          message: isEmailTaken
            ? 'Email này đã được đăng ký trên hệ thống. Vui lòng sử dụng Email khác hoặc đăng nhập.'
            : 'Số điện thoại này đã được sử dụng cho một tài khoản khác trên hệ thống.',
        });
        return;
      }
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const otpCode = generateOtpCode();
    const otpExpiresAtMs = Date.now() + 10 * 60 * 1000; // Hạn 10 phút
    const otpExpiresAtDate = new Date(otpExpiresAtMs);

    // Lưu thông tin đăng ký vào vùng chờ xác thực (pending_registrations), tuyệt đối CHƯA thêm vào bảng users
    pendingRegistrations.set(cleanEmail, {
      fullName: cleanFullName,
      email: cleanEmail,
      phone: cleanPhone,
      passwordHash,
      otpCode,
      otpExpiresAt: otpExpiresAtMs,
    });

    try {
      await pool.query(
        `INSERT INTO pending_registrations (email, full_name, phone, password_hash, otp_code, otp_expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (email) DO UPDATE
         SET full_name = EXCLUDED.full_name,
             phone = EXCLUDED.phone,
             password_hash = EXCLUDED.password_hash,
             otp_code = EXCLUDED.otp_code,
             otp_expires_at = EXCLUDED.otp_expires_at,
             created_at = CURRENT_TIMESTAMP`,
        [cleanEmail, cleanFullName, cleanPhone, passwordHash, otpCode, otpExpiresAtDate]
      );
    } catch (e) {
      // Bỏ qua nếu dùng in-memory fallback
    }

    // Gửi email OTP tới Gmail người dùng (chờ tối đa 12 giây cho HTTPS API / SMTP)
    const emailSent = await Promise.race([
      emailService.sendOtpEmail(cleanEmail, otpCode, 'register'),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 12000)),
    ]).catch((err) => {
      console.warn('⚠️ Không gửi được email OTP register:', err);
      return false;
    });

    console.log(`🔑 [OTP REGISTER PENDING]: Mã OTP của ${cleanEmail} là: ${otpCode} (emailSent=${emailSent})`);

    if (!emailSent) {
      res.status(503).json({
        message: 'Không thể gửi mã xác thực OTP tới email lúc này (máy chủ thư điện tử đang bận hoặc bị chặn). Vui lòng thử lại sau ít phút.',
      });
      return;
    }

    res.status(200).json({
      message: `Mã xác thực OTP 6 chữ số đã được gửi đến email ${cleanEmail}. Vui lòng kiểm tra hộp thư Gmail và nhập mã OTP để hoàn tất tạo tài khoản.`,
      requiresOtp: true,
      requireOtp: true,
      account: cleanEmail,
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi máy chủ khi đăng ký tài khoản.', error: (error as Error).message });
  }
};

// 2. Xác thực mã OTP đăng ký tài khoản (Xác thực đúng OTP mới INSERT tài khoản vào bảng users trong Database)
export const verifyRegisterOtp = async (req: Request, res: Response): Promise<void> => {
  const account = req.body.account || req.body.email || req.body.phone;
  const otpCode = req.body.otpCode || req.body.code;

  if (!account || !otpCode) {
    res.status(400).json({ message: 'Vui lòng cung cấp địa chỉ Email và mã OTP 6 chữ số.' });
    return;
  }

  const cleanAcc = String(account).trim().toLowerCase();
  const cleanOtp = String(otpCode).trim();

  try {
    await ensurePendingRegistrationsTable();

    // 1. Kiểm tra trong bảng pending_registrations hoặc bộ nhớ đệm
    let pending = pendingRegistrations.get(cleanAcc);
    if (!pending) {
      try {
        const dbPending = await pool.query(
          'SELECT * FROM pending_registrations WHERE LOWER(email) = LOWER($1) LIMIT 1',
          [cleanAcc]
        );
        if (dbPending.rows.length > 0) {
          const row = dbPending.rows[0];
          pending = {
            fullName: row.full_name,
            email: row.email,
            phone: row.phone,
            passwordHash: row.password_hash,
            otpCode: String(row.otp_code).trim(),
            otpExpiresAt: new Date(row.otp_expires_at).getTime(),
          };
        }
      } catch (e) {
        // Bỏ qua nếu dùng in-memory fallback
      }
    }

    if (pending) {
      if (pending.otpCode !== cleanOtp) {
        res.status(400).json({ message: 'Mã OTP không chính xác. Vui lòng kiểm tra lại hộp thư Gmail.' });
        return;
      }
      if (Date.now() > pending.otpExpiresAt) {
        res.status(400).json({ message: 'Mã OTP đã hết hạn. Vui lòng bấm gửi lại mã OTP mới.' });
        return;
      }

      // Kiểm tra lại một lần nữa trước khi INSERT vào bảng users
      const checkDup = await pool.query(
        'SELECT id FROM users WHERE (email IS NOT NULL AND LOWER(email) = LOWER($1)) OR ($2::text IS NOT NULL AND phone IS NOT NULL AND phone = $2)',
        [pending.email, pending.phone]
      );
      if (checkDup.rows.length > 0) {
        for (const r of checkDup.rows) {
          const mRes = await pool.query('SELECT id FROM family_members WHERE user_id = $1 LIMIT 1', [r.id]);
          if (mRes.rows.length === 0) {
            await pool.query('DELETE FROM users WHERE id = $1', [r.id]);
          } else {
            pendingRegistrations.delete(cleanAcc);
            try {
              await pool.query('DELETE FROM pending_registrations WHERE LOWER(email) = LOWER($1)', [cleanAcc]);
            } catch (e) {}
            res.status(409).json({ message: 'Email hoặc số điện thoại này đã được kích hoạt trên hệ thống.' });
            return;
          }
        }
      }

      const insertUserRes = await pool.query(
        `INSERT INTO users (full_name, email, phone, password_hash, otp_code, otp_expires_at, is_verified)
         VALUES ($1, $2, $3, $4, NULL, NULL, TRUE)
         RETURNING *`,
        [pending.fullName, pending.email, pending.phone, pending.passwordHash]
      );
      const user = insertUserRes.rows[0];
      pendingRegistrations.delete(cleanAcc);
      try {
        await pool.query('DELETE FROM pending_registrations WHERE LOWER(email) = LOWER($1)', [cleanAcc]);
      } catch (e) {}

      // Tạo hồ sơ cá nhân độc lập (family_id = NULL)
      await pool.query(
        `INSERT INTO family_members (family_id, user_id, display_name, role, is_dependent, relationship)
         VALUES (NULL, $1, $2, 'member', FALSE, 'Bản thân')`,
        [user.id, user.full_name]
      );

      const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
      const { password_hash, otp_code, ...userProfile } = user;

      res.status(200).json({
        message: 'Xác thực OTP thành công. Tạo tài khoản mới thành công!',
        token,
        user: userProfile,
      });
      return;
    }

    // 2. Fallback nếu tài khoản đang nằm trong bảng users chờ xác thực
    const userRes = await pool.query(
      'SELECT * FROM users WHERE (LOWER(email) = LOWER($1) OR phone = $1) AND otp_code = $2',
      [cleanAcc, cleanOtp]
    );

    if (userRes.rows.length === 0) {
      res.status(400).json({ message: 'Mã OTP không chính xác hoặc đã hết hạn.' });
      return;
    }

    const user = userRes.rows[0];

    await pool.query('UPDATE users SET is_verified = TRUE, otp_code = NULL, otp_expires_at = NULL WHERE id = $1', [
      user.id,
    ]);

    const checkMem = await pool.query('SELECT id FROM family_members WHERE user_id = $1', [user.id]);
    if (checkMem.rows.length === 0) {
      await pool.query(
        `INSERT INTO family_members (family_id, user_id, display_name, role, is_dependent, relationship)
         VALUES (NULL, $1, $2, 'member', FALSE, 'Bản thân')`,
        [user.id, user.full_name]
      );
    }

    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    const { password_hash, otp_code, ...userProfile } = user;

    res.status(200).json({
      message: 'Xác thực OTP thành công. Kích hoạt tài khoản thành công!',
      token,
      user: userProfile,
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi máy chủ khi xác thực OTP.', error: (error as Error).message });
  }
};

// 3. Yêu cầu Quên mật khẩu (Kiểm tra email đã đăng ký chưa rồi mới gửi OTP khôi phục)
export const forgotPassword = async (req: Request, res: Response): Promise<void> => {
  const account = req.body.account || req.body.email || req.body.phone;
  const purpose = req.body.purpose; // 'register_resend' nếu gửi lại OTP lúc đang đăng ký

  if (!account || !String(account).trim()) {
    res.status(400).json({ message: 'Vui lòng nhập địa chỉ Email đã đăng ký.' });
    return;
  }

  const cleanAcc = String(account).trim().toLowerCase();

  try {
    await ensurePendingRegistrationsTable();

    // Nếu đang gửi lại mã OTP cho tài khoản đang chờ xác thực đăng ký
    if (purpose === 'register_resend') {
      let pending = pendingRegistrations.get(cleanAcc);
      if (!pending) {
        try {
          const dbPending = await pool.query(
            'SELECT * FROM pending_registrations WHERE LOWER(email) = LOWER($1) LIMIT 1',
            [cleanAcc]
          );
          if (dbPending.rows.length > 0) {
            const row = dbPending.rows[0];
            pending = {
              fullName: row.full_name,
              email: row.email,
              phone: row.phone,
              passwordHash: row.password_hash,
              otpCode: String(row.otp_code).trim(),
              otpExpiresAt: new Date(row.otp_expires_at).getTime(),
            };
          }
        } catch (e) {}
      }

      if (pending) {
        const newOtp = generateOtpCode();
        const newExpMs = Date.now() + 10 * 60 * 1000;
        pending.otpCode = newOtp;
        pending.otpExpiresAt = newExpMs;
        pendingRegistrations.set(cleanAcc, pending);
        try {
          await pool.query(
            'UPDATE pending_registrations SET otp_code = $1, otp_expires_at = $2 WHERE LOWER(email) = LOWER($3)',
            [newOtp, new Date(newExpMs), cleanAcc]
          );
        } catch (e) {}

        await Promise.race([
          emailService.sendOtpEmail(pending.email, newOtp, 'register'),
          new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5000)),
        ]).catch((err) => {
          console.warn('⚠️ Không gửi được email OTP resend register:', err);
        });

        res.status(200).json({
          message: `Đã gửi lại mã xác thực OTP 6 chữ số đến email ${pending.email}.`,
          account: pending.email,
        });
        return;
      }
    }

    const userRes = await pool.query(
      'SELECT id, email, phone, is_verified, is_deleted, otp_expires_at FROM users WHERE LOWER(email) = LOWER($1) OR phone = $1',
      [cleanAcc]
    );

    if (userRes.rows.length === 0) {
      res.status(404).json({
        message: 'Email này chưa được đăng ký tài khoản trên hệ thống. Vui lòng kiểm tra lại hoặc đăng ký tài khoản mới.',
      });
      return;
    }

    const user = userRes.rows[0];

    // Nếu là chức năng Quên mật khẩu thông thường, kiểm tra tài khoản đã hoàn tất đăng ký (is_verified) chưa
    if (purpose !== 'register_resend' && user.is_verified === false) {
      const hasMem = await pool.query('SELECT id FROM family_members WHERE user_id = $1 LIMIT 1', [user.id]);
      if (hasMem.rows.length === 0) {
        res.status(404).json({
          message: 'Email này chưa hoàn tất xác thực đăng ký tài khoản trên hệ thống. Vui lòng đăng ký tài khoản trước.',
        });
        return;
      }
    }

    // Chặn gửi lại OTP liên tục trong vòng 60 giây (hiệu lực OTP 10 phút => còn > 9 phút là vừa gửi)
    if (user.otp_expires_at) {
      const remainingMs = new Date(user.otp_expires_at).getTime() - Date.now();
      const cooldownRemainingSec = Math.ceil((remainingMs - 9 * 60 * 1000) / 1000);
      if (cooldownRemainingSec > 0) {
        res.status(429).json({
          message: `Vui lòng đợi ${cooldownRemainingSec} giây trước khi yêu cầu gửi lại mã xác thực.`,
          retryAfterSeconds: cooldownRemainingSec,
        });
        return;
      }
    }

    const otpCode = generateOtpCode();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await pool.query('UPDATE users SET otp_code = $1, otp_expires_at = $2 WHERE id = $3', [
      otpCode,
      otpExpiresAt,
      user.id,
    ]);

    // Gửi email OTP khôi phục mật khẩu nếu tài khoản có email
    if (user.email) {
      const mailType = purpose === 'register_resend' ? 'register' : 'forgot_password';
      emailService.sendOtpEmail(user.email, otpCode, mailType).catch((err) => {
        console.warn('⚠️ Không gửi được email OTP forgotPassword:', err);
      });
    }

    console.log(`🔑 [OTP FORGOT PASSWORD]: Mã OTP khôi phục của ${cleanAcc} là: ${otpCode}`);

    res.status(200).json({
      message: user.email
        ? `Mã xác thực OTP 6 chữ số đã được gửi đến email ${user.email}. Vui lòng kiểm tra hộp thư Gmail.`
        : 'Mã xác thực OTP khôi phục mật khẩu đã được gửi.',
      account: user.email || cleanAcc,
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi máy chủ khi xử lý quên mật khẩu.', error: (error as Error).message });
  }
};

// 4. Xác thực mã OTP khôi phục mật khẩu
export const verifyOtp = async (req: Request, res: Response): Promise<void> => {
  const account = req.body.account || req.body.email || req.body.phone;
  const otpCode = req.body.otpCode || req.body.code;

  if (!account || !otpCode) {
    res.status(400).json({ message: 'Vui lòng nhập tài khoản và mã OTP.' });
    return;
  }

  try {
    const userRes = await pool.query(
      'SELECT id FROM users WHERE (LOWER(email) = LOWER($1) OR phone = $1) AND otp_code = $2 AND otp_expires_at > NOW()',
      [String(account).trim(), otpCode.toString().trim()]
    );

    if (userRes.rows.length === 0) {
      res.status(400).json({ message: 'Mã OTP không hợp lệ hoặc đã hết hạn.' });
      return;
    }

    res.status(200).json({ message: 'Xác nhận mã OTP hợp lệ. Vui lòng đặt lại mật khẩu mới.', verified: true });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi xác thực OTP.', error: (error as Error).message });
  }
};

// 5. Đặt lại mật khẩu mới sau khi xác thực OTP
export const resetPassword = async (req: Request, res: Response): Promise<void> => {
  const account = req.body.account || req.body.email || req.body.phone;
  const otpCode = req.body.otpCode || req.body.code;
  const { newPassword } = req.body;

  if (!account || !otpCode || !newPassword) {
    res.status(400).json({ message: 'Vui lòng cung cấp đầy đủ thông tin: tài khoản, OTP và mật khẩu mới.' });
    return;
  }

  if (String(newPassword).length < 8) {
    res.status(400).json({ message: 'Mật khẩu mới phải chứa ít nhất 8 ký tự.' });
    return;
  }

  try {
    const userRes = await pool.query(
      'SELECT id FROM users WHERE (LOWER(email) = LOWER($1) OR phone = $1) AND otp_code = $2 AND otp_expires_at > NOW()',
      [String(account).trim(), otpCode.toString().trim()]
    );

    if (userRes.rows.length === 0) {
      res.status(400).json({ message: 'Mã OTP không hợp lệ hoặc không tìm thấy tài khoản.' });
      return;
    }

    const userId = userRes.rows[0].id;
    const newHash = await bcrypt.hash(newPassword, SALT_ROUNDS);

    await pool.query('UPDATE users SET password_hash = $1, otp_code = NULL, otp_expires_at = NULL WHERE id = $2', [
      newHash,
      userId,
    ]);

    res.status(200).json({ message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.' });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi đặt lại mật khẩu.', error: (error as Error).message });
  }
};

// 6. Đăng nhập
export const login = async (req: Request, res: Response): Promise<void> => {
  const account = req.body.account || req.body.email || req.body.phone || req.body.identifier;
  const { password } = req.body;

  if (!account || !password) {
    res.status(400).json({ message: 'Vui lòng nhập tài khoản (email/số điện thoại) và mật khẩu.' });
    return;
  }

  try {
    const trimmedAcc = String(account).trim();
    const result = await pool.query(
      'SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR phone = $1',
      [trimmedAcc]
    );

    if (result.rows.length === 0) {
      res.status(401).json({ message: 'Tài khoản hoặc mật khẩu không chính xác.' });
      return;
    }

    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);

    if (!isMatch) {
      res.status(401).json({ message: 'Tài khoản hoặc mật khẩu không chính xác.' });
      return;
    }

    // Kiểm tra xem tài khoản có đang ở trạng thái đã xóa / chờ xóa hay không
    if (user.is_deleted) {
      const deletedTime = user.deleted_at ? new Date(user.deleted_at).getTime() : Date.now();
      const daysPassed = (Date.now() - deletedTime) / (1000 * 60 * 60 * 24);

      if (daysPassed > 30) {
        res.status(403).json({
          message: 'Tài khoản này đã bị xóa vĩnh viễn do đã quá thời hạn 30 ngày khôi phục.',
          isPermanentlyDeleted: true,
        });
        return;
      }

      // Đang trong vòng 30 ngày: Sinh mã OTP và yêu cầu người dùng xác nhận khôi phục
      const daysRemaining = Math.max(1, Math.ceil(30 - daysPassed));
      const otpCode = generateOtpCode();
      const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

      await pool.query('UPDATE users SET otp_code = $1, otp_expires_at = $2 WHERE id = $3', [
        otpCode,
        otpExpiresAt,
        user.id,
      ]);

      if (user.email) {
        await emailService.sendOtpEmail(user.email, otpCode, 'restore_account');
      }

      console.log(`🔑 [OTP RESTORE ACCOUNT]: Mã OTP khôi phục của ${user.email || user.phone} là: ${otpCode}`);

      res.status(200).json({
        requiresRestore: true,
        message: `Tài khoản này đã bị xoá. Bạn có muốn khôi phục lại không? (Còn ${daysRemaining} ngày để khôi phục)`,
        daysRemaining,
        account: user.email || user.phone,
      // Không trả mã OTP trong API response để đảm bảo bảo mật xác thực email
      });
      return;
    }

    if (!user.is_verified) {
      // Kiểm tra nếu là tài khoản cũ đã có hồ sơ family_members thì cho phép đồng bộ,
      // còn nếu là tài khoản mới vừa bấm đăng ký nhưng chưa xác thực mã OTP qua Gmail thì yêu cầu xác thực OTP!
      const hasMemRes = await pool.query('SELECT id FROM family_members WHERE user_id = $1 LIMIT 1', [user.id]);
      if (hasMemRes.rows.length === 0) {
        const otpCode = generateOtpCode();
        const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
        await pool.query('UPDATE users SET otp_code = $1, otp_expires_at = $2 WHERE id = $3', [
          otpCode,
          otpExpiresAt,
          user.id,
        ]);
        if (user.email) {
          emailService.sendOtpEmail(user.email, otpCode, 'register').catch((err) => {
            console.warn('⚠️ Không gửi được email OTP login unverified:', err);
          });
        }
        res.status(403).json({
          message: `Tài khoản của bạn chưa được xác thực mã OTP qua email. Chúng tôi vừa gửi lại mã OTP đến ${user.email}, vui lòng xác thực để kích hoạt tài khoản.`,
          requiresOtp: true,
          account: user.email,
        });
        return;
      }
      await pool.query('UPDATE users SET is_verified = TRUE, otp_code = NULL, otp_expires_at = NULL WHERE id = $1', [
        user.id,
      ]);
      user.is_verified = true;
    }

    // Đảm bảo người dùng có hồ sơ cá nhân độc lập nếu chưa thuộc nhóm gia đình nào
    const checkMem = await pool.query('SELECT id FROM family_members WHERE user_id = $1 LIMIT 1', [user.id]);
    if (checkMem.rows.length === 0) {
      await pool.query(
        `INSERT INTO family_members (family_id, user_id, display_name, role, is_dependent, relationship)
         VALUES (NULL, $1, $2, 'member', FALSE, 'Bản thân')`,
        [user.id, user.full_name]
      );
    }

    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    const { password_hash, otp_code, ...userProfile } = user;

    res.status(200).json({
      message: 'Đăng nhập thành công.',
      token,
      user: userProfile,
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi máy chủ khi đăng nhập.', error: (error as Error).message });
  }
};

// 7. Lấy hồ sơ cá nhân
export const getProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user?.userId;
    const result = await pool.query(
      `SELECT id, full_name, email, phone, date_of_birth, gender, blood_type, height, weight, allergies, underlying_conditions, emergency_phone, emergency_contact_name, avatar_url, created_at
       FROM users WHERE id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy dữ liệu người dùng.' });
      return;
    }

    const u = result.rows[0];
    const formatDob = (val: any) => {
      if (!val) return null;
      if (val instanceof Date) {
        const y = val.getFullYear();
        const m = String(val.getMonth() + 1).padStart(2, '0');
        const d = String(val.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
      const s = String(val);
      if (s.includes('T')) return s.split('T')[0];
      const parsed = new Date(val);
      if (!isNaN(parsed.getTime())) {
        const y = parsed.getFullYear();
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        const d = String(parsed.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
      return s;
    };

    const formattedUser = {
      ...u,
      fullName: u.full_name,
      dateOfBirth: formatDob(u.date_of_birth),
      bloodType: u.blood_type,
      underlyingConditions: u.underlying_conditions,
      emergencyPhone: u.emergency_phone,
      emergencyContactName: u.emergency_contact_name,
      avatarUrl: u.avatar_url || null,
    };

    res.status(200).json({ user: formattedUser });
  } catch (error) {
    if ((error as any)?.code === '22P02') {
      res.status(401).json({ message: 'Phiên đăng nhập không hợp lệ, vui lòng đăng nhập lại.' });
      return;
    }
    res.status(500).json({ message: 'Lỗi máy chủ khi lấy dữ liệu hồ sơ.', error: (error as Error).message });
  }
};

// 7b. Cập nhật / gỡ ảnh đại diện (ảnh đã được thu nhỏ ở ứng dụng, lưu dạng data URI)
const MAX_AVATAR_CHARS = 600_000;
export const updateAvatar = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const avatarUrl = req.body.avatarUrl ?? null;
  if (avatarUrl !== null) {
    if (typeof avatarUrl !== 'string' || !/^data:image\/(png|jpe?g|webp);base64,/.test(avatarUrl)) {
      res.status(400).json({ message: 'Ảnh đại diện không hợp lệ.' });
      return;
    }
    if (avatarUrl.length > MAX_AVATAR_CHARS) {
      res.status(413).json({ message: 'Ảnh đại diện quá lớn, vui lòng chọn ảnh khác.' });
      return;
    }
  }
  try {
    await pool.query('UPDATE users SET avatar_url = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [avatarUrl, userId]);
    res.status(200).json({ message: avatarUrl ? 'Đã cập nhật ảnh đại diện.' : 'Đã gỡ ảnh đại diện.', avatarUrl });
  } catch (error) {
    res.status(500).json({ message: 'Không thể lưu ảnh đại diện.', error: (error as Error).message });
  }
};

// 8. Cập nhật hồ sơ cá nhân
export const updateProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const fullName = req.body.fullName || req.body.full_name;
  const dateOfBirth = req.body.dateOfBirth || req.body.date_of_birth;
  const gender = req.body.gender;
  const bloodType = req.body.bloodType || req.body.blood_type;
  const height = req.body.height;
  const weight = req.body.weight;
  const allergies = req.body.allergies;
  const underlyingConditions = req.body.underlyingConditions !== undefined ? req.body.underlyingConditions : req.body.underlying_conditions;
  const emergencyPhone = req.body.emergencyPhone !== undefined ? req.body.emergencyPhone : req.body.emergency_phone;
  const emergencyContactName = req.body.emergencyContactName !== undefined ? req.body.emergencyContactName : req.body.emergency_contact_name;

  try {
    const result = await pool.query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           date_of_birth = COALESCE($2, date_of_birth),
           gender = COALESCE($3, gender),
           blood_type = COALESCE($4, blood_type),
           height = COALESCE($5, height),
           weight = COALESCE($6, weight),
           allergies = COALESCE($7, allergies),
           underlying_conditions = COALESCE($8, underlying_conditions),
           emergency_phone = (CASE WHEN $9::text IS NOT NULL THEN $9::text ELSE emergency_phone END),
           emergency_contact_name = (CASE WHEN $10::text IS NOT NULL THEN $10::text ELSE emergency_contact_name END),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $11
       RETURNING id, full_name, email, phone, date_of_birth, gender, blood_type, height, weight, allergies, underlying_conditions, emergency_phone, emergency_contact_name, updated_at`,
      [
        fullName || null,
        dateOfBirth || null,
        gender || null,
        bloodType || null,
        height || null,
        weight || null,
        allergies !== undefined ? String(allergies) : null,
        underlyingConditions !== undefined ? String(underlyingConditions) : null,
        emergencyPhone !== undefined ? (emergencyPhone ? String(emergencyPhone).trim() : '') : null,
        emergencyContactName !== undefined ? (emergencyContactName ? String(emergencyContactName).trim() : '') : null,
        userId,
      ]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy người dùng để cập nhật.' });
      return;
    }

    // Tự động đồng bộ ngày sinh sang hồ sơ thành viên gia đình (family_members)
    if (dateOfBirth) {
      await pool.query(
        `UPDATE family_members SET date_of_birth = $1 WHERE user_id = $2`,
        [dateOfBirth, userId]
      );
    }

    const u = result.rows[0];
    const formatDob = (val: any) => {
      if (!val) return null;
      if (val instanceof Date) {
        const y = val.getFullYear();
        const m = String(val.getMonth() + 1).padStart(2, '0');
        const d = String(val.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
      const s = String(val);
      if (s.includes('T')) return s.split('T')[0];
      const parsed = new Date(val);
      if (!isNaN(parsed.getTime())) {
        const y = parsed.getFullYear();
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        const d = String(parsed.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
      return s;
    };

    const formattedUser = {
      ...u,
      fullName: u.full_name,
      dateOfBirth: formatDob(u.date_of_birth),
      bloodType: u.blood_type,
      underlyingConditions: u.underlying_conditions,
    };

    res.status(200).json({
      message: 'Cập nhật thông tin cá nhân thành công.',
      user: formattedUser,
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi máy chủ khi cập nhật hồ sơ.', error: (error as Error).message });
  }
};

// 9. Đổi mật khẩu
export const changePassword = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    res.status(400).json({ message: 'Vui lòng cung cấp mật khẩu hiện tại và mật khẩu mới.' });
    return;
  }

  if (String(newPassword).length < 8) {
    res.status(400).json({ message: 'Mật khẩu mới phải chứa ít nhất 8 ký tự.' });
    return;
  }

  try {
    const userRes = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);

    if (userRes.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy tài khoản người dùng.' });
      return;
    }

    const isMatch = await bcrypt.compare(currentPassword, userRes.rows[0].password_hash);
    if (!isMatch) {
      res.status(400).json({ message: 'Mật khẩu hiện tại không chính xác.' });
      return;
    }

    const newHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await pool.query('UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [
      newHash,
      userId,
    ]);

    res.status(200).json({ message: 'Đổi mật khẩu thành công.' });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi máy chủ khi đổi mật khẩu.', error: (error as Error).message });
  }
};

// 10. Yêu cầu xóa tài khoản: Gửi mã OTP xác nhận về Email / SĐT
export const requestDeleteAccount = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  if (!userId) {
    res.status(401).json({ message: 'Vui lòng đăng nhập để thực hiện chức năng này.' });
    return;
  }

  try {
    const userRes = await pool.query('SELECT id, email, phone, otp_expires_at FROM users WHERE id = $1', [userId]);
    if (userRes.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy thông tin tài khoản.' });
      return;
    }

    const user = userRes.rows[0];
    // Chặn gửi lại OTP liên tục trong vòng 60 giây (hiệu lực OTP 10 phút => còn > 9 phút là vừa gửi)
    if (user.otp_expires_at) {
      const remainingMs = new Date(user.otp_expires_at).getTime() - Date.now();
      const cooldownRemainingSec = Math.ceil((remainingMs - 9 * 60 * 1000) / 1000);
      if (cooldownRemainingSec > 0) {
        res.status(429).json({
          message: `Vui lòng đợi ${cooldownRemainingSec} giây trước khi yêu cầu gửi lại mã xác thực.`,
          retryAfterSeconds: cooldownRemainingSec,
        });
        return;
      }
    }

    const otpCode = generateOtpCode();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 phút

    await pool.query('UPDATE users SET otp_code = $1, otp_expires_at = $2 WHERE id = $3', [
      otpCode,
      otpExpiresAt,
      userId,
    ]);

    if (user.email) {
      await emailService.sendOtpEmail(user.email, otpCode, 'delete_account');
    }

    console.log(`🔑 [OTP DELETE ACCOUNT]: Mã OTP xóa tài khoản của ${user.email || user.phone} là: ${otpCode}`);

    res.status(200).json({
      message: user.email
        ? `Mã xác thực OTP đã được gửi đến email ${user.email}. Vui lòng nhập mã để xác nhận xóa tài khoản.`
        : 'Mã xác thực OTP đã được tạo. Vui lòng nhập mã để xác nhận xóa tài khoản.',
      account: user.email || user.phone,
      // Không trả mã OTP trong API response để đảm bảo bảo mật xác thực email
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi gửi yêu cầu xóa tài khoản.', error: (error as Error).message });
  }
};

// 11. Xác nhận mã OTP xóa tài khoản: Đưa vào trạng thái chờ xóa 30 ngày (soft delete)
export const confirmDeleteAccount = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { otpCode } = req.body;

  if (!userId) {
    res.status(401).json({ message: 'Vui lòng đăng nhập để thực hiện chức năng này.' });
    return;
  }

  if (!otpCode) {
    res.status(400).json({ message: 'Vui lòng nhập mã xác thực OTP.' });
    return;
  }

  try {
    const userRes = await pool.query(
      `SELECT id, email, phone, otp_code, otp_expires_at FROM users WHERE id = $1`,
      [userId]
    );

    if (userRes.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy tài khoản.' });
      return;
    }

    const user = userRes.rows[0];
    if (user.otp_code !== String(otpCode).trim()) {
      res.status(400).json({ message: 'Mã OTP không chính xác.' });
      return;
    }

    if (user.otp_expires_at && new Date(user.otp_expires_at).getTime() < Date.now()) {
      res.status(400).json({ message: 'Mã OTP đã hết hạn. Vui lòng yêu cầu gửi lại mã mới.' });
      return;
    }

    // Đưa tài khoản vào trạng thái chờ xóa (soft delete trong 30 ngày)
    await pool.query(
      `UPDATE users SET is_deleted = TRUE, deleted_at = NOW(), otp_code = NULL, otp_expires_at = NULL WHERE id = $1`,
      [userId]
    );

    res.status(200).json({
      message: 'Tài khoản của bạn đã được đưa vào trạng thái chờ xóa và sẽ bị xóa hoàn toàn sau 30 ngày. Trong vòng 30 ngày này, nếu bạn đăng nhập lại hệ thống sẽ cho phép khôi phục tài khoản.',
      deletedAt: new Date().toISOString(),
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi xác nhận xóa tài khoản.', error: (error as Error).message });
  }
};

// 12. Gửi lại mã OTP khôi phục tài khoản
export const sendRestoreOtp = async (req: Request, res: Response): Promise<void> => {
  const account = req.body.account || req.body.email || req.body.phone;

  if (!account) {
    res.status(400).json({ message: 'Vui lòng cung cấp email hoặc số điện thoại.' });
    return;
  }

  try {
    const trimmedAcc = String(account).trim();
    const userRes = await pool.query(
      `SELECT * FROM users WHERE (LOWER(email) = LOWER($1) OR phone = $1) AND is_deleted = TRUE`,
      [trimmedAcc]
    );

    if (userRes.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy tài khoản trong danh sách chờ xóa.' });
      return;
    }

    const user = userRes.rows[0];
    const deletedTime = user.deleted_at ? new Date(user.deleted_at).getTime() : Date.now();
    const daysPassed = (Date.now() - deletedTime) / (1000 * 60 * 60 * 24);

    if (daysPassed > 30) {
      res.status(403).json({ message: 'Tài khoản đã quá thời hạn 30 ngày khôi phục.' });
      return;
    }

    // Chặn gửi lại OTP liên tục trong vòng 60 giây (hiệu lực OTP 10 phút => còn > 9 phút là vừa gửi)
    if (user.otp_expires_at) {
      const remainingMs = new Date(user.otp_expires_at).getTime() - Date.now();
      const cooldownRemainingSec = Math.ceil((remainingMs - 9 * 60 * 1000) / 1000);
      if (cooldownRemainingSec > 0) {
        res.status(429).json({
          message: `Vui lòng đợi ${cooldownRemainingSec} giây trước khi yêu cầu gửi lại mã xác thực.`,
          retryAfterSeconds: cooldownRemainingSec,
        });
        return;
      }
    }

    const otpCode = generateOtpCode();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await pool.query('UPDATE users SET otp_code = $1, otp_expires_at = $2 WHERE id = $3', [
      otpCode,
      otpExpiresAt,
      user.id,
    ]);

    if (user.email) {
      await emailService.sendOtpEmail(user.email, otpCode, 'restore_account');
    }

    console.log(`🔑 [OTP RESEND RESTORE ACCOUNT]: Mã OTP khôi phục gửi lại của ${user.email || user.phone} là: ${otpCode}`);

    res.status(200).json({
      message: 'Mã xác thực OTP khôi phục tài khoản mới đã được gửi!',
      // Không trả mã OTP trong API response để đảm bảo bảo mật xác thực email
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi gửi lại mã OTP khôi phục.', error: (error as Error).message });
  }
};

// 13. Khôi phục tài khoản đã bị yêu cầu xóa (trong vòng 30 ngày) bằng mã OTP
export const restoreAccount = async (req: Request, res: Response): Promise<void> => {
  const account = req.body.account || req.body.email || req.body.phone;
  const otpCode = req.body.otpCode || req.body.code;

  if (!account || !otpCode) {
    res.status(400).json({ message: 'Vui lòng nhập tài khoản và mã OTP.' });
    return;
  }

  try {
    const trimmedAcc = String(account).trim();
    const userRes = await pool.query(
      `SELECT * FROM users WHERE (LOWER(email) = LOWER($1) OR phone = $1) AND is_deleted = TRUE`,
      [trimmedAcc]
    );

    if (userRes.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy tài khoản trong trạng thái chờ xóa.' });
      return;
    }

    const user = userRes.rows[0];
    if (user.otp_code !== String(otpCode).trim()) {
      res.status(400).json({ message: 'Mã OTP không chính xác.' });
      return;
    }

    if (user.otp_expires_at && new Date(user.otp_expires_at).getTime() < Date.now()) {
      res.status(400).json({ message: 'Mã OTP đã hết hạn. Vui lòng đăng nhập lại để nhận mã mới.' });
      return;
    }

    // Khôi phục tài khoản
    await pool.query(
      `UPDATE users SET is_deleted = FALSE, deleted_at = NULL, otp_code = NULL, otp_expires_at = NULL WHERE id = $1`,
      [user.id]
    );

    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    const { password_hash, otp_code, ...userProfile } = user;

    res.status(200).json({
      message: 'Khôi phục tài khoản thành công! Chào mừng bạn quay trở lại.',
      token,
      user: {
        ...userProfile,
        is_deleted: false,
        deleted_at: null,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi khôi phục tài khoản.', error: (error as Error).message });
  }
};
