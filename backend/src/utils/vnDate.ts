/**
 * Định dạng ngày theo chuẩn Việt Nam (ngày/tháng/năm) cho mọi chữ hiển thị cho người dùng.
 * Dữ liệu lưu và trao đổi qua API vẫn dùng dạng YYYY-MM-DD.
 */
const VN_OFFSET_MS = 7 * 3600 * 1000;

/** Khóa ngày YYYY-MM-DD theo giờ Việt Nam (tránh lệch 1 ngày khi đổi múi giờ). */
export const toVNDateKey = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null;
    return new Date(v.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
  }
  const s = String(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
};

/** dd/mm/yyyy — dùng khi ghép ngày vào câu chữ hoặc ngữ cảnh gửi cho AI. */
export const formatVNDate = (v: unknown): string => {
  const key = toVNDateKey(v);
  if (!key) return '';
  const [y, m, d] = key.split('-');
  return `${d}/${m}/${y}`;
};

/** Đổi mọi ngày dạng YYYY-MM-DD (hoặc YYYY/MM/DD) trong đoạn văn thành dd/mm/yyyy. */
export const vnDatesInText = (text: string): string =>
  typeof text === 'string'
    ? text.replace(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/g, (_s, y, m, d) => `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`)
    : text;

/** Quy tắc thêm vào lời nhắc hệ thống của các tác vụ AI sinh văn bản. */
export const VN_DATE_RULE = 'Khi viết ngày tháng, luôn dùng định dạng ngày/tháng/năm, ví dụ 25/11/2026; không viết dạng năm-tháng-ngày.';
