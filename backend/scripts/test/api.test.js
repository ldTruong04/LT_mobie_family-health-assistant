/**
 * COMPREHENSIVE AUTOMATED TEST SUITE - FAMILY HEALTH ASSISTANT (N22 SPEC)
 * Kiểm thử toàn diện 8 phân hệ API, phân quyền RBAC, quy tắc nghiệp vụ, AI RAG & Guardrail.
 * Tự động dọn dẹp toàn bộ bản ghi tạo ra trong quá trình kiểm thử.
 */

require('dotenv').config();

const PORT = process.env.PORT || 5001;
const API_BASE = process.env.API_BASE || `http://localhost:${PORT}/api`;

async function runComprehensiveTests() {
  console.log('================================================================');
  console.log(`🩺 CHẠY BỘ KIỂM THỬ TOÀN DIỆN HỆ THỐNG N22 (${API_BASE})`);
  console.log('================================================================\n');

  let totalTests = 0;
  let passedTests = 0;
  const results = [];

  const record = (moduleName, testCase, pass, note = '') => {
    totalTests++;
    if (pass) passedTests++;
    results.push({ module: moduleName, testCase, pass, note });
    const icon = pass ? '✅' : '❌';
    console.log(`${icon} [${moduleName}] ${testCase}: ${pass ? 'PASSED' : 'FAILED'}`);
    if (note) console.log(`   └─ ${note}`);
  };

  let dadToken = '';
  const createdVitalIds = [];
  const createdReminderIds = [];
  const createdExpenseIds = [];
  const createdVaccineIds = [];
  let createdRecordId = null;

  try {
    // -------------------------------------------------------------
    // PHÂN HỆ 1: XÁC THỰC & QUẢN LÝ TÀI KHOẢN CÁ NHÂN
    // -------------------------------------------------------------
    console.log('\n--- 1. PHÂN HỆ XÁC THỰC & QUẢN LÝ TÀI KHOẢN ---');

    const badLoginRes = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ba.khuong@familyhealth.vn', password: 'WrongPassword999!' }),
    });
    record('1. Auth', 'Từ chối đăng nhập khi sai mật khẩu (401)', badLoginRes.status === 401, `Status: ${badLoginRes.status}`);

    const noTokenRes = await fetch(`${API_BASE}/family/my-families`);
    record('1. Auth', 'Chặn truy cập khi thiếu JWT Token (401)', noTokenRes.status === 401, `Status: ${noTokenRes.status}`);

    const shortPwRes = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Test User', email: 'shortpw@gmail.com', password: '123' }),
    });
    record('1. Auth', 'Chặn đăng ký khi mật khẩu dưới 8 ký tự (400)', shortPwRes.status === 400, `Status: ${shortPwRes.status}`);

    const dadLoginRes = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ba.khuong@familyhealth.vn', password: '123456' }),
    });
    const dadData = await dadLoginRes.json();
    dadToken = dadData.token;
    record('1. Auth', 'Trưởng nhóm (Ba Khương) đăng nhập thành công', dadLoginRes.ok && !!dadToken, `Họ tên: ${dadData.user?.full_name}`);

    const momLoginRes = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'me.tam@familyhealth.vn', password: '123456' }),
    });
    const momData = await momLoginRes.json();
    const momToken = momData.token;
    record('1. Auth', 'Phó nhóm (Mẹ Tâm) đăng nhập thành công', momLoginRes.ok && !!momToken, `Họ tên: ${momData.user?.full_name}`);

    const sonLoginRes = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'trongduysv7@gmail.com', password: 'Password123!' }),
    });
    const sonData = await sonLoginRes.json();
    const sonToken = sonData.token;
    record('1. Auth', 'Thành viên (Con Duy) đăng nhập thành công', sonLoginRes.ok && !!sonToken, `Họ tên: ${sonData.user?.full_name}`);

    const badAvatarRes = await fetch(`${API_BASE}/auth/avatar`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
      body: JSON.stringify({ avatarUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }),
    });
    record('1. Auth', 'Từ chối ảnh đại diện sai định dạng (chỉ PNG/JPEG/WEBP)', badAvatarRes.status === 400, `Status: ${badAvatarRes.status}`);

    // -------------------------------------------------------------
    // PHÂN HỆ 2: QUẢN LÝ NHÓM GIA ĐÌNH & PHÂN QUYỀN RBAC
    // -------------------------------------------------------------
    console.log('\n--- 2. PHÂN HỆ QUẢN LÝ NHÓM GIA ĐÌNH & RBAC ---');

    const famRes = await fetch(`${API_BASE}/family/my-families`, { headers: { Authorization: `Bearer ${dadToken}` } });
    const famJson = await famRes.json();
    const familyId = famJson.families?.[0]?.family_id || famJson.families?.[0]?.id;
    record('2. Family', 'Lấy thông tin không gian nhóm gia đình', famRes.ok && !!familyId, `familyId: ${familyId}`);

    const qrRes = await fetch(`${API_BASE}/family/qr/${familyId}`, { headers: { Authorization: `Bearer ${dadToken}` } });
    record('2. Family', 'Sinh mã mời và mã QR nhóm gia đình', qrRes.ok, `Status: ${qrRes.status}`);

    const badJoinRes = await fetch(`${API_BASE}/family/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sonToken}` },
      body: JSON.stringify({ inviteCode: 'INVALID999' }),
    });
    record('2. Family', 'Tham gia bằng mã mời không tồn tại bị từ chối', !badJoinRes.ok, `Status: ${badJoinRes.status}`);

    const membersRes = await fetch(`${API_BASE}/family/${familyId}/members`, { headers: { Authorization: `Bearer ${dadToken}` } });
    const membersJson = await membersRes.json();
    const members = membersJson.members || [];
    record('2. Family', 'Lấy danh sách thành viên gia đình 3 thế hệ', members.length >= 6, `Số lượng: ${members.length}`);

    const dadMember = members.find((m) => m.role === 'owner');
    const dadMemberId = dadMember?.member_id || dadMember?.id;
    const grandpaMember = members.find((m) => (m.display_name || '').includes('Hoàng Văn Tuân')) || members[0];
    const grandpaId = grandpaMember?.member_id || grandpaMember?.id;

    const deputyRemoveOwner = await fetch(`${API_BASE}/family/remove-member`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${momToken}` },
      body: JSON.stringify({ familyId, targetMemberId: dadMemberId }),
    });
    record('2. Family', 'Phó nhóm không thể xóa Trưởng nhóm', deputyRemoveOwner.status === 400 || deputyRemoveOwner.status === 403, `Status: ${deputyRemoveOwner.status}`);

    const unauthorizedDissolve = await fetch(`${API_BASE}/family/dissolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sonToken}` },
      body: JSON.stringify({ familyId }),
    });
    record('2. Family', 'Chặn thành viên thường giải tán nhóm gia đình (403)', unauthorizedDissolve.status === 403, `Status: ${unauthorizedDissolve.status}`);

    // -------------------------------------------------------------
    // PHÂN HỆ 3: HỒ SƠ KHÁM CHỮA BỆNH, ĐƠN THUỐC & LIÊN KẾT CHI PHÍ
    // -------------------------------------------------------------
    console.log('\n--- 3. PHÂN HỆ HỒ SƠ KHÁM CHỮA BỆNH & ĐƠN THUỐC ---');

    const today = new Date().toISOString().slice(0, 10);
    const followUp = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

    const createRecRes = await fetch(`${API_BASE}/medical-records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
      body: JSON.stringify({
        familyMemberId: grandpaId,
        recordType: 'periodic_exam',
        medicalFacility: 'Bệnh viện Kiểm Thử N22',
        department: 'Nội tổng quát',
        doctorName: 'BS. Kiểm Thử',
        reasonForVisit: 'Khám định kỳ tự động',
        preliminaryDiagnosis: 'Ổn định',
        examinationDate: today,
        followUpDate: followUp,
        expenses: [{ category: 'Khám bệnh', amount: 250000 }],
      }),
    });
    const createRecJson = await createRecRes.json();
    createdRecordId = createRecJson.record?.id || createRecJson.medicalRecord?.id || createRecJson.id;
    record('3. Medical Records', 'Thêm đợt khám + hẹn tái khám + khoản chi gắn bệnh án', createRecRes.ok && !!createdRecordId, `id=${createdRecordId}`);

    const expBeforeRes = await fetch(`${API_BASE}/expenses/member/${grandpaId}`, { headers: { Authorization: `Bearer ${dadToken}` } });
    const expBeforeJson = await expBeforeRes.json();
    const linkedExp = (expBeforeJson.expenses || []).find((e) => e.medical_record_id === createdRecordId);
    record('3. Medical Records', 'Tự động tạo khoản chi phí gắn với bệnh án', !!linkedExp, `expenseId=${linkedExp?.id}`);

    const delRecRes = await fetch(`${API_BASE}/medical-records/${createdRecordId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${dadToken}` },
    });
    createdRecordId = null;
    const expAfterRes = await fetch(`${API_BASE}/expenses/member/${grandpaId}`, { headers: { Authorization: `Bearer ${dadToken}` } });
    const expAfterJson = await expAfterRes.json();
    const keptExp = (expAfterJson.expenses || []).find((e) => e.id === linkedExp?.id);
    if (keptExp?.id) createdExpenseIds.push(keptExp.id);
    record('3. Medical Records', 'Xóa bệnh án gỡ liên kết nhưng vẫn giữ khoản chi trong thống kê', delRecRes.ok && !!keptExp && keptExp.medical_record_id === null, `kept=${!!keptExp}, medical_record_id=${keptExp?.medical_record_id}`);

    const drugRes = await fetch(`${API_BASE}/ai/drug-interaction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
      body: JSON.stringify({ medications: ['Aspirin', 'Warfarin'] }),
    });
    const drugJson = await drugRes.json();
    const drugData = drugJson.data || drugJson;
    record('3. Medical Records', 'Cảnh báo tương tác thuốc xung đột (Aspirin + Warfarin)', drugRes.ok && drugData.hasInteraction !== false, `hasInteraction=${drugData.hasInteraction}`);

    // -------------------------------------------------------------
    // PHÂN HỆ 4: CHỈ SỐ SINH HIỆU, NGƯỠNG WHO & SOS
    // -------------------------------------------------------------
    console.log('\n--- 4. PHÂN HỆ SINH HIỆU & CẢNH BÁO WHO / SOS ---');

    const vNormRes = await fetch(`${API_BASE}/vitals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
      body: JSON.stringify({ familyMemberId: grandpaId, systolicBp: 115, diastolicBp: 75, heartRate: 72, notes: 'Test normal' }),
    });
    const vNorm = (await vNormRes.json()).vitalSign;
    if (vNorm?.id) createdVitalIds.push(vNorm.id);
    record('4. Vitals', 'Phân loại huyết áp bình thường 115/75 -> normal', vNormRes.ok && vNorm?.warning_level === 'normal', `level=${vNorm?.warning_level}`);

    const vDangerRes = await fetch(`${API_BASE}/vitals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
      body: JSON.stringify({ familyMemberId: grandpaId, systolicBp: 185, diastolicBp: 122, notes: 'Test danger' }),
    });
    const vDanger = (await vDangerRes.json()).vitalSign;
    if (vDanger?.id) createdVitalIds.push(vDanger.id);
    record('4. Vitals', 'Phân loại huyết áp nguy hiểm 185/122 -> danger', vDangerRes.ok && vDanger?.warning_level === 'danger', `level=${vDanger?.warning_level}`);

    const sosRes = await fetch(`${API_BASE}/emergency/sos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
      body: JSON.stringify({ familyId, familyMemberId: grandpaId, latitude: 10.8231, longitude: 106.6297, address: 'Test SOS' }),
    });
    const alertsRes = await fetch(`${API_BASE}/emergency/alerts/${familyId}`, { headers: { Authorization: `Bearer ${dadToken}` } });
    const alertsJson = await alertsRes.json();
    record('4. Vitals', 'Kích hoạt SOS kèm GPS & truy vấn cảnh báo nhóm', sosRes.ok && (alertsJson.alerts?.length || 0) >= 1, `alerts=${alertsJson.alerts?.length}`);

    // -------------------------------------------------------------
    // PHÂN HỆ 5: LỊCH NHẮC Y TẾ & TUÂN THỦ ĐIỀU TRỊ
    // -------------------------------------------------------------
    console.log('\n--- 5. PHÂN HỆ LỊCH NHẮC Y TẾ & TUÂN THỦ ---');

    const remCreateRes = await fetch(`${API_BASE}/reminders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
      body: JSON.stringify({
        familyMemberId: grandpaId,
        reminderType: 'medication',
        title: 'Uống thuốc Test N22',
        frequencyType: 'daily',
        reminderTimes: ['08:00:00'],
        startDate: today,
        endDate: followUp,
      }),
    });
    const remObj = (await remCreateRes.json()).reminder;
    if (remObj?.id) createdReminderIds.push(remObj.id);
    record('5. Reminders', 'Tạo lịch nhắc uống thuốc hằng ngày', remCreateRes.ok && !!remObj?.id, `id=${remObj?.id}`);

    if (remObj?.id) {
      const logTodayRes = await fetch(`${API_BASE}/reminders/${remObj.id}/log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
        body: JSON.stringify({ status: 'completed', scheduledTime: `${today}T08:00:00.000Z` }),
      });
      record('5. Reminders', 'Xác nhận hoàn thành lịch nhắc hôm nay', logTodayRes.ok, `Status: ${logTodayRes.status}`);

      const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
      const logFutureRes = await fetch(`${API_BASE}/reminders/${remObj.id}/log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
        body: JSON.stringify({ status: 'completed', scheduledTime: `${tomorrow}T08:00:00.000Z` }),
      });
      record('5. Reminders', 'Chặn xác nhận lịch nhắc của ngày trong tương lai (400)', logFutureRes.status === 400, `Status: ${logFutureRes.status}`);
    }

    const roadmapsRes = await fetch(`${API_BASE}/treatment/roadmaps/${grandpaId}`, { headers: { Authorization: `Bearer ${dadToken}` } });
    const roadmapsJson = await roadmapsRes.json();
    record('5. Reminders', 'Lấy danh sách lộ trình điều trị', roadmapsRes.ok && Array.isArray(roadmapsJson.roadmaps), `Số lộ trình: ${roadmapsJson.roadmaps?.length || 0}`);

    // -------------------------------------------------------------
    // PHÂN HỆ 6: QUẢN LÝ SỔ TIÊM CHỦNG
    // -------------------------------------------------------------
    console.log('\n--- 6. PHÂN HỆ SỔ TIÊM CHỦNG ---');

    const catRes = await fetch(`${API_BASE}/vaccine/catalog`, { headers: { Authorization: `Bearer ${dadToken}` } });
    const catJson = await catRes.json();
    const catList = catJson.catalog || catJson.templates || [];
    record('6. Vaccine', 'Lấy danh mục mốc tiêm chuẩn theo Thông tư 52/2025/TT-BYT', catRes.ok && catList.length > 0, `Số mốc: ${catList.length}`);

    const addVacRes = await fetch(`${API_BASE}/vaccine/custom`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
      body: JSON.stringify({
        familyMemberId: grandpaId,
        vaccineName: 'Vắc-xin Test N22',
        diseasePrevented: 'Bệnh Test N22',
        doseOrder: 1,
        doseName: 'Mũi 1',
        scheduledDate: followUp,
      }),
    });
    const addVacJson = await addVacRes.json();
    const vacId = addVacJson.vaccine?.id || addVacJson.schedule?.id || addVacJson.created?.[0]?.id || addVacJson.id;
    if (vacId) createdVaccineIds.push(vacId);
    record('6. Vaccine', 'Thêm mũi tiêm tùy chỉnh thành công', addVacRes.ok && !!vacId, `id=${vacId}`);

    // -------------------------------------------------------------
    // PHÂN HỆ 7: CHI PHÍ Y TẾ & BÁO CÁO SỨC KHỎE GIA ĐÌNH
    // -------------------------------------------------------------
    console.log('\n--- 7. PHÂN HỆ CHI PHÍ Y TẾ & BÁO CÁO ---');

    const zeroExpRes = await fetch(`${API_BASE}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
      body: JSON.stringify({ familyMemberId: grandpaId, category: 'Mua thuốc', amount: 0, expenseDate: today }),
    });
    record('7. Expenses', 'Chặn lưu khoản chi có số tiền <= 0 (400)', zeroExpRes.status === 400, `Status: ${zeroExpRes.status}`);

    const expStatsRes = await fetch(`${API_BASE}/expenses/family-stats/${familyId}`, { headers: { Authorization: `Bearer ${dadToken}` } });
    const expStats = await expStatsRes.json();
    record('7. Expenses', 'Thống kê chi phí y tế gia đình', expStatsRes.ok && !!expStats.overall, `Tổng chi: ${expStats.overall?.total_amount ?? expStats.overall?.total_out_of_pocket} đ`);

    const reportRes = await fetch(`${API_BASE}/reports/family-summary/${familyId}?months=6`, { headers: { Authorization: `Bearer ${dadToken}` } });
    const reportJson = await reportRes.json();
    const overview = (reportJson.data || reportJson).overview || {};
    record('7. Expenses', 'Báo cáo sức khỏe gia đình kỳ 6 tháng', reportRes.ok && typeof overview.visits === 'number', `Lượt khám: ${overview.visits}`);

    // -------------------------------------------------------------
    // PHÂN HỆ 8: TƯ VẤN SỨC KHỎE VỚI TRỢ LÝ AI
    // -------------------------------------------------------------
    console.log('\n--- 8. PHÂN HỆ TRỢ LÝ AI Y TẾ ---');

    const triageRes = await fetch(`${API_BASE}/ai/symptom-triage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
      body: JSON.stringify({
        bodyPart: 'Ngực',
        symptoms: ['Đau thắt ngực', 'Khó thở khi gắng sức', 'Vã mồ hôi'],
        patientAge: 72,
        patientGender: 'male',
        underlyingConditions: 'Tăng huyết áp, ĐTĐ Type 2',
      }),
    });
    const triageData = (await triageRes.json()).data || {};
    record('8. AI', 'Sàng lọc triệu chứng cấp cứu (đau thắt ngực -> emergency)', triageRes.ok && triageData.riskLevel === 'emergency', `riskLevel=${triageData.riskLevel}`);

    const chatOffRes = await fetch(`${API_BASE}/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
      body: JSON.stringify({ question: 'Hãy viết code Python sắp xếp mảng giúp tôi', familyMemberId: grandpaId }),
    });
    const chatOffData = (await chatOffRes.json()).data || {};
    record('8. AI', 'Hàng rào chuyên môn từ chối câu hỏi ngoài phạm vi y tế', chatOffRes.ok && chatOffData.intent === 'guardrail_refused', `intent=${chatOffData.intent}`);

    const chatRes = await fetch(`${API_BASE}/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dadToken}` },
      body: JSON.stringify({ question: 'Khi bị sốt 38.5 độ nên xử trí ban đầu thế nào?', familyMemberId: grandpaId }),
    });
    const chatData = (await chatRes.json()).data || {};
    const replyText = chatData.answer || chatData.reply || '';
    const hasDisclaimer = replyText.toLowerCase().includes('tham khảo') || replyText.toLowerCase().includes('bác sĩ');
    record('8. AI', 'Hỏi đáp y tế kèm tuyên bố miễn trừ trách nhiệm', chatRes.ok && hasDisclaimer, `intent=${chatData.intent}`);

    const summaryRes = await fetch(`${API_BASE}/ai/doctor-visit-summary/${grandpaId}`, { headers: { Authorization: `Bearer ${dadToken}` } });
    record('8. AI', 'Tóm tắt bệnh án 30 ngày cho bác sĩ (Doctor Visit Summary)', summaryRes.ok, `Status: ${summaryRes.status}`);
  } catch (err) {
    console.error('❌ Lỗi ngoại lệ trong quá trình kiểm thử:', err);
  } finally {
    if (dadToken) {
      for (const id of createdVitalIds) {
        await fetch(`${API_BASE}/vitals/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${dadToken}` } });
      }
      for (const id of createdReminderIds) {
        await fetch(`${API_BASE}/reminders/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${dadToken}` } });
      }
      for (const id of createdExpenseIds) {
        await fetch(`${API_BASE}/expenses/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${dadToken}` } });
      }
      for (const id of createdVaccineIds) {
        await fetch(`${API_BASE}/vaccine/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${dadToken}` } });
      }
      if (createdRecordId) {
        await fetch(`${API_BASE}/medical-records/${createdRecordId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${dadToken}` } });
      }
    }
  }

  console.log('\n================================================================');
  console.log('📊 TỔNG KẾT BỘ KIỂM THỬ HỆ THỐNG N22:');
  console.log(`Tổng số ca kiểm thử: ${totalTests}`);
  console.log(`Thành công (PASS): ${passedTests}`);
  console.log(`Thất bại (FAIL): ${totalTests - passedTests}`);
  console.log(`Tỷ lệ đạt chuẩn: ${totalTests ? Math.round((passedTests / totalTests) * 100) : 0}%`);
  console.log('================================================================\n');

  if (passedTests !== totalTests) {
    process.exitCode = 1;
  }
}

runComprehensiveTests();
