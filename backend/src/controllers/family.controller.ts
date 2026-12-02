import { Response } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { pool } from '../config/db';
import { AuthRequest } from '../middlewares/auth.middleware';

// 1. Tạo gia đình mới (Người tạo mặc định là Trưởng nhóm - Owner)
export const createFamily = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { familyName, memberDisplayName, relationship } = req.body;

  if (!familyName || !memberDisplayName) {
    res.status(400).json({ message: 'Vui lòng nhập tên gia đình và tên hiển thị của bạn.' });
    return;
  }

  // Mỗi tài khoản chỉ thuộc một nhóm gia đình tại một thời điểm
  const checkExistingFam = await pool.query(
    'SELECT id, family_id FROM family_members WHERE user_id = $1 AND family_id IS NOT NULL LIMIT 1',
    [userId]
  );
  if (checkExistingFam.rows.length > 0) {
    res.status(400).json({
      message: 'Bạn đã tham gia một nhóm gia đình rồi. Mỗi tài khoản chỉ thuộc một nhóm gia đình tại một thời điểm. Vui lòng rời nhóm hiện tại trước khi tạo nhóm mới.',
    });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const inviteCode = crypto.randomBytes(3).toString('hex').toUpperCase();

    const familyRes = await client.query(
      `INSERT INTO families (name, invite_code, created_by)
       VALUES ($1, $2, $3)
       RETURNING id, name, invite_code, created_at`,
      [familyName, inviteCode, userId]
    );
    const newFamily = familyRes.rows[0];

    // Nếu người dùng đã có bản ghi cá nhân (family_id IS NULL), cập nhật bản ghi đó để giữ nguyên toàn bộ dữ liệu cá nhân cũ
    const existingPersonal = await client.query(
      'SELECT id FROM family_members WHERE user_id = $1 AND family_id IS NULL LIMIT 1',
      [userId]
    );

    let memberRes: any;
    if (existingPersonal.rows.length > 0) {
      memberRes = await client.query(
        `UPDATE family_members
         SET family_id = $1, display_name = $2, role = 'owner', relationship = $3
         WHERE id = $4
         RETURNING id, family_id, display_name, role, is_dependent, relationship`,
        [newFamily.id, memberDisplayName, relationship || 'Trưởng nhóm', existingPersonal.rows[0].id]
      );
    } else {
      memberRes = await client.query(
        `INSERT INTO family_members (family_id, user_id, display_name, role, is_dependent, managed_by, relationship)
         VALUES ($1, $2, $3, 'owner', FALSE, NULL, $4)
         RETURNING id, family_id, display_name, role, is_dependent, relationship`,
        [newFamily.id, userId, memberDisplayName, relationship || 'Trưởng nhóm']
      );
    }

    await client.query('COMMIT');

    const membership = {
      ...memberRes.rows[0],
      member_id: memberRes.rows[0].id,
      family_id: newFamily.id,
      family_name: newFamily.name,
      role: 'owner',
    };

    res.status(201).json({
      message: 'Tạo không gian gia đình thành công.',
      family: newFamily,
      membership,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: 'Lỗi khi tạo gia đình.', error: (error as Error).message });
  } finally {
    client.release();
  }
};

// 2. Gia nhập gia đình bằng mã mời / QR Code
export const joinFamilyByCode = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { inviteCode, displayName, relationship } = req.body;

  if (!inviteCode || !String(inviteCode).trim()) {
    res.status(400).json({ message: 'Vui lòng cung cấp mã mời gia đình.' });
    return;
  }

  let cleanInviteCode = String(inviteCode).trim().toUpperCase();
  // Nếu là chuỗi JSON từ QR code
  if (cleanInviteCode.startsWith('{') && cleanInviteCode.endsWith('}')) {
    try {
      const parsed = JSON.parse(cleanInviteCode);
      if (parsed.inviteCode) cleanInviteCode = String(parsed.inviteCode).trim().toUpperCase();
    } catch {}
  }

  try {
    const familyRes = await pool.query(
      `SELECT id, name, invite_code FROM families 
       WHERE UPPER(TRIM(invite_code)) = UPPER(TRIM($1))`, 
      [cleanInviteCode]
    );

    if (familyRes.rows.length === 0) {
      res.status(404).json({ message: 'Mã mời gia đình không tồn tại hoặc không chính xác.' });
      return;
    }

    const family = familyRes.rows[0];

    const checkMember = await pool.query(
      'SELECT id FROM family_members WHERE family_id = $1 AND user_id = $2',
      [family.id, userId]
    );

    if (checkMember.rows.length > 0) {
      res.status(409).json({ message: 'Bạn đã là thành viên của gia đình này rồi.' });
      return;
    }

    // Mỗi tài khoản chỉ thuộc một nhóm gia đình tại một thời điểm
    // Kiểm tra xem user có đang ở nhóm gia đình KHÁC còn tồn tại không
    const checkOtherFam = await pool.query(
      `SELECT fm.id, fm.family_id, f.name AS family_name 
       FROM family_members fm 
       JOIN families f ON fm.family_id = f.id 
       WHERE fm.user_id = $1 AND fm.family_id != $2 
       LIMIT 1`,
      [userId, family.id]
    );

    if (checkOtherFam.rows.length > 0) {
      const otherFamId = checkOtherFam.rows[0].family_id;
      // Kiểm tra xem nhóm cũ có thành viên nào khác hoặc người phụ thuộc không
      const otherMembersCountRes = await pool.query(
        'SELECT COUNT(*) AS total FROM family_members WHERE family_id = $1 AND (user_id != $2 OR user_id IS NULL)',
        [otherFamId, userId]
      );
      const otherCount = parseInt(otherMembersCountRes.rows[0]?.total || '0', 10);

      if (otherCount === 0) {
        // Nhóm cũ chỉ có duy nhất tài khoản này (nhóm trống/tạo nháp): Tự động dọn dẹp để gia nhập nhóm mới
        await pool.query('UPDATE family_members SET family_id = NULL WHERE family_id = $1', [otherFamId]);
        await pool.query('DELETE FROM families WHERE id = $1', [otherFamId]);
      } else {
        res.status(400).json({
          message: `Bạn đang là thành viên của nhóm "${checkOtherFam.rows[0].family_name}". Mỗi tài khoản chỉ thuộc một nhóm gia đình tại một thời điểm. Vui lòng rời nhóm hiện tại trước khi tham gia nhóm mới.`,
        });
        return;
      }
    }

    // Xác định tên hiển thị: nếu không nhập thì ưu tiên lấy tên tài khoản, mặc định "Thành viên"
    let finalDisplayName = displayName ? String(displayName).trim() : '';
    if (!finalDisplayName && userId) {
      const userRes = await pool.query('SELECT full_name FROM users WHERE id = $1', [userId]);
      finalDisplayName = userRes.rows[0]?.full_name || '';
    }
    if (!finalDisplayName) {
      finalDisplayName = 'Thành viên';
    }

    // Xác định mối quan hệ: không bắt buộc, nếu không chọn mặc định là "Thành viên"
    const finalRelationship = (relationship && String(relationship).trim()) 
      ? String(relationship).trim() 
      : 'Thành viên';

    // Nếu đã có bản ghi cá nhân (family_id IS NULL), cập nhật bản ghi đó để bảo toàn toàn bộ dữ liệu cá nhân cũ
    const existingPersonal = await pool.query(
      `SELECT id FROM family_members 
       WHERE user_id = $1 AND (family_id IS NULL OR family_id NOT IN (SELECT id FROM families)) 
       ORDER BY (family_id IS NULL) DESC 
       LIMIT 1`,
      [userId]
    );

    let memberRes: any;
    if (existingPersonal.rows.length > 0) {
      memberRes = await pool.query(
        `UPDATE family_members
         SET family_id = $1, display_name = $2, role = 'member', relationship = $3, joined_at = NOW()
         WHERE id = $4
         RETURNING id, family_id, display_name, role, is_dependent, managed_by, relationship, joined_at`,
        [family.id, finalDisplayName, finalRelationship, existingPersonal.rows[0].id]
      );
    } else {
      memberRes = await pool.query(
        `INSERT INTO family_members (family_id, user_id, display_name, role, is_dependent, managed_by, relationship, joined_at)
         VALUES ($1, $2, $3, 'member', FALSE, NULL, $4, NOW())
         RETURNING id, family_id, display_name, role, is_dependent, managed_by, relationship, joined_at`,
        [family.id, userId, finalDisplayName, finalRelationship]
      );
    }

    const membership = {
      ...memberRes.rows[0],
      member_id: memberRes.rows[0].id,
      family_id: family.id,
      family_name: family.name,
      invite_code: family.invite_code,
      role: 'member',
    };

    res.status(200).json({
      message: `Tham gia gia đình ${family.name} thành công với tư cách Thành viên.`,
      family,
      membership,
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi gia nhập gia đình.', error: (error as Error).message });
  }
};

// 3. Lấy danh sách thành viên và các nhóm gia đình của tài khoản
export const getMyFamilies = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;

  try {
    const query = `
      SELECT 
        f.id AS family_id,
        f.name AS family_name,
        f.invite_code,
        fm.id AS member_id,
        fm.user_id,
        fm.role,
        fm.display_name,
        fm.relationship,
        fm.is_dependent,
        fm.managed_by,
        fm.joined_at,
        CASE
          WHEN fm.manager_ids IS NOT NULL AND COALESCE(array_length(fm.manager_ids, 1), 0) > 0 THEN fm.manager_ids
          WHEN fm.managed_by IS NOT NULL THEN ARRAY[fm.managed_by]::uuid[]
          ELSE '{}'::uuid[]
        END AS manager_ids,
        COALESCE(fm.date_of_birth, u_self.date_of_birth) AS date_of_birth,
        COALESCE(fm_mgr.display_name, u.full_name, 'Trưởng nhóm') AS manager_name
      FROM family_members fm
      JOIN families f ON fm.family_id = f.id
      LEFT JOIN users u ON fm.managed_by = u.id
      LEFT JOIN users u_self ON fm.user_id = u_self.id
      LEFT JOIN family_members fm_mgr ON fm.managed_by = fm_mgr.user_id AND fm_mgr.family_id = fm.family_id
      WHERE fm.family_id IN (
        SELECT family_id FROM family_members
        WHERE (user_id = $1 OR managed_by = $1 OR $1 = ANY(COALESCE(manager_ids, '{}'::uuid[])))
          AND family_id IS NOT NULL
      )
      ORDER BY 
        CASE WHEN fm.role = 'owner' THEN 1 WHEN fm.role = 'deputy' THEN 2 ELSE 3 END,
        fm.is_dependent ASC,
        fm.joined_at ASC
    `;
    const result = await pool.query(query, [userId]);

    // Nếu người dùng chưa tham gia nhóm gia đình nào, lấy bản ghi hồ sơ cá nhân độc lập (bảo toàn dữ liệu)
    if (result.rows.length === 0) {
      let personalRes = await pool.query(
        `SELECT 
           NULL AS family_id,
           NULL AS family_name,
           NULL AS invite_code,
           fm.id AS member_id,
           fm.user_id,
           fm.role,
           fm.display_name,
           fm.relationship,
           fm.is_dependent,
           fm.managed_by,
           COALESCE(fm.manager_ids, '{}'::uuid[]) AS manager_ids,
           fm.joined_at,
           COALESCE(fm.date_of_birth, u.date_of_birth) AS date_of_birth,
           NULL AS manager_name
         FROM family_members fm
         JOIN users u ON fm.user_id = u.id
         WHERE fm.user_id = $1 AND fm.family_id IS NULL
         LIMIT 1`,
        [userId]
      );

      // Tự động khởi tạo hồ sơ cá nhân độc lập nếu tài khoản mới tạo chưa có bản ghi family_members
      if (personalRes.rows.length === 0 && userId) {
        const userCheck = await pool.query('SELECT id, full_name FROM users WHERE id = $1', [userId]);
        if (userCheck.rows.length > 0) {
          const u = userCheck.rows[0];
          await pool.query(
            `INSERT INTO family_members (family_id, user_id, display_name, role, is_dependent, relationship)
             VALUES (NULL, $1, $2, 'member', FALSE, 'Bản thân')`,
            [u.id, u.full_name || 'Bản thân']
          );
          personalRes = await pool.query(
            `SELECT 
               NULL AS family_id,
               NULL AS family_name,
               NULL AS invite_code,
               fm.id AS member_id,
               fm.user_id,
               fm.role,
               fm.display_name,
               fm.relationship,
               fm.is_dependent,
               fm.managed_by,
               COALESCE(fm.manager_ids, '{}'::uuid[]) AS manager_ids,
               fm.joined_at,
               COALESCE(fm.date_of_birth, u.date_of_birth) AS date_of_birth,
               NULL AS manager_name
             FROM family_members fm
             JOIN users u ON fm.user_id = u.id
             WHERE fm.user_id = $1 AND fm.family_id IS NULL
             LIMIT 1`,
            [userId]
          );
        }
      }

      if (personalRes.rows.length > 0) {
        res.status(200).json({ families: personalRes.rows });
        return;
      }
    }

    res.status(200).json({ families: result.rows });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi lấy danh sách gia đình.', error: (error as Error).message });
  }
};

// 3b. Lấy danh sách toàn bộ thành viên trong nhóm gia đình (Cho Trưởng nhóm & Thành viên)
export const getFamilyMembers = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { familyId } = req.params;

  if (!familyId) {
    res.status(400).json({ message: 'Vui lòng cung cấp mã nhóm gia đình.' });
    return;
  }

  try {
    // Kiểm tra người yêu cầu có thuộc gia đình không
    const checkMembership = await pool.query(
      'SELECT role FROM family_members WHERE family_id = $1 AND (user_id = $2 OR managed_by = $2 OR $2 = ANY(COALESCE(manager_ids, \'{}\'::uuid[])))',
      [familyId, userId]
    );

    if (checkMembership.rows.length === 0) {
      res.status(403).json({ message: 'Bạn không có quyền xem thông tin gia đình này.' });
      return;
    }

    const membersRes = await pool.query(
      `SELECT 
        fm.id AS member_id,
        fm.family_id,
        fm.user_id,
        fm.display_name,
        fm.role,
        fm.is_dependent,
        fm.managed_by,
        CASE
          WHEN fm.manager_ids IS NOT NULL AND COALESCE(array_length(fm.manager_ids, 1), 0) > 0 THEN fm.manager_ids
          WHEN fm.managed_by IS NOT NULL THEN ARRAY[fm.managed_by]::uuid[]
          ELSE '{}'::uuid[]
        END AS manager_ids,
        fm.relationship,
        fm.joined_at,
        COALESCE(fm.date_of_birth, u.date_of_birth) AS date_of_birth,
        COALESCE(fm_mgr.display_name, u.full_name, 'Trưởng nhóm') AS manager_name
       FROM family_members fm
       LEFT JOIN users u ON fm.user_id = u.id
       LEFT JOIN family_members fm_mgr ON fm.managed_by = fm_mgr.user_id AND fm_mgr.family_id = fm.family_id
       WHERE fm.family_id = $1
       ORDER BY 
         CASE WHEN fm.role = 'owner' THEN 1 WHEN fm.role = 'deputy' THEN 2 ELSE 3 END,
         fm.is_dependent ASC,
         fm.joined_at ASC`,
      [familyId]
    );

    res.status(200).json({ members: membersRes.rows });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi lấy danh sách thành viên gia đình.', error: (error as Error).message });
  }
};

// 4. Tạo hồ sơ người phụ thuộc (Trẻ nhỏ, người lớn tuổi - Không có ứng dụng độc lập hoặc tạo kèm tài khoản)
export const createDependentProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { familyId, displayName, relationship, dateOfBirth, managerIds, account, password } = req.body;

  if (!familyId || !displayName?.trim()) {
    res.status(400).json({ message: 'Vui lòng cung cấp mã gia đình và tên người phụ thuộc.' });
    return;
  }

  try {
    // Bất kỳ thành viên nào thuộc gia đình đều có thể tạo hồ sơ phụ thuộc
    const checkRole = await pool.query(
      `SELECT role FROM family_members WHERE family_id = $1 AND user_id = $2`,
      [familyId, userId]
    );

    if (checkRole.rows.length === 0) {
      res.status(403).json({ message: 'Bạn phải là thành viên gia đình để thêm hồ sơ phụ thuộc.' });
      return;
    }

    // Validate dateOfBirth nếu có
    let validatedDob: string | null = null;
    if (dateOfBirth) {
      const dob = new Date(dateOfBirth);
      if (!isNaN(dob.getTime()) && dob <= new Date()) {
        validatedDob = dateOfBirth;
      }
    }

    // Xử lý danh sách người quản lý được chọn (cho phép 1 hoặc nhiều thành viên có tài khoản)
    let finalManagerIds: string[] = [];
    if (Array.isArray(managerIds) && managerIds.length > 0) {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const validUuids = managerIds.filter((id: any) => typeof id === 'string' && uuidRegex.test(id));
      if (validUuids.length > 0) {
        const validMgrsRes = await pool.query(
          `SELECT user_id FROM family_members 
           WHERE family_id = $1 AND user_id IS NOT NULL AND is_dependent = FALSE AND (user_id = ANY($2::uuid[]) OR id = ANY($2::uuid[]))`,
          [familyId, validUuids]
        );
        finalManagerIds = validMgrsRes.rows.map((r: any) => r.user_id).filter(Boolean);
      }
    }

    // Mặc định nếu không chọn hoặc rỗng thì người tạo (userId) là người quản lý
    if (finalManagerIds.length === 0 && userId) {
      finalManagerIds = [userId];
    }

    const primaryManagerId = finalManagerIds[0] || userId;

    // Nếu người dùng nhập kèm tài khoản đăng nhập & mật khẩu ngay khi tạo
    if (account && String(account).trim()) {
      const trimmedAccount = String(account).trim();
      if (!password || String(password).length < 8) {
        res.status(400).json({ message: 'Mật khẩu tài khoản phải có ít nhất 8 ký tự.' });
        return;
      }
      const normalizedPhoneCandidate = trimmedAccount.replace(/[\s.-]/g, '');
      const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedAccount);
      const isPhone = /^\+?[0-9]{8,15}$/.test(normalizedPhoneCandidate);
      const isUsername = /^[a-zA-Z0-9._-]{3,50}$/.test(trimmedAccount);

      if (!isEmail && !isPhone && !isUsername) {
        res.status(400).json({
          message: 'Tên đăng nhập phải là Email hợp lệ, Số điện thoại (8-15 chữ số) hoặc Tên tài khoản (từ 3 ký tự trở lên).',
        });
        return;
      }

      const email = isPhone ? null : trimmedAccount.toLowerCase();
      const phone = isPhone ? normalizedPhoneCandidate : null;

      const existingUser = await pool.query(
        'SELECT id FROM users WHERE (email IS NOT NULL AND LOWER(email) = LOWER($1)) OR (phone IS NOT NULL AND phone = $2)',
        [email || null, phone || null]
      );
      if (existingUser.rows.length > 0) {
        res.status(409).json({
          message: 'Email, Số điện thoại hoặc Tên đăng nhập này đã được sử dụng. Vui lòng chọn tài khoản khác.',
        });
        return;
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const passwordHash = await bcrypt.hash(String(password), 10);
        const newUserRes = await client.query(
          `INSERT INTO users (full_name, email, phone, password_hash, date_of_birth, is_verified)
           VALUES ($1, $2, $3, $4, $5, TRUE)
           RETURNING id, full_name, email, phone, date_of_birth, is_verified, created_at`,
          [displayName.trim(), email, phone, passwordHash, validatedDob]
        );
        const newUser = newUserRes.rows[0];

        const result = await client.query(
          `INSERT INTO family_members (family_id, user_id, display_name, role, is_dependent, managed_by, manager_ids, relationship, date_of_birth)
           VALUES ($1, $2, $3, 'member', FALSE, NULL, '{}'::uuid[], $4, $5)
           RETURNING id, family_id, user_id, display_name, role, is_dependent, managed_by, manager_ids, relationship, date_of_birth, joined_at`,
          [familyId, newUser.id, displayName.trim(), relationship?.trim() || 'Thành viên', validatedDob]
        );
        await client.query('COMMIT');

        res.status(201).json({
          message: `Tạo hồ sơ và tài khoản đăng nhập (${trimmedAccount}) thành công!`,
          member: result.rows[0],
          user: {
            id: newUser.id,
            fullName: newUser.full_name,
            account: email || phone,
          },
        });
        return;
      } catch (txErr) {
        await client.query('ROLLBACK');
        throw txErr;
      } finally {
        client.release();
      }
    }

    const result = await pool.query(
      `INSERT INTO family_members (family_id, user_id, display_name, role, is_dependent, managed_by, manager_ids, relationship, date_of_birth)
       VALUES ($1, NULL, $2, 'member', TRUE, $3, $4::uuid[], $5, $6)
       RETURNING id, family_id, display_name, role, is_dependent, managed_by, manager_ids, relationship, date_of_birth, joined_at`,
      [familyId, displayName.trim(), primaryManagerId, finalManagerIds, relationship?.trim() || 'Người phụ thuộc', validatedDob]
    );

    res.status(201).json({
      message: 'Tạo hồ sơ thành viên phụ thuộc thành công.',
      member: result.rows[0],
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi tạo hồ sơ phụ thuộc.', error: (error as Error).message });
  }
};

// 5. Phân quyền vai trò (Owner chỉ định Phó nhóm / Thành viên)
export const assignRole = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { familyId, targetMemberId, newRole } = req.body;

  if (!familyId || !targetMemberId || !['deputy', 'member'].includes(newRole)) {
    res.status(400).json({ message: 'Vui lòng chọn thành viên và vai trò hợp lệ (deputy/member).' });
    return;
  }

  try {
    const checkOwner = await pool.query(
      'SELECT role FROM family_members WHERE family_id = $1 AND user_id = $2',
      [familyId, userId]
    );

    const famRes = await pool.query('SELECT created_by FROM families WHERE id = $1', [familyId]);
    const isCreator = famRes.rows[0]?.created_by === userId;

    if ((checkOwner.rows.length === 0 || checkOwner.rows[0].role !== 'owner') && !isCreator) {
      res.status(403).json({ message: 'Chỉ Trưởng nhóm mới có quyền chỉ định hoặc thay đổi vai trò thành viên.' });
      return;
    }

    await pool.query('UPDATE family_members SET role = $1 WHERE (id = $2 OR user_id = $2) AND family_id = $3', [
      newRole,
      targetMemberId,
      familyId,
    ]);

    res.status(200).json({ message: `Cập nhật vai trò thành công: ${newRole === 'deputy' ? 'Phó nhóm' : 'Thành viên'}.` });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi phân quyền thành viên.', error: (error as Error).message });
  }
};

// 6. Xóa thành viên khỏi nhóm gia đình (Owner có toàn quyền, Manager xóa phụ thuộc của mình)
export const removeMember = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { familyId, targetMemberId } = req.body;

  if (!targetMemberId) {
    res.status(400).json({ message: 'Vui lòng cung cấp mã thành viên cần xóa.' });
    return;
  }

  try {
    // 1. Tìm thông tin thành viên cần xóa (hỗ trợ cả tìm theo id hoặc user_id)
    const targetRes = await pool.query(
      `SELECT id, role, user_id, family_id, display_name, managed_by, manager_ids, is_dependent
       FROM family_members
       WHERE id = $1 OR user_id = $1`,
      [targetMemberId]
    );

    if (targetRes.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy thành viên trong gia đình.' });
      return;
    }

    const target = targetRes.rows[0];
    const actualFamilyId = target.family_id || familyId;
    const actualTargetMemberId = target.id;

    if (!actualFamilyId) {
      res.status(400).json({ message: 'Không xác định được nhóm gia đình của thành viên.' });
      return;
    }

    // 2. Xác định vai trò của người yêu cầu xóa (Requester)
    const requesterRes = await pool.query(
      'SELECT id, role, user_id FROM family_members WHERE family_id = $1 AND user_id = $2',
      [actualFamilyId, userId]
    );

    const requesterRole = requesterRes.rows[0]?.role;
    const requesterMemberId = requesterRes.rows[0]?.id;

    // Kiểm tra thêm từ bảng families nếu requester là người tạo nhóm (created_by)
    const famRes = await pool.query('SELECT created_by FROM families WHERE id = $1', [actualFamilyId]);
    const isCreator = famRes.rows[0]?.created_by === userId;

    const isOwner = requesterRole === 'owner' || isCreator;
    const isDeputy = requesterRole === 'deputy';

    // 3. Không cho phép xóa chính tài khoản Trưởng nhóm hoặc tự xóa bản thân qua API xóa thành viên
    if (target.role === 'owner' || target.user_id === userId || actualTargetMemberId === requesterMemberId) {
      res.status(400).json({
        message: 'Tài khoản Trưởng nhóm không thể bị xóa theo cách này. Nếu muốn chuyển giao hoặc giải tán, vui lòng sử dụng chức năng Chuyển nhượng quyền Trưởng nhóm hoặc Giải tán nhóm gia đình.',
      });
      return;
    }

    // 4. QUY TẮC: CHỈ CÓ TRƯỞNG NHÓM MỚI CÓ QUYỀN XÓA TÀI KHOẢN PHỤ THUỘC
    if (target.is_dependent) {
      if (!isOwner) {
        res.status(403).json({ message: 'Chỉ có Trưởng nhóm mới có quyền xóa tài khoản phụ thuộc.' });
        return;
      }
      await pool.query('DELETE FROM family_members WHERE id = $1', [actualTargetMemberId]);
      res.status(200).json({ message: 'Đã xóa tài khoản phụ thuộc thành công.' });
      return;
    }

    // 5. Đối với tài khoản người dùng độc lập:
    // Trưởng nhóm xóa được thành viên thường & phó nhóm.
    // Phó nhóm chỉ xóa được thành viên thường.
    if (!isOwner && !(isDeputy && target.role === 'member')) {
      res.status(403).json({
        message: 'Bạn không có quyền xóa thành viên này. Chỉ Trưởng nhóm hoặc Phó nhóm mới có quyền thực hiện.',
      });
      return;
    }

    // Nếu thành viên độc lập bị xóa đang là người chăm sóc các tài khoản phụ thuộc:
    // Chuyển quyền quản lý hồ sơ phụ thuộc về cho Trưởng nhóm để tránh mồ côi
    if (target.user_id) {
      const ownerMemberRes = await pool.query(
        `SELECT id, user_id FROM family_members WHERE family_id = $1 AND role = 'owner' LIMIT 1`,
        [actualFamilyId]
      );
      const ownerUserId = ownerMemberRes.rows[0]?.user_id || userId;

      if (ownerUserId) {
        await pool.query(
          `UPDATE family_members
           SET managed_by = $1
           WHERE family_id = $2 AND is_dependent = TRUE AND (managed_by = $3 OR managed_by = $4)`,
          [ownerUserId, actualFamilyId, target.user_id, actualTargetMemberId]
        );
      }
    }

    // Bảo toàn dữ liệu y tế: tài khoản người dùng độc lập chỉ tách khỏi gia đình (family_id = NULL)
    await pool.query(
      `UPDATE family_members SET family_id = NULL, role = 'member', relationship = 'Bản thân' WHERE id = $1`,
      [actualTargetMemberId]
    );

    res.status(200).json({ message: 'Đã xóa thành viên ra khỏi nhóm gia đình. Dữ liệu cá nhân của thành viên được bảo toàn.' });
  } catch (error) {
    console.error('Lỗi khi xóa thành viên:', error);
    res.status(500).json({ message: 'Lỗi khi xóa thành viên.', error: (error as Error).message });
  }
};

// 7. Chuyển nhượng quyền Trưởng nhóm (Transfer Ownership)
export const transferOwner = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { familyId, targetMemberId } = req.body;

  try {
    const ownerRes = await pool.query(
      'SELECT id FROM family_members WHERE family_id = $1 AND user_id = $2 AND role = \'owner\'',
      [familyId, userId]
    );

    const famRes = await pool.query('SELECT created_by FROM families WHERE id = $1', [familyId]);
    const isCreator = famRes.rows[0]?.created_by === userId;

    if (ownerRes.rows.length === 0 && !isCreator) {
      res.status(403).json({ message: 'Chỉ Trưởng nhóm mới có quyền chuyển nhượng quyền quản lý nhóm.' });
      return;
    }

    const currentOwnerMemberId = ownerRes.rows[0]?.id;

    if (currentOwnerMemberId) {
      await pool.query('UPDATE family_members SET role = \'member\' WHERE id = $1', [currentOwnerMemberId]);
    }
    await pool.query('UPDATE family_members SET role = \'owner\' WHERE id = $1 OR user_id = $1', [targetMemberId]);

    // Đồng thời cập nhật families.created_by sang user_id mới nếu có
    const newOwnerRes = await pool.query('SELECT user_id FROM family_members WHERE id = $1 OR user_id = $1', [targetMemberId]);
    if (newOwnerRes.rows[0]?.user_id) {
      await pool.query('UPDATE families SET created_by = $1 WHERE id = $2', [newOwnerRes.rows[0].user_id, familyId]);
    }

    res.status(200).json({ message: 'Chuyển nhượng quyền Trưởng nhóm thành công.' });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi chuyển nhượng quyền trưởng nhóm.', error: (error as Error).message });
  }
};

// 7b. Thay đổi người chăm sóc chính của Thành viên phụ thuộc
export const transferDependentManager = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { familyId, targetMemberId, newManagerUserId } = req.body;

  if (!familyId || !targetMemberId || !newManagerUserId) {
    res.status(400).json({ message: 'Vui lòng cung cấp mã gia đình, mã thành viên phụ thuộc và người chăm sóc mới.' });
    return;
  }

  try {
    const requesterRes = await pool.query(
      'SELECT role FROM family_members WHERE family_id = $1 AND user_id = $2',
      [familyId, userId]
    );
    const requesterRole = requesterRes.rows[0]?.role;

    const targetRes = await pool.query(
      'SELECT is_dependent, managed_by, manager_ids, display_name FROM family_members WHERE id = $1 AND family_id = $2',
      [targetMemberId, familyId]
    );

    if (targetRes.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy thành viên phụ thuộc.' });
      return;
    }

    const target = targetRes.rows[0];
    if (!target.is_dependent) {
      res.status(400).json({ message: 'Chức năng chuyển quyền quản lý chỉ áp dụng cho thành viên phụ thuộc.' });
      return;
    }

    const isOwner = requesterRole === 'owner';
    const isDeputy = requesterRole === 'deputy';
    const isCurrentManager =
      target.managed_by === userId ||
      (Boolean(userId) && Array.isArray(target.manager_ids) && target.manager_ids.includes(userId as string));

    if (!isOwner && !isDeputy && !isCurrentManager) {
      res.status(403).json({ message: 'Bạn không có quyền chuyển đổi người quản lý thành viên này.' });
      return;
    }

    // Tìm user_id của người chăm sóc mới trong cùng gia đình
    const newManagerRes = await pool.query(
      'SELECT user_id, display_name FROM family_members WHERE family_id = $1 AND (user_id = $2 OR id = $2) AND is_dependent = FALSE',
      [familyId, newManagerUserId]
    );

    if (newManagerRes.rows.length === 0 || !newManagerRes.rows[0].user_id) {
      res.status(400).json({ message: 'Người quản lý mới phải là một thành viên sử dụng app độc lập trong gia đình.' });
      return;
    }

    const targetNewManagerUserId = newManagerRes.rows[0].user_id;

    // Cập nhật danh sách manager_ids:
    let currentMgrs: string[] = Array.isArray(target.manager_ids) && target.manager_ids.length > 0
      ? target.manager_ids
      : (target.managed_by ? [target.managed_by] : []);

    // Loại bỏ người quản lý chính cũ khỏi danh sách khi chuyển giao người chịu trách nhiệm chính
    if (target.managed_by && target.managed_by !== targetNewManagerUserId) {
      currentMgrs = currentMgrs.filter((mId) => mId !== target.managed_by);
    }
    if (isCurrentManager && !isOwner && userId !== targetNewManagerUserId) {
      currentMgrs = currentMgrs.filter((mId) => mId !== userId);
    }
    // Thêm người mới vào đầu danh sách nếu chưa có
    if (!currentMgrs.includes(targetNewManagerUserId)) {
      currentMgrs.unshift(targetNewManagerUserId);
    }
    if (currentMgrs.length === 0) {
      currentMgrs = [targetNewManagerUserId];
    }

    await pool.query(
      'UPDATE family_members SET managed_by = $1, manager_ids = $2 WHERE id = $3 AND family_id = $4',
      [targetNewManagerUserId, currentMgrs, targetMemberId, familyId]
    );

    res.status(200).json({
      message: `Đã chuyển quyền quản lý "${target.display_name}" cho ${newManagerRes.rows[0].display_name} thành công.`,
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi chuyển quyền chăm sóc thành viên phụ thuộc.', error: (error as Error).message });
  }
};

// 8. Giải tán nhóm gia đình (Dissolve Family - Owner Only)
export const dissolveFamily = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { familyId } = req.body;

  if (!familyId) {
    res.status(400).json({ message: 'Vui lòng cung cấp mã nhóm gia đình.' });
    return;
  }

  try {
    const ownerRes = await pool.query(
      'SELECT id FROM family_members WHERE family_id = $1 AND user_id = $2 AND role = \'owner\'',
      [familyId, userId]
    );

    const famRes = await pool.query('SELECT created_by FROM families WHERE id = $1', [familyId]);
    const isCreator = famRes.rows[0]?.created_by === userId;

    if (ownerRes.rows.length === 0 && !isCreator) {
      res.status(403).json({ message: 'Chỉ có Trưởng nhóm mới có quyền giải tán nhóm gia đình.' });
      return;
    }

    // Bảo toàn 100% dữ liệu y tế của tất cả thành viên:
    // Cập nhật family_id = NULL trước khi xóa nhóm để PostgreSQL ON DELETE CASCADE không xóa dữ liệu bảng con
    await pool.query(
      `UPDATE family_members 
       SET family_id = NULL, 
           role = 'member', 
           relationship = CASE WHEN is_dependent THEN relationship ELSE 'Bản thân' END 
       WHERE family_id = $1`,
      [familyId]
    );

    await pool.query('DELETE FROM families WHERE id = $1', [familyId]);

    res.status(200).json({ 
      message: 'Đã giải tán nhóm gia đình thành công. Toàn bộ dữ liệu cá nhân của các thành viên được bảo toàn nguyên vẹn.',
      familyDeleted: true 
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi giải tán nhóm gia đình.', error: (error as Error).message });
  }
};

// 9. Lấy dữ liệu Mã QR nhóm gia đình
export const getFamilyQRCode = async (req: AuthRequest, res: Response): Promise<void> => {
  const { familyId } = req.params;

  try {
    const famRes = await pool.query('SELECT id, name, invite_code FROM families WHERE id = $1', [familyId]);

    if (famRes.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy thông tin nhóm gia đình.' });
      return;
    }

    const family = famRes.rows[0];
    const qrPayload = JSON.stringify({
      type: 'FAMILY_INVITE',
      familyId: family.id,
      familyName: family.name,
      inviteCode: family.invite_code,
    });

    res.status(200).json({
      family,
      inviteCode: family.invite_code,
      qrPayload,
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi tạo mã QR.', error: (error as Error).message });
  }
};

// 10. Rời nhóm gia đình (Tự động phân quyền ưu tiên Phó nhóm -> Thành viên; Hủy nhóm nếu là thành viên cuối; Bảo toàn dữ liệu y tế)
export const leaveFamily = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { familyId, successorMemberId } = req.body;

  if (!familyId) {
    res.status(400).json({ message: 'Vui lòng cung cấp mã nhóm gia đình.' });
    return;
  }

  try {
    let memberRes = await pool.query(
      'SELECT id, role, display_name, is_dependent, family_id FROM family_members WHERE family_id = $1 AND user_id = $2',
      [familyId, userId]
    );

    // Fallback: Tìm theo user_id nếu familyId truyền lên bị lệch
    if (memberRes.rows.length === 0) {
      memberRes = await pool.query(
        'SELECT id, role, display_name, is_dependent, family_id FROM family_members WHERE user_id = $1 AND (family_id = $2 OR family_id IS NOT NULL) LIMIT 1',
        [userId, familyId]
      );
    }

    if (memberRes.rows.length === 0) {
      res.status(404).json({ message: 'Bạn không phải là thành viên của nhóm gia đình này.' });
      return;
    }

    const member = memberRes.rows[0];
    const actualFamilyId = member.family_id || familyId;

    // Kiểm tra xem người dùng có phải là người tạo nhóm không
    const famRes = await pool.query('SELECT created_by FROM families WHERE id = $1', [actualFamilyId]);
    const isCreator = famRes.rows[0]?.created_by === userId;
    const isOwner = member.role === 'owner' || isCreator;

    // Lấy danh sách các thành viên độc lập khác trong nhóm (không phải người phụ thuộc)
    // Thứ tự ưu tiên chuyển quyền: Phó nhóm (deputy) -> Thành viên (member), người tham gia trước ưu tiên trước (joined_at ASC)
    const otherMembersRes = await pool.query(
      `SELECT id, user_id, role, display_name, joined_at 
       FROM family_members 
       WHERE family_id = $1 AND id != $2 AND is_dependent = FALSE
       ORDER BY 
         CASE WHEN role = 'deputy' THEN 1 WHEN role = 'member' THEN 2 ELSE 3 END,
         joined_at ASC`,
      [actualFamilyId, member.id]
    );

    const otherMembers = otherMembersRes.rows;
    let successor: any = null;

    // 1. NẾU LÀ TRƯỞNG NHÓM (CHỦ HỘ):
    if (isOwner) {
      if (otherMembers.length === 0) {
        // Trường hợp là thành viên độc lập cuối cùng:
        // Giải tán / Hủy nhóm gia đình hoàn toàn
        // Bảo toàn dữ liệu y tế: cập nhật family_id = NULL trước khi xóa gia đình
        await pool.query(
          `UPDATE family_members 
           SET family_id = NULL, 
               role = 'member', 
               relationship = CASE WHEN is_dependent THEN relationship ELSE 'Bản thân' END 
           WHERE family_id = $1`,
          [actualFamilyId]
        );
        await pool.query('DELETE FROM families WHERE id = $1', [actualFamilyId]);

        res.status(200).json({
          message: 'Bạn là thành viên cuối cùng rời nhóm. Nhóm gia đình đã được giải tán tự động. Toàn bộ dữ liệu cá nhân của bạn được bảo toàn trọn vẹn.',
          familyDeleted: true,
        });
        return;
      }

      // Có thành viên khác để kế vị:
      if (successorMemberId) {
        successor = otherMembers.find((m) => m.id === successorMemberId || m.user_id === successorMemberId);
      }
      // Nếu không chỉ định hoặc không tìm thấy, hệ thống TỰ ĐỘNG PHÂN QUYỀN theo thứ tự ưu tiên (Phó nhóm -> Thành viên)
      if (!successor) {
        successor = otherMembers[0];
      }

      // Thăng cấp người kế nhiệm lên làm Trưởng nhóm mới
      await pool.query(
        `UPDATE family_members SET role = 'owner', relationship = 'Trưởng nhóm' WHERE id = $1`,
        [successor.id]
      );
      if (successor.user_id) {
        await pool.query(`UPDATE families SET created_by = $1 WHERE id = $2`, [successor.user_id, actualFamilyId]);
      }
    }

    // 2. XỬ LÝ QUYỀN QUẢN LÝ THÀNH VIÊN PHỤ THUỘC KHI RỜI NHÓM:
    // Lấy tất cả thành viên phụ thuộc trong gia đình và xử lý bằng JavaScript an toàn (tránh lỗi text = uuid)
    const allDependentsRes = await pool.query(
      `SELECT id, display_name, managed_by, manager_ids 
       FROM family_members 
       WHERE family_id = $1 AND is_dependent = TRUE`,
      [actualFamilyId]
    );

    const managedDependents = allDependentsRes.rows.filter((dep) => {
      const rawMgrs: string[] = Array.isArray(dep.manager_ids) ? dep.manager_ids : [];
      return (
        dep.managed_by === userId ||
        dep.managed_by === member.id ||
        (Boolean(userId) && rawMgrs.includes(userId as string)) ||
        (member.id && rawMgrs.includes(member.id))
      );
    });

    for (const dep of managedDependents) {
      const rawMgrs: string[] = Array.isArray(dep.manager_ids) && dep.manager_ids.length > 0
        ? dep.manager_ids
        : (dep.managed_by ? [dep.managed_by] : []);

      // Lọc bỏ user và member record đang rời nhóm
      const remainingManagers = rawMgrs.filter((mId: string) => mId !== userId && mId !== member.id);

      if (remainingManagers.length > 0) {
        // Có nhiều hơn 1 người quản lý: chuyển cho người tiếp theo
        const nextManager = remainingManagers[0];
        await pool.query(
          `UPDATE family_members SET managed_by = $1, manager_ids = $2::uuid[] WHERE id = $3`,
          [nextManager, remainingManagers, dep.id]
        );
      } else {
        // Chỉ có 1 người quản lý duy nhất (chính user đang rời nhóm): chuyển sang người kế nhiệm hoặc người độc lập khác
        let fallbackManagerUserId = successor?.user_id;
        if (!fallbackManagerUserId) {
          const ownerCandidate = otherMembers.find((m: any) => m.role === 'owner' && m.user_id !== userId);
          fallbackManagerUserId = ownerCandidate?.user_id || otherMembers[0]?.user_id || null;
        }

        if (fallbackManagerUserId) {
          await pool.query(
            `UPDATE family_members SET managed_by = $1, manager_ids = $2::uuid[] WHERE id = $3`,
            [fallbackManagerUserId, [fallbackManagerUserId], dep.id]
          );
        } else {
          await pool.query(
            `UPDATE family_members SET managed_by = NULL, manager_ids = '{}'::uuid[] WHERE id = $1`,
            [dep.id]
          );
        }
      }
    }

    // 3. TÁCH THÀNH VIÊN RỜI NHÓM:
    // Cập nhật family_id = NULL để bảo toàn 100% dữ liệu y tế (vital_signs, medical_records, vaccine_schedules)
    await pool.query(
      `UPDATE family_members 
       SET family_id = NULL, role = 'member', relationship = 'Bản thân' 
       WHERE id = $1`,
      [member.id]
    );

    // 4. KIỂM TRA LẠI: NẾU TRONG NHÓM KHÔNG CÒN THÀNH VIÊN ĐỘC LẬP NÀO THÌ TỰ ĐỘNG HỦY NHÓM
    const remainingCountRes = await pool.query(
      `SELECT COUNT(*) as count FROM family_members WHERE family_id = $1 AND is_dependent = FALSE`,
      [actualFamilyId]
    );
    const remainingCount = parseInt(remainingCountRes.rows[0]?.count || '0', 10);
    if (remainingCount === 0) {
      await pool.query(
        `UPDATE family_members SET family_id = NULL WHERE family_id = $1`,
        [actualFamilyId]
      );
      await pool.query('DELETE FROM families WHERE id = $1', [actualFamilyId]);

      res.status(200).json({
        message: 'Bạn đã rời nhóm gia đình. Nhóm đã được tự động giải tán vì không còn thành viên nào. Dữ liệu cá nhân của bạn được bảo toàn trọn vẹn.',
        familyDeleted: true,
      });
      return;
    }

    res.status(200).json({
      message: successor
        ? `Bạn đã rời nhóm gia đình thành công. Hệ thống đã tự động chuyển quyền Trưởng nhóm cho "${successor.display_name}". Dữ liệu cá nhân của bạn được bảo toàn trọn vẹn.`
        : 'Bạn đã rời nhóm gia đình thành công. Dữ liệu cá nhân của bạn được bảo toàn trọn vẹn.',
      familyDeleted: false,
      successorName: successor?.display_name,
    });
  } catch (error) {
    console.error('Lỗi khi rời nhóm gia đình:', error);
    res.status(500).json({ message: 'Lỗi khi rời nhóm gia đình.', error: (error as Error).message });
  }
};

// 11. Chỉnh sửa thông tin thành viên / người phụ thuộc
export const updateMemberProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { memberId, displayName, relationship, dateOfBirth } = req.body;

  if (!memberId || !displayName) {
    res.status(400).json({ message: 'Vui lòng cung cấp mã thành viên và tên hiển thị.' });
    return;
  }

  try {
    const checkMember = await pool.query(
      `SELECT fm.*, f.name as family_name FROM family_members fm
       LEFT JOIN families f ON fm.family_id = f.id
       WHERE fm.id = $1`,
      [memberId]
    );

    if (checkMember.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy thành viên cần chỉnh sửa.' });
      return;
    }

    const member = checkMember.rows[0];
    const familyId = member.family_id;
    const isSelf = Boolean(member.user_id && member.user_id === userId);

    let canManage = false;
    if (!familyId) {
      // Hồ sơ cá nhân độc lập (chưa vào nhóm gia đình) -> Toàn quyền nếu là chính bản thân
      canManage = isSelf;
    } else {
      // Kiểm tra quyền của người đang gọi API trong nhóm gia đình
      const requesterRes = await pool.query(
        `SELECT id, role FROM family_members WHERE family_id = $1 AND user_id = $2`,
        [familyId, userId]
      );

      const requesterRole = requesterRes.rows[0]?.role;
      const requesterMemberId = requesterRes.rows[0]?.id;
      const mgrIds: string[] = Array.isArray(member.manager_ids) ? member.manager_ids : [];
      const isManager =
        member.managed_by === userId ||
        member.managed_by === requesterMemberId ||
        (Boolean(userId) && mgrIds.includes(userId as string)) ||
        (Boolean(requesterMemberId) && mgrIds.includes(requesterMemberId as string));

      if (requesterRole === 'owner') {
        canManage = true;
      } else if (requesterRole === 'deputy') {
        // Phó nhóm được chỉnh sửa bản thân, thành viên thường và thành viên phụ thuộc (không được sửa Trưởng nhóm hoặc Phó nhóm khác)
        canManage = isSelf || Boolean(member.is_dependent) || member.role === 'member';
      } else if (requesterRole === 'member') {
        canManage = isSelf || (Boolean(member.is_dependent) && isManager);
      }
    }

    if (!canManage) {
      res.status(403).json({ message: 'Bạn không có quyền chỉnh sửa tài khoản này. Chỉ Trưởng nhóm, Phó nhóm (với thành viên cấp dưới), tài khoản của bản thân hoặc người quản lý được phân công mới có quyền sửa.' });
      return;
    }

    // Validate dateOfBirth nếu có
    let validatedDob: string | null | undefined = undefined;
    if (dateOfBirth !== undefined) {
      if (dateOfBirth === null || dateOfBirth === '') {
        validatedDob = null;
      } else {
        const dob = new Date(dateOfBirth);
        if (!isNaN(dob.getTime()) && dob <= new Date()) {
          validatedDob = dateOfBirth;
        } else {
          res.status(400).json({ message: 'Ngày sinh không hợp lệ hoặc là ngày trong tương lai.' });
          return;
        }
      }
    }

    // Cập nhật các trường — chỉ cập nhật date_of_birth nếu được cung cấp
    let updated;
    if (validatedDob !== undefined) {
      updated = await pool.query(
        `UPDATE family_members
         SET display_name = $1, relationship = $2, date_of_birth = $3
         WHERE id = $4
         RETURNING id, family_id, user_id, display_name, role, is_dependent, relationship, date_of_birth`,
        [displayName.trim(), relationship?.trim() || 'Thành viên', validatedDob, memberId]
      );
      // Tự động đồng bộ sang users.date_of_birth nếu thành viên gắn với tài khoản user
      const linkedUserId = updated.rows[0]?.user_id;
      if (linkedUserId) {
        await pool.query(
          `UPDATE users SET date_of_birth = $1 WHERE id = $2`,
          [validatedDob, linkedUserId]
        );
      }
    } else {
      updated = await pool.query(
        `UPDATE family_members
         SET display_name = $1, relationship = $2
         WHERE id = $3
         RETURNING id, family_id, user_id, display_name, role, is_dependent, relationship, date_of_birth`,
        [displayName.trim(), relationship?.trim() || 'Thành viên', memberId]
      );
    }

    res.status(200).json({
      message: 'Cập nhật thông tin thành viên thành công.',
      member: updated.rows[0],
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi cập nhật thông tin thành viên.', error: (error as Error).message });
  }
};

// 13. Tách tài khoản phụ thuộc thành 1 tài khoản riêng độc lập với tên đăng nhập và mật khẩu
export const graduateDependentProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  if (!userId) {
    res.status(401).json({ message: 'Vui lòng đăng nhập để thực hiện chức năng này.' });
    return;
  }
  const { familyId, targetMemberId, account, password, fullName } = req.body;

  const memberId = targetMemberId || req.body.memberId;

  if (!memberId || !account || !password) {
    res.status(400).json({
      message: 'Vui lòng cung cấp đầy đủ thông tin: ID thành viên, tài khoản đăng nhập và mật khẩu.',
    });
    return;
  }

  if (String(password).length < 8) {
    res.status(400).json({ message: 'Mật khẩu phải có độ dài ít nhất 8 ký tự.' });
    return;
  }

  const trimmedAccount = account.trim();
  const normalizedPhoneCandidate = trimmedAccount.replace(/[\s.-]/g, '');
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedAccount);
  const isPhone = /^\+?[0-9]{8,15}$/.test(normalizedPhoneCandidate);
  const isUsername = /^[a-zA-Z0-9._-]{3,50}$/.test(trimmedAccount);

  if (!isEmail && !isPhone && !isUsername) {
    res.status(400).json({
      message: 'Tên đăng nhập phải là Email hợp lệ, Số điện thoại (8-15 chữ số) hoặc Tên tài khoản (từ 3 ký tự trở lên).',
    });
    return;
  }

  const email = isPhone ? null : trimmedAccount.toLowerCase();
  const phone = isPhone ? normalizedPhoneCandidate : null;

  try {
    // 1. Kiểm tra thành viên mục tiêu trong nhóm gia đình (tìm theo id hoặc user_id)
    const memberRes = await pool.query(
      `SELECT id, family_id, user_id, display_name, role, is_dependent, managed_by, manager_ids, date_of_birth
       FROM family_members WHERE id = $1 OR user_id = $1`,
      [memberId]
    );

    if (memberRes.rows.length === 0) {
      console.warn(`[graduateDependentProfile] 404: Không tìm thấy thành viên với ID: ${memberId}`);
      res.status(404).json({ message: `Không tìm thấy hồ sơ thành viên trong hệ thống.` });
      return;
    }

    const member = memberRes.rows[0];
    const actualFamilyId = member.family_id || familyId;

    if (!member.is_dependent || member.user_id) {
      res.status(400).json({ message: 'Thành viên này đã có tài khoản người dùng độc lập, không thể tách thêm.' });
      return;
    }

    // 2. Quyền thực hiện: Trưởng nhóm, Phó nhóm, Người tạo gia đình, hoặc Người chăm sóc/quản lý được chỉ định
    const requesterRes = await pool.query(
      `SELECT id, role FROM family_members WHERE family_id = $1 AND user_id = $2`,
      [actualFamilyId, userId]
    );
    const requesterRole = requesterRes.rows[0]?.role;
    const requesterMemberId = requesterRes.rows[0]?.id;

    // Kiểm tra thêm từ bảng families nếu là người tạo nhóm
    const famRes = await pool.query(`SELECT created_by FROM families WHERE id = $1`, [actualFamilyId]);
    const isCreator = famRes.rows[0]?.created_by === userId;

    const mgrIds: string[] = Array.isArray(member.manager_ids) ? member.manager_ids : [];
    const isManager =
      member.managed_by === userId ||
      (requesterMemberId && member.managed_by === requesterMemberId) ||
      (Boolean(userId) && mgrIds.includes(userId as string)) ||
      (requesterMemberId && mgrIds.includes(requesterMemberId));

    if (requesterRole !== 'owner' && requesterRole !== 'deputy' && !isCreator && !isManager) {
      res.status(403).json({
        message: 'Bạn không có quyền tách tài khoản này. Chỉ Trưởng nhóm, Phó nhóm hoặc Người chăm sóc được phân công mới có thể tạo tài khoản riêng cho thành viên phụ thuộc.',
      });
      return;
    }

    // 3. Kiểm tra xem tài khoản đăng nhập (Email / Số điện thoại) đã được người khác đăng ký chưa
    const existingUser = await pool.query(
      'SELECT id FROM users WHERE (email IS NOT NULL AND email = $1) OR (phone IS NOT NULL AND phone = $2)',
      [email || null, phone || null]
    );

    if (existingUser.rows.length > 0) {
      res.status(409).json({
        message: 'Email hoặc Số điện thoại này đã được sử dụng cho một tài khoản khác trong hệ thống. Vui lòng chọn tài khoản đăng nhập khác.',
      });
      return;
    }

    // Định dạng ngày sinh an toàn cho kiểu DATE của PostgreSQL
    let birthDateVal: string | null = null;
    if (member.date_of_birth) {
      const d = new Date(member.date_of_birth);
      if (!isNaN(d.getTime())) {
        birthDateVal = d.toISOString().slice(0, 10);
      }
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 4. Băm mật khẩu và tạo user mới trong bảng users
      const passwordHash = await bcrypt.hash(password, 10);
      const userFullName = fullName?.trim() || member.display_name;

      const newUserRes = await client.query(
        `INSERT INTO users (full_name, email, phone, password_hash, date_of_birth, is_verified)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING id, full_name, email, phone, date_of_birth, is_verified, created_at`,
        [userFullName, email, phone, passwordHash, birthDateVal]
      );

      const newUser = newUserRes.rows[0];

      // 5. Cập nhật bản ghi family_members hiện tại:
      // Gán user_id = newUser.id, chuyển is_dependent = FALSE, role = 'member', gỡ bỏ managed_by & manager_ids
      // Dùng '{}'::uuid[] để tương thích 100% với kiểu dữ liệu UUID[] của PostgreSQL
      // Toàn bộ dữ liệu lịch sử sức khỏe (chỉ số sinh hiệu, tiêm chủng, lịch nhắc, bệnh án) giữ nguyên 100% vì đều liên kết qua family_member_id (member.id)
      const updatedMemberRes = await client.query(
        `UPDATE family_members
         SET user_id = $1, is_dependent = FALSE, role = 'member', managed_by = NULL, manager_ids = '{}'::uuid[]
         WHERE id = $2
         RETURNING id, family_id, user_id, display_name, role, is_dependent, relationship, date_of_birth`,
        [newUser.id, member.id]
      );

      await client.query('COMMIT');

      res.status(200).json({
        message: `Tách tài khoản thành công! "${member.display_name}" hiện đã trở thành thành viên độc lập và có thể đăng nhập bằng ${trimmedAccount} với mật khẩu vừa tạo. Toàn bộ lịch sử sức khỏe đã được bảo lưu nguyên vẹn.`,
        user: {
          id: newUser.id,
          fullName: newUser.full_name,
          account: email || phone,
        },
        member: updatedMemberRes.rows[0] || { ...member, user_id: newUser.id, is_dependent: false, role: 'member' },
      });
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('Lỗi khi tách tài khoản phụ thuộc:', error);
    res.status(500).json({
      message: (error as Error).message || 'Lỗi khi tách tài khoản phụ thuộc.',
      error: (error as Error).message,
    });
  }
};

// 13. Quét & giải mã mã QR gia đình từ ảnh chụp
export const scanFamilyQRCode = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { imageBase64, imageUrl } = req.body;
    if (!imageBase64 && !imageUrl) {
      res.status(400).json({ message: 'Vui lòng cung cấp hình ảnh mã QR cần quét.' });
      return;
    }

    const { scanQRCodeImage } = await import('../services/ai.service');
    const result = await scanQRCodeImage({ imageBase64, imageUrl });

    if (!result.inviteCode) {
      res.status(422).json({
        success: false,
        message: 'Không nhận diện được mã QR hoặc mã mời hợp lệ trong ảnh. Vui lòng căn chỉnh lại camera để chụp rõ nét hơn.',
      });
      return;
    }

    res.status(200).json({
      success: true,
      inviteCode: result.inviteCode,
      rawPayload: result.rawPayload,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Lỗi khi quét và giải mã mã QR.',
      error: (error as Error).message,
    });
  }
};

/**
 * Kiểm tra quyền thao tác trên một thành viên gia đình (familyMemberId):
 * - Cho phép nếu familyMemberId là của chính userId.
 * - Cho phép nếu userId là owner hoặc deputy trong nhóm gia đình của familyMemberId.
 * - Cho phép nếu familyMemberId là người phụ thuộc (is_dependent = true) và userId là người quản lý được chỉ định (managed_by hoặc trong manager_ids).
 * - CẤM nếu userId chỉ là thành viên thường (member) và cố thao tác trên thành viên khác.
 */
export const checkMemberOperationPermission = async (
  userId: string,
  familyMemberId: string
): Promise<{ allowed: boolean; reason?: string }> => {
  if (!userId || !familyMemberId) {
    return { allowed: false, reason: 'Thiếu thông tin người dùng hoặc thành viên gia đình.' };
  }

  try {
    // 1. Lấy thông tin thành viên mục tiêu
    const targetRes = await pool.query(
      `SELECT id, family_id, user_id, role, is_dependent, managed_by, manager_ids, display_name
       FROM family_members WHERE id = $1`,
      [familyMemberId]
    );

    if (targetRes.rows.length === 0) {
      // Trường hợp không tìm thấy bằng id, thử tìm bằng user_id
      const byUserRes = await pool.query(
        `SELECT id, family_id, user_id, role, is_dependent, managed_by, manager_ids, display_name
         FROM family_members WHERE user_id = $1 LIMIT 1`,
        [familyMemberId]
      );
      if (byUserRes.rows.length === 0) {
        return { allowed: false, reason: 'Không tìm thấy hồ sơ thành viên gia đình.' };
      }
      if (byUserRes.rows[0].user_id === userId) {
        return { allowed: true };
      }
    }

    const target = targetRes.rows[0] || {};

    // 2. Nếu target là chính bản thân người gọi (cùng user_id) -> Cho phép toàn quyền
    if (target.user_id && target.user_id === userId) {
      return { allowed: true };
    }

    // Nếu là hồ sơ cá nhân độc lập (không có family_id) mà user_id khác -> Cấm
    if (!target.family_id) {
      return { allowed: false, reason: 'Bạn không có quyền thao tác trên hồ sơ của người khác.' };
    }

    // 3. Lấy vai trò của người gọi trong nhóm gia đình này
    const callerRes = await pool.query(
      `SELECT id, role FROM family_members WHERE family_id = $1 AND user_id = $2`,
      [target.family_id, userId]
    );

    if (callerRes.rows.length === 0) {
      return { allowed: false, reason: 'Bạn không thuộc nhóm gia đình của thành viên này.' };
    }

    const callerRole = callerRes.rows[0].role;
    const callerMemberId = callerRes.rows[0].id;

    // 4. Trưởng nhóm có toàn quyền quản lý tất cả thành viên trong nhóm
    if (callerRole === 'owner') {
      return { allowed: true };
    }

    // 4b. Phó nhóm có quyền thao tác trên thành viên thường và thành viên phụ thuộc (không được sửa Trưởng nhóm hoặc Phó nhóm khác)
    if (callerRole === 'deputy') {
      if (Boolean(target.is_dependent) || target.role === 'member') {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason: 'Phó nhóm không có quyền chỉnh sửa hồ sơ của Trưởng nhóm hoặc Phó nhóm khác.',
      };
    }

    // 5. Nếu người gọi là thành viên thường (member):
    // Chỉ được thao tác nếu target là người phụ thuộc (is_dependent = true) VÀ người gọi là người quản lý được chỉ định
    if (target.is_dependent) {
      const mgrIds: string[] = Array.isArray(target.manager_ids) ? target.manager_ids : [];
      const isManager =
        target.managed_by === userId ||
        target.managed_by === callerMemberId ||
        (Boolean(userId) && mgrIds.includes(userId as string)) ||
        (Boolean(callerMemberId) && mgrIds.includes(callerMemberId as string));

      if (isManager) {
        return { allowed: true };
      }

      return {
        allowed: false,
        reason: 'Bạn không phải là người quản lý được chỉ định cho thành viên phụ thuộc này.',
      };
    }

    // 6. Đối với các thành viên độc lập khác trong nhóm: Thành viên thường chỉ có quyền xem
    return {
      allowed: false,
      reason: 'Với vai trò Thành viên, bạn chỉ có quyền xem thông tin của thành viên khác.',
    };
  } catch (err) {
    return { allowed: false, reason: 'Lỗi xác thực quyền thao tác thành viên.' };
  }
};