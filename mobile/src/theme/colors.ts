export const colors = {
  // Thương hiệu chủ đạo & Phụ trợ (Xanh lá đậm y tế #129477)
  primary: '#129477',       // Xanh lá đậm y tế sức khỏe
  primaryDark: '#0e745d',   // Darker shade for active state
  primaryLight: '#E6F4F1',  // Xanh nhạt nền badge/card accent
  secondary: '#0D9488',     // Xanh ngọc lam bổ trợ (Teal accent)
  secondaryLight: '#F0FDFA',

  // Mức độ cảnh báo chỉ số sinh hiệu (Health Alert System)
  statusNormal: '#10B981',    // Xanh lá: Chỉ số an toàn
  statusNormalBg: '#D1FAE5',
  statusWarning: '#F59E0B',   // Vàng: Cần lưu ý theo dõi
  statusWarningBg: '#FEF3C7',
  statusDanger: '#EF4444',    // Đỏ: Vượt ngưỡng nguy hiểm
  statusDangerBg: '#FEE2E2',

  // Nền ứng dụng & Thẻ Bề mặt (Figma background & surface tokens)
  background: '#F8FAFC',       // Nền sáng ứng dụng
  surface: '#FFFFFF',          // Nền thẻ Card / Popup / Modal
  surfaceSecondary: '#F1F5F9', // Nền thẻ phụ
  border: '#E2E8F0',           // Đường viền ngăn cách

  // Màu chữ & Typography
  textPrimary: '#0F172A',   // Chữ tiêu đề chính (Dark Slate)
  textSecondary: '#475569', // Chữ mô tả / Phụ đề
  textMuted: '#94A3B8',     // Chữ ghi chú / Placeholder
  textInverted: '#FFFFFF',  // Chữ trắng trên nền tối

  // Màu trạng thái hệ thống
  error: '#DC2626',
  success: '#059669',
  info: '#0284C7',
};

export const darkColors: typeof colors = {
  // Thương hiệu chủ đạo & Phụ trợ
  primary: '#14B896',
  primaryDark: '#0F9478',
  primaryLight: '#133831',
  secondary: '#2DD4BF',
  secondaryLight: '#112E2C',

  // Mức độ cảnh báo chỉ số sinh hiệu
  statusNormal: '#34D399',
  statusNormalBg: '#064E3B',
  statusWarning: '#FBBF24',
  statusWarningBg: '#451A03',
  statusDanger: '#F87171',
  statusDangerBg: '#450A0A',

  // Nền ứng dụng & Thẻ bề mặt (Dark Slate)
  background: '#0F172A',
  surface: '#1E293B',
  surfaceSecondary: '#334155',
  border: '#334155',

  // Màu chữ & Typography
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  textInverted: '#0F172A',

  // Màu trạng thái hệ thống
  error: '#F87171',
  success: '#34D399',
  info: '#38BDF8',
};