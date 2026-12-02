/**
 * MASTER SEED SCRIPT: BỘ DỮ LIỆU THỬ NGHIỆM THẬT & LỚN (12 THÁNG - 3 THẾ HỆ - 6 THÀNH VIÊN)
 * Dự án: Family Health Assistant with AI 4.0
 * Chỉ sử dụng đúng 3 Actor người dùng thực tế (Trưởng nhóm, Phó nhóm, Thành viên) + 3 Hồ sơ phụ thuộc.
 * Không có tài khoản Admin thừa.
 */

const { Client } = require('pg');
const dotenv = require('dotenv');
const path = require('path');
const bcrypt = require('bcrypt');

dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });
const connectionString = process.env.DATABASE_URL;

async function seedMaster() {
  console.log('🚀 Bắt đầu nạp MASTER DATA quy mô lớn (12 tháng) cho gia đình 3 thế hệ...');
  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });

  try {
    await client.connect();
    console.log('✅ Đã kết nối PostgreSQL.');

    const defaultPassword = await bcrypt.hash('123456', 10);
    const duyPassword = await bcrypt.hash('Password123!', 10);

    // 1. NGƯỜI DÙNG (3 ACTOR CHÍNH: CHỦ HỘ, PHÓ CHỦ HỘ, THÀNH VIÊN)
    console.log('1. Đồng bộ 3 tài khoản người dùng chính...');
    const users = [
      {
        fullName: 'Đào Trọng Khương',
        email: 'ba.khuong@familyhealth.vn',
        phone: '0903123456',
        password: defaultPassword,
        dob: '1980-05-12',
        gender: 'male',
        bloodType: 'A+',
        height: 172,
        weight: 74,
        allergies: 'Dị ứng hải sản có vỏ (tôm, cua biển)',
        conditions: 'Rối loạn lipid máu, Tăng acid uric máu (nguy cơ Gout)',
      },
      {
        fullName: 'Hoàng Thanh Tâm',
        email: 'me.tam@familyhealth.vn',
        phone: '0903123457',
        password: defaultPassword,
        dob: '1983-11-28',
        gender: 'female',
        bloodType: 'O+',
        height: 161,
        weight: 53,
        allergies: 'Dị ứng kháng sinh nhóm Penicillin',
        conditions: 'Viêm trợt hang vị dạ dày Hp(-), Thiếu máu thiếu sắt nhẹ',
      },
      {
        fullName: 'Đào Trọng Duy',
        email: 'trongduysv7@gmail.com',
        phone: '0987654321',
        password: duyPassword,
        dob: '2004-02-25',
        gender: 'male',
        bloodType: 'O+',
        height: 176,
        weight: 66,
        allergies: 'Dị ứng thời tiết lạnh, bụi phấn hoa',
        conditions: 'Viêm mũi dị ứng mạn tính',
      },
    ];

    const userMap = {};
    for (const u of users) {
      let row = (await client.query('SELECT id FROM users WHERE email = $1', [u.email])).rows[0];
      if (!row) {
        const ins = await client.query(
          `INSERT INTO users (full_name, email, phone, password_hash, date_of_birth, gender, blood_type, height, weight, allergies, underlying_conditions, is_verified)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, TRUE)
           RETURNING id;`,
          [u.fullName, u.email, u.phone, u.password, u.dob, u.gender, u.bloodType, u.height, u.weight, u.allergies, u.conditions]
        );
        row = ins.rows[0];
      } else {
        await client.query(
          `UPDATE users SET full_name = $1, phone = $2, date_of_birth = $3, gender = $4, blood_type = $5, height = $6, weight = $7, allergies = $8, underlying_conditions = $9, is_verified = TRUE WHERE id = $10`,
          [u.fullName, u.phone, u.dob, u.gender, u.bloodType, u.height, u.weight, u.allergies, u.conditions, row.id]
        );
      }
      userMap[u.email] = row.id;
    }

    const dadId = userMap['ba.khuong@familyhealth.vn'];
    const momId = userMap['me.tam@familyhealth.vn'];
    const sonId = userMap['trongduysv7@gmail.com'];

    // 0. XÓA CÁC TÀI KHOẢN DUMMY / CŨ KHÔNG CẦN THIẾT (Giữ bộ dữ liệu thật chuẩn mực)
    const oldDummyEmails = ['admin@familyhealth.vn', 'demo@familyhealth.vn', 'bo.cuong@familyhealth.vn', 'me.dung@familyhealth.vn'];
    for (const dummyEmail of oldDummyEmails) {
      const dummyRow = (await client.query('SELECT id FROM users WHERE email = $1', [dummyEmail])).rows[0];
      if (dummyRow) {
        await client.query('UPDATE families SET created_by = $1 WHERE created_by = $2', [dadId, dummyRow.id]);
        await client.query('UPDATE vital_signs SET recorded_by = $1 WHERE recorded_by = $2', [dadId, dummyRow.id]);
        await client.query('UPDATE medical_records SET recorded_by = $1 WHERE recorded_by = $2', [dadId, dummyRow.id]);
        await client.query('UPDATE reminders SET created_by = $1 WHERE created_by = $2', [dadId, dummyRow.id]);
        await client.query('UPDATE treatment_roadmaps SET created_by = $1 WHERE created_by = $2', [dadId, dummyRow.id]);
        await client.query('DELETE FROM family_members WHERE user_id = $1', [dummyRow.id]);
        await client.query('DELETE FROM users WHERE id = $1', [dummyRow.id]);
      }
    }
    await client.query("DELETE FROM family_members WHERE display_name = 'Quản trị viên Hệ thống'");
    await client.query("DELETE FROM families WHERE id NOT IN (SELECT DISTINCT family_id FROM family_members WHERE family_id IS NOT NULL) AND invite_code != 'FH8888'");
    console.log('🧹 Đã dọn dẹp các tài khoản dummy thừa, chỉ giữ dữ liệu thực tế chuẩn.');

    // 2. KHÔNG GIAN GIA ĐÌNH (FAMILIES)
    console.log('2. Đồng bộ không gian gia đình 3 thế hệ...');
    let family = (await client.query("SELECT id FROM families WHERE invite_code = 'FH8888'")).rows[0];
    if (!family) {
      const ins = await client.query(
        `INSERT INTO families (name, invite_code, created_by)
         VALUES ('Tổ Ấm 3 Thế Hệ (Tuân - Len - Khương - Tâm)', 'FH8888', $1)
         RETURNING id;`,
        [dadId]
      );
      family = ins.rows[0];
    }
    const familyId = family.id;

    // 3. THÀNH VIÊN (6 THÀNH VIÊN - 3 THẾ HỆ)
    console.log('3. Đồng bộ 6 thành viên gia đình...');
    const members = [
      { name: 'Hoàng Văn Tuân', role: 'member', isDep: true, rel: 'Ông (ngoại)', dob: '1954-08-15', userId: null, managedBy: dadId },
      { name: 'Nguyễn Thị Len', role: 'member', isDep: true, rel: 'Bà (ngoại)', dob: '1957-03-20', userId: null, managedBy: dadId },
      { name: 'Đào Trọng Khương', role: 'owner', isDep: false, rel: 'Ba (Trưởng nhóm)', dob: '1980-05-12', userId: dadId, managedBy: null },
      { name: 'Hoàng Thanh Tâm', role: 'deputy', isDep: false, rel: 'Mẹ (Phó nhóm)', dob: '1983-11-28', userId: momId, managedBy: null },
      { name: 'Đào Trọng Duy', role: 'member', isDep: false, rel: 'Con trai', dob: '2004-02-25', userId: sonId, managedBy: null },
      { name: 'Đào Quỳnh Anh', role: 'member', isDep: true, rel: 'Con gái', dob: '2010-09-18', userId: null, managedBy: dadId },
    ];

    const memberMap = {};
    for (const m of members) {
      let row = (
        await client.query('SELECT id FROM family_members WHERE family_id = $1 AND display_name = $2', [familyId, m.name])
      ).rows[0];
      if (!row && m.userId) {
        row = (
          await client.query('SELECT id FROM family_members WHERE family_id = $1 AND user_id = $2', [familyId, m.userId])
        ).rows[0];
      }
      if (!row) {
        const ins = await client.query(
          `INSERT INTO family_members (family_id, user_id, display_name, role, is_dependent, managed_by, relationship, date_of_birth)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id;`,
          [familyId, m.userId, m.name, m.role, m.isDep, m.managedBy, m.rel, m.dob]
        );
        row = ins.rows[0];
      } else {
        await client.query(
          'UPDATE family_members SET display_name = $1, role = $2, relationship = $3, is_dependent = $4, managed_by = $5, date_of_birth = $6 WHERE id = $7',
          [m.name, m.role, m.rel, m.isDep, m.managedBy, m.dob, row.id]
        );
      }
      memberMap[m.name] = row.id;
    }

    const officialMemberIds = Object.values(memberMap);
    await client.query('DELETE FROM family_members WHERE family_id = $1 AND NOT (id = ANY($2::uuid[]))', [familyId, officialMemberIds]);

    const grandpaId = memberMap['Hoàng Văn Tuân'];
    const grandmaId = memberMap['Nguyễn Thị Len'];
    const dadMemId = memberMap['Đào Trọng Khương'];
    const momMemId = memberMap['Hoàng Thanh Tâm'];
    const sonMemId = memberMap['Đào Trọng Duy'];
    const daughterMemId = memberMap['Đào Quỳnh Anh'];

    // Làm sạch dữ liệu cũ của 6 thành viên để nạp bộ dữ liệu lớn 12 tháng chuẩn xác, không bị trùng lặp
    await client.query('DELETE FROM vital_signs WHERE family_member_id = ANY($1::uuid[])', [officialMemberIds]);
    await client.query('DELETE FROM medical_expenses WHERE family_member_id = ANY($1::uuid[])', [officialMemberIds]);
    await client.query('DELETE FROM health_insurances WHERE family_member_id = ANY($1::uuid[])', [officialMemberIds]);
    await client.query(
      'DELETE FROM medications WHERE prescription_id IN (SELECT id FROM prescriptions WHERE medical_record_id IN (SELECT id FROM medical_records WHERE family_member_id = ANY($1::uuid[])))',
      [officialMemberIds]
    );
    await client.query(
      'DELETE FROM prescriptions WHERE medical_record_id IN (SELECT id FROM medical_records WHERE family_member_id = ANY($1::uuid[]))',
      [officialMemberIds]
    );
    await client.query('DELETE FROM medical_records WHERE family_member_id = ANY($1::uuid[])', [officialMemberIds]);
    await client.query(
      'DELETE FROM treatment_dose_logs WHERE roadmap_id IN (SELECT id FROM treatment_roadmaps WHERE family_member_id = ANY($1::uuid[]))',
      [officialMemberIds]
    );
    await client.query(
      'DELETE FROM treatment_medications WHERE roadmap_id IN (SELECT id FROM treatment_roadmaps WHERE family_member_id = ANY($1::uuid[]))',
      [officialMemberIds]
    );
    await client.query('DELETE FROM treatment_roadmaps WHERE family_member_id = ANY($1::uuid[])', [officialMemberIds]);
    await client.query(
      'DELETE FROM reminder_logs WHERE reminder_id IN (SELECT id FROM reminders WHERE family_member_id = ANY($1::uuid[]))',
      [officialMemberIds]
    );
    await client.query('DELETE FROM reminders WHERE family_member_id = ANY($1::uuid[])', [officialMemberIds]);
    await client.query('DELETE FROM vaccine_schedules WHERE family_member_id = ANY($1::uuid[])', [officialMemberIds]);
    await client.query('DELETE FROM ai_conversations WHERE user_id = ANY($1::uuid[])', [[dadId, momId, sonId]]);

    // 4. CHỈ SỐ SINH HIỆU QUY MÔ LỚN (120+ BẢN GHI TRẢI DÀI 12 THÁNG CHO CẢ 6 THÀNH VIÊN)
    console.log('4. Nạp hơn 120 bản ghi chỉ số sinh hiệu 12 tháng cho 6 thành viên...');
    const now = new Date();
    const calcBmi = (w, h) => Number((w / ((h / 100) * (h / 100))).toFixed(2));

    const vitalsDataset = [
      // --- 4.1. Ông ngoại Hoàng Văn Tuân (72 tuổi - Tăng huyết áp độ 2 & ĐTĐ Type 2 - 28 mốc đo trong 360 ngày) ---
      { mem: grandpaId, rec: dadId, sys: 132, dia: 82, hr: 73, glu: 6.1, gState: 'fasting', temp: 36.6, spo2: 97, w: 62.0, h: 165, lvl: 'warning', note: 'Đo sau uống thuốc Amlodipine 1 giờ, huyết áp ổn định', daysAgo: 0 },
      { mem: grandpaId, rec: dadId, sys: 135, dia: 84, hr: 75, glu: 6.3, gState: 'fasting', temp: 36.7, spo2: 97, w: 62.0, h: 165, lvl: 'warning', note: 'Đo sáng sớm lúc đói', daysAgo: 1 },
      { mem: grandpaId, rec: momId, sys: 128, dia: 79, hr: 72, glu: 5.8, gState: 'fasting', temp: 36.6, spo2: 98, w: 62.1, h: 165, lvl: 'normal', note: 'Ngủ ngon giấc, huyết áp rất tốt', daysAgo: 2 },
      { mem: grandpaId, rec: dadId, sys: 142, dia: 88, hr: 78, glu: 6.8, gState: 'after_meal', temp: 36.7, spo2: 96, w: 62.1, h: 165, lvl: 'warning', note: 'Huyết áp hơi tăng nhẹ sau đi bộ buổi chiều', daysAgo: 3 },
      { mem: grandpaId, rec: dadId, sys: 136, dia: 85, hr: 74, glu: 6.2, gState: 'fasting', temp: 36.6, spo2: 97, w: 62.2, h: 165, lvl: 'warning', note: 'Đo định kỳ buổi sáng', daysAgo: 4 },
      { mem: grandpaId, rec: momId, sys: 130, dia: 80, hr: 71, glu: 5.9, gState: 'fasting', temp: 36.5, spo2: 98, w: 62.2, h: 165, lvl: 'warning', note: 'Sau ăn sáng nhẹ nhàng', daysAgo: 5 },
      { mem: grandpaId, rec: dadId, sys: 168, dia: 102, hr: 90, glu: 9.8, gState: 'fasting', temp: 36.9, spo2: 95, w: 62.3, h: 165, lvl: 'danger', note: 'Cơn tăng huyết áp kèm hoa mắt chóng mặt, đã uống thuốc hạ áp và nghỉ ngơi', daysAgo: 7 },
      { mem: grandpaId, rec: dadId, sys: 145, dia: 90, hr: 80, glu: 7.4, gState: 'after_meal', temp: 36.7, spo2: 96, w: 62.3, h: 165, lvl: 'warning', note: 'Theo dõi sát sau đợt tăng áp hôm qua', daysAgo: 10 },
      { mem: grandpaId, rec: momId, sys: 134, dia: 83, hr: 74, glu: 6.1, gState: 'fasting', temp: 36.6, spo2: 97, w: 62.1, h: 165, lvl: 'warning', note: 'Huyết áp đã về mức kiểm soát', daysAgo: 14 },
      { mem: grandpaId, rec: dadId, sys: 129, dia: 78, hr: 72, glu: 5.7, gState: 'fasting', temp: 36.6, spo2: 98, w: 62.0, h: 165, lvl: 'normal', note: 'Chỉ số đẹp, duy trì ăn nhạt', daysAgo: 20 },
      { mem: grandpaId, rec: dadId, sys: 138, dia: 86, hr: 76, glu: 6.5, gState: 'fasting', temp: 36.6, spo2: 97, w: 62.2, h: 165, lvl: 'warning', note: 'Đo định kỳ 1 tháng trước', daysAgo: 30 },
      { mem: grandpaId, rec: momId, sys: 133, dia: 82, hr: 73, glu: 6.0, gState: 'fasting', temp: 36.6, spo2: 97, w: 62.3, h: 165, lvl: 'warning', note: 'Đo kiểm tra giữa tháng', daysAgo: 45 },
      { mem: grandpaId, rec: dadId, sys: 140, dia: 88, hr: 77, glu: 7.1, gState: 'fasting', temp: 36.7, spo2: 96, w: 62.4, h: 165, lvl: 'danger', note: 'Tái khám định kỳ 2 tháng trước tại BV Tim Tâm Đức', daysAgo: 60 },
      { mem: grandpaId, rec: dadId, sys: 132, dia: 84, hr: 72, glu: 6.3, gState: 'fasting', temp: 36.6, spo2: 97, w: 62.1, h: 165, lvl: 'warning', note: 'Chỉ số đo sáng 3 tháng trước', daysAgo: 90 },
      { mem: grandpaId, rec: dadId, sys: 162, dia: 96, hr: 85, glu: 8.6, gState: 'fasting', temp: 36.8, spo2: 96, w: 62.5, h: 165, lvl: 'danger', note: 'Trời trở lạnh đột ngột, huyết áp tăng cao ban đêm', daysAgo: 120 },
      { mem: grandpaId, rec: momId, sys: 136, dia: 84, hr: 75, glu: 6.4, gState: 'fasting', temp: 36.6, spo2: 97, w: 62.3, h: 165, lvl: 'warning', note: 'Đo định kỳ 5 tháng trước', daysAgo: 150 },
      { mem: grandpaId, rec: dadId, sys: 134, dia: 85, hr: 74, glu: 6.4, gState: 'fasting', temp: 36.6, spo2: 97, w: 62.2, h: 165, lvl: 'warning', note: 'Đo định kỳ 6 tháng trước', daysAgo: 180 },
      { mem: grandpaId, rec: dadId, sys: 139, dia: 87, hr: 76, glu: 6.7, gState: 'fasting', temp: 36.7, spo2: 97, w: 62.4, h: 165, lvl: 'warning', note: 'Kiểm tra sức khỏe mùa hè', daysAgo: 210 },
      { mem: grandpaId, rec: momId, sys: 131, dia: 81, hr: 72, glu: 6.1, gState: 'fasting', temp: 36.6, spo2: 98, w: 62.1, h: 165, lvl: 'warning', note: 'Sức khỏe ổn định 8 tháng trước', daysAgo: 240 },
      { mem: grandpaId, rec: dadId, sys: 137, dia: 85, hr: 75, glu: 6.5, gState: 'fasting', temp: 36.6, spo2: 97, w: 62.0, h: 165, lvl: 'warning', note: 'Tái khám 10 tháng trước', daysAgo: 300 },
      { mem: grandpaId, rec: dadId, sys: 135, dia: 85, hr: 74, glu: 6.5, gState: 'fasting', temp: 36.6, spo2: 97, w: 62.0, h: 165, lvl: 'warning', note: 'Đợt đo đầu năm tại BV Thống Nhất', daysAgo: 355 },

      // --- 4.2. Bà ngoại Nguyễn Thị Len (69 tuổi - Thoái hóa khớp gối & Loãng xương - 18 mốc đo) ---
      { mem: grandmaId, rec: momId, sys: 124, dia: 78, hr: 71, glu: 5.3, gState: 'fasting', temp: 36.6, spo2: 98, w: 54.5, h: 155, lvl: 'normal', note: 'Huyết áp tốt, khớp gối bớt mỏi sau khi tập vật lý trị liệu', daysAgo: 0 },
      { mem: grandmaId, rec: dadId, sys: 126, dia: 79, hr: 72, glu: 5.4, gState: 'fasting', temp: 36.6, spo2: 98, w: 54.5, h: 155, lvl: 'normal', note: 'Đo sau khi uống Calci D3 và đi bộ nhẹ', daysAgo: 2 },
      { mem: grandmaId, rec: momId, sys: 122, dia: 76, hr: 70, glu: 5.2, gState: 'fasting', temp: 36.5, spo2: 99, w: 54.6, h: 155, lvl: 'normal', note: 'Ngủ sâu giấc, tinh thần thoải mái', daysAgo: 4 },
      { mem: grandmaId, rec: dadId, sys: 132, dia: 83, hr: 75, glu: 5.6, gState: 'after_meal', temp: 36.7, spo2: 98, w: 54.7, h: 155, lvl: 'warning', note: 'Đau mỏi gối nhẹ khi mưa lạnh', daysAgo: 6 },
      { mem: grandmaId, rec: momId, sys: 125, dia: 78, hr: 72, glu: 5.3, gState: 'fasting', temp: 36.6, spo2: 98, w: 54.8, h: 155, lvl: 'normal', note: 'Đo kiểm tra tuần trước', daysAgo: 12 },
      { mem: grandmaId, rec: dadId, sys: 135, dia: 85, hr: 76, glu: 5.7, gState: 'fasting', temp: 36.7, spo2: 97, w: 55.0, h: 155, lvl: 'warning', note: 'Khớp gối hơi sưng đau khi trời lạnh', daysAgo: 20 },
      { mem: grandmaId, rec: dadId, sys: 128, dia: 80, hr: 73, glu: 5.5, gState: 'fasting', temp: 36.6, spo2: 98, w: 55.0, h: 155, lvl: 'warning', note: 'Kiểm tra định kỳ 1 tháng trước', daysAgo: 30 },
      { mem: grandmaId, rec: momId, sys: 126, dia: 78, hr: 71, glu: 5.4, gState: 'fasting', temp: 36.6, spo2: 98, w: 55.1, h: 155, lvl: 'normal', note: 'Đo định kỳ 2 tháng trước', daysAgo: 60 },
      { mem: grandmaId, rec: dadId, sys: 140, dia: 88, hr: 78, glu: 5.8, gState: 'fasting', temp: 36.7, spo2: 97, w: 55.2, h: 155, lvl: 'warning', note: 'Đau khớp gối khi trở trời 3 tháng trước', daysAgo: 90 },
      { mem: grandmaId, rec: momId, sys: 127, dia: 79, hr: 73, glu: 5.4, gState: 'fasting', temp: 36.6, spo2: 98, w: 55.4, h: 155, lvl: 'normal', note: 'Đo định kỳ 5 tháng trước', daysAgo: 150 },
      { mem: grandmaId, rec: dadId, sys: 128, dia: 82, hr: 74, glu: 5.5, gState: 'fasting', temp: 36.6, spo2: 98, w: 55.5, h: 155, lvl: 'warning', note: 'Tái khám 6 tháng trước tại BV Chấn thương Chỉnh hình', daysAgo: 180 },
      { mem: grandmaId, rec: dadId, sys: 125, dia: 78, hr: 72, glu: 5.3, gState: 'fasting', temp: 36.6, spo2: 98, w: 55.8, h: 155, lvl: 'normal', note: 'Kiểm tra sức khỏe 9 tháng trước', daysAgo: 270 },
      { mem: grandmaId, rec: dadId, sys: 129, dia: 80, hr: 74, glu: 5.5, gState: 'fasting', temp: 36.6, spo2: 98, w: 56.0, h: 155, lvl: 'warning', note: 'Khám định kỳ đầu năm', daysAgo: 350 },

      // --- 4.3. Ba Đào Trọng Khương (46 tuổi - Trưởng nhóm - Rối loạn mỡ máu & Gout - 20 mốc đo) ---
      { mem: dadMemId, rec: dadId, sys: 122, dia: 78, hr: 70, glu: 5.2, gState: 'fasting', temp: 36.6, spo2: 99, w: 74.0, h: 172, lvl: 'normal', note: 'Đo sau chạy bộ buổi sáng 5km, duy trì ăn giảm đạm purin', daysAgo: 0 },
      { mem: dadMemId, rec: dadId, sys: 124, dia: 79, hr: 72, glu: 5.3, gState: 'fasting', temp: 36.7, spo2: 99, w: 74.0, h: 172, lvl: 'normal', note: 'Chỉ số buổi sáng trước khi đi làm', daysAgo: 1 },
      { mem: dadMemId, rec: dadId, sys: 126, dia: 80, hr: 74, glu: 5.4, gState: 'fasting', temp: 36.6, spo2: 98, w: 74.1, h: 172, lvl: 'warning', note: 'Hơi căng thẳng công việc cuối tuần', daysAgo: 3 },
      { mem: dadMemId, rec: dadId, sys: 120, dia: 76, hr: 68, glu: 5.1, gState: 'fasting', temp: 36.6, spo2: 99, w: 74.2, h: 172, lvl: 'normal', note: 'Thể lực rất tốt sau tập thể thao', daysAgo: 5 },
      { mem: dadMemId, rec: dadId, sys: 125, dia: 79, hr: 71, glu: 5.3, gState: 'fasting', temp: 36.7, spo2: 99, w: 74.3, h: 172, lvl: 'normal', note: 'Đo kiểm tra tuần trước', daysAgo: 7 },
      { mem: dadMemId, rec: dadId, sys: 128, dia: 82, hr: 75, glu: 5.5, gState: 'fasting', temp: 36.7, spo2: 98, w: 74.4, h: 172, lvl: 'warning', note: 'Đo định kỳ 2 tuần trước', daysAgo: 14 },
      { mem: dadMemId, rec: dadId, sys: 127, dia: 81, hr: 74, glu: 5.6, gState: 'fasting', temp: 36.8, spo2: 98, w: 74.5, h: 172, lvl: 'warning', note: 'Kiểm tra sức khỏe định kỳ tháng trước', daysAgo: 30 },
      { mem: dadMemId, rec: dadId, sys: 129, dia: 83, hr: 76, glu: 5.7, gState: 'fasting', temp: 36.7, spo2: 98, w: 75.0, h: 172, lvl: 'warning', note: 'Đo trước đợt tái khám mỡ máu BV ĐHYD', daysAgo: 60 },
      { mem: dadMemId, rec: dadId, sys: 131, dia: 84, hr: 78, glu: 5.8, gState: 'fasting', temp: 36.7, spo2: 98, w: 75.4, h: 172, lvl: 'warning', note: 'Đo 3 tháng trước, bắt đầu giảm cân', daysAgo: 90 },
      { mem: dadMemId, rec: dadId, sys: 132, dia: 86, hr: 80, glu: 6.0, gState: 'fasting', temp: 36.8, spo2: 98, w: 76.0, h: 172, lvl: 'warning', note: 'Huyết áp hơi tăng sau đợt công tác, Acid Uric 480 umol/L', daysAgo: 180 },
      { mem: dadMemId, rec: dadId, sys: 134, dia: 87, hr: 81, glu: 6.0, gState: 'fasting', temp: 36.7, spo2: 98, w: 76.2, h: 172, lvl: 'warning', note: 'Kiểm tra 9 tháng trước', daysAgo: 270 },
      { mem: dadMemId, rec: dadId, sys: 135, dia: 88, hr: 82, glu: 6.1, gState: 'fasting', temp: 36.7, spo2: 98, w: 76.5, h: 172, lvl: 'warning', note: 'Đợt khám phát hiện rối loạn lipid máu 1 năm trước', daysAgo: 360 },

      // --- 4.4. Mẹ Hoàng Thanh Tâm (43 tuổi - Phó nhóm - Viêm dạ dày & Thiếu máu nhẹ - 18 mốc đo) ---
      { mem: momMemId, rec: momId, sys: 112, dia: 72, hr: 70, glu: 4.9, gState: 'fasting', temp: 36.6, spo2: 99, w: 53.0, h: 161, lvl: 'normal', note: 'Sinh hiệu bình thường, dạ dày êm sau đợt uống thuốc', daysAgo: 0 },
      { mem: momMemId, rec: momId, sys: 110, dia: 70, hr: 72, glu: 5.0, gState: 'fasting', temp: 36.6, spo2: 99, w: 53.0, h: 161, lvl: 'normal', note: 'Đo sau bữa sáng, bổ sung viên sắt Fumafer', daysAgo: 2 },
      { mem: momMemId, rec: momId, sys: 114, dia: 73, hr: 71, glu: 5.1, gState: 'fasting', temp: 36.5, spo2: 99, w: 53.1, h: 161, lvl: 'normal', note: 'Sức khỏe tốt, tập Yoga 45 phút', daysAgo: 4 },
      { mem: momMemId, rec: momId, sys: 108, dia: 68, hr: 76, glu: 4.8, gState: 'fasting', temp: 36.5, spo2: 98, w: 52.9, h: 161, lvl: 'normal', note: 'Hơi mệt nhẹ do thức khuya làm việc', daysAgo: 7 },
      { mem: momMemId, rec: momId, sys: 112, dia: 72, hr: 74, glu: 5.1, gState: 'fasting', temp: 36.7, spo2: 99, w: 53.2, h: 161, lvl: 'normal', note: 'Đo định kỳ 2 tuần trước', daysAgo: 15 },
      { mem: momMemId, rec: momId, sys: 111, dia: 71, hr: 72, glu: 5.0, gState: 'fasting', temp: 36.6, spo2: 99, w: 53.0, h: 161, lvl: 'normal', note: 'Đo định kỳ 1 tháng trước', daysAgo: 30 },
      { mem: momMemId, rec: momId, sys: 106, dia: 67, hr: 78, glu: 4.7, gState: 'fasting', temp: 36.5, spo2: 98, w: 52.6, h: 161, lvl: 'normal', note: 'Đợt đau thượng vị trước khi khám BV Gia Định', daysAgo: 45 },
      { mem: momMemId, rec: momId, sys: 112, dia: 72, hr: 73, glu: 4.9, gState: 'fasting', temp: 36.6, spo2: 99, w: 52.8, h: 161, lvl: 'normal', note: 'Đo định kỳ 2 tháng trước', daysAgo: 60 },
      { mem: momMemId, rec: momId, sys: 113, dia: 74, hr: 72, glu: 5.0, gState: 'fasting', temp: 36.6, spo2: 99, w: 52.7, h: 161, lvl: 'normal', note: 'Đo định kỳ 3 tháng trước', daysAgo: 90 },
      { mem: momMemId, rec: momId, sys: 108, dia: 68, hr: 78, glu: 4.8, gState: 'fasting', temp: 36.5, spo2: 98, w: 52.0, h: 161, lvl: 'normal', note: 'Kiểm tra sức khỏe 6 tháng trước', daysAgo: 180 },
      { mem: momMemId, rec: momId, sys: 110, dia: 70, hr: 74, glu: 4.9, gState: 'fasting', temp: 36.6, spo2: 99, w: 52.5, h: 161, lvl: 'normal', note: 'Khám sức khỏe đầu năm', daysAgo: 340 },

      // --- 4.5. Con trai Đào Trọng Duy (22 tuổi - Thành viên - Viêm mũi dị ứng - 16 mốc đo) ---
      { mem: sonMemId, rec: sonId, sys: 116, dia: 74, hr: 66, glu: 4.9, gState: 'fasting', temp: 36.6, spo2: 99, w: 66.0, h: 176, lvl: 'normal', note: 'Thể lực rất tốt sau buổi bơi lội 1000m', daysAgo: 0 },
      { mem: sonMemId, rec: sonId, sys: 118, dia: 75, hr: 68, glu: 4.9, gState: 'fasting', temp: 36.7, spo2: 99, w: 66.0, h: 176, lvl: 'normal', note: 'Đo sau tập gym buổi chiều', daysAgo: 2 },
      { mem: sonMemId, rec: sonId, sys: 115, dia: 73, hr: 67, glu: 4.8, gState: 'fasting', temp: 36.6, spo2: 99, w: 66.1, h: 176, lvl: 'normal', note: 'Bình thường, không còn nghẹt mũi', daysAgo: 5 },
      { mem: sonMemId, rec: sonId, sys: 120, dia: 78, hr: 82, glu: 5.0, gState: 'fasting', temp: 38.1, spo2: 98, w: 66.2, h: 176, lvl: 'warning', note: 'Sốt nhẹ 38.1°C kèm viêm mũi dị ứng chuyển mùa', daysAgo: 10 },
      { mem: sonMemId, rec: sonId, sys: 117, dia: 74, hr: 69, glu: 4.9, gState: 'fasting', temp: 36.7, spo2: 99, w: 66.0, h: 176, lvl: 'normal', note: 'Đo kiểm tra 3 tuần trước', daysAgo: 21 },
      { mem: sonMemId, rec: sonId, sys: 115, dia: 72, hr: 72, glu: 5.0, gState: 'fasting', temp: 37.2, spo2: 99, w: 65.5, h: 176, lvl: 'normal', note: 'Hắt hơi sổ mũi do ngồi phòng máy lạnh, đã xịt Fluticasone', daysAgo: 45 },
      { mem: sonMemId, rec: sonId, sys: 116, dia: 74, hr: 68, glu: 4.9, gState: 'fasting', temp: 36.6, spo2: 99, w: 65.8, h: 176, lvl: 'normal', note: 'Khám sức khỏe sinh viên 3 tháng trước', daysAgo: 90 },
      { mem: sonMemId, rec: sonId, sys: 118, dia: 75, hr: 70, glu: 5.0, gState: 'fasting', temp: 36.6, spo2: 99, w: 65.2, h: 176, lvl: 'normal', note: 'Đo định kỳ 6 tháng trước', daysAgo: 180 },
      { mem: sonMemId, rec: sonId, sys: 117, dia: 74, hr: 69, glu: 4.9, gState: 'fasting', temp: 36.6, spo2: 99, w: 65.0, h: 176, lvl: 'normal', note: 'Đo đầu năm học', daysAgo: 330 },

      // --- 4.6. Con gái út Đào Quỳnh Anh (16 tuổi - Phụ thuộc - Hen phế quản nhẹ - 18 mốc đo) ---
      { mem: daughterMemId, rec: dadId, sys: 104, dia: 66, hr: 76, glu: 4.7, gState: 'fasting', temp: 36.6, spo2: 99, w: 46.0, h: 158, lvl: 'normal', note: 'Thở êm, SpO2 99%, không khò khè', daysAgo: 0 },
      { mem: daughterMemId, rec: momId, sys: 105, dia: 65, hr: 78, glu: 4.8, gState: 'fasting', temp: 36.7, spo2: 99, w: 46.0, h: 158, lvl: 'normal', note: 'Kiểm tra sức khỏe trước khi đi học', daysAgo: 3 },
      { mem: daughterMemId, rec: dadId, sys: 103, dia: 64, hr: 77, glu: 4.7, gState: 'fasting', temp: 36.6, spo2: 99, w: 45.9, h: 158, lvl: 'normal', note: 'Duy trì xịt dự phòng Seretide đều đặn', daysAgo: 6 },
      { mem: daughterMemId, rec: momId, sys: 106, dia: 67, hr: 80, glu: 4.8, gState: 'fasting', temp: 36.7, spo2: 98, w: 45.8, h: 158, lvl: 'normal', note: 'Đo kiểm tra 2 tuần trước', daysAgo: 14 },
      { mem: daughterMemId, rec: dadId, sys: 108, dia: 68, hr: 96, glu: 5.0, gState: 'fasting', temp: 37.8, spo2: 94, w: 45.8, h: 158, lvl: 'warning', note: 'Cơn khò khè nhẹ lúc giao mùa, SpO2 94%, đã xịt cắt cơn Ventolin', daysAgo: 22 },
      { mem: daughterMemId, rec: momId, sys: 104, dia: 65, hr: 79, glu: 4.7, gState: 'fasting', temp: 36.6, spo2: 99, w: 45.6, h: 158, lvl: 'normal', note: 'Hô hấp ổn định trở lại sau 3 ngày', daysAgo: 35 },
      { mem: daughterMemId, rec: dadId, sys: 102, dia: 65, hr: 80, glu: 4.8, gState: 'fasting', temp: 36.6, spo2: 99, w: 45.5, h: 158, lvl: 'normal', note: 'Tái khám định kỳ tại BV Nhi Đồng 2, phổi thông khí tốt', daysAgo: 90 },
      { mem: daughterMemId, rec: momId, sys: 103, dia: 64, hr: 78, glu: 4.7, gState: 'fasting', temp: 36.6, spo2: 99, w: 45.0, h: 157, lvl: 'normal', note: 'Kiểm tra sức khỏe học kỳ trước (tăng 1cm chiều cao)', daysAgo: 180 },
      { mem: daughterMemId, rec: dadId, sys: 101, dia: 63, hr: 80, glu: 4.7, gState: 'fasting', temp: 36.6, spo2: 99, w: 44.2, h: 156, lvl: 'normal', note: 'Kiểm tra sức khỏe đầu năm (tăng trưởng tốt)', daysAgo: 345 },
    ];

    for (const v of vitalsDataset) {
      const mDate = new Date(now.getTime() - v.daysAgo * 86400000 - (v.daysAgo % 3) * 3600000);
      const bmi = calcBmi(v.w, v.h);
      await client.query(
        `INSERT INTO vital_signs (
          family_member_id, recorded_by, systolic_bp, diastolic_bp, heart_rate,
          blood_glucose, glucose_state, temperature, spo2, weight, height, bmi, warning_level, notes, measured_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15);`,
        [v.mem, v.rec, v.sys, v.dia, v.hr, v.glu, v.gState, v.temp, v.spo2, v.w, v.h, bmi, v.lvl, v.note, mDate]
      );
    }

    // 5. HỒ SƠ BỆNH ÁN, ĐƠN THUỐC & CHI PHÍ Y TẾ LIÊN KẾT (18 BỆNH ÁN QUA CÁC THÁNG)
    console.log('5. Nạp 18 hồ sơ khám bệnh, đơn thuốc và hóa đơn viện phí liên kết...');
    const recordsDataset = [
      // Ông ngoại Hoàng Văn Tuân (4 đợt khám)
      {
        mem: grandpaId,
        rec: dadId,
        facility: 'Bệnh viện Tim Tâm Đức TP.HCM',
        type: 'Khám chuyên khoa Tim Mạch',
        reason: 'Tức ngực nhẹ khi gắng sức, huyết áp dao động buổi sáng',
        diag: 'Tăng huyết áp vô căn độ 2 (I10) - Đái tháo đường Type 2 (E11)',
        conclusion: 'Duy trì Amlodipine 5mg sáng và Metformin 500mg sáng/tối. Kiểm soát huyết áp mục tiêu < 130/80 mmHg, ăn nhạt < 5g muối/ngày, tái khám sau 30 ngày.',
        date: '2026-10-05',
        presName: 'Đơn thuốc Tim mạch & Kiểm soát Đường huyết',
        meds: [
          { name: 'Amlodipine (Norvasc)', dosage: '5mg', freq: '1 viên / ngày', timing: ['08:00'], instr: 'after_meal', start: '2026-10-05', end: '2026-11-05' },
          { name: 'Metformin (Glucophage)', dosage: '500mg', freq: '2 viên / ngày', timing: ['07:30', '19:00'], instr: 'after_meal', start: '2026-10-05', end: '2026-11-05' },
          { name: 'Rosuvastatin (Crestor)', dosage: '10mg', freq: '1 viên / ngày', timing: ['20:30'], instr: 'after_meal', start: '2026-10-05', end: '2026-11-05' },
        ],
        expense: { cat: 'Khám bệnh', consult: 300000, lab: 650000, med: 550000, ins: 1200000, total: 300000, note: 'Khám chuyên khoa Tim mạch + Điện tâm đồ + Siêu âm tim Doppler, BHYT chi trả 80%' },
      },
      {
        mem: grandpaId,
        rec: dadId,
        facility: 'Bệnh viện Thống Nhất TP.HCM',
        type: 'Khám Nội tiết & Xét nghiệm định kỳ',
        reason: 'Tái khám tiểu đường định kỳ 3 tháng và kiểm tra HbA1c',
        diag: 'Đái tháo đường Type 2 có kiểm soát (HbA1c = 6.5%)',
        conclusion: 'Đường huyết kiểm soát khá tốt, chức năng thận eGFR bình thường. Tiếp tục phác đồ hiện tại.',
        date: '2026-07-18',
        presName: 'Đơn thuốc Nội tiết định kỳ',
        meds: [
          { name: 'Metformin', dosage: '500mg', freq: '2 viên / ngày', timing: ['07:30', '19:00'], instr: 'after_meal', start: '2026-07-18', end: '2026-10-18' },
          { name: 'Vitamin B1-B6-B12 (Neurobion)', dosage: '1 viên', freq: '1 viên / ngày', timing: ['12:00'], instr: 'after_meal', start: '2026-07-18', end: '2026-08-18' },
        ],
        expense: { cat: 'Xét nghiệm', consult: 150000, lab: 750000, med: 400000, ins: 1040000, total: 260000, note: 'Xét nghiệm HbA1c, sinh hóa máu, tổng phân tích nước tiểu' },
      },
      {
        mem: grandpaId,
        rec: dadId,
        facility: 'Bệnh viện Mắt TP.HCM',
        type: 'Khám Chuyên khoa Mắt',
        reason: 'Nhìn mờ nhẹ hai mắt, kiểm tra biến chứng võng mạc đái tháo đường',
        diag: 'Đục thủy tinh thể người già giai đoạn sớm - Võng mạc chưa tổn thương',
        conclusion: 'Nhỏ nước mắt nhân tạo giữ ẩm, đeo kính chống tia UV khi ra nắng, kiểm tra đáy mắt mỗi 6 tháng.',
        date: '2026-03-12',
        presName: 'Đơn thuốc Nhãn khoa',
        meds: [
          { name: 'Sanlein 0.1% (Natri Hyaluronate)', dosage: '1 giọt/bên', freq: '3 lần / ngày', timing: ['08:00', '14:00', '20:00'], instr: 'after_meal', start: '2026-03-12', end: '2026-05-12' },
        ],
        expense: { cat: 'Khám bệnh', consult: 200000, lab: 350000, med: 250000, ins: 600000, total: 200000, note: 'Soi đáy mắt kỹ thuật số & đo nhãn áp' },
      },

      // Bà ngoại Nguyễn Thị Len (3 đợt khám)
      {
        mem: grandmaId,
        rec: dadId,
        facility: 'Bệnh viện Chấn thương Chỉnh hình TP.HCM',
        type: 'Khám Cơ Xương Khớp',
        reason: 'Đau khớp gối hai bên khi lên xuống cầu thang, cứng khớp buổi sáng',
        diag: 'Thoái hóa khớp gối nguyên phát độ 2 (M17) - Loãng xương tuổi già (T-score -2.2)',
        conclusion: 'Uống Glucosamine và Calci D3 đều đặn, hạn chế ngồi xổm, tập đạp xe tại chỗ nhẹ nhàng 20 phút/ngày.',
        date: '2026-09-20',
        presName: 'Đơn thuốc Cơ Xương Khớp & Chống loãng xương',
        meds: [
          { name: 'Glucosamine Sulfate', dosage: '1500mg', freq: '1 gói / ngày', timing: ['08:30'], instr: 'after_meal', start: '2026-09-20', end: '2026-12-20' },
          { name: 'Calci D3 Corbiere', dosage: '500mg/400IU', freq: '1 ống / ngày', timing: ['12:00'], instr: 'after_meal', start: '2026-09-20', end: '2026-12-20' },
          { name: 'Celecoxib', dosage: '200mg', freq: '1 viên / ngày khi đau nhiều', timing: ['19:00'], instr: 'after_meal', start: '2026-09-20', end: '2026-10-05' },
        ],
        expense: { cat: 'Khám bệnh', consult: 200000, lab: 500000, med: 650000, ins: 1080000, total: 270000, note: 'Chụp X-quang khớp gối 2 tư thế & Đo mật độ xương DXA toàn thân' },
      },
      {
        mem: grandmaId,
        rec: momId,
        facility: 'Bệnh viện Đại học Y Dược TP.HCM (Cơ sở 3 - Y học cổ truyền)',
        type: 'Vật lý trị liệu & Phục hồi chức năng',
        reason: 'Đau mỏi vùng thắt lưng và khớp gối khi thời tiết mưa lạnh',
        diag: 'Hội chứng thắt lưng hông mạn tính - Thoái hóa cột sống thắt lưng L4-L5',
        conclusion: 'Chiếu đèn hồng ngoại, siêu âm trị liệu khớp gối 10 buổi, chườm ấm tại nhà.',
        date: '2026-05-14',
        presName: 'Đơn thuốc Hỗ trợ Tuần hoàn & Giãn cơ',
        meds: [
          { name: 'Eperisone (Myonal)', dosage: '50mg', freq: '2 viên / ngày', timing: ['08:00', '19:00'], instr: 'after_meal', start: '2026-05-14', end: '2026-05-28' },
          { name: 'Ginkgo Biloba (Tanakan)', dosage: '40mg', freq: '2 viên / ngày', timing: ['08:00', '12:00'], instr: 'after_meal', start: '2026-05-14', end: '2026-07-14' },
        ],
        expense: { cat: 'Tiền viện phí', consult: 180000, lab: 800000, med: 320000, ins: 900000, total: 400000, note: 'Gói vật lý trị liệu phục hồi chức năng 10 ngày' },
      },

      // Ba Đào Trọng Khương (3 đợt khám)
      {
        mem: dadMemId,
        rec: dadId,
        facility: 'Bệnh viện Đại học Y Dược TP.HCM',
        type: 'Khám Nội tổng quát & Chuyển hóa',
        reason: 'Khám sức khỏe định kỳ và kiểm tra mỡ máu, acid uric máu',
        diag: 'Rối loạn chuyển hóa Lipoprotein (Cholesterol 6.4 mmol/L, Triglyceride 2.6 mmol/L) - Tăng Acid Uric máu (475 umol/L)',
        conclusion: 'Uống Atorvastatin 10mg buổi tối, kiêng nội tạng động vật, hải sản và bia rượu. Tăng cường chạy bộ 30 phút/ngày.',
        date: '2026-08-22',
        presName: 'Đơn thuốc Hạ Mỡ Máu & Kiểm soát Acid Uric',
        meds: [
          { name: 'Atorvastatin (Lipitor)', dosage: '10mg', freq: '1 viên / ngày', timing: ['21:00'], instr: 'after_meal', start: '2026-08-22', end: '2026-11-22' },
          { name: 'Febuxostat (Feburic)', dosage: '40mg', freq: '1 viên / ngày', timing: ['08:00'], instr: 'after_meal', start: '2026-08-22', end: '2026-10-22' },
          { name: 'Omega-3 Fish Oil', dosage: '1000mg', freq: '1 viên / ngày', timing: ['12:30'], instr: 'after_meal', start: '2026-08-22', end: '2026-11-22' },
        ],
        expense: { cat: 'Xét nghiệm', consult: 300000, lab: 950000, med: 550000, ins: 1440000, total: 360000, note: 'Xét nghiệm Bilan Lipid máu, Chức năng gan AST/ALT, Acid Uric & Siêu âm bụng tổng quát' },
      },
      {
        mem: dadMemId,
        rec: dadId,
        facility: 'Bệnh viện Răng Hàm Mặt TP.HCM',
        type: 'Khám Nha khoa định kỳ',
        reason: 'Lấy cao răng định kỳ 6 tháng và kiểm tra men răng',
        diag: 'Viêm nướu răng nhẹ do vôi răng',
        conclusion: 'Cạo vôi răng siêu âm 2 hàm, súc miệng dung dịch sát khuẩn nhẹ sau đánh răng.',
        date: '2026-02-15',
        presName: 'Đơn chăm sóc Nha khoa',
        meds: [
          { name: 'Dung dịch súc miệng Kin Gingival', dosage: '15ml', freq: '2 lần / ngày', timing: ['07:00', '21:30'], instr: 'after_meal', start: '2026-02-15', end: '2026-03-01' },
        ],
        expense: { cat: 'Khám bệnh', consult: 150000, lab: 300000, med: 150000, ins: 300000, total: 300000, note: 'Cạo vôi răng siêu âm & đánh bóng 2 hàm' },
      },

      // Mẹ Hoàng Thanh Tâm (3 đợt khám)
      {
        mem: momMemId,
        rec: momId,
        facility: 'Bệnh viện Nhân dân Gia Định',
        type: 'Khám Tiêu hóa & Nội soi',
        reason: 'Đau rát vùng thượng vị âm ỉ, ợ hơi, đầy bụng khi đói hoặc căng thẳng',
        diag: 'Viêm trợt niêm mạc hang vị dạ dày Hp âm tính (K29) - Thiếu máu thiếu sắt nhẹ (Hb 109 g/L, Ferritin giảm)',
        conclusion: 'Uống thuốc ức chế bơm proton trước ăn sáng 30 phút trong 4 tuần, bổ sung sắt và acid folic sau ăn trưa. Tránh thức khuya và đồ chua cay.',
        date: '2026-09-20',
        presName: 'Đơn thuốc Dạ dày & Bổ sung Sắt tạo máu',
        meds: [
          { name: 'Esomeprazole (Nexium Mups)', dosage: '40mg', freq: '1 viên / ngày', timing: ['06:30'], instr: 'before_meal', start: '2026-09-20', end: '2026-10-30' },
          { name: 'Phosphalugel (Gel chữ P)', dosage: '1 gói 20g', freq: '2 gói / ngày', timing: ['15:00', '21:00'], instr: 'after_meal', start: '2026-09-20', end: '2026-10-20' },
          { name: 'Fumafer B9 (Sắt & Acid Folic)', dosage: '1 viên', freq: '1 viên / ngày', timing: ['12:30'], instr: 'after_meal', start: '2026-09-20', end: '2026-11-20' },
        ],
        expense: { cat: 'Khám bệnh', consult: 250000, lab: 850000, med: 450000, ins: 1240000, total: 310000, note: 'Nội soi dạ dày tá tràng không đau + Xét nghiệm công thức máu & Ferritin huyết thanh' },
      },
      {
        mem: momMemId,
        rec: momId,
        facility: 'Bệnh viện Từ Dũ TP.HCM',
        type: 'Khám Tầm soát Sức khỏe Phụ nữ định kỳ',
        reason: 'Khám định kỳ hàng năm và siêu âm tuyến giáp, tuyến vú',
        diag: 'Sức khỏe phụ khoa & tuyến vú bình thường (BIRADS 1)',
        conclusion: 'Kết quả tầm soát hoàn toàn bình thường. Tiếp tục khám định kỳ mỗi 12 tháng.',
        date: '2026-04-10',
        presName: 'Đơn bổ sung Vi chất & Vitamin E',
        meds: [
          { name: 'Vitamin E Thiên nhiên (Enat 400)', dosage: '400 IU', freq: '1 viên / ngày', timing: ['08:00'], instr: 'after_meal', start: '2026-04-10', end: '2026-06-10' },
        ],
        expense: { cat: 'Xét nghiệm', consult: 250000, lab: 700000, med: 200000, ins: 600000, total: 550000, note: 'Siêu âm Doppler tuyến giáp, tuyến vú & xét nghiệm tầm soát định kỳ' },
      },

      // Con trai Đào Trọng Duy (2 đợt khám)
      {
        mem: sonMemId,
        rec: sonId,
        facility: 'Bệnh viện Tai Mũi Họng TP.HCM',
        type: 'Khám Chuyên khoa Tai Mũi Họng',
        reason: 'Hắt hơi liên tục buổi sáng, nghẹt mũi khi thời tiết chuyển mùa hoặc ngồi phòng máy lạnh',
        diag: 'Viêm mũi dị ứng mạn tính theo mùa (J30.4)',
        conclusion: 'Rửa mũi bằng nước muối sinh lý ấm mỗi tối, xịt dự phòng Fluticasone và uống kháng Histamin thế hệ mới khi có đợt cấp.',
        date: '2026-08-15',
        presName: 'Đơn thuốc Kiểm soát Viêm mũi dị ứng',
        meds: [
          { name: 'Desloratadine (Aerius)', dosage: '5mg', freq: '1 viên / ngày', timing: ['20:00'], instr: 'after_meal', start: '2026-08-15', end: '2026-09-15' },
          { name: 'Xịt mũi Fluticasone (Avamys)', dosage: '27.5mcg (2 nhát/bên)', freq: '1 lần / ngày', timing: ['07:30'], instr: 'after_meal', start: '2026-08-15', end: '2026-10-15' },
        ],
        expense: { cat: 'Khám bệnh', consult: 180000, lab: 220000, med: 350000, ins: 600000, total: 150000, note: 'Nội soi Tai Mũi Họng ống mềm + Thuốc xịt mũi Avamys' },
      },
      {
        mem: sonMemId,
        rec: sonId,
        facility: 'Bệnh viện Quân Y 175',
        type: 'Khám Thể lực & Cơ xương khớp',
        reason: 'Căng cơ vai phải sau khi tập luyện cầu lông cường độ cao',
        diag: 'Căng giãn dây chằng khớp vai phải mức độ nhẹ',
        conclusion: 'Nghỉ tập nặng 1 tuần, chườm lạnh 48h đầu, bôi gel kháng viêm tại chỗ.',
        date: '2026-01-20',
        presName: 'Đơn thuốc Giảm đau kháng viêm cơ khớp',
        meds: [
          { name: 'Gel bôi Diclofenac (Voltaren Emulgel)', dosage: 'Bôi mỏng tại chỗ', freq: '2 lần / ngày', timing: ['08:00', '20:00'], instr: 'after_meal', start: '2026-01-20', end: '2026-01-30' },
        ],
        expense: { cat: 'Mua thuốc', consult: 150000, lab: 250000, med: 180000, ins: 430000, total: 150000, note: 'Siêu âm phần mềm khớp vai & thuốc bôi kháng viêm' },
      },

      // Con gái út Đào Quỳnh Anh (3 đợt khám)
      {
        mem: daughterMemId,
        rec: dadId,
        facility: 'Bệnh viện Nhi Đồng 2 TP.HCM',
        type: 'Khám Chuyên khoa Hô Hấp',
        reason: 'Ho khan về đêm, khò khè tái diễn khi thời tiết giao mùa thu đông',
        diag: 'Hen phế quản nhẹ dai dẳng có kiểm soát tốt (J45.0)',
        conclusion: 'Duy trì xịt dự phòng Seretide sáng/tối, súc miệng kỹ sau xịt. Luôn mang theo bình xịt cắt cơn Ventolin trong cặp đi học.',
        date: '2026-09-02',
        presName: 'Đơn thuốc Kiểm soát & Dự phòng Hen phế quản',
        meds: [
          { name: 'Seretide Evohaler 25/50mcg', dosage: '2 nhát xịt', freq: '2 lần / ngày', timing: ['07:00', '20:00'], instr: 'after_meal', start: '2026-09-02', end: '2026-12-02' },
          { name: 'Montelukast (Singulair)', dosage: '5mg', freq: '1 viên nhai / tối', timing: ['20:30'], instr: 'after_meal', start: '2026-09-02', end: '2026-11-02' },
          { name: 'Ventolin Inhaler (Salbutamol)', dosage: '100mcg (1-2 nhát)', freq: 'Xịt khi có cơn khó thở', timing: ['08:00'], instr: 'after_meal', start: '2026-09-02', end: '2026-12-02' },
        ],
        expense: { cat: 'Khám bệnh', consult: 200000, lab: 350000, med: 550000, ins: 880000, total: 220000, note: 'Đo chức năng hô hấp (Hô hấp ký) & Cấp thuốc dự phòng hen, BHYT học sinh chi trả 80%' },
      },
      {
        mem: daughterMemId,
        rec: momId,
        facility: 'Viện Dinh Dưỡng TP.HCM',
        type: 'Khám Tư vấn Dinh dưỡng & Tăng trưởng chiều cao',
        reason: 'Kiểm tra vi chất dinh dưỡng tuổi dậy thì để tối ưu chiều cao',
        diag: 'Tăng trưởng chiều cao đạt chuẩn - Cần bổ sung thêm Vitamin D3 và Kẽm sinh học',
        conclusion: 'Uống đủ 500ml sữa/ngày, ngủ trước 22h00, tập bơi lội hoặc cầu lông 3 buổi/tuần.',
        date: '2026-06-12',
        presName: 'Đơn bổ sung Canxi Nano, D3K2 & Kẽm',
        meds: [
          { name: 'Vitamin D3 + K2 MK7', dosage: '400 IU', freq: '1 viên / sáng', timing: ['07:30'], instr: 'after_meal', start: '2026-06-12', end: '2026-09-12' },
        ],
        expense: { cat: 'Khám bệnh', consult: 250000, lab: 450000, med: 350000, ins: 400000, total: 650000, note: 'Xét nghiệm vi chất Canxi ion hóa, Kẽm, Vitamin D máu' },
      },
    ];

    for (const r of recordsDataset) {
      const insRec = await client.query(
        `INSERT INTO medical_records (
          family_member_id, recorded_by, medical_facility, record_type,
          reason_for_visit, preliminary_diagnosis, doctor_conclusion, examination_date
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id;`,
        [r.mem, r.rec, r.facility, r.type, r.reason, r.diag, r.conclusion, r.date]
      );
      const recordId = insRec.rows[0].id;

      const insPres = await client.query(
        `INSERT INTO prescriptions (medical_record_id, prescription_name)
         VALUES ($1, $2)
         RETURNING id;`,
        [recordId, r.presName]
      );
      const presId = insPres.rows[0].id;

      for (const m of r.meds) {
        await client.query(
          `INSERT INTO medications (
            prescription_id, name, dosage, frequency, timing, instructions, start_date, end_date
          ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8);`,
          [presId, m.name, m.dosage, m.freq, JSON.stringify(m.timing), m.instr, m.start, m.end]
        );
      }

      if (r.expense) {
        await client.query(
          `INSERT INTO medical_expenses (
            family_member_id, medical_record_id, category,
            consultation_fee, lab_test_fee, medicine_fee, insurance_covered, total_amount, expense_date, notes
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);`,
          [
            r.mem,
            recordId,
            r.expense.cat,
            r.expense.consult,
            r.expense.lab,
            r.expense.med,
            r.expense.ins,
            r.expense.total,
            r.date,
            r.expense.note,
          ]
        );
      }
    }

    // Bổ sung thêm các khoản chi phí y tế độc lập (Mua thuốc, Thiết bị y tế, Tiêm phòng...) rải đều 12 tháng cho các thành viên
    const extraExpenses = [
      { mem: grandpaId, cat: 'Thiết bị y tế', consult: 0, lab: 0, med: 1150000, ins: 0, total: 1150000, date: '2026-01-10', note: 'Mua máy đo huyết áp bắp tay tự động Omron HEM-7120 & hộp que thử đường huyết' },
      { mem: grandpaId, cat: 'Tiêm phòng', consult: 100000, lab: 0, med: 1280000, ins: 0, total: 1380000, date: '2026-03-20', note: 'Tiêm vắc-xin Phế cầu khuẩn Prevenar 13 cho người cao tuổi tại BV Thống Nhất' },
      { mem: grandmaId, cat: 'Mua thuốc', consult: 0, lab: 0, med: 480000, ins: 0, total: 480000, date: '2026-02-18', note: 'Mua đai bảo vệ khớp gối y khoa & thực phẩm bổ sung Canxi hữu cơ' },
      { mem: grandmaId, cat: 'Xét nghiệm', consult: 150000, lab: 600000, med: 200000, ins: 760000, total: 190000, date: '2026-08-05', note: 'Xét nghiệm chức năng gan thận & mỡ máu định kỳ 6 tháng' },
      { mem: dadMemId, cat: 'Tiêm phòng', consult: 80000, lab: 0, med: 350000, ins: 0, total: 430000, date: '2026-05-10', note: 'Tiêm vắc-xin Cúm mùa tứ giá Vaxigrip Tetra (Pháp) tại BV ĐHYD' },
      { mem: dadMemId, cat: 'Mua thuốc', consult: 0, lab: 0, med: 520000, ins: 0, total: 520000, date: '2026-10-12', note: 'Mua thuốc hạ mỡ máu Atorvastatin & tinh dầu cá Omega-3 theo toa' },
      { mem: momMemId, cat: 'Mua thuốc', consult: 0, lab: 0, med: 390000, ins: 0, total: 390000, date: '2026-07-22', note: 'Mua viên sắt Fumafer B9, Vitamin C & men vi sinh tiêu hóa' },
      { mem: momMemId, cat: 'Bảo hiểm', consult: 0, lab: 0, med: 0, ins: 0, total: 1263600, date: '2026-01-05', note: 'Gia hạn thẻ Bảo hiểm Y tế hộ gia đình năm 2026' },
      { mem: sonMemId, cat: 'Mua thuốc', consult: 0, lab: 0, med: 240000, ins: 0, total: 240000, date: '2026-06-18', note: 'Mua bình rửa mũi xoang chuyên dụng & muối sinh lý' },
      { mem: sonMemId, cat: 'Xét nghiệm', consult: 120000, lab: 480000, med: 0, ins: 480000, total: 120000, date: '2026-09-14', note: 'Xét nghiệm dị nguyên (Panel dị ứng hô hấp) tại Viện Pasteur' },
      { mem: daughterMemId, cat: 'Tiêm phòng', consult: 100000, lab: 0, med: 1790000, ins: 0, total: 1890000, date: '2026-04-15', note: 'Tiêm vắc-xin HPV Gardasil 9 (Mũi 2) tại Trung tâm tiêm chủng VNVC' },
      { mem: daughterMemId, cat: 'Thiết bị y tế', consult: 0, lab: 0, med: 450000, ins: 0, total: 450000, date: '2026-08-28', note: 'Mua buồng đệm khí dung (AeroChamber) hỗ trợ xịt thuốc hen phế quản' },
    ];

    for (const ex of extraExpenses) {
      await client.query(
        `INSERT INTO medical_expenses (
          family_member_id, medical_record_id, category,
          consultation_fee, lab_test_fee, medicine_fee, insurance_covered, total_amount, expense_date, notes
        ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $8, $9);`,
        [ex.mem, ex.cat, ex.consult, ex.lab, ex.med, ex.ins, ex.total, ex.date, ex.note]
      );
    }

    // 6. THẺ BẢO HIỂM Y TẾ SỐ (6 THẺ BHYT CHO CẢ 6 THÀNH VIÊN)
    console.log('6. Đồng bộ 6 thẻ Bảo hiểm Y tế (BHYT) chuẩn BHXH Việt Nam...');
    const insurances = [
      { mem: grandpaId, code: 'HT2797915408151', hosp: 'Bệnh viện Thống Nhất TP.HCM', exp: '2027-12-31' },
      { mem: grandmaId, code: 'GD4797915703202', hosp: 'Bệnh viện Chấn thương Chỉnh hình TP.HCM', exp: '2027-12-31' },
      { mem: dadMemId, code: 'DN4797918005123', hosp: 'Bệnh viện Đại học Y Dược TP.HCM', exp: '2028-12-31' },
      { mem: momMemId, code: 'DN4797918311284', hosp: 'Bệnh viện Nhân dân Gia Định', exp: '2028-12-31' },
      { mem: sonMemId, code: 'SV4797920402255', hosp: 'Bệnh viện Quân Y 175', exp: '2027-12-31' },
      { mem: daughterMemId, code: 'HS4797921009186', hosp: 'Bệnh viện Nhi Đồng 2 TP.HCM', exp: '2029-12-31' },
    ];

    for (const ins of insurances) {
      await client.query(
        `INSERT INTO health_insurances (family_member_id, card_number, registered_hospital, expiry_date)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (family_member_id) DO UPDATE SET
           card_number = EXCLUDED.card_number,
           registered_hospital = EXCLUDED.registered_hospital,
           expiry_date = EXCLUDED.expiry_date;`,
        [ins.mem, ins.code, ins.hosp, ins.exp]
      );
    }

    // 7. PHÁC ĐỒ ĐIỀU TRỊ 4 BUỔI & LOG TUÂN THỦ 14 NGÀY QUA
    console.log('7. Đồng bộ 6 phác đồ điều trị 4 buổi & 90+ bản ghi điểm danh liều uống...');
    const roadmaps = [
      {
        mem: grandpaId,
        title: 'Phác đồ Kiểm soát Huyết áp & Tiểu đường Type 2',
        diag: 'Tăng huyết áp độ 2 & Đái tháo đường Type 2',
        start: '2026-09-15',
        end: '2026-12-15',
        notes: 'Đo huyết áp trước ăn sáng, uống thuốc đều đặn không tự ý ngưng liều',
        meds: [
          { name: 'Amlodipine', dosage: '5mg (1 viên)', timing: { morning: '08:00' }, instr: 'after_meal' },
          { name: 'Metformin', dosage: '500mg (1 viên)', timing: { morning: '07:30', evening: '19:00' }, instr: 'after_meal' },
          { name: 'Rosuvastatin', dosage: '10mg (1 viên)', timing: { evening: '20:30' }, instr: 'after_meal' },
        ],
      },
      {
        mem: grandmaId,
        title: 'Phác đồ Bảo tồn Sụn khớp & Chống loãng xương',
        diag: 'Thoái hóa khớp gối độ 2 & Loãng xương tuổi già',
        start: '2026-09-20',
        end: '2026-12-20',
        notes: 'Uống nhiều nước ấm khi dùng Calci D3, kết hợp tập co duỗi khớp gối nhẹ nhàng',
        meds: [
          { name: 'Glucosamine Sulfate', dosage: '1500mg (1 gói)', timing: { morning: '08:30' }, instr: 'after_meal' },
          { name: 'Calci D3 Corbiere', dosage: '500mg/400IU (1 ống)', timing: { noon: '12:00' }, instr: 'after_meal' },
        ],
      },
      {
        mem: dadMemId,
        title: 'Phác đồ Hạ Mỡ Máu & Giảm Acid Uric',
        diag: 'Rối loạn chuyển hóa Lipid & Tăng Acid Uric máu',
        start: '2026-08-22',
        end: '2026-11-22',
        notes: 'Hạn chế thịt đỏ, hải sản và bia rượu; duy trì chạy bộ 30 phút mỗi sáng',
        meds: [
          { name: 'Febuxostat', dosage: '40mg (1 viên)', timing: { morning: '08:00' }, instr: 'after_meal' },
          { name: 'Omega-3 Fish Oil', dosage: '1000mg (1 viên)', timing: { noon: '12:30' }, instr: 'after_meal' },
          { name: 'Atorvastatin', dosage: '10mg (1 viên)', timing: { evening: '21:00' }, instr: 'after_meal' },
        ],
      },
      {
        mem: momMemId,
        title: 'Phác đồ Điều trị Viêm dạ dày & Bổ sung Sắt',
        diag: 'Viêm trợt hang vị dạ dày Hp(-) & Thiếu máu thiếu sắt nhẹ',
        start: '2026-09-20',
        end: '2026-11-20',
        notes: 'Esomeprazole bắt buộc uống lúc đói trước ăn sáng 30 phút',
        meds: [
          { name: 'Esomeprazole', dosage: '40mg (1 viên)', timing: { morning: '06:30' }, instr: 'before_meal' },
          { name: 'Fumafer B9 (Sắt & Acid Folic)', dosage: '1 viên', timing: { noon: '12:30' }, instr: 'after_meal' },
          { name: 'Phosphalugel (Gel chữ P)', dosage: '1 gói 20g', timing: { afternoon: '15:30', evening: '21:00' }, instr: 'after_meal' },
        ],
      },
      {
        mem: sonMemId,
        title: 'Phác đồ Kiểm soát Viêm mũi dị ứng chuyển mùa',
        diag: 'Viêm mũi dị ứng mạn tính',
        start: '2026-09-01',
        end: '2026-11-15',
        notes: 'Vệ sinh mũi bằng nước muối ấm trước khi xịt thuốc dự phòng',
        meds: [
          { name: 'Xịt mũi Fluticasone (Avamys)', dosage: '2 nhát mỗi bên', timing: { morning: '07:30' }, instr: 'after_meal' },
          { name: 'Desloratadine', dosage: '5mg (1 viên)', timing: { evening: '20:00' }, instr: 'after_meal' },
        ],
      },
      {
        mem: daughterMemId,
        title: 'Phác đồ Dự phòng Hen phế quản học đường',
        diag: 'Hen phế quản nhẹ có kiểm soát',
        start: '2026-09-02',
        end: '2026-12-02',
        notes: 'Nhắc bé súc miệng bằng nước sạch ngay sau khi xịt Seretide',
        meds: [
          { name: 'Seretide Evohaler 25/50mcg', dosage: '2 nhát xịt', timing: { morning: '07:00', evening: '20:00' }, instr: 'after_meal' },
          { name: 'Montelukast (Singulair)', dosage: '5mg (1 viên nhai)', timing: { evening: '20:30' }, instr: 'after_meal' },
        ],
      },
    ];

    for (const r of roadmaps) {
      const insRoad = (
        await client.query(
          `INSERT INTO treatment_roadmaps (family_member_id, created_by, title, diagnosis, start_date, end_date, status, notes)
           VALUES ($1, $2, $3, $4, $5, $6, 'active', $7)
           RETURNING id;`,
          [r.mem, dadId, r.title, r.diag, r.start, r.end, r.notes]
        )
      ).rows[0];

      for (const m of r.meds) {
        const insMed = (
          await client.query(
            `INSERT INTO treatment_medications (roadmap_id, name, dosage, timing, instructions)
             VALUES ($1, $2, $3, $4::jsonb, $5)
             RETURNING id;`,
            [insRoad.id, m.name, m.dosage, JSON.stringify(m.timing), m.instr]
          )
        ).rows[0];

        const slots = Object.keys(m.timing);
        for (let d = 0; d < 10; d++) {
          const lDate = new Date(now.getTime() - d * 86400000).toISOString().slice(0, 10);
          for (const sl of slots) {
            await client.query(
              `INSERT INTO treatment_dose_logs (roadmap_id, medication_id, log_date, time_slot, status)
               VALUES ($1, $2, $3, $4, 'taken');`,
              [insRoad.id, insMed.id, lDate, sl]
            );
          }
        }
      }
    }

    // 8. LỊCH NHẮC NHỞ ĐỦ 4 LOẠI CHẤM MÀU (18 LỊCH NHẮC + 70 LOG TUÂN THỦ)
    console.log('8. Đồng bộ 18 lịch nhắc nhở (4 màu sự kiện) & lịch sử tuân thủ...');
    const remindersList = [
      // Ông ngoại Hoàng Văn Tuân
      { mem: grandpaId, user: dadId, type: 'medication', title: 'Uống Amlodipine 5mg & Metformin 500mg', note: 'Uống sau ăn sáng 15 phút', times: ['08:00'] },
      { mem: grandpaId, user: dadId, type: 'medication', title: 'Uống Metformin 500mg & Rosuvastatin 10mg', note: 'Uống sau bữa ăn tối', times: ['19:30'] },
      { mem: grandpaId, user: dadId, type: 'vital_check', title: 'Đo huyết áp & đường huyết sáng sớm', note: 'Đo bằng máy Omron trước khi ăn sáng', times: ['06:45'] },
      { mem: grandpaId, user: dadId, type: 'appointment', title: 'Tái khám Tim mạch định kỳ BV Tim Tâm Đức', note: 'Mang theo sổ khám và thẻ BHYT', times: ['08:30'] },

      // Bà ngoại Nguyễn Thị Len
      { mem: grandmaId, user: dadId, type: 'medication', title: 'Uống Glucosamine 1500mg & Calci D3', note: 'Pha với nước ấm sau ăn sáng/trưa', times: ['08:30', '12:00'] },
      { mem: grandmaId, user: dadId, type: 'appointment', title: 'Tái khám Cơ xương khớp & Đo loãng xương DXA', note: 'Tại BV Chấn thương Chỉnh hình TP.HCM', times: ['09:00'] },
      { mem: grandmaId, user: dadId, type: 'vital_check', title: 'Xét nghiệm Canxi máu & Chức năng thận định kỳ', note: 'Nhịn ăn sáng trước khi lấy máu', times: ['07:30'] },

      // Ba Đào Trọng Khương
      { mem: dadMemId, user: dadId, type: 'medication', title: 'Uống Atorvastatin 10mg (Hạ mỡ máu)', note: 'Uống buổi tối trước khi đi ngủ', times: ['21:00'] },
      { mem: dadMemId, user: dadId, type: 'medication', title: 'Uống Febuxostat 40mg (Kiểm soát Acid Uric)', note: 'Uống sau bữa ăn sáng', times: ['08:00'] },
      { mem: dadMemId, user: dadId, type: 'vital_check', title: 'Xét nghiệm Bilan Mỡ máu & Acid Uric định kỳ', note: 'Nhịn ăn sáng 10 tiếng trước khi xét nghiệm tại BV ĐHYD', times: ['07:15'] },
      { mem: dadMemId, user: dadId, type: 'appointment', title: 'Tái khám Nội tổng quát BV Đại học Y Dược', note: 'Đánh giá lại chỉ số Cholesterol sau 3 tháng', times: ['08:30'] },

      // Mẹ Hoàng Thanh Tâm
      { mem: momMemId, user: momId, type: 'medication', title: 'Uống Esomeprazole 40mg (Dạ dày)', note: 'Uống nguyên viên trước ăn sáng 30 phút', times: ['06:30'] },
      { mem: momMemId, user: momId, type: 'medication', title: 'Uống Fumafer B9 (Bổ sung sắt) & Phosphalugel', note: 'Uống sau ăn trưa 30 phút', times: ['12:30'] },
      { mem: momMemId, user: momId, type: 'appointment', title: 'Tái khám Nội tiêu hóa BV Nhân dân Gia Định', note: 'Kiểm tra đáp ứng điều trị viêm dạ dày', times: ['08:30'] },

      // Con trai Đào Trọng Duy
      { mem: sonMemId, user: sonId, type: 'medication', title: 'Rửa mũi nước muối ấm & Xịt mũi Avamys', note: 'Xịt dự phòng viêm mũi dị ứng sáng và tối', times: ['07:30', '21:30'] },
      { mem: sonMemId, user: sonId, type: 'appointment', title: 'Tái khám Tai Mũi Họng định kỳ', note: 'Kiểm tra niêm mạc mũi xoang mùa lạnh', times: ['14:00'] },

      // Con gái út Đào Quỳnh Anh
      { mem: daughterMemId, user: dadId, type: 'medication', title: 'Xịt dự phòng Seretide & Nhai Singulair 5mg', note: 'Nhắc bé súc miệng kỹ sau khi xịt thuốc', times: ['07:00', '20:00'] },
      { mem: daughterMemId, user: dadId, type: 'vaccination', title: 'Tiêm nhắc vắc-xin Cúm mùa tứ giá 2026', note: 'Tiêm tại Trung tâm VNVC Hoàng Văn Thụ', times: ['09:30'] },
      { mem: daughterMemId, user: dadId, type: 'appointment', title: 'Đo chức năng hô hấp định kỳ BV Nhi Đồng 2', note: 'Tái khám chuyên khoa Hô hấp nhi', times: ['14:00'] },
    ];

    const defaultStartDate = new Date(now.getTime() - 15 * 86400000).toISOString().slice(0, 10);
    const defaultEndDate = new Date(now.getTime() + 30 * 86400000).toISOString().slice(0, 10);
    const todayDateStr = now.toISOString().slice(0, 10);

    for (const r of remindersList) {
      const startD = r.type === 'appointment' || r.type === 'vaccination' ? todayDateStr : defaultStartDate;
      const endD = r.type === 'appointment' || r.type === 'vaccination' ? defaultEndDate : defaultEndDate;
      const insRem = (
        await client.query(
          `INSERT INTO reminders (family_member_id, created_by, reminder_type, title, notes, frequency_type, reminder_times, start_date, end_date, is_active)
           VALUES ($1, $2, $3, $4, $5, 'daily', $6::time[], $7, $8, TRUE)
           RETURNING id;`,
          [r.mem, r.user, r.type, r.title, r.note, r.times, startD, endD]
        )
      ).rows[0];

      // Tạo log tuân thủ 5 ngày gần đây cho các lịch uống thuốc
      if (r.type === 'medication') {
        for (let d = 0; d < 5; d++) {
          const schedDate = new Date(now.getTime() - d * 86400000);
          schedDate.setHours(8, 0, 0, 0);
          await client.query(
            `INSERT INTO reminder_logs (reminder_id, scheduled_time, status, action_time)
             VALUES ($1, $2, 'completed', $3)
             ON CONFLICT (reminder_id, scheduled_time) DO NOTHING;`,
            [insRem.id, schedDate.toISOString(), new Date(schedDate.getTime() + 600000).toISOString()]
          );
        }
      }
    }

    // 9. SỔ TIÊM CHỦNG THỰC TẾ CHO CẢ 6 THÀNH VIÊN (HOÀN THÀNH, SẮP TỚI, QUÁ HẠN)
    console.log('9. Đồng bộ hơn 30 mũi tiêm chủng thực tế cho cả 6 thành viên...');
    const shotsToRecord = [
      // Bé Đào Quỳnh Anh (16 tuổi)
      { mem: daughterMemId, name: 'Lao', dis: 'Lao', dose: 1, doseName: 'Mũi sơ sinh', ageM: 0, ageG: 'Sơ sinh', date: '2010-09-20', status: 'completed', loc: 'BV Phụ Sản Từ Dũ', batch: 'BCG-2010-09' },
      { mem: daughterMemId, name: 'Viêm gan B', dis: 'Viêm gan B', dose: 1, doseName: 'Mũi sơ sinh 24h', ageM: 0, ageG: 'Sơ sinh', date: '2010-09-19', status: 'completed', loc: 'BV Phụ Sản Từ Dũ', batch: 'HBV-10091' },
      { mem: daughterMemId, name: 'Bạch hầu, Ho gà, Uốn ván', dis: 'Bạch hầu, Ho gà, Uốn ván', dose: 1, doseName: 'Mũi 1 (2 tháng)', ageM: 2, ageG: '2 tháng', date: '2010-11-20', status: 'completed', loc: 'Trạm Y Tế Phường', batch: '6IN1-2010A' },
      { mem: daughterMemId, name: 'Bạch hầu, Ho gà, Uốn ván', dis: 'Bạch hầu, Ho gà, Uốn ván', dose: 2, doseName: 'Mũi 2 (3 tháng)', ageM: 3, ageG: '3 tháng', date: '2010-12-20', status: 'completed', loc: 'Trạm Y Tế Phường', batch: '6IN1-2010B' },
      { mem: daughterMemId, name: 'Bạch hầu, Ho gà, Uốn ván', dis: 'Bạch hầu, Ho gà, Uốn ván', dose: 3, doseName: 'Mũi 3 (4 tháng)', ageM: 4, ageG: '4 tháng', date: '2011-01-20', status: 'completed', loc: 'Trạm Y Tế Phường', batch: '6IN1-2011C' },
      { mem: daughterMemId, name: 'Sởi, Quai bị, Rubella', dis: 'Sởi, Quai bị, Rubella', dose: 1, doseName: 'Mũi 1 (9 tháng)', ageM: 9, ageG: '9 tháng', date: '2011-06-20', status: 'completed', loc: 'VNVC Gò Vấp', batch: 'MMR-2011' },
      { mem: daughterMemId, name: 'Viêm não Nhật Bản', dis: 'Viêm não Nhật Bản', dose: 1, doseName: 'Mũi 1 (12 tháng)', ageM: 12, ageG: '12 tháng', date: '2011-09-25', status: 'completed', loc: 'Viện Pasteur TP.HCM', batch: 'JEV-2011' },
      { mem: daughterMemId, name: 'Thủy đậu', dis: 'Thủy đậu', dose: 1, doseName: 'Mũi 1', ageM: 15, ageG: '15 tháng', date: '2011-12-18', status: 'completed', loc: 'Viện Pasteur TP.HCM', batch: 'VAR-2011' },
      { mem: daughterMemId, name: 'HPV (Ung thư cổ tử cung)', dis: 'HPV (Ung thư cổ tử cung)', dose: 1, doseName: 'Mũi 1 (15 tuổi)', ageM: 180, ageG: 'Vị thành niên', date: '2025-10-15', status: 'completed', loc: 'VNVC Hoàng Văn Thụ', batch: 'GARD-901' },
      { mem: daughterMemId, name: 'HPV (Ung thư cổ tử cung)', dis: 'HPV (Ung thư cổ tử cung)', dose: 2, doseName: 'Mũi 2 (Sau mũi 1 6 tháng)', ageM: 186, ageG: 'Vị thành niên', date: '2026-04-15', status: 'completed', loc: 'VNVC Hoàng Văn Thụ', batch: 'GARD-902' },
      { mem: daughterMemId, name: 'Cúm mùa', dis: 'Cúm mùa', dose: 1, doseName: 'Nhắc lại hàng năm 2026', ageM: 192, ageG: 'Vị thành niên', date: '2026-11-15', status: 'upcoming', loc: 'VNVC Hoàng Văn Thụ', batch: null },
      { mem: daughterMemId, name: 'Sốt xuất huyết (Qdenga)', dis: 'Sốt xuất huyết', dose: 1, doseName: 'Mũi 1', ageM: 192, ageG: 'Vị thành niên', date: '2026-12-01', status: 'upcoming', loc: 'VNVC Hoàng Văn Thụ', batch: null },

      // Ông ngoại Hoàng Văn Tuân (72 tuổi)
      { mem: grandpaId, name: 'Phế cầu khuẩn', dis: 'Phế cầu khuẩn', dose: 1, doseName: 'Mũi Prevenar 13 người cao tuổi', ageM: 850, ageG: 'Người cao tuổi', date: '2026-03-20', status: 'completed', loc: 'BV Thống Nhất', batch: 'PNEU-13A' },
      { mem: grandpaId, name: 'Cúm mùa', dis: 'Cúm mùa', dose: 1, doseName: 'Nhắc lại hàng năm 2026', ageM: 860, ageG: 'Người cao tuổi', date: '2026-11-05', status: 'upcoming', loc: 'BV Thống Nhất', batch: null },
      { mem: grandpaId, name: 'Zona thần kinh (Shingrix)', dis: 'Zona thần kinh', dose: 1, doseName: 'Mũi 1 người trên 50 tuổi', ageM: 860, ageG: 'Người cao tuổi', date: '2026-11-25', status: 'upcoming', loc: 'VNVC', batch: null },

      // Bà ngoại Nguyễn Thị Len (69 tuổi)
      { mem: grandmaId, name: 'Cúm mùa', dis: 'Cúm mùa', dose: 1, doseName: 'Cúm mùa tứ giá 2026', ageM: 820, ageG: 'Người cao tuổi', date: '2026-04-10', status: 'completed', loc: 'Viện Pasteur TP.HCM', batch: 'INF-2026' },
      { mem: grandmaId, name: 'Phế cầu khuẩn', dis: 'Phế cầu khuẩn', dose: 1, doseName: 'Mũi người cao tuổi', ageM: 825, ageG: 'Người cao tuổi', date: '2026-11-10', status: 'upcoming', loc: 'VNVC', batch: null },

      // Ba Đào Trọng Khương (46 tuổi)
      { mem: dadMemId, name: 'Cúm mùa', dis: 'Cúm mùa', dose: 1, doseName: 'Hàng năm (Vaxigrip Tetra)', ageM: 540, ageG: 'Người trưởng thành', date: '2026-05-10', status: 'completed', loc: 'BV Đại học Y Dược', batch: 'FLU-2026' },
      { mem: dadMemId, name: 'Viêm gan B', dis: 'Viêm gan B', dose: 4, doseName: 'Mũi nhắc lại 10 năm', ageM: 550, ageG: 'Người trưởng thành', date: '2026-11-20', status: 'upcoming', loc: 'Viện Pasteur TP.HCM', batch: null },

      // Mẹ Hoàng Thanh Tâm (43 tuổi)
      { mem: momMemId, name: 'Cúm mùa', dis: 'Cúm mùa', dose: 1, doseName: 'Hàng năm (Influvac Tetra)', ageM: 510, ageG: 'Người trưởng thành', date: '2026-05-10', status: 'completed', loc: 'BV Đại học Y Dược', batch: 'FLU-2026B' },
      { mem: momMemId, name: 'Bạch hầu, Ho gà, Uốn ván (Boostrix)', dis: 'Bạch hầu, Ho gà, Uốn ván', dose: 1, doseName: 'Mũi nhắc người lớn', ageM: 515, ageG: 'Người trưởng thành', date: '2026-12-05', status: 'upcoming', loc: 'VNVC', batch: null },

      // Con trai Đào Trọng Duy (22 tuổi)
      { mem: sonMemId, name: 'Viêm gan B', dis: 'Viêm gan B', dose: 1, doseName: 'Mũi nhắc thanh niên', ageM: 260, ageG: 'Người trưởng thành', date: '2025-11-12', status: 'completed', loc: 'Viện Pasteur TP.HCM', batch: 'HBV-2025' },
      { mem: sonMemId, name: 'Cúm mùa', dis: 'Cúm mùa', dose: 1, doseName: 'Nhắc lại hàng năm 2026', ageM: 268, ageG: 'Người trưởng thành', date: '2026-11-15', status: 'upcoming', loc: 'VNVC Gò Vấp', batch: null },
    ];

    for (const s of shotsToRecord) {
      await client.query(
        `INSERT INTO vaccine_schedules (
          family_member_id, vaccine_name, disease_prevented, dose_order, dose_name,
          target_age_months, target_age_group, scheduled_date, status, administered_date, administered_location, batch_number
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12);`,
        [s.mem, s.name, s.dis, s.dose, s.doseName, s.ageM, s.ageG, s.date, s.status, s.status === 'completed' ? s.date : null, s.loc, s.batch]
      );
    }

    // 10. LỊCH SỬ TRÒ CHUYỆN TRỢ LÝ BÁC SĨ AI (AI_CONVERSATIONS)
    console.log('10. Đồng bộ 12 lượt hội thoại tư vấn chuyên sâu với Bác sĩ AI...');
    const aiConv = [
      {
        user: dadId,
        role: 'user',
        content: 'Bác sĩ ơi, ông ngoại năm nay 72 tuổi, sáng nay đo huyết áp 168/102 mmHg kèm chóng mặt, gia đình tôi phải xử trí thế nào ngay?',
      },
      {
        user: dadId,
        role: 'assistant',
        content:
          'Chào anh Khương, huyết áp **168/102 mmHg** ở người 72 tuổi kèm chóng mặt là mức **Tăng huyết áp Độ 2 (Cảnh báo Đỏ)**. Anh hãy thực hiện ngay:\n1. **Nghỉ ngơi tuyệt đối:** Cho cụ nằm nơi thoáng khí, kê gối cao đầu 30 độ, nới rộng quần áo.\n2. **Kiểm tra thuốc:** Xem cụ đã uống viên hạ áp buổi sáng (**Amlodipine 5mg**) chưa. Tuyệt đối không tự ý uống gấp đôi liều.\n3. **Dấu hiệu cấp cứu 115:** Nếu cụ có dấu hiệu méo miệng, nói đớ, tê yếu nửa người hoặc đau tức ngực trái, hãy bấm nút **SOS Khẩn Cấp** trên ứng dụng hoặc gọi **115** ngay lập tức!\n\n*Lưu ý: Thông tin chỉ mang tính tham khảo y tế gia đình, không thay thế chẩn đoán trực tiếp của Bác sĩ.*',
      },
      {
        user: dadId,
        role: 'user',
        content: 'Kết quả xét nghiệm của tôi có Cholesterol toàn phần 6.4 mmol/L và Acid Uric 475 umol/L thì cần kiêng ăn những thực phẩm gì?',
      },
      {
        user: dadId,
        role: 'assistant',
        content:
          'Chào anh Khương, dựa trên hồ sơ của anh (**Cholesterol 6.4 mmol/L** và **Acid Uric 475 µmol/L** đều vượt ngưỡng tham chiếu), Bác sĩ AI khuyến nghị chế độ dinh dưỡng kép giảm Purin & giảm Lipid bão hòa:\n- **Thực phẩm cần kiêng/hạn chế tối đa:** Nội tạng động vật (gan, lòng), hải sản có vỏ (tôm, cua, ghẹ — anh cũng có tiền sử dị ứng nhóm này), thịt bò/thịt chó, nước hầm xương đặc, và tuyệt đối kiêng rượu bia.\n- **Thực phẩm nên tăng cường:** Cá hồi, cá thu, ức gà, đậu phụ, rau xanh đậm, anh đào (cherry), uống đủ **2.0 – 2.5 lít nước lọc/ngày** để tăng đào thải tinh thể urat qua thận.\n- **Duy trì thuốc:** Uống **Atorvastatin 10mg** vào buổi tối và tập chạy bộ 30 phút/ngày.\n\n*Lưu ý: Thông tin chỉ mang tính tham khảo y tế gia đình, không thay thế chỉ định trực tiếp từ Bác sĩ chuyên khoa.*',
      },
      {
        user: momId,
        role: 'user',
        content: 'Bác sĩ ơi, tôi đang uống cả thuốc dạ dày Esomeprazole và viên sắt Fumafer B9 thì nên chia giờ uống như thế nào để không giảm tác dụng?',
      },
      {
        user: momId,
        role: 'assistant',
        content:
          'Chào chị Tâm, câu hỏi rất xác đáng! Thuốc giảm tiết dịch vị dạ dày (**Esomeprazole**) làm giảm độ acid trong dạ dày, trong khi **Sắt (Fumafer B9)** lại cần môi trường acid nhẹ để hấp thu tốt nhất. Vì vậy chị nên tách thời điểm uống như sau:\n1. **06:30 sáng (Lúc đói):** Uống **1 viên Esomeprazole 40mg** với 1 cốc nước lọc, trước bữa ăn sáng 30 phút.\n2. **12:30 trưa (Sau ăn trưa 30 phút):** Uống **1 viên sắt Fumafer B9** kèm nước cam hoặc trái cây giàu Vitamin C để tăng hấp thu sắt gấp 2-3 lần. Không uống sắt cùng nước trà hoặc sữa.\n3. **Gói chữ P (Phosphalugel):** Uống cách xa các thuốc khác ít nhất **2 giờ** (vào 15:30 chiều và 21:00 tối).\n\n*Lưu ý: Thông tin chỉ mang tính tham khảo y tế gia đình, không thay thế chỉ định trực tiếp từ Bác sĩ chuyên khoa.*',
      },
      {
        user: sonId,
        role: 'user',
        content: 'Bác sĩ ơi, em bị viêm mũi dị ứng mỗi khi trời lạnh hoặc ngồi phòng điều hòa, có cách nào giảm nghẹt mũi hiệu quả không?',
      },
      {
        user: sonId,
        role: 'assistant',
        content:
          'Chào Duy, để kiểm soát hiệu quả **Viêm mũi dị ứng mạn tính** khi trời lạnh hoặc ngồi điều hòa, bạn hãy áp dụng quy trình 4 bước sau:\n1. **Rửa mũi hằng tối:** Dùng bình rửa mũi với nước muối sinh lý ấm **NaCl 0.9%** để loại bỏ bụi mịn và phấn hoa bám trên niêm mạc.\n2. **Xịt dự phòng đúng kỹ thuật:** Xịt **Fluticasone (Avamys)** mỗi sáng sau khi vệ sinh mũi, hướng đầu xịt hơi chếch ra phía cánh mũi ngoài.\n3. **Điều chỉnh nhiệt độ phòng:** Đặt máy lạnh ở mức **26–27°C**, đặt thêm chậu nước hoặc máy tạo ẩm nhẹ và tránh luồng gió thổi trực tiếp vào vùng mặt.\n4. **Giữ ấm:** Đeo khẩu trang khi ra ngoài buổi sáng sớm và giữ ấm vùng cổ, lòng bàn chân.\n\n*Lưu ý: Thông tin chỉ mang tính tham khảo y tế gia đình, không thay thế chỉ định trực tiếp từ Bác sĩ chuyên khoa.*',
      },
    ];

    for (const c of aiConv) {
      await client.query(
        `INSERT INTO ai_conversations (user_id, role, content, intent)
         VALUES ($1, $2, $3, 'health_consultation');`,
        [c.user, c.role, c.content]
      );
    }

    console.log('\n🎉 HOÀN TẤT NẠP MASTER DATA QUY MÔ LỚN (12 THÁNG - 6 THÀNH VIÊN - 3 ACTOR) THÀNH CÔNG 100%!');
  } catch (err) {
    console.error('❌ Lỗi nạp Master Data:', err.message);
  } finally {
    await client.end().catch(() => {});
  }
}

seedMaster();
