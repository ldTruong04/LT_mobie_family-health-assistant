export interface GuideStep {
  title: string;
  desc: string;
}

export interface GuideSection {
  id: string;
  icon: string;
  badge: string;
  title: string;
  summary: string;
  color: string;
  bgColor: string;
  steps: GuideStep[];
  tips?: string;
}

export const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'roles',
    icon: '👨‍👩‍👧‍👦',
    badge: 'Cốt lõi',
    title: '1. Mô hình 3 Vai trò & Chuyển đổi Thành viên',
    summary: 'Quản lý sức khỏe đa thế hệ (Ông bà, Ba mẹ, Con cái) với phân quyền chặt chẽ.',
    color: '#0284C7',
    bgColor: '#E0F2FE',
    steps: [
      {
        title: 'Trưởng nhóm (Owner)',
        desc: 'Có toàn quyền khởi tạo nhóm gia đình, tạo hồ sơ phụ thuộc (cho Ông/Bà hoặc trẻ nhỏ chưa có điện thoại), phong/bãi nhiệm Phó nhóm, sinh mã mời QR và quản lý hồ sơ y tế của mọi thành viên.',
      },
      {
        title: 'Phó nhóm (Deputy)',
        desc: 'Hỗ trợ Trưởng nhóm chăm sóc gia đình: được phép thêm thành viên phụ thuộc, ghi nhận chỉ số sinh hiệu, tạo bệnh án, đơn thuốc, lịch nhắc và chi phí y tế cho các thành viên trong nhà.',
      },
      {
        title: 'Thành viên (Member)',
        desc: 'Theo dõi và cập nhật hồ sơ sức khỏe, sinh hiệu, lịch nhắc của cá nhân mình; trò chuyện với Bác sĩ AI và sử dụng tính năng cấp cứu SOS.',
      },
      {
        title: 'Cách chuyển đổi hồ sơ đang xem',
        desc: 'Tại thanh chọn thành viên ở đầu mỗi màn hình (hoặc ấn vào tên Nhóm gia đình trên thanh tiêu đề), chạm vào tên thành viên (VD: Ông ngoại, Bà ngoại, Bé Quỳnh Anh) để xem và nhập liệu đúng cho người đó.',
      },
    ],
    tips: 'Mẹo: Bạn có thể mời người thân vào nhóm bằng cách mở mục Nhóm gia đình -> đưa mã QR hoặc mã mời 6 ký tự cho người thân quét.',
  },
  {
    id: 'home',
    icon: '🏠',
    badge: 'Tab 1',
    title: '2. Trang chủ Tinh gọn & Thao tác Nhanh Hợp nhất',
    summary: 'Tổng quan sức khỏe thành viên, đo sinh hiệu 3 trong 1 và lịch nhắc hôm nay.',
    color: '#059669',
    bgColor: '#D1FAE5',
    steps: [
      {
        title: 'Thẻ Tổng quan Sức khỏe',
        desc: 'Hiển thị 3 ô chỉ số cốt lõi: Huyết áp, Nhịp tim/Đường huyết gần nhất và tiến độ Lịch hôm nay. Chạm vào nút "Tóm tắt khám" để xem Tóm tắt lâm sàng cho Bác sĩ.',
      },
      {
        title: '3 Thao tác nhanh hợp nhất trên Trang chủ',
        desc: 'Được tinh gọn thành 3 lối tắt chính: (1) 📁 Bệnh án (quản lý hồ sơ khám và giấy tờ y tế), (2) 🩺 Khám bệnh AI (sàng lọc triệu chứng nhanh), và (3) 💳 Chi phí y tế (theo dõi chi tiêu theo lần khám, theo tháng và năm).',
      },
      {
        title: 'Lịch nhắc hôm nay & Thông báo mũi tiêm sắp tới',
        desc: 'Theo dõi các cữ uống thuốc, lịch tái khám trong ngày và nhắc nhở gọn gàng khi thành viên có mũi tiêm chủng sắp đến hạn.',
      },
      {
        title: 'Sinh hiệu gần nhất & Cảnh báo bất thường',
        desc: 'Hiển thị 2 bản ghi sinh hiệu mới nhất ngay trên Trang chủ. Nếu chỉ số gần nhất vượt ngưỡng an toàn, hệ thống tự động hiện thanh cảnh báo để bạn chạm hỏi Bác sĩ AI ngay.',
      },
    ],
    tips: 'Mẹo: Chạm trực tiếp vào bản ghi sinh hiệu ở cuối Trang chủ để chỉnh sửa nhanh, hoặc ấn nút "⋯" để mở menu tùy chọn.',
  },
  {
    id: 'vitals',
    icon: '❤️',
    badge: 'Tab 2',
    title: '3. Đo Sinh hiệu 3 Chế độ (Nhập tay • Nói • Chụp ảnh)',
    summary: 'Gộp chung mọi phương thức đo sinh hiệu vào 1 hộp thoại thông minh và theo dõi biểu đồ xu hướng.',
    color: '#DC2626',
    bgColor: '#FEE2E2',
    steps: [
      {
        title: 'Phần 1 — ✏️ Nhập tay (8 loại chỉ số)',
        desc: 'Khi mở "🩸 Đo sinh hiệu", tại tab "✏️ Nhập tay", bạn chọn Thành viên, Loại chỉ số (Huyết áp, Nhịp tim, Đường huyết, SpO2, Nhiệt độ, Cân nặng, Chiều cao hoặc Khác), Ngày/Giờ đo và nhập giá trị. Hệ thống cảnh báo sớm tức thì theo chuẩn WHO.',
      },
      {
        title: 'Phần 2 — 🎙️ Nói (Nói trực tiếp trên ứng dụng)',
        desc: 'Chuyển sang tab "🎙️ Nói" và chạm nút "Chạm để nói trực tiếp trên app" (VD: "Huyết áp 120 trên 80 nhịp tim 75"). Không cần dùng trình ghi âm ngoài của điện thoại — ứng dụng sẽ nghe trực tiếp, tự chuyển đúng Loại chỉ số và điền con số vào đúng ô.',
      },
      {
        title: 'Phần 3 — 📷 Chụp ảnh (Bóc tách dữ liệu tự động)',
        desc: 'Chuyển sang tab "📷 Chụp ảnh" -> chọn "📸 Chụp ảnh máy đo" hoặc "🖼️ Chọn từ thư viện". AI tự động đọc màn hình máy đo huyết áp, đường huyết, SpO2, nhiệt kế, cân điện tử và điền chính xác vào đúng phần giá trị để bạn kiểm tra rồi ấn "Lưu".',
      },
      {
        title: 'Biểu đồ Xu hướng & Bộ lọc Lịch sử theo ngày',
        desc: 'Tại tab "Sinh hiệu", xem biểu đồ biến thiên theo 7 ngày / 1 tháng / 3 tháng và lọc lịch sử đo theo Tất cả, Hôm nay, Hôm qua, 7 ngày hoặc chọn ngày cụ thể trên lịch.',
      },
    ],
    tips: 'Mẹo: Bạn có thể ấn nút Trợ lý AI ở góc màn hình Sinh hiệu để AI nhận xét chi tiết xu hướng huyết áp, đường huyết của người thân.',
  },
  {
    id: 'records',
    icon: '📁',
    badge: 'Tab 3',
    title: '4. Hồ sơ Bệnh án, Đơn thuốc & Quét AI OCR',
    summary: 'Số hóa giấy khám bệnh/đơn thuốc bằng Camera AI, tìm kiếm và lọc hồ sơ y tế.',
    color: '#7C3AED',
    bgColor: '#EDE9FE',
    steps: [
      {
        title: 'Thêm Hồ sơ Bệnh án & Quét giấy tờ bằng AI OCR',
        desc: 'Tại tab "Bệnh án", ấn thêm hồ sơ hoặc chụp ảnh giấy khám bệnh/đơn thuốc. AI Vision tự động bóc tách tên cơ sở y tế, lý do khám, chẩn đoán sơ bộ, kết luận của bác sĩ và danh sách thuốc.',
      },
      {
        title: 'Đơn thuốc điều trị & Tự động tạo lịch nhắc',
        desc: 'Khi lưu đơn thuốc trong bệnh án (chọn buổi uống Sáng/Trưa/Chiều/Tối, ngày bắt đầu và số ngày uống), hệ thống tự động kiểm tra tương tác thuốc và đồng bộ sang mục Lịch nhắc.',
      },
      {
        title: 'Tìm kiếm, Lọc loại hồ sơ & Đính kèm ảnh gốc',
        desc: 'Tra cứu nhanh theo tên bệnh viện, triệu chứng, chẩn đoán hoặc lọc theo loại hồ sơ (Khám bệnh, Tái khám, Khám định kỳ, Xét nghiệm, Nằm viện, Tiêm chủng), đối chiếu kết quả khám định kỳ giữa các lần và xem lại hình ảnh tài liệu gốc.',
      },
      {
        title: 'Quản lý Chi phí Y tế',
        desc: 'Mở mục "💳 Chi phí" từ Trang chủ để xem tổng chi trong tháng, trong năm, chi phí theo từng lần khám và các khoản chi bất thường cần kiểm tra. Chạm vào khoản chi lấy từ bệnh án để mở bệnh án đó.',
      },
    ],
  },
  {
    id: 'reminders',
    icon: '⏰',
    badge: 'Tab 4',
    title: '5. Lịch Nhắc Y Tế & Sổ Tiêm Chủng',
    summary: 'Ma trận lịch trực quan 4 màu sự kiện và chuông báo thức y khoa thông minh.',
    color: '#D97706',
    bgColor: '#FEF3C7',
    steps: [
      {
        title: 'Ý nghĩa 4 chấm màu trên Lịch y tế',
        desc: '🟢 Chấm Xanh lá: Lịch uống thuốc hằng ngày / theo đơn.\n🟡 Chấm Vàng: Lịch khám / Tái khám định kỳ.\n🟣 Chấm Tím: Lịch tiêm chủng vắc-xin.\n🔴 Chấm Đỏ: Lịch xét nghiệm / Đo sinh hiệu.',
      },
      {
        title: 'Tạo lịch nhắc & Lộ trình uống thuốc theo đợt',
        desc: 'Ấn "+" -> chọn loại nhắc nhở (Uống thuốc, Khám bệnh, Đo chỉ số), khung giờ uống, tần suất lặp và Ngày bắt đầu - Ngày kết thúc (dành cho đợt điều trị có thời hạn).',
      },
      {
        title: 'Xác nhận Tuân thủ & Báo thức Y tế',
        desc: 'Khi đến giờ, ứng dụng đổ chuông báo thức y tế và gửi thông báo. Bạn có thể ấn "✅ Đã uống / Hoàn thành" hoặc "Bỏ qua". Hệ thống tự động tổng hợp tỷ lệ tuân thủ uống thuốc trong báo cáo 30 ngày.',
      },
      {
        title: 'Vuốt để Hoàn thành nhanh',
        desc: 'Trên danh sách nhắc nhở hàng ngày, vuốt thẻ từ phải sang trái để đánh dấu hoàn thành nhanh chóng.',
      },
    ],
  },
  {
    id: 'ai',
    icon: '🤖',
    badge: 'Tab 5',
    title: '6. Trợ lý Bác sĩ AI 4.0 (RAG & Cận lâm sàng)',
    summary: 'Hỏi đáp y khoa cá nhân hóa theo hồ sơ bệnh lý của từng thành viên.',
    color: '#0D9488',
    bgColor: '#CCFBF1',
    steps: [
      {
        title: 'Tư vấn y khoa có ngữ cảnh (RAG)',
        desc: 'Đặt câu hỏi về triệu chứng, chế độ dinh dưỡng, cách dùng thuốc hoặc chỉ số xét nghiệm (men gan ALT/AST, mỡ máu, HbA1c...). AI tự động đối chiếu với bệnh nền và dị ứng của thành viên đang chọn.',
      },
      {
        title: 'Đính kèm ảnh Xét nghiệm / Đơn thuốc trong Chat',
        desc: 'Ấn biểu tượng "📷" cạnh ô nhập tin nhắn để gửi ảnh phiếu xét nghiệm hoặc toa thuốc cho Bác sĩ AI giải thích chi tiết từng chỉ số.',
      },
      {
        title: 'Nghe đọc giọng nói (Text-to-Speech)',
        desc: 'Ấn nút "🔊 Nghe đọc" dưới mỗi câu trả lời của Bác sĩ AI để phát âm thanh cho Ông/Bà nghe dễ dàng.',
      },
    ],
    tips: 'Lưu ý: Trợ lý AI được trang bị hàng rào bảo vệ y khoa (Medical Guardrail) — chỉ trả lời các vấn đề sức khỏe/y tế và luôn kèm khuyến cáo tham khảo ý kiến Bác sĩ chuyên khoa.',
  },
  {
    id: 'profile',
    icon: '👤',
    badge: 'Tab 6',
    title: '7. Hồ sơ Cá nhân, Cài đặt & Chế độ Người cao tuổi',
    summary: 'Tùy chỉnh giao diện chữ lớn (+30%) cho Ông/Bà và bảo mật tài khoản.',
    color: '#4F46E5',
    bgColor: '#E0E7FF',
    steps: [
      {
        title: 'Chế độ Người cao tuổi (Senior Mode)',
        desc: 'Tại tab "Cá nhân", bật công tắc "👵 Chế độ người cao tuổi" để phóng to toàn bộ cỡ chữ lên +30%, tăng độ tương phản và kích thước nút bấm giúp Ông/Bà dễ đọc.',
      },
      {
        title: 'Chế độ Nền tối (Dark Mode)',
        desc: 'Bật công tắc "🌙 Giao diện tối" để dịu mắt khi sử dụng vào ban đêm và tiết kiệm pin.',
      },
      {
        title: 'Cập nhật Hồ sơ Y tế Gốc',
        desc: 'Cập nhật Nhóm máu (A+, O+, B+...), Chiều cao, Cân nặng, Tiền sử dị ứng và Bệnh lý nền để AI và Thẻ cấp cứu SOS sử dụng chính xác.',
      },
    ],
  },
];
