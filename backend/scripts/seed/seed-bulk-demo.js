/**
 * SEED BỔ SUNG DỮ LIỆU LỚN ĐỂ KIỂM THỬ & DEMO (chạy SAU npm run seed)
 *
 * Nạp thêm cho gia đình demo FH8888 (6 thành viên, 3 thế hệ):
 *   1. Sinh hiệu dày đặc 120 ngày (~1 000 bản ghi) có XU HƯỚNG được thiết kế sẵn để kiểm tra
 *      tính năng "AI phân tích xu hướng sinh hiệu" (huyết áp tăng dần, đường huyết dao động,
 *      hạ đường huyết, SpO2 giảm, sụt cân, đợt sốt...).
 *   2. Lịch nhắc uống thuốc + nhật ký "Đã uống / Bỏ qua" 60 ngày với mức tuân thủ khác nhau
 *      cho từng người (kiểm tra "Báo cáo tuân thủ"), có sẵn cặp thuốc tương tác để demo cảnh báo.
 *   3. Lịch nhắc khác: đo chỉ số, mua thuốc, lịch khám/tái khám sắp tới & đã qua, lịch tạm dừng
 *      (kiểm tra màn "Tất cả lịch nhắc").
 *   4. Bệnh án + đơn thuốc rải đều 12 tháng.
 *   5. Mũi tiêm bổ sung: đã tiêm, sắp tới, quá hạn, đúng khoảng cách giãn cách (kiểm tra sắp xếp
 *      "mũi gần nhất lên đầu" & quy tắc giãn cách).
 *   6. Lịch sử hội thoại Trợ lý AI.
 *
 * An toàn khi chạy nhiều lần: id của mọi bản ghi do script tạo được lưu trong bảng demo_seed_rows và
 * được xoá trước khi nạp lại (không gắn nhãn vào nội dung nên không lộ ra giao diện).
 * KHÔNG đụng tới dữ liệu do người dùng tự nhập.
 *
 * Chạy:  cd backend && npm run seed:bulk
 */

const { Client } = require('pg');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });

const TAG = '[DEMO+]';
const DAY = 86400000;

// Bộ sinh số ngẫu nhiên có seed cố định → dữ liệu giống nhau mỗi lần chạy
let seed = 20261119;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const gauss = () => {
  let u = 0;
  let v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const around = (mean, sd, digits = 0) => {
  const x = mean + gauss() * sd;
  const p = 10 ** digits;
  return Math.round(x * p) / p;
};
const chance = (p) => rand() < p;

const VN_OFFSET = 7 * 3600000;
/** Ngày giờ theo giờ Việt Nam, `daysAgo` ngày trước, lúc hh:mm */
const vnTime = (daysAgo, hh, mm = 0) => {
  const nowVn = new Date(Date.now() + VN_OFFSET);
  const d = Date.UTC(nowVn.getUTCFullYear(), nowVn.getUTCMonth(), nowVn.getUTCDate() - daysAgo, hh, mm);
  return new Date(d - VN_OFFSET);
};
const vnDate = (daysOffset) => {
  const nowVn = new Date(Date.now() + VN_OFFSET);
  return new Date(Date.UTC(nowVn.getUTCFullYear(), nowVn.getUTCMonth(), nowVn.getUTCDate() + daysOffset))
    .toISOString()
    .slice(0, 10);
};

const warningLevel = (v) => {
  if ((v.sys && (v.sys >= 180 || v.sys < 85)) || (v.dia && v.dia >= 120) || (v.spo2 && v.spo2 < 92) ||
      (v.glu && (v.glu < 70 || v.glu >= 250)) || (v.temp && v.temp >= 39.5)) return 'danger';
  if ((v.sys && v.sys >= 140) || (v.dia && v.dia >= 90) || (v.spo2 && v.spo2 < 95) ||
      (v.glu && ((v.state === 'fasting' && v.glu >= 126) || v.glu >= 180)) || (v.temp && v.temp >= 37.6) ||
      (v.hr && (v.hr > 100 || v.hr < 50))) return 'warning';
  return 'normal';
};

// Cờ Cao/Thấp từ khoảng tham chiếu ("3.9 - 6.4", "< 3.4", "> 1.0") — cùng quy tắc với backend
function labFlag(value, ref) {
  const v = Number(String(value).replace(',', '.'));
  if (!Number.isFinite(v) || !ref) return null;
  const r = String(ref).replace(/,/g, '.').replace(/\s+/g, '');
  let m = r.match(/^(-?\d+(?:\.\d+)?)[-–~](-?\d+(?:\.\d+)?)/);
  if (m) return v < Number(m[1]) ? 'low' : v > Number(m[2]) ? 'high' : 'normal';
  m = r.match(/^(?:<|≤|<=)(-?\d+(?:\.\d+)?)/);
  if (m) return v > Number(m[1]) ? 'high' : 'normal';
  m = r.match(/^(?:>|≥|>=)(-?\d+(?:\.\d+)?)/);
  if (m) return v < Number(m[1]) ? 'low' : 'normal';
  return null;
}

async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  console.log('✅ Đã kết nối PostgreSQL');

  // ---------------------------------------------------------------- Lấy gia đình demo
  const fam = (await client.query(`SELECT id FROM families WHERE invite_code = 'FH8888'`)).rows[0];
  if (!fam) throw new Error('Chưa có gia đình demo FH8888. Hãy chạy trước: npm run seed');
  const userRows = (
    await client.query(`SELECT id, email FROM users WHERE email = ANY($1)`, [[
      'ba.khuong@familyhealth.vn', 'me.tam@familyhealth.vn', 'trongduysv7@gmail.com',
    ]])
  ).rows;
  const U = Object.fromEntries(userRows.map((u) => [u.email, u.id]));
  const dadId = U['ba.khuong@familyhealth.vn'];
  const momId = U['me.tam@familyhealth.vn'];
  const sonId = U['trongduysv7@gmail.com'];
  if (!dadId || !momId) throw new Error('Thiếu tài khoản demo. Hãy chạy trước: npm run seed');

  const memRows = (await client.query(`SELECT id, display_name FROM family_members WHERE family_id = $1`, [fam.id])).rows;
  const M = Object.fromEntries(memRows.map((m) => [m.display_name, m.id]));
  const need = ['Hoàng Văn Tuân', 'Nguyễn Thị Len', 'Đào Trọng Khương', 'Hoàng Thanh Tâm', 'Đào Trọng Duy', 'Đào Quỳnh Anh'];
  for (const n of need) if (!M[n]) throw new Error(`Thiếu thành viên "${n}". Hãy chạy npm run seed.js trước.`);
  const ong = M['Hoàng Văn Tuân'];
  const ba = M['Nguyễn Thị Len'];
  const cha = M['Đào Trọng Khương'];
  const me = M['Hoàng Thanh Tâm'];
  const duy = M['Đào Trọng Duy'];
  const be = M['Đào Quỳnh Anh'];
  const memberIds = [ong, ba, cha, me, duy, be];

  await client.query('BEGIN');
  try {
    // ---------------------------------------------------------------- Bảng ghi nhớ các bản ghi do seed tạo
    await client.query(`CREATE TABLE IF NOT EXISTS demo_seed_rows (
      table_name VARCHAR(40) NOT NULL, row_id UUID NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (table_name, row_id))`);
    // Tương thích bản seed cũ: chuyển các bản ghi còn nhãn [DEMO+] sang bảng ghi nhớ
    for (const t of ['vital_signs', 'reminders', 'vaccine_schedules']) {
      await client.query(
        `INSERT INTO demo_seed_rows (table_name, row_id) SELECT $1, id FROM ${t} WHERE notes LIKE $2 ON CONFLICT DO NOTHING`,
        [t, `%${TAG}%`]
      );
    }
    // Dọn dữ liệu demo của lần chạy trước
    for (const t of ['vital_signs', 'reminders', 'vaccine_schedules']) {
      await client.query(`DELETE FROM ${t} WHERE id IN (SELECT row_id FROM demo_seed_rows WHERE table_name = $1)`, [t]);
      await client.query(`DELETE FROM demo_seed_rows WHERE table_name = $1`, [t]);
    }
    const track = (table, id) =>
      client.query(`INSERT INTO demo_seed_rows (table_name, row_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [table, id]);

    // ================================================================ 1. SINH HIỆU 120 NGÀY
    console.log('1. Nạp sinh hiệu 120 ngày có xu hướng...');
    const DAYS = 120;
    const vitals = [];
    const push = (mem, rec, daysAgo, hh, mm, data, note) => {
      const v = { ...data };
      const at = vnTime(daysAgo, hh, mm);
      if (at.getTime() > Date.now()) return; // không tạo số đo ở thời điểm tương lai
      vitals.push({ mem, rec, at, v, note });
    };

    for (let d = DAYS; d >= 0; d--) {
      const t = (DAYS - d) / DAYS; // 0 → 1 theo thời gian

      // --- Ông Tuân: THA + ĐTĐ type 2. 3 tuần gần đây huyết áp tăng dần, đường huyết dao động, 1 lần hạ đường huyết
      if (d <= 21) {
        const k = (21 - d) / 21;
        push(ong, dadId, d, 6, 30, { sys: around(132 + 20 * k, 4), dia: around(82 + 8 * k, 3), hr: around(76 + 4 * k, 3) }, 'Đo sáng ngủ dậy (ông kêu hơi nhức đầu)');
        push(ong, momId, d, 20, 0, { sys: around(136 + 18 * k, 5), dia: around(84 + 7 * k, 3), hr: around(78, 3) }, 'Đo tối trước khi ngủ');
      } else if (chance(0.75)) {
        push(ong, dadId, d, 6, 30, { sys: around(131, 5), dia: around(81, 3), hr: around(74, 3) }, 'Đo sáng ngủ dậy');
      }
      if (d === 9) {
        push(ong, momId, d, 10, 15, { glu: 64, state: 'random', hr: 96 }, 'Run tay, vã mồ hôi trước bữa trưa — đã cho uống nước đường');
      } else if (chance(0.8)) {
        const base = d <= 30 ? 142 : 128;
        push(ong, dadId, d, 6, 0, { glu: Math.max(75, around(base, d <= 30 ? 26 : 9)), state: 'fasting' }, 'Đường huyết lúc đói');
      }
      if (d % 4 === 0) push(ong, dadId, d, 21, 0, { glu: around(176, 22), state: 'after_meal' }, 'Đường huyết 2 giờ sau ăn tối');
      if (d % 3 === 0) push(ong, dadId, d, 7, 0, { spo2: around(96, 0.8), temp: around(36.6, 0.15, 1) }, 'Kiểm tra SpO2 & nhiệt độ');
      if (d % 7 === 0) push(ong, dadId, d, 7, 15, { weight: around(62.4 - 0.4 * t, 0.15, 1), height: 165 }, 'Cân buổi sáng');

      // --- Bà Len: ổn định, huyết áp tốt
      if (chance(0.6)) push(ba, momId, d, 7, 0, { sys: around(125, 4), dia: around(78, 3), hr: around(72, 3) }, 'Đo sau tập dưỡng sinh');
      if (d % 3 === 0) push(ba, momId, d, 6, 30, { glu: around(98, 6), state: 'fasting', spo2: around(98, 0.6) }, 'Kiểm tra định kỳ');
      if (d % 10 === 0) push(ba, dadId, d, 7, 10, { weight: around(55, 0.2, 1), height: 155 }, 'Cân định kỳ');

      // --- Ba Khương: huyết áp CẢI THIỆN dần nhờ tập thể dục, giảm cân 76.5 → 73.2 kg
      if (chance(0.7)) push(cha, dadId, d, 6, 45, { sys: around(136 - 14 * t, 3), dia: around(88 - 9 * t, 2), hr: around(78 - 8 * t, 2) }, 'Đo sau chạy bộ buổi sáng');
      if (d % 3 === 0) push(cha, dadId, d, 7, 0, { weight: Math.round((76.5 - 3.3 * t + gauss() * 0.15) * 10) / 10, height: 172 }, 'Cân sau chạy bộ');
      if (d % 5 === 0) push(cha, dadId, d, 6, 30, { glu: around(101, 5), state: 'fasting' }, 'Đường huyết lúc đói');

      // --- Mẹ Tâm: huyết áp thấp-bình thường, ĐỢT SỐT 3-5 ngày trước, nhịp tim nhanh khi sốt
      if (d >= 3 && d <= 5) {
        push(me, momId, d, 8, 0, { temp: around(38.6, 0.3, 1), hr: around(104, 4), sys: around(108, 3), dia: around(68, 2) }, 'Sốt, đau họng, mệt');
        push(me, momId, d, 20, 0, { temp: around(38.9, 0.3, 1), hr: around(106, 4) }, 'Sốt về chiều');
      } else if (chance(0.55)) {
        push(me, momId, d, 7, 30, { sys: around(110, 4), dia: around(70, 3), hr: around(73, 3) }, 'Đo trước khi đi làm');
      }
      if (d % 6 === 0) push(me, momId, d, 7, 40, { weight: around(53, 0.2, 1), height: 161, spo2: around(99, 0.4) }, 'Cân & SpO2');

      // --- Duy: khỏe mạnh, đo thưa
      if (d % 3 === 0) push(duy, sonId || dadId, d, 21, 30, { sys: around(117, 3), dia: around(74, 2), hr: around(66, 3) }, 'Đo sau tập gym');
      if (d % 10 === 0) push(duy, sonId || dadId, d, 7, 0, { weight: around(66 + 0.8 * t, 0.2, 1), height: 176 }, 'Cân buổi sáng');

      // --- Bé Quỳnh Anh: hen phế quản, SpO2 GIẢM DẦN tuần gần đây (giao mùa)
      if (d <= 8) {
        push(be, momId, d, 7, 0, { spo2: Math.round(98 - (8 - d) * 0.55 + gauss() * 0.4), hr: around(84 + (8 - d) * 1.5, 3) }, 'Ho đêm, thở khò khè nhẹ');
        push(be, dadId, d, 21, 0, { spo2: Math.round(97.5 - (8 - d) * 0.6 + gauss() * 0.4) }, 'Đo trước khi ngủ');
      } else if (chance(0.5)) {
        push(be, momId, d, 7, 0, { spo2: around(98.4, 0.5), hr: around(80, 3) }, 'Thở êm, không khò khè');
      }
      if (d % 14 === 0) push(be, dadId, d, 18, 0, { weight: around(46 + 0.5 * t, 0.15, 1), height: 158 }, 'Cân & đo chiều cao');
    }

    for (const r of vitals) {
      const v = r.v;
      const clamp = (x, lo, hi) => (x === undefined ? null : Math.min(hi, Math.max(lo, x)));
      const spo2 = v.spo2 !== undefined ? clamp(Math.round(v.spo2), 80, 100) : null;
      const bmi = v.weight && v.height ? Math.round((v.weight / (v.height / 100) ** 2) * 100) / 100 : null;
      await client.query(
        `INSERT INTO vital_signs (family_member_id, recorded_by, systolic_bp, diastolic_bp, heart_rate, blood_glucose, glucose_state,
                                  temperature, spo2, height, weight, bmi, warning_level, notes, measured_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
        [
          r.mem, r.rec, clamp(v.sys, 70, 220), clamp(v.dia, 40, 140), clamp(v.hr, 40, 180),
          v.glu ?? null, v.glu ? v.state || 'random' : null, v.temp ?? null, spo2, v.height ?? null, v.weight ?? null, bmi,
          warningLevel({ ...v, spo2 }), r.note.slice(0, 255), r.at,
        ]
      ).then((res) => track('vital_signs', res.rows[0].id));
    }
    console.log(`   → ${vitals.length} bản ghi sinh hiệu`);

    // ================================================================ 2. LỊCH UỐNG THUỐC + NHẬT KÝ TUÂN THỦ
    console.log('2. Nạp lịch uống thuốc & nhật ký tuân thủ 60 ngày...');
    // Chỉ thêm thuốc CHƯA có trong seed gốc (seed gốc đã có thuốc mạn tính của từng người)
    const meds = [
      // mem, người tạo, tên, giờ, bắt đầu (ngày trước), kết thúc (ngày tới, null = dài hạn), xác suất uống, quên cuối tuần?
      { mem: ong, by: dadId, title: 'Aspirin 81mg', times: ['08:00'], start: 60, end: null, p: 0.9, weekendDrop: 0.1, note: 'Chống kết tập tiểu cầu' },
      { mem: ong, by: momId, title: 'Ibuprofen 400mg', times: ['12:00'], start: 5, end: 3, p: 0.8, weekendDrop: 0, note: 'Đau khớp gối (BS tư nhân kê) — kiểm tra tương tác với Aspirin' },
      { mem: me, by: momId, title: 'Paracetamol 500mg', times: ['08:00', '14:00', '20:00'], start: 5, end: -1, p: 0.95, weekendDrop: 0, note: 'Hạ sốt đợt viêm họng' },
    ];

    let logCount = 0;
    for (const m of meds) {
      const startDate = vnDate(-m.start);
      const endDate = m.end === null ? null : vnDate(m.end);
      const rem = (
        await client.query(
          `INSERT INTO reminders (family_member_id, created_by, reminder_type, title, notes, frequency_type, reminder_times, start_date, end_date, is_active, created_at)
           VALUES ($1,$2,'medication',$3,$4,'daily',$5::time[],$6,$7,TRUE,$8) RETURNING id`,
          [m.mem, m.by, m.title, m.note, m.times, startDate, endDate, vnTime(m.start, 6)]
        )
      ).rows[0];
      await track('reminders', rem.id);

      const lastDay = m.end !== null && m.end < 0 ? -m.end : 1; // kết thúc trong quá khứ → dừng log tại đó
      for (let d = m.start; d >= lastDay; d--) {
        const dow = new Date(vnTime(d, 12).getTime() + VN_OFFSET).getUTCDay();
        const weekend = dow === 0 || dow === 6;
        const p = m.p - (weekend ? m.weekendDrop : 0);
        const roll = rand();
        let status = null;
        if (roll < p) status = 'completed';
        else if (roll < p + (1 - p) * 0.3) status = 'skipped'; // 30% số lần lỡ là chủ động bỏ qua
        if (!status) continue; // còn lại: quên, không bấm xác nhận
        const [hh, mm] = m.times[0].split(':').map(Number);
        const sched = vnTime(d, hh, mm);
        await client.query(
          `INSERT INTO reminder_logs (reminder_id, scheduled_time, status, action_time)
           VALUES ($1,$2,$3,$4) ON CONFLICT (reminder_id, scheduled_time) DO NOTHING`,
          [rem.id, sched, status, new Date(sched.getTime() + Math.round(rand() * 50) * 60000)]
        );
        logCount++;
      }
    }
    // Bổ sung nhật ký cho các lịch uống thuốc do seed gốc tạo (seed gốc chỉ có 5 ngày) theo thói quen từng người
    const habit = { [ong]: 0.75, [ba]: 0.95, [cha]: 0.92, [me]: 0.62, [duy]: 0.85, [be]: 0.95 };
    const baseMeds = (
      await client.query(
        `SELECT id, family_member_id, reminder_times, start_date FROM reminders
         WHERE family_member_id = ANY($1::uuid[]) AND reminder_type = 'medication'
           AND id NOT IN (SELECT row_id FROM demo_seed_rows WHERE table_name = 'reminders')`,
        [memberIds]
      )
    ).rows;
    for (const r of baseMeds) {
      await client.query(`UPDATE reminders SET start_date = $1 WHERE id = $2 AND (start_date IS NULL OR start_date > $1)`, [vnDate(-60), r.id]);
      const start = 60;
      const time = String((Array.isArray(r.reminder_times) ? r.reminder_times[0] : '08:00') || '08:00').slice(0, 5);
      const [hh, mm] = time.split(':').map(Number);
      for (let d = start; d >= 1; d--) {
        const p = habit[r.family_member_id] ?? 0.85;
        const roll = rand();
        const status = roll < p ? 'completed' : roll < p + (1 - p) * 0.3 ? 'skipped' : null;
        if (!status) continue;
        const sched = vnTime(d, hh, mm);
        // Gỡ nhật ký trùng ngày (seed gốc ghi lúc 08:00 giờ máy) rồi ghi lại đúng giờ uống
        await client.query(
          `DELETE FROM reminder_logs WHERE reminder_id = $1 AND scheduled_time >= $2 AND scheduled_time < $3`,
          [r.id, vnTime(d, 0, 0), vnTime(d - 1, 0, 0)]
        );
        await client.query(
          `INSERT INTO reminder_logs (reminder_id, scheduled_time, status, action_time)
           VALUES ($1,$2,$3,$4) ON CONFLICT (reminder_id, scheduled_time) DO NOTHING`,
          [r.id, sched, status, new Date(sched.getTime() + Math.round(rand() * 40) * 60000)]
        );
        logCount++;
      }
    }
    console.log(`   → ${meds.length} lịch uống thuốc mới + ${baseMeds.length} lịch có sẵn, ${logCount} nhật ký uống thuốc`);

    // ================================================================ 3. LỊCH NHẮC KHÁC
    console.log('3. Nạp lịch đo chỉ số, mua thuốc, lịch khám...');
    const others = [
      { mem: ong, by: dadId, type: 'vital_check', title: 'Đo huyết áp sáng & tối', freq: 'daily', times: ['06:30', '20:00'], start: 30, end: null, note: 'Ghi lại để mang đi tái khám' },
      { mem: ong, by: dadId, type: 'vital_check', title: 'Đo đường huyết lúc đói', freq: 'custom', days: [1, 3, 5], times: ['06:00'], start: 45, end: null, note: 'Thứ 2-4-6' },
      { mem: ong, by: dadId, type: 'appointment', title: 'Tái khám Tim mạch - BV Thống Nhất', freq: 'none', times: ['08:00'], start: -3, end: -3, note: 'Mang sổ theo dõi huyết áp 3 tuần gần đây' },
      { mem: ong, by: dadId, type: 'checkup', title: 'Xét nghiệm HbA1c & chức năng thận', freq: 'none', times: ['07:00'], start: -10, end: -10, note: 'Nhịn ăn sáng' },
      { mem: ong, by: momId, type: 'buy_medicine', title: 'Mua thêm Metformin & que thử đường huyết', freq: 'monthly', times: ['17:00'], start: 50, end: null, note: 'Nhà thuốc Long Châu' },
      { mem: ba, by: momId, type: 'appointment', title: 'Vật lý trị liệu khớp gối', freq: 'weekly', times: ['15:00'], start: 35, end: -30, note: 'BV Chấn thương Chỉnh hình' },
      { mem: ba, by: momId, type: 'checkup', title: 'Đo mật độ xương định kỳ', freq: 'none', times: ['09:00'], start: -25, end: -25, note: 'Kết quả lần trước T-score -2.6' },
      { mem: cha, by: dadId, type: 'vital_check', title: 'Cân nặng mỗi sáng', freq: 'daily', times: ['07:00'], start: 60, end: null, note: 'Mục tiêu 72kg' },
      { mem: cha, by: dadId, type: 'checkup', title: 'Xét nghiệm mỡ máu & acid uric', freq: 'none', times: ['07:30'], start: -6, end: -6, note: 'Nhịn ăn 8 tiếng' },
      { mem: cha, by: dadId, type: 'appointment', title: 'Khám sức khỏe định kỳ công ty', freq: 'none', times: ['08:00'], start: 40, end: 40, note: 'Đã khám xong' },
      { mem: me, by: momId, type: 'appointment', title: 'Nội soi dạ dày kiểm tra', freq: 'none', times: ['07:00'], start: -14, end: -14, note: 'BV Gia Định, nhịn ăn từ 22h' },
      { mem: me, by: momId, type: 'other', title: 'Uống đủ 2 lít nước', freq: 'daily', times: ['10:00', '15:00'], start: 20, end: null, note: 'Thói quen tốt' },
      { mem: duy, by: sonId || dadId, type: 'checkup', title: 'Khám sức khỏe sinh viên', freq: 'none', times: ['08:00'], start: -20, end: -20, note: 'Phòng khám trường' },
      { mem: be, by: dadId, type: 'appointment', title: 'Tái khám Hô hấp nhi - BV Nhi Đồng 2', freq: 'none', times: ['14:00'], start: -2, end: -2, note: 'SpO2 giảm tuần này, mang theo bình xịt' },
      { mem: be, by: momId, type: 'vital_check', title: 'Đo SpO2 sáng & tối', freq: 'daily', times: ['07:00', '21:00'], start: 10, end: null, note: 'Theo dõi giao mùa' },
      { mem: be, by: dadId, type: 'other', title: 'Vệ sinh máy khí dung', freq: 'weekly', times: ['18:00'], start: 30, end: null, note: 'Chủ nhật hằng tuần', active: false },
    ];
    for (const r of others) {
      await client.query(
        `INSERT INTO reminders (family_member_id, created_by, reminder_type, title, notes, frequency_type, reminder_times, start_date, end_date, custom_days, is_active, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7::time[],$8,$9,$10,$11,$12) RETURNING id`,
        [r.mem, r.by, r.type, r.title, r.note, r.freq, r.times, vnDate(-r.start), r.end === null ? null : vnDate(-r.end),
          r.days || null, r.active !== false, vnTime(Math.max(0, r.start), 6)]
      ).then((res) => track('reminders', res.rows[0].id));
    }
    console.log(`   → ${others.length} lịch nhắc khác`);

    // ================================================================ 4. BỆNH ÁN + ĐƠN THUỐC
    // Trường theo giấy tờ y tế VN: khoa, bác sĩ, mã ICD-10, ngày hẹn tái khám (fu = số ngày sau ngày khám),
    // chỉ số xét nghiệm (labs: [tên, kết quả, đơn vị, tham chiếu]), nằm viện (out = số ngày nằm), phiếu tiêm (vac).
    // Thuốc: [tên, tổng số lượng, cách dùng, số lần/ngày, trước/sau ăn]
    console.log('4. Nạp bệnh án & đơn thuốc 12 tháng...');
    const records = [
      { mem: ong, by: dadId, d: 300, fac: 'Bệnh viện Thống Nhất', dept: 'Khoa Tim mạch', doc: 'BS.CKII Trần Văn Hải', icd: 'I10', type: 'periodic_exam',
        reason: 'Khám định kỳ tăng huyết áp', diag: 'Tăng huyết áp độ 1', concl: 'Duy trì Amlodipine 5mg, giảm muối, đo huyết áp sáng tối', fu: 90,
        vitals: { systolicBp: 148, diastolicBp: 90, pulse: 78, weight: 66 },
        meds: [['Amlodipine 5mg', '90 viên', 'Uống sáng 1 viên sau ăn', 1, 'after_meal']] },
      { mem: ong, by: dadId, d: 210, fac: 'Bệnh viện Thống Nhất', dept: 'Khoa Sinh hóa', doc: 'BS. Lê Thị Mai', icd: 'E11', type: 'lab_test',
        reason: 'Xét nghiệm đường huyết, HbA1c, mỡ máu', diag: 'Đái tháo đường type 2', concl: 'HbA1c 7.1%, LDL cao. Khám nội tiết để bắt đầu thuốc.', fu: 7,
        labs: [['Glucose (đói)', '8.2', 'mmol/L', '3.9 - 6.4'], ['HbA1c', '7.1', '%', '4.0 - 6.0'], ['Cholesterol toàn phần', '5.9', 'mmol/L', '< 5.2'],
               ['LDL-C', '3.8', 'mmol/L', '< 3.4'], ['HDL-C', '1.1', 'mmol/L', '> 1.0'], ['Triglyceride', '2.1', 'mmol/L', '< 1.7'],
               ['Creatinin', '96', 'µmol/L', '62 - 106'], ['ALT (GPT)', '28', 'U/L', '< 40']],
        meds: [] },
      { mem: ong, by: dadId, d: 203, fac: 'Bệnh viện Thống Nhất', dept: 'Phòng khám Nội tiết', doc: 'BS.CKI Nguyễn Hữu Phước', icd: 'E11.9', type: 'new_exam',
        reason: 'Khám nội tiết theo kết quả xét nghiệm', diag: 'Đái tháo đường type 2 chưa biến chứng', concl: 'Bắt đầu Metformin 500mg 2 lần/ngày, ăn kiêng tinh bột', fu: 90,
        vitals: { systolicBp: 142, diastolicBp: 88, pulse: 80, weight: 66 },
        meds: [['Metformin 500mg', '120 viên', 'Uống sáng 1 viên, tối 1 viên ngay sau ăn', 2, 'after_meal']] },
      { mem: ong, by: momId, d: 160, fac: 'Bệnh viện Chợ Rẫy', dept: 'Khoa Hô hấp', doc: 'TS.BS Phạm Quốc Thành', icd: 'J18.9', type: 'inpatient', out: 6,
        reason: 'Sốt cao, ho đờm, khó thở 3 ngày', diag: 'Viêm phổi cộng đồng', concl: 'Hết sốt, phổi giảm ran. Uống đủ kháng sinh, tái khám sau 2 tuần.', fu: 20,
        treat: 'Kháng sinh Ceftriaxone tĩnh mạch 5 ngày, thở oxy kính 2 ngày đầu, khí dung',
        meds: [['Augmentin 1g', '14 viên', 'Uống sáng 1 viên, tối 1 viên sau ăn', 2, 'after_meal'], ['Acetylcystein 200mg', '21 gói', 'Ngày uống 3 lần, mỗi lần 1 gói', 3, 'after_meal']] },
      { mem: ong, by: momId, d: 120, fac: 'Phòng khám Đa khoa Hòa Hảo', dept: 'Phòng khám Tim mạch', doc: 'BS. Võ Thành Nhân', icd: 'I25.1', type: 're_exam',
        reason: 'Tái khám tim mạch, đau ngực nhẹ khi gắng sức', diag: 'Bệnh động mạch vành ổn định', concl: 'Thêm Aspirin 81mg, hẹn điện tâm đồ gắng sức', fu: 60,
        vitals: { systolicBp: 138, diastolicBp: 84, pulse: 74 },
        meds: [['Aspirin 81mg', '60 viên', 'Uống sáng 1 viên sau ăn', 1, 'after_meal'], ['Amlodipine 5mg', '60 viên', 'Uống sáng 1 viên sau ăn', 1, 'after_meal']] },
      { mem: ong, by: dadId, d: 25, fac: 'Bệnh viện Thống Nhất', dept: 'Phòng khám Nội tiết', doc: 'BS.CKI Nguyễn Hữu Phước', icd: 'E11.9', type: 're_exam',
        reason: 'Tái khám ĐTĐ, đường huyết dao động', diag: 'ĐTĐ type 2 kiểm soát chưa tốt (HbA1c 7.6%)', concl: 'Nhắc tuân thủ Metformin, thêm Rosuvastatin 10mg, tái khám sau 5 tuần', fu: 35,
        vitals: { systolicBp: 152, diastolicBp: 92, pulse: 82, weight: 65 },
        meds: [['Metformin 500mg', '70 viên', 'Uống sáng 1 viên, tối 1 viên ngay sau ăn', 2, 'after_meal'], ['Rosuvastatin 10mg', '35 viên', 'Uống tối 1 viên', 1, 'after_meal']] },
      { mem: ong, by: dadId, d: 27, fac: 'Medlatec Tân Bình', dept: 'Khoa Xét nghiệm', doc: 'BS. Đinh Thu Hà', icd: 'E11', type: 'lab_test',
        reason: 'Xét nghiệm kiểm tra trước tái khám nội tiết', diag: 'ĐTĐ type 2', concl: 'Đường huyết và HbA1c tăng so với lần trước, chức năng thận bình thường.',
        labs: [['Glucose (đói)', '9.1', 'mmol/L', '3.9 - 6.4'], ['HbA1c', '7.6', '%', '4.0 - 6.0'], ['LDL-C', '4.0', 'mmol/L', '< 3.4'],
               ['Creatinin', '101', 'µmol/L', '62 - 106'], ['Acid uric', '398', 'µmol/L', '200 - 420']],
        meds: [] },
      { mem: ba, by: momId, d: 270, fac: 'BV Chấn thương Chỉnh hình', dept: 'Khoa Khớp', doc: 'BS. Hồ Minh Tâm', icd: 'M17.0', type: 'new_exam',
        reason: 'Đau khớp gối 2 bên khi đi lại', diag: 'Thoái hóa khớp gối độ II', concl: 'Vật lý trị liệu, bổ sung Glucosamine', fu: 60,
        meds: [['Glucosamine 1500mg', '60 gói', 'Uống tối 1 gói sau ăn', 1, 'after_meal']] },
      { mem: ba, by: momId, d: 150, fac: 'Bệnh viện Nhân dân 115', dept: 'Khoa Nội cơ xương khớp', doc: 'BS. Lưu Hoàng Yến', icd: 'M81.0', type: 'lab_test',
        reason: 'Đo mật độ xương, xét nghiệm canxi', diag: 'Loãng xương sau mãn kinh', concl: 'T-score -2.6. Bổ sung Calci D3, tập chịu lực nhẹ.', fu: 180,
        labs: [['Canxi toàn phần', '2.12', 'mmol/L', '2.15 - 2.55'], ['Vitamin D (25-OH)', '18', 'ng/mL', '30 - 100'], ['Creatinin', '78', 'µmol/L', '44 - 80']],
        meds: [['Calci D3 500mg', '90 viên', 'Uống sáng 1 viên sau ăn', 1, 'after_meal']] },
      { mem: ba, by: momId, d: 40, fac: 'Trung tâm tiêm chủng VNVC Hoàng Văn Thụ', type: 'vaccination', reason: 'Tiêm Vaxigrip Tetra - mũi 1',
        concl: 'Theo dõi 30 phút sau tiêm, không phản ứng. Nhắc tiêm nhắc lại năm sau.', fu: 365,
        vac: { name: 'Vaxigrip Tetra', disease: 'Cúm mùa', doseOrder: 1, lotNumber: 'X3K217', reaction: 'Không' }, meds: [] },
      { mem: cha, by: dadId, d: 330, fac: 'BV Đại học Y Dược TP.HCM', dept: 'Khoa Khám sức khỏe', doc: 'BS. Nguyễn Thanh Bình', icd: 'E78.5', type: 'periodic_exam',
        reason: 'Khám sức khỏe tổng quát', diag: 'Rối loạn lipid máu, tăng acid uric', concl: 'Điều chỉnh ăn uống, tái khám 3 tháng', fu: 90,
        vitals: { systolicBp: 128, diastolicBp: 82, pulse: 72, weight: 76.5 },
        labs: [['Cholesterol toàn phần', '6.2', 'mmol/L', '< 5.2'], ['LDL-C', '4.1', 'mmol/L', '< 3.4'], ['Triglyceride', '2.4', 'mmol/L', '< 1.7'],
               ['Acid uric', '510', 'µmol/L', '200 - 420'], ['Glucose (đói)', '5.6', 'mmol/L', '3.9 - 6.4'], ['AST (GOT)', '35', 'U/L', '< 40'], ['ALT (GPT)', '52', 'U/L', '< 40']],
        meds: [] },
      { mem: cha, by: dadId, d: 95, fac: 'BV Đại học Y Dược TP.HCM', dept: 'Phòng khám Cơ xương khớp', doc: 'BS. Trịnh Quốc Việt', icd: 'M10.0', type: 're_exam',
        reason: 'Tái khám mỡ máu, cơn đau ngón chân cái', diag: 'Gout cấp, rối loạn lipid máu', concl: 'Febuxostat 40mg, Atorvastatin 10mg, kiêng nội tạng, bia rượu', fu: 90,
        vitals: { systolicBp: 126, diastolicBp: 80, pulse: 76, weight: 74.8 },
        meds: [['Febuxostat 40mg', '90 viên', 'Uống sáng 1 viên sau ăn', 1, 'after_meal'], ['Atorvastatin 10mg', '90 viên', 'Uống tối 1 viên', 1, 'after_meal']] },
      { mem: me, by: momId, d: 240, fac: 'Bệnh viện Nhân dân Gia Định', dept: 'Khoa Tiêu hóa', doc: 'BS. Phan Thị Ngọc', icd: 'K29.7', type: 'new_exam',
        reason: 'Đau thượng vị, ợ chua', diag: 'Viêm trợt hang vị dạ dày Hp(-)', concl: 'Esomeprazole 40mg 4 tuần, ăn đúng giờ', fu: 30,
        meds: [['Esomeprazole 40mg', '28 viên', 'Uống sáng 1 viên trước ăn 30 phút', 1, 'before_meal']] },
      { mem: me, by: momId, d: 70, fac: 'Phòng khám Đa khoa Pasteur', dept: 'Phòng xét nghiệm', doc: 'BS. Huỳnh Kim Loan', icd: 'D50.9', type: 'lab_test',
        reason: 'Mệt mỏi, hoa mắt - xét nghiệm công thức máu', diag: 'Thiếu máu thiếu sắt nhẹ', concl: 'Bổ sung sắt 2 tháng, xét nghiệm lại sau 8 tuần', fu: 60,
        labs: [['Hemoglobin (HGB)', '108', 'g/L', '120 - 150'], ['Hồng cầu (RBC)', '3.9', 'T/L', '3.8 - 5.0'], ['MCV', '74', 'fL', '80 - 100'],
               ['Ferritin', '9', 'ng/mL', '15 - 150'], ['Bạch cầu (WBC)', '6.2', 'G/L', '4.0 - 10.0'], ['Tiểu cầu (PLT)', '265', 'G/L', '150 - 400']],
        meds: [['Sắt Fumafer B9', '60 viên', 'Uống 1 viên lúc 10 giờ sáng, xa bữa ăn', 1, 'before_meal']] },
      { mem: me, by: momId, d: 4, fac: 'Phòng khám Tai Mũi Họng Sài Gòn', dept: 'Phòng khám TMH 2', doc: 'BS. Lâm Gia Huy', icd: 'J02.9', type: 'new_exam',
        reason: 'Sốt 38.9°C, đau họng', diag: 'Viêm họng cấp do virus', concl: 'Hạ sốt Paracetamol khi sốt, không cần kháng sinh (dị ứng Penicillin). Tái khám nếu sốt quá 3 ngày.', fu: 7,
        vitals: { temperature: 38.9, pulse: 98, systolicBp: 118, diastolicBp: 76, spo2: 97 },
        meds: [['Paracetamol 500mg', '10 viên', 'Uống 1 viên khi sốt trên 38.5°C, cách nhau ít nhất 6 giờ', 3, 'after_meal']] },
      { mem: duy, by: sonId || dadId, d: 45, fac: 'Phòng khám Tai Mũi Họng Sài Gòn', dept: 'Phòng khám TMH 1', doc: 'BS. Lâm Gia Huy', icd: 'J30.4', type: 'new_exam',
        reason: 'Hắt hơi, nghẹt mũi kéo dài', diag: 'Viêm mũi dị ứng', concl: 'Rửa mũi nước muối, xịt Avamys (Fluticasone) 3 tuần', fu: 21,
        meds: [['Xịt mũi Avamys', '1 lọ 120 liều', 'Xịt mỗi bên mũi 2 nhát vào buổi sáng', 1, 'after_meal']] },
      { mem: duy, by: sonId || dadId, d: 12, fac: 'Trung tâm tiêm chủng VNVC Hoàng Văn Thụ', type: 'vaccination', reason: 'Tiêm Vaxigrip Tetra - mũi 1',
        concl: 'Theo dõi nhiệt độ 24h đầu', fu: 365, vac: { name: 'Vaxigrip Tetra', disease: 'Cúm mùa', doseOrder: 1, lotNumber: 'X3K217', reaction: 'Đau nhẹ chỗ tiêm' }, meds: [] },
      { mem: be, by: dadId, d: 180, fac: 'Bệnh viện Nhi Đồng 2', dept: 'Khoa Hô hấp', doc: 'BS.CKII Tạ Minh Châu', icd: 'J45.0', type: 're_exam',
        reason: 'Tái khám hen phế quản', diag: 'Hen phế quản bậc 2 kiểm soát tốt', concl: 'Duy trì Seretide & Singulair', fu: 90,
        vitals: { pulse: 92, temperature: 36.8, weight: 27, spo2: 98 },
        meds: [['Xịt Seretide 25/125', '1 bình 120 liều', 'Xịt sáng 2 nhát, tối 2 nhát, súc miệng sau xịt', 2, 'after_meal'], ['Singulair 5mg', '90 viên', 'Nhai 1 viên tối trước khi ngủ', 1, 'after_meal']] },
      { mem: be, by: momId, d: 22, fac: 'Bệnh viện Nhi Đồng 2', dept: 'Phòng khám Hô hấp', doc: 'BS.CKII Tạ Minh Châu', icd: 'J45.9', type: 'new_exam',
        reason: 'Khò khè, SpO2 94% khi giao mùa', diag: 'Cơn hen nhẹ', concl: 'Thêm Ventolin khi cần, theo dõi SpO2 hằng ngày, tái khám sau 1 tháng', fu: 30,
        vitals: { pulse: 108, temperature: 37.2, spo2: 94, weight: 27 },
        meds: [['Ventolin xịt', '1 bình 200 liều', 'Xịt 2 nhát khi khó thở, tối đa 4 lần/ngày', 1, 'with_meal']] },
    ];
    // Dọn các bệnh án demo cũ đã đổi lý do khám ở bản seed trước
    for (const [mem, fac, reason] of [
      [ong, 'Bệnh viện Thống Nhất', 'Xét nghiệm đường huyết, HbA1c'],
      [ba, 'Bệnh viện Nhân dân 115', 'Đo mật độ xương'],
      [me, 'Phòng khám Đa khoa Pasteur', 'Mệt mỏi, hoa mắt'],
    ]) {
      await client.query(`DELETE FROM medical_records WHERE family_member_id = $1 AND medical_facility = $2 AND reason_for_visit = $3`, [mem, fac, reason]);
    }
    let labCount = 0;
    let followUpCount = 0;
    for (const r of records) {
      // Xoá bản cũ của chính bệnh án này (nhận diện theo thành viên + cơ sở + lý do khám) để chạy lại không bị trùng
      await client.query(
        `DELETE FROM medical_records WHERE family_member_id = $1 AND medical_facility = $2 AND reason_for_visit = $3`,
        [r.mem, r.fac, r.reason]
      );
      const date = vnDate(-r.d);
      const fuDate = r.fu ? vnDate(-r.d + r.fu) : null;
      const details = {};
      if (r.vitals) details.visitVitals = r.vitals;
      if (r.treat) details.treatmentMethod = r.treat;
      if (r.vac) details.vaccine = r.vac;
      const rec = (
        await client.query(
          `INSERT INTO medical_records (family_member_id, recorded_by, medical_facility, record_type, reason_for_visit,
                                        preliminary_diagnosis, doctor_conclusion, examination_date,
                                        department, doctor_name, icd_code, follow_up_date, admission_date, discharge_date, details)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
          [r.mem, r.by, r.fac, r.type, r.reason, r.diag || null, r.concl, date,
           r.dept || null, r.doc || null, r.icd || null, fuDate,
           r.type === 'inpatient' ? date : null, r.type === 'inpatient' ? vnDate(-r.d + (r.out || 1)) : null,
           Object.keys(details).length ? JSON.stringify(details) : null]
        )
      ).rows[0];

      // Chỉ số xét nghiệm (tự gắn cờ Cao/Thấp theo khoảng tham chiếu)
      for (let i = 0; i < (r.labs || []).length; i++) {
        const [name, value, unit, ref] = r.labs[i];
        await client.query(
          `INSERT INTO lab_results (medical_record_id, test_name, result_value, unit, reference_range, flag, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [rec.id, name, value, unit, ref, labFlag(value, ref), i]
        );
        labCount++;
      }

      // Lịch nhắc tái khám / mũi tiếp theo cho các hẹn còn ở tương lai (xoá theo bệnh án nhờ ON DELETE CASCADE)
      if (fuDate && fuDate >= vnDate(0)) {
        await client.query(
          `INSERT INTO reminders (family_member_id, created_by, reminder_type, title, notes, frequency_type, reminder_times,
                                  start_date, end_date, medical_record_id)
           VALUES ($1,$2,$3,$4,$5,'none',ARRAY['07:30:00']::time[],$6,$6,$7)`,
          [r.mem, r.by, r.type === 'vaccination' ? 'vaccination' : 'appointment',
           r.type === 'vaccination' ? `Tiêm ${r.vac.name} mũi ${r.vac.doseOrder + 1} tại ${r.fac}` : `Tái khám tại ${r.fac}`,
           r.type === 'vaccination' ? 'Mang theo sổ/phiếu tiêm chủng.' : `Chẩn đoán: ${r.diag} • Mang theo sổ khám bệnh, đơn thuốc cũ và thẻ BHYT.`,
           fuDate, rec.id]
        );
        followUpCount++;
      }

      if (r.meds.length) {
        const pres = (await client.query(`INSERT INTO prescriptions (medical_record_id, prescription_name) VALUES ($1,$2) RETURNING id`, [rec.id, `Đơn thuốc ${r.fac}`])).rows[0];
        const medStart = r.type === 'inpatient' ? vnDate(-r.d + (r.out || 1)) : date;
        for (const [name, quantity, usage, perDay, instr] of r.meds) {
          await client.query(
            `INSERT INTO medications (prescription_id, name, dosage, frequency, timing, instructions, start_date, end_date,
                                      total_quantity, usage_instructions)
             VALUES ($1,$2,'Theo đơn',$3,$4,$5,$6,$7,$8,$9)`,
            [pres.id, name, `${perDay} lần/ngày`, JSON.stringify({ morning: true, noon: perDay >= 3, evening: perDay >= 2 }),
             instr, medStart, vnDate(-r.d + 30), quantity, usage]
          );
        }
      }
    }
    console.log(`   → ${records.length} bệnh án, ${labCount} chỉ số xét nghiệm, ${followUpCount} lịch hẹn tái khám sắp tới`);

    // ================================================================ 5. MŨI TIÊM BỔ SUNG
    console.log('5. Nạp mũi tiêm (đã tiêm / sắp tới / quá hạn)...');
    const shots = [
      // Cúm mùa: năm ngoái đã tiêm, năm nay QUÁ HẠN (ông) / sắp tới (bà)
      { mem: ong, dis: 'Cúm mùa', vac: 'Vaxigrip Tetra', order: 1, name: 'Mũi cúm 2025', date: -380, status: 'completed', loc: 'VNVC Tân Bình' },
      { mem: ong, dis: 'Cúm mùa', vac: 'Vaxigrip Tetra', order: 2, name: 'Mũi cúm 2026', date: -15, status: 'overdue' },
      { mem: ba, dis: 'Cúm mùa', vac: 'Influvac Tetra', order: 1, name: 'Mũi cúm 2025', date: -360, status: 'completed', loc: 'VNVC Tân Bình' },
      { mem: ba, dis: 'Cúm mùa', vac: 'Influvac Tetra', order: 2, name: 'Mũi cúm 2026', date: 5, status: 'upcoming' },
      // Phế cầu người cao tuổi
      { mem: ong, dis: 'Phế cầu', vac: 'Prevenar 13', order: 1, name: 'Mũi người lớn', date: -200, status: 'completed', loc: 'Viện Pasteur' },
      { mem: ong, dis: 'Phế cầu', vac: 'Pneumovax 23', order: 2, name: 'Mũi bổ sung PPSV23', date: 45, status: 'scheduled' },
      // Zona cho bà: mũi 1 đã tiêm, mũi 2 sắp tới (đúng khoảng 2 tháng)
      { mem: ba, dis: 'Zona thần kinh', vac: 'Shingrix', order: 1, name: 'Mũi 1', date: -52, status: 'completed', loc: 'VNVC Tân Bình' },
      { mem: ba, dis: 'Zona thần kinh', vac: 'Shingrix', order: 2, name: 'Mũi 2', date: 8, status: 'upcoming' },
      // Viêm gan B cho Duy: 0-1-6 tháng
      { mem: duy, dis: 'Viêm gan B', vac: 'Engerix B', order: 1, name: 'Mũi 1', date: -160, status: 'completed', loc: 'Trạm y tế phường' },
      { mem: duy, dis: 'Viêm gan B', vac: 'Engerix B', order: 2, name: 'Mũi 2', date: -130, status: 'completed', loc: 'Trạm y tế phường' },
      { mem: duy, dis: 'Viêm gan B', vac: 'Engerix B', order: 3, name: 'Mũi 3', date: 20, status: 'upcoming' },
      // Uốn ván nhắc lại cho ba (10 năm)
      { mem: cha, dis: 'Uốn ván', vac: 'VAT (Tetavax)', order: 1, name: 'Mũi nhắc 10 năm', date: -3, status: 'overdue' },
      // Mẹ: Tdap
      { mem: me, dis: 'Bạch hầu – Ho gà – Uốn ván', vac: 'Boostrix (Tdap)', order: 1, name: 'Mũi nhắc Tdap', date: 30, status: 'upcoming' },
      // Bé: cúm, sốt xuất huyết (2 mũi cách 3 tháng)
      { mem: be, dis: 'Cúm mùa', vac: 'Vaxigrip Tetra', order: 1, name: 'Mũi cúm 2026', date: 2, status: 'upcoming' },
      { mem: be, dis: 'Sốt xuất huyết', vac: 'Qdenga', order: 1, name: 'Mũi 1', date: -80, status: 'completed', loc: 'VNVC Hoàng Văn Thụ' },
      { mem: be, dis: 'Sốt xuất huyết', vac: 'Qdenga', order: 2, name: 'Mũi 2', date: 10, status: 'upcoming' },
    ];
    for (const s of shots) {
      const date = vnDate(s.date);
      const done = s.status === 'completed';
      await client.query(
        `INSERT INTO vaccine_schedules (family_member_id, vaccine_name, disease_prevented, dose_order, dose_name, target_age_group,
                                        scheduled_date, status, administered_date, administered_location, notes)
         VALUES ($1,$2,$3,$4,$5,'Theo chỉ định',$6,$7,$8,$9,$10) RETURNING id`,
        [s.mem, s.vac, s.dis, s.order, s.name, date, s.status, done ? date : null, done ? s.loc || null : null, s.note || null]
      ).then((res) => track('vaccine_schedules', res.rows[0].id));
    }
    console.log(`   → ${shots.length} mũi tiêm`);

    // ================================================================ 6. HỘI THOẠI TRỢ LÝ AI
    console.log('6. Nạp lịch sử hội thoại Trợ lý AI...');
    const convos = [
      [dadId, 'Huyết áp của ông 3 tuần nay có tăng không?', 'vitals_trend',
        'Theo số đo 21 ngày qua, huyết áp tâm thu buổi sáng của ông Tuân tăng từ khoảng 132 lên 150 mmHg.\n• Nên đo đều sáng – tối và mang sổ đo khi tái khám.\n• Giảm muối, kiểm tra ông có uống Amlodipin đều không.\n⚠️ Thông tin chỉ mang tính tham khảo, không thay thế chẩn đoán của bác sĩ.'],
      [momId, 'Ông đang uống Aspirin thì có uống Ibuprofen giảm đau khớp được không?', 'medication',
        'Ibuprofen làm giảm tác dụng bảo vệ tim của Aspirin liều thấp và tăng nguy cơ loét dạ dày.\n• Nên ưu tiên Paracetamol để giảm đau.\n• Nếu bắt buộc dùng Ibuprofen, uống cách Aspirin ít nhất 2–4 giờ và hỏi bác sĩ.\n⚠️ Thông tin chỉ mang tính tham khảo, không thay thế chẩn đoán của bác sĩ.'],
      [dadId, 'Bé Quỳnh Anh SpO2 chỉ 94% buổi sáng có sao không?', 'vitals_trend',
        'SpO2 94% thấp hơn mức bình thường (≥ 95%) và đang giảm dần trong tuần qua.\n• Cho bé ngồi nghỉ, đo lại ở ngón tay ấm.\n• Dùng thuốc cắt cơn theo đơn nếu khò khè; dưới 92% hoặc khó thở cần đi khám ngay.\n⚠️ Thông tin chỉ mang tính tham khảo, không thay thế chẩn đoán của bác sĩ.'],
    ];
    for (let i = 0; i < convos.length; i++) {
      const [uid, q, intent, a] = convos[i];
      const at = vnTime(3 - i, 20, 0);
      // Xoá đúng cặp hỏi-đáp mẫu này nếu đã nạp ở lần chạy trước
      await client.query(`DELETE FROM ai_conversations WHERE user_id = $1 AND content IN ($2, $3)`, [uid, q, a]);
      await client.query(
        `INSERT INTO ai_conversations (user_id, role, content, intent, created_at) VALUES ($1,'user',$2,$3,$4), ($1,'assistant',$5,$3,$6)`,
        [uid, q, intent, at, a, new Date(at.getTime() + 5000)]
      );
    }

    await client.query('COMMIT');
    console.log('\n🎉 Hoàn tất nạp dữ liệu bổ sung!');
    console.log('   Đăng nhập: ba.khuong@familyhealth.vn / 123456 (hoặc me.tam@familyhealth.vn / 123456)');
    console.log('   Gợi ý test: Ông Tuân (huyết áp tăng, hạ đường huyết, tuân thủ thấp, tương tác Aspirin + Ibuprofen),');
    console.log('              Bé Quỳnh Anh (SpO2 giảm), Ba Khương (huyết áp cải thiện, giảm cân), Mẹ Tâm (đợt sốt, quên uống sắt).');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error('❌ Lỗi seed:', e.message);
  process.exit(1);
});
