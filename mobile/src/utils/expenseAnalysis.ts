import { MedicalExpense } from '../types';

/** Số tiền của một khoản chi. */
export const expenseAmount = (e: MedicalExpense): number => Number(e.total_amount ?? e.amount ?? 0) || 0;

/** Ngày chi dạng YYYY-MM-DD (không lệch múi giờ). */
export const expenseDateKey = (e: MedicalExpense): string => {
  const raw = String(e.expense_date || '');
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m && raw.length <= 10) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(raw);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const fmtVNDate = (key?: string | null): string => {
  if (!key) return '';
  const m = String(key).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m && String(key).length <= 10) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(String(key));
  if (isNaN(d.getTime())) return String(key);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

export const formatVND = (n: number): string => `${new Intl.NumberFormat('vi-VN').format(Math.round(n || 0))} đ`;

/** Rút gọn số tiền cho nhãn biểu đồ: 1,2tr; 850k. */
export const compactVND = (n: number): string => {
  if (!n) return '';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace('.', ',')}tr`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(Math.round(n));
};

const median = (xs: number[]): number => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export interface ExpenseFlag {
  level: 'warn' | 'danger';
  reason: string;
}

/**
 * Đánh dấu các khoản chi cần kiểm tra lại:
 * - có thể bị ghi trùng (cùng người, cùng ngày, cùng loại, cùng số tiền);
 * - cao bất thường so với mức thường gặp của cùng loại chi phí;
 * - số tiền bằng 0 hoặc ngày chi nằm ở tương lai.
 */
export const detectExpenseFlags = (list: MedicalExpense[]): Record<string, ExpenseFlag[]> => {
  const flags: Record<string, ExpenseFlag[]> = {};
  const add = (id: string, f: ExpenseFlag) => {
    (flags[id] = flags[id] || []).push(f);
  };
  const todayKey = expenseDateKey({ expense_date: new Date().toISOString() } as MedicalExpense);

  const dupMap = new Map<string, MedicalExpense[]>();
  const byCategory = new Map<string, number[]>();
  list.forEach((e) => {
    const amt = expenseAmount(e);
    const cat = e.category || 'Khác';
    const key = `${e.family_member_id}|${expenseDateKey(e)}|${cat}|${amt}`;
    dupMap.set(key, [...(dupMap.get(key) || []), e]);
    if (amt > 0) byCategory.set(cat, [...(byCategory.get(cat) || []), amt]);
  });

  dupMap.forEach((items) => {
    if (items.length < 2) return;
    // Hai khoản cùng một bệnh án là các mục khác nhau của cùng lần khám, không coi là trùng
    const recordIds = new Set(items.map((x) => x.medical_record_id || `own-${x.id}`));
    if (recordIds.size < 2) return;
    items.forEach((x) => add(x.id, { level: 'warn', reason: `Có thể bị ghi trùng (${items.length} khoản giống nhau cùng ngày)` }));
  });

  list.forEach((e) => {
    const amt = expenseAmount(e);
    const cat = e.category || 'Khác';
    if (amt <= 0) add(e.id, { level: 'warn', reason: 'Số tiền bằng 0, cần nhập lại số tiền' });
    const key = expenseDateKey(e);
    if (key && key > todayKey) add(e.id, { level: 'warn', reason: 'Ngày chi nằm ở tương lai' });
    const peers = byCategory.get(cat) || [];
    if (peers.length >= 3 && amt > 0) {
      const med = median(peers);
      if (med > 0 && amt >= med * 3) {
        add(e.id, {
          level: 'danger',
          reason: `Cao gấp ${(amt / med).toFixed(1).replace('.', ',')} lần mức thường gặp của loại "${cat}" (${formatVND(med)})`,
        });
      }
    }
  });
  return flags;
};

/** Một lần khám (bệnh án) hoặc một khoản chi lẻ không gắn bệnh án. */
export interface VisitGroup {
  key: string;
  recordId: string | null;
  memberId: string;
  memberName?: string;
  date: string;
  title: string;
  facility?: string | null;
  total: number;
  items: MedicalExpense[];
}

export const groupByVisit = (list: MedicalExpense[]): VisitGroup[] => {
  const map = new Map<string, VisitGroup>();
  list.forEach((e) => {
    const key = e.medical_record_id ? `rec-${e.medical_record_id}` : `exp-${e.id}`;
    const g =
      map.get(key) ||
      ({
        key,
        recordId: e.medical_record_id || null,
        memberId: e.family_member_id,
        memberName: e.member_name,
        date: e.record_date ? expenseDateKey({ expense_date: e.record_date } as MedicalExpense) : expenseDateKey(e),
        title: e.medical_record_id
          ? e.record_diagnosis || e.record_reason || 'Lần khám'
          : e.notes || e.category || 'Khoản chi',
        facility: e.record_facility,
        total: 0,
        items: [],
      } as VisitGroup);
    g.total += expenseAmount(e);
    g.items.push(e);
    map.set(key, g);
  });
  return Array.from(map.values()).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
};
