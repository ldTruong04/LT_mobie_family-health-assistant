import { LabResultItem } from '../types';

/**
 * Các chỉ số xét nghiệm hay gặp trên phiếu kết quả ở Việt Nam (khoảng tham chiếu người lớn phổ biến).
 * Dùng để thêm nhanh khi nhập tay; người dùng vẫn sửa được theo đúng phiếu của cơ sở xét nghiệm.
 */
export const COMMON_LAB_TESTS: { group: string; tests: Omit<LabResultItem, 'value'>[] }[] = [
  {
    group: 'Đường huyết',
    tests: [
      { testName: 'Glucose (đói)', unit: 'mmol/L', referenceRange: '3.9 - 6.4' },
      { testName: 'HbA1c', unit: '%', referenceRange: '4.0 - 6.0' },
    ],
  },
  {
    group: 'Mỡ máu',
    tests: [
      { testName: 'Cholesterol toàn phần', unit: 'mmol/L', referenceRange: '< 5.2' },
      { testName: 'Triglyceride', unit: 'mmol/L', referenceRange: '< 1.7' },
      { testName: 'HDL-C', unit: 'mmol/L', referenceRange: '> 1.0' },
      { testName: 'LDL-C', unit: 'mmol/L', referenceRange: '< 3.4' },
    ],
  },
  {
    group: 'Gan - Thận',
    tests: [
      { testName: 'AST (GOT)', unit: 'U/L', referenceRange: '< 40' },
      { testName: 'ALT (GPT)', unit: 'U/L', referenceRange: '< 40' },
      { testName: 'Ure', unit: 'mmol/L', referenceRange: '2.5 - 7.5' },
      { testName: 'Creatinin', unit: 'µmol/L', referenceRange: '62 - 106' },
      { testName: 'Acid uric', unit: 'µmol/L', referenceRange: '200 - 420' },
    ],
  },
  {
    group: 'Công thức máu',
    tests: [
      { testName: 'Hồng cầu (RBC)', unit: 'T/L', referenceRange: '3.8 - 5.5' },
      { testName: 'Hemoglobin (HGB)', unit: 'g/L', referenceRange: '120 - 170' },
      { testName: 'Bạch cầu (WBC)', unit: 'G/L', referenceRange: '4.0 - 10.0' },
      { testName: 'Tiểu cầu (PLT)', unit: 'G/L', referenceRange: '150 - 400' },
    ],
  },
];

/** Tự tính cờ Cao/Thấp từ khoảng tham chiếu dạng "3.9 - 6.4", "< 3.4", "> 1.0" (cùng quy tắc với backend) */
export const computeLabFlag = (value?: string, referenceRange?: string): 'high' | 'low' | 'normal' | null => {
  const val = Number(String(value || '').replace(',', '.').replace(/[^\d.\-]/g, ''));
  if (!value || !Number.isFinite(val) || !referenceRange) return null;
  const r = referenceRange.replace(/,/g, '.').replace(/\s+/g, '');
  const range = r.match(/^(-?\d+(?:\.\d+)?)[-–~](-?\d+(?:\.\d+)?)/);
  if (range) {
    const lo = Number(range[1]);
    const hi = Number(range[2]);
    return val < lo ? 'low' : val > hi ? 'high' : 'normal';
  }
  const lt = r.match(/^(?:<|≤|<=)(-?\d+(?:\.\d+)?)/);
  if (lt) return val > Number(lt[1]) ? 'high' : 'normal';
  const gt = r.match(/^(?:>|≥|>=)(-?\d+(?:\.\d+)?)/);
  if (gt) return val < Number(gt[1]) ? 'low' : 'normal';
  return null;
};

export const labFlagLabel = (flag?: string | null) => (flag === 'high' ? '↑ Cao' : flag === 'low' ? '↓ Thấp' : '');
