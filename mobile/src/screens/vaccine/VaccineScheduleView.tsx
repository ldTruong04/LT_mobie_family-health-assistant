import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TouchableWithoutFeedback,
  TextInput,
  Modal,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';

// Helper tính ngày dự kiến từ ngày mốc
const calcDateFromBase = (baseDateStr: string, months: number, days = 0) => {
  if (!baseDateStr) return '';
  const [y, m, d] = baseDateStr.slice(0, 10).split('-').map(Number);
  const targetMonth = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0)).getUTCDate();
  const dayOfMonth = Math.min(d, lastDay);
  const res = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth(), dayOfMonth + days));
  return res.toISOString().slice(0, 10);
};

const INTERVAL_OPTIONS: { label: string; value: number | null }[] = [
  { label: 'Theo khuyến cáo', value: null },
  { label: '1 tuần', value: 7 },
  { label: '2 tuần', value: 14 },
  { label: '4 tuần', value: 28 },
  { label: '2 tháng', value: 60 },
  { label: '6 tháng', value: 180 },
  { label: '1 năm', value: 365 },
];

const showAppAlert = (title: string, message: string) => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}\n${message}`);
  } else {
    Alert.alert(title, message);
  }
};

import { vaccineService, VaccineDiseaseInfo } from '../../api/vaccine.service';
import { familyService } from '../../api/family.service';
import { VaccineScheduleItem, RootStackParamList } from '../../types';
import { BirthDateInputModal } from './BirthDateInputModal';
import { AddDoseForDiseaseModal } from './AddDoseForDiseaseModal';
import { VaccineTrackingModal, TrackingDisease } from './VaccineTrackingModal';
import { useFamily } from '../../context/FamilyContext';
import { confirmDialog } from '../../utils/confirmDialog';
import {
  addDaysIso,
  findVaccineIntervalRule,
  formatIntervalDays,
  getMinIntervalDays,
  getRecommendedIntervalDays,
} from './vaccineIntervalRules';
import { CalendarPicker } from '../../components/common/CalendarPicker';
import { requestLocalNotificationPermission, syncVaccineReminders } from '../../utils/notifications';

import { AppIcon, withIcons } from '../../components/common/AppIcon';
interface VaccineScheduleViewProps {
  memberId: string;
  memberName: string;
  canEdit?: boolean;
}

// Helper format date DD/MM/YYYY
const formatVNDate = (value?: string): string => {
  if (!value) return '';
  const clean = value.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return value;
};

function getSingleDiseaseNames(value: string): string[] {
  const normalized = value.replace(/\([^)]*\)/g, '').trim();
  if (/não mô cầu/i.test(normalized)) {
    if (/nhóm B\s+và\s+C/i.test(normalized)) return ['Bệnh do não mô cầu nhóm B và C'];
    if (/nhóm A,\s*C,\s*W,\s*Y/i.test(normalized)) return ['Bệnh do não mô cầu các nhóm A, C, W và Y'];
    return ['Bệnh do não mô cầu'];
  }
  if (/viêm gan A\s+và\s+B/i.test(normalized)) return ['Viêm gan siêu vi A', 'Viêm gan siêu vi B'];
  const fullNames: Record<string, string> = {
    'lao': 'Bệnh lao',
    'viêm gan b': 'Viêm gan siêu vi B',
    'viêm gan a': 'Viêm gan siêu vi A',
    'hib': 'Bệnh do vi khuẩn Haemophilus influenzae type b (Hib)',
    'bệnh do hib': 'Bệnh do vi khuẩn Haemophilus influenzae type b (Hib)',
    'bệnh do phế cầu': 'Bệnh do vi khuẩn phế cầu',
    'bệnh do hpv': 'Nhiễm vi rút papilloma ở người (HPV)',
    'sởi': 'Bệnh sởi',
    'bại liệt': 'Bệnh bại liệt (Polio)',
    'bạch hầu': 'Bạch hầu - Ho gà - Uốn ván',
    'uốn ván': 'Bạch hầu - Ho gà - Uốn ván',
    'ho gà': 'Bạch hầu - Ho gà - Uốn ván',
    'cúm': 'Cúm mùa',
    'thủy đậu': 'Bệnh thủy đậu (Trái rạ)',
    'viêm não nhật bản': 'Viêm não Nhật Bản',
    'quai bị': 'Sởi - Quai bị - Rubella',
    'rubella': 'Sởi - Quai bị - Rubella',
    'zona': 'Bệnh zona thần kinh',
    'dại': 'Bệnh dại',
  };
  return [...new Set(normalized.split(/,|\s+và\s+/i).map((d) => {
    const name = d.trim();
    return fullNames[name.toLocaleLowerCase('vi')] || name;
  }).filter(Boolean))];
}

function isNonFixedAgeDisease(disease?: string, group?: string): boolean {
  const d = (disease || '').toLowerCase();
  const g = (group || '').toLowerCase();
  return (
    d.includes('dại') ||
    d.includes('thương hàn') ||
    d.includes('bệnh tả') ||
    d.includes('tả') ||
    g.includes('phơi nhiễm') ||
    g.includes('chỉ định')
  );
}

function getAgeOnlyLabel(group?: string, months?: number, disease?: string): string {
  const source = group || '';
  if (isNonFixedAgeDisease(disease, source)) {
    return 'Khi có chỉ định / phơi nhiễm';
  }
  if (/sơ sinh/i.test(source)) return 'Sơ sinh';
  const match = source.match(/(?:từ|trên|dưới)\s+\d+\s*(?:(?:đến|[–-])\s*(?:dưới\s+)?\d+\s*)?(?:tuần|tháng|tuổi)|\d+\s*(?:(?:đến|[–-])\s*(?:dưới\s+)?\d+\s*)?(?:tuần|tháng|tuổi)/i);
  if (match) return match[0].replace(/\s+/g, ' ').trim();
  if (months === 0) return 'Sơ sinh';
  if (months === undefined) return 'Theo lịch bác sĩ';
  if (months < 12) return `${months} tháng`;
  const years = Math.floor(months / 12);
  const remainder = months % 12;
  return remainder ? `${years} tuổi ${remainder} tháng` : `${years} tuổi`;
}

// Helper định dạng tên mũi tiêm đơn giản & đồng nhất: Mũi 2 (ghi chú ví dụ như 1 năm sau mũi 1)
function formatCleanDoseTitle(item: any): string {
  const isBirth =
    (item as any).isBirthDose ||
    (item.dose_name && /sơ sinh/i.test(item.dose_name)) ||
    item.dose_order === 0;

  let baseTitle = isBirth ? 'Liều sơ sinh' : `Mũi ${item.dose_order || 1}`;

  // Lấy ghi chú bổ sung trong ngoặc đơn hoặc khoảng thời gian nếu có
  let extraNote = '';
  if (item.dose_name) {
    const parenMatch = item.dose_name.match(/\((.*?)\)/);
    if (parenMatch) {
      extraNote = parenMatch[1].trim();
    } else {
      const cleaned = item.dose_name.replace(/^(mũi|liều)\s*\d+\s*:?\s*/i, '').trim();
      if (
        cleaned &&
        !/^(mũi|liều)\s*\d+$/i.test(cleaned) &&
        cleaned.toLowerCase() !== (item.vaccine_name || '').toLowerCase() &&
        cleaned.toLowerCase() !== (item.disease_prevented || '').toLowerCase()
      ) {
        extraNote = cleaned;
      }
    }
  }

  if (!extraNote && item.recurrence_months) {
    extraNote = `Nhắc lại mỗi ${item.recurrence_months >= 12 ? `${Math.round(item.recurrence_months / 12)} năm` : `${item.recurrence_months} tháng`}`;
  } else if (!extraNote && item.notes && item.notes.length < 35 && !/đã tiêm|bình thường|hệ thống/i.test(item.notes)) {
    extraNote = item.notes.trim();
  }

  return extraNote ? `${baseTitle} (${extraNote})` : baseTitle;
}

// Helper thông tin phác đồ chuẩn & khoảng cách giữa các mũi
function getStandardScheduleInfo(diseaseName: string, totalDoses: number): {
  doseCountText: string;
  intervalText: string;
} {
  const norm = diseaseName.toLowerCase();
  if (norm.includes('lao')) {
    return {
      doseCountText: 'Phác đồ 1 mũi duy nhất',
      intervalText: 'Tiêm càng sớm càng tốt trong vòng 30 ngày đầu sau sinh.',
    };
  }
  if (norm.includes('viêm gan b')) {
    return {
      doseCountText: `Phác đồ chuẩn ${totalDoses || 4} mũi`,
      intervalText: 'Mũi sơ sinh (trong 24h đầu) ➔ Mũi 2 (cách 1 tháng) ➔ Mũi 3 (cách 1 tháng) ➔ Mũi nhắc (cách 6-12 tháng).',
    };
  }
  if (norm.includes('phế cầu')) {
    return {
      doseCountText: `Phác đồ chuẩn ${totalDoses || 4} mũi (3 mũi cơ bản + 1 mũi nhắc)`,
      intervalText: 'Mũi 1, 2, 3 cách nhau tối thiểu 1 tháng. Mũi nhắc lại cách mũi 3 tối thiểu 6 tháng.',
    };
  }
  if (norm.includes('rota')) {
    return {
      doseCountText: `Phác đồ ${totalDoses || 2} - 3 liều uống`,
      intervalText: 'Liều 1 lúc 6 tuần tuổi. Liều 2 cách liều 1 tối thiểu 4 tuần. Hoàn thành trước 6-8 tháng tuổi.',
    };
  }
  if (norm.includes('sởi') || norm.includes('quai bị') || norm.includes('rubella')) {
    return {
      doseCountText: `Phác đồ chuẩn ${totalDoses || 2} mũi`,
      intervalText: 'Mũi 1 lúc 9-12 tháng tuổi. Mũi 2 cách mũi 1 tối thiểu 1-3 tháng (hoặc lúc 4-6 tuổi).',
    };
  }
  if (norm.includes('viêm não')) {
    return {
      doseCountText: `Phác đồ chuẩn ${totalDoses || 3} mũi`,
      intervalText: 'Mũi 1 lúc 1 tuổi ➔ Mũi 2 (cách 1-2 tuần) ➔ Mũi 3 (cách 1 năm sau mũi 2).',
    };
  }
  if (norm.includes('thủy đậu')) {
    return {
      doseCountText: `Phác đồ chuẩn ${totalDoses || 2} mũi`,
      intervalText: 'Mũi 1 từ 9 tháng hoặc 12 tháng ➔ Mũi 2 cách mũi 1 tối thiểu 1-3 tháng.',
    };
  }
  if (norm.includes('hpv')) {
    return {
      doseCountText: `Phác đồ chuẩn ${totalDoses || 3} mũi (0-2-6 tháng)`,
      intervalText: 'Mũi 1: Lần đầu ➔ Mũi 2: Cách 1-2 tháng ➔ Mũi 3: Cách mũi 2 là 4 tháng.',
    };
  }
  if (norm.includes('cúm')) {
    return {
      doseCountText: 'Tiêm nhắc định kỳ 1 mũi mỗi năm',
      intervalText: 'Tiêm nhắc hàng năm trước mùa đông xuân hoặc trước khi dịch hô hấp bùng phát.',
    };
  }
  if (norm.includes('zona')) {
    return {
      doseCountText: 'Phác đồ 2 mũi (Shingrix)',
      intervalText: 'Mũi 1 từ 50 tuổi. Mũi 2 cách mũi 1 từ 2 đến 6 tháng. Bảo vệ hiệu quả trên 90%.',
    };
  }
  if (norm.includes('uốn ván') || norm.includes('bạch hầu') || norm.includes('ho gà')) {
    return {
      doseCountText: `Phác đồ cơ bản ${totalDoses || 3} mũi`,
      intervalText: 'Các mũi cơ bản cách nhau tối thiểu 1 tháng. Nhắc lại lúc 4-6 tuổi và mỗi 10 năm/lần.',
    };
  }
  return {
    doseCountText: `Phác đồ chuẩn ${totalDoses || 1} mũi`,
    intervalText: 'Khoảng cách giữa các mũi liên tiếp tối thiểu từ 1 đến 6 tháng theo phác đồ chỉ định của bác sĩ.',
  };
}

const AGE_FILTER_OPTIONS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'upcoming_year', label: 'Mũi tiêm đã đến' },
  { id: 'infant', label: '0 - 12 tháng' },
  { id: 'toddler', label: '1 - 6 tuổi' },
  { id: 'teen', label: '7 - 18 tuổi' },
  { id: 'adult', label: '19 - 49 tuổi' },
  { id: 'senior', label: 'Trên 50 tuổi' },
];

export const VaccineScheduleView: React.FC<VaccineScheduleViewProps> = ({
  memberId,
  memberName,
  canEdit = true,
}) => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [schedules, setSchedules] = useState<VaccineScheduleItem[]>([]);
  const [catalogTemplates, setCatalogTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [generating, setGenerating] = useState<boolean>(false);
  const [hasProfile, setHasProfile] = useState<boolean>(false);
  const [showBirthDateModal, setShowBirthDateModal] = useState<boolean>(false);
  const [needsBirthDate, setNeedsBirthDate] = useState<boolean>(false);
  const [suggestedBirthDate, setSuggestedBirthDate] = useState<string | undefined>();
  const [hiddenDiseases, setHiddenDiseases] = useState<string[]>([]);
  const [showTrackingModal, setShowTrackingModal] = useState(false);
  const [trackingFirstSetup, setTrackingFirstSetup] = useState(false);
  const [diseaseInfoMap, setDiseaseInfoMap] = useState<Record<string, VaccineDiseaseInfo>>({});

  // Filter & Accordion states
  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [showFilterPicker, setShowFilterPicker] = useState<boolean>(false);
  const [expandedDisease, setExpandedDisease] = useState<string | null>(null);
  const [expandedInfo, setExpandedInfo] = useState<Record<string, boolean>>({});
  const [addDoseDisease, setAddDoseDisease] = useState<string | null>(null);

  // Add custom protocol modal
  const [showAddCustomModal, setShowAddCustomModal] = useState(false);
  const [showCustomDatePicker, setShowCustomDatePicker] = useState(false);
  const [customVaccineName, setCustomVaccineName] = useState('');
  const [customDoseCount, setCustomDoseCount] = useState<number>(1);
  const [customIsCompleted, setCustomIsCompleted] = useState<boolean>(false);
  const [customScheduledDate, setCustomScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [customAdministeredDate, setCustomAdministeredDate] = useState('');
  const [customLocation, setCustomLocation] = useState('');
  const [customBatch, setCustomBatch] = useState('');
  const [customNotes, setCustomNotes] = useState('');
  // Danh sách ngày cụ thể và trạng thái đã tiêm cho từng mũi khi thêm phác đồ mới
  const [customDosesList, setCustomDosesList] = useState<{ date: string; completed: boolean }[]>(() => [
    { date: new Date().toISOString().slice(0, 10), completed: false },
  ]);
  const [editingCustomDoseIdx, setEditingCustomDoseIdx] = useState<number | null>(null);
  // Thành viên khác cùng áp dụng phác đồ mới (chỉ trưởng nhóm, phó nhóm)
  const { families, currentUserRole } = useFamily();
  const canApplyToMany = currentUserRole === 'owner' || currentUserRole === 'deputy';
  const memberFamilyId = useMemo(() => families.find((f) => f.member_id === memberId)?.family_id, [families, memberId]);
  const otherMembers = useMemo(
    () => families.filter((f) => f.family_id === memberFamilyId && f.member_id !== memberId),
    [families, memberFamilyId, memberId]
  );
  const [customExtraMemberIds, setCustomExtraMemberIds] = useState<string[]>([]);
  const toggleCustomMember = (id: string) =>
    setCustomExtraMemberIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const customApplyToAll = otherMembers.length > 0 && customExtraMemberIds.length === otherMembers.length;
  const [savingCustom, setSavingCustom] = useState(false);
  // Khoảng cách giữa các mũi của phác đồ mới (null = tự động theo khuyến cáo của loại vắc-xin)
  const [customIntervalDays, setCustomIntervalDays] = useState<number | null>(null);
  const [customIntervalInput, setCustomIntervalInput] = useState('');
  const customRule = useMemo(() => findVaccineIntervalRule(customVaccineName), [customVaccineName]);
  const customMinInterval = getMinIntervalDays(customRule, 1);

  // Tự động đồng bộ mảng customDosesList theo số lượng mũi customDoseCount người dùng nhập
  useEffect(() => {
    const count = Math.max(1, Math.min(20, Number(customDoseCount) || 1));
    setCustomDosesList((prev) => {
      if (prev.length === count) return prev;
      if (prev.length > count) return prev.slice(0, count);
      const next = [...prev];
      const todayIso = new Date().toISOString().slice(0, 10);
      while (next.length < count) {
        const idx = next.length;
        const prevDate = next[idx - 1]?.date || customScheduledDate || todayIso;
        const gap = getRecommendedIntervalDays(customRule, idx);
        next.push({
          date: idx === 0 ? (customScheduledDate || todayIso) : addDaysIso(prevDate, gap),
          completed: false,
        });
      }
      return next;
    });
  }, [customDoseCount, customRule, customScheduledDate]);

  // Lịch dự kiến các mũi của phác đồ mới
  const customDosePlan = useMemo(() => {
    const count = Math.max(1, Math.min(20, Number(customDoseCount) || 1));
    const todayIso = new Date().toISOString().slice(0, 10);
    return Array.from({ length: count }, (_, i) => customDosesList[i]?.date || customScheduledDate || todayIso);
  }, [customDoseCount, customDosesList, customScheduledDate]);

  // Modal điền thông tin chi tiết mũi tiêm (Tên vắc-xin, số lô, cơ sở, ngày, ghi chú)
  const [selectedDoseItem, setSelectedDoseItem] = useState<VaccineScheduleItem | null>(null);
  const [doseModalVaccineName, setDoseModalVaccineName] = useState<string>('');
  const [doseModalBatch, setDoseModalBatch] = useState<string>('');
  const [doseModalLocation, setDoseModalLocation] = useState<string>('');
  const [doseModalDate, setDoseModalDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [doseModalNotes, setDoseModalNotes] = useState<string>('');
  const [showDoseDatePicker, setShowDoseDatePicker] = useState<boolean>(false);
  const [submittingDoseAction, setSubmittingDoseAction] = useState<boolean>(false);

  // Load disease metadata from backend
  useEffect(() => {
    vaccineService.getDiseaseInfo().then((diseases) => {
      const map: Record<string, VaccineDiseaseInfo> = {};
      diseases.forEach((d) => {
        map[d.disease_key] = d;
        map[d.disease_key.toLowerCase()] = d;
      });
      setDiseaseInfoMap(map);
    }).catch(() => { });
  }, []);

  // Tính tuổi hiện tại chi tiết của thành viên
  const memberAgeInfo = useMemo(() => {
    if (!suggestedBirthDate) return null;
    const dob = new Date(suggestedBirthDate);
    if (isNaN(dob.getTime())) return null;
    const now = new Date();

    let months = (now.getFullYear() - dob.getFullYear()) * 12 + (now.getMonth() - dob.getMonth());
    if (now.getDate() < dob.getDate()) {
      months = Math.max(0, months - 1);
    }
    const years = Math.floor(months / 12);
    const remMonths = months % 12;

    const diffMs = now.getTime() - dob.getTime();
    const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    let ageDisplay = '';
    if (years === 0) {
      if (months === 0) {
        ageDisplay = `${days} ngày tuổi`;
      } else {
        ageDisplay = `${months} tháng tuổi`;
      }
    } else if (years < 6) {
      ageDisplay = remMonths > 0 ? `${years} tuổi ${remMonths} tháng` : `${years} tuổi`;
    } else {
      ageDisplay = `${years} tuổi`;
    }

    return {
      dob,
      dobFormatted: formatVNDate(suggestedBirthDate),
      months,
      years,
      days,
      ageDisplay,
    };
  }, [suggestedBirthDate]);

  // Deduplicate doses within the same disease to avoid duplicate dose 1 or conflicting brands
  const deduplicateDiseaseDoses = useCallback((items: VaccineScheduleItem[]) => {
    const normalized = items.map((it) => {
      const isBirth =
        (it.dose_name && /sơ sinh/i.test(it.dose_name)) ||
        (it.target_age_group && /sơ sinh/i.test(it.target_age_group)) ||
        (it.vaccine_name && /sơ sinh/i.test(it.vaccine_name));
      return {
        ...it,
        isBirthDose: Boolean(isBirth),
        effectiveDoseOrder: isBirth ? 0 : (Number(it.dose_order) || 1),
      };
    });

    const byOrder = new Map<number, typeof normalized>();
    normalized.forEach((it) => {
      const ord = it.effectiveDoseOrder;
      if (!byOrder.has(ord)) byOrder.set(ord, []);
      byOrder.get(ord)!.push(it);
    });

    const deduped: typeof normalized = [];
    const sortedOrders = [...byOrder.keys()].sort((a, b) => a - b);

    for (const ord of sortedOrders) {
      const candidates = byOrder.get(ord)!;
      const completedCandidate = candidates.find((c) => c.status === 'completed');
      if (completedCandidate) {
        deduped.push(completedCandidate);
        continue;
      }

      const skippedCandidate = candidates.find((c) => c.status === 'skipped');
      if (skippedCandidate) {
        deduped.push(skippedCandidate);
        continue;
      }

      const standardCandidate = candidates.find(
        (c) =>
          !(c.target_age_group || '').toLowerCase().includes('dịch vụ') &&
          !(c.target_age_group || '').toLowerCase().includes('thay thế')
      );
      if (standardCandidate) {
        deduped.push(standardCandidate);
      } else {
        deduped.push(candidates[0]);
      }
    }

    return deduped;
  }, []);

  // Toàn bộ danh mục mũi tiêm trọn đời đồng nhất từ database catalog cho mọi thành viên
  const allLifetimeVaccines = useMemo(() => {
    // Nếu thành viên chưa tạo hồ sơ tiêm chủng, không hiển thị danh sách các mũi tiêm mẫu
    if (!hasProfile) {
      return [];
    }

    if (!catalogTemplates || catalogTemplates.length === 0) {
      return schedules;
    }

    // Helper tính ngày dự kiến từ ngày sinh
    const calcScheduledDate = (months: number, days = 0) => {
      if (!suggestedBirthDate) return '';
      const [y, m, d] = suggestedBirthDate.slice(0, 10).split('-').map(Number);
      const targetMonth = new Date(Date.UTC(y, m - 1 + months, 1));
      const lastDay = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0)).getUTCDate();
      const dayOfMonth = Math.min(d, lastDay);
      const res = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth(), dayOfMonth + days));
      return res.toISOString().slice(0, 10);
    };



    // Ánh xạ từng template trong catalog với trạng thái thực tế của thành viên
    const mappedCatalogItems: VaccineScheduleItem[] = catalogTemplates.map((t) => {
      const nonFixed = isNonFixedAgeDisease(t.disease_name || t.disease, t.target_age_group || t.ageGroup);
      const tDis = (t.disease_name || t.disease || '').toLowerCase().trim();
      const doseOrder = Number(t.dose_order || t.doseOrder || 1);

      // Tìm xem mũi 1 của bệnh này đã được ghi nhận tiêm hoàn thành hay chưa
      const dose1OfDisease = schedules.find((s) => {
        const sDis = (s.disease_prevented || s.vaccine_name || '').toLowerCase().trim();
        return (
          (sDis === tDis || sDis.includes(tDis) || tDis.includes(sDis)) &&
          Number(s.dose_order) === 1 &&
          s.status === 'completed' &&
          Boolean(s.administered_date)
        );
      });
      const isDose1Completed = Boolean(dose1OfDisease);

      // Tính ngày khuyến nghị:
      // - Mũi 1: Tính dựa trên mốc tuổi/ngày sinh
      // - Mũi tiếp theo (dose > 1): CHỈ CÓ ngày khuyến nghị khi mũi 1 ĐÃ TIÊM
      let computedScheduledDate = '';
      if (doseOrder === 1) {
        computedScheduledDate = nonFixed ? '' : calcScheduledDate(t.target_age_months ?? t.ageMonths ?? 0, t.target_age_days ?? t.ageDays ?? 0);
      } else if (isDose1Completed && dose1OfDisease?.administered_date) {
        const dose1Months = dose1OfDisease.target_age_months ?? 0;
        const currentMonths = t.target_age_months ?? t.ageMonths ?? 0;
        const intervalMonths = Math.max(1, currentMonths - dose1Months);
        computedScheduledDate = nonFixed ? '' : calcDateFromBase(dose1OfDisease.administered_date, intervalMonths, t.target_age_days ?? t.ageDays ?? 0);
      }

      // Tìm xem thành viên đã có ghi nhận mũi này chưa
      const matched = schedules.find((s) => {
        if (s.catalog_template_id && s.catalog_template_id === t.id) return true;
        const sDis = (s.disease_prevented || s.vaccine_name || '').toLowerCase().trim();
        return sDis === tDis && Number(s.dose_order) === Number(t.dose_order);
      });

      if (matched) {
        const isMatchedDone = matched.status === 'completed';
        const finalScheduledDate = isMatchedDone
          ? (matched.scheduled_date || '')
          : (nonFixed ? '' : (doseOrder > 1 && !isDose1Completed ? '' : (matched.scheduled_date || computedScheduledDate)));

        return {
          ...matched,
          disease_prevented: matched.disease_prevented || t.disease_name || t.disease,
          vaccine_name: matched.vaccine_name || t.disease_name || t.disease,
          dose_name: matched.dose_name || t.dose_name || t.doseName,
          target_age_months: matched.target_age_months ?? t.target_age_months ?? t.ageMonths,
          target_age_group: matched.target_age_group || t.target_age_group || t.ageGroup,
          scheduled_date: finalScheduledDate,
          catalog_template_id: t.id,
        };
      }

      // Chưa có trong schedules của thành viên -> tạo item mẫu đồng bộ từ database
      return {
        id: `catalog-${t.id}`,
        family_member_id: memberId,
        vaccine_name: t.disease_name || t.disease,
        disease_prevented: t.disease_name || t.disease,
        dose_order: doseOrder,
        dose_name: t.dose_name || t.doseName || `Mũi ${doseOrder}`,
        target_age_months: t.target_age_months ?? t.ageMonths ?? 0,
        target_age_group: t.target_age_group || t.ageGroup || '',
        scheduled_date: computedScheduledDate,
        status: 'scheduled' as const,
        advance_alert_days: t.advance_alert_days ?? t.advanceAlertDays ?? 7,
        catalog_template_id: t.id,
      };
    });

    // Thêm các mũi tiêm riêng tùy chỉnh (custom) của thành viên nếu có
    const customItems = schedules.filter(
      (s) => (s as any).is_custom || !catalogTemplates.some((t) => t.id === s.catalog_template_id)
    ).map((s) => {
      if (isNonFixedAgeDisease(s.disease_prevented || s.vaccine_name, s.target_age_group) && s.status !== 'completed') {
        return { ...s, scheduled_date: '' };
      }
      return s;
    });

    return [...mappedCatalogItems, ...customItems];
  }, [catalogTemplates, schedules, suggestedBirthDate, memberId, hasProfile]);

  // Khóa bệnh (tên bệnh riêng lẻ viết thường) người dùng đã bỏ theo dõi
  const hiddenSet = useMemo(() => new Set(hiddenDiseases.map((d) => d.toLocaleLowerCase('vi').trim())), [hiddenDiseases]);
  const isHiddenName = useCallback((name: string) => hiddenSet.has(name.toLocaleLowerCase('vi').trim()), [hiddenSet]);

  // Chỉ giữ mũi tiêm còn ít nhất một bệnh đang theo dõi (vắc-xin phối hợp phòng nhiều bệnh)
  const lifetimeVaccines = useMemo(
    () =>
      hiddenSet.size === 0
        ? allLifetimeVaccines
        : allLifetimeVaccines.filter((item) =>
            getSingleDiseaseNames(item.disease_prevented || item.vaccine_name).some((n) => !isHiddenName(n))
          ),
    [allLifetimeVaccines, hiddenSet, isHiddenName]
  );

  // Danh sách bệnh có thể tích chọn theo dõi: cùng cách gộp với các thẻ bệnh trên màn hình
  const trackingDiseases = useMemo<TrackingDisease[]>(() => {
    const map = new Map<string, { label: string; doses: number; ages: Set<string> }>();
    allLifetimeVaccines.forEach((item) => {
      getSingleDiseaseNames(item.disease_prevented || item.vaccine_name).forEach((name) => {
        const key = name.toLocaleLowerCase('vi').trim();
        if (!key) return;
        const cur = map.get(key) || { label: name, doses: 0, ages: new Set<string>() };
        cur.doses += 1;
        const age = getAgeOnlyLabel(item.target_age_group, item.target_age_months, name);
        if (age) cur.ages.add(age);
        map.set(key, cur);
      });
    });
    return Array.from(map.entries())
      .map(([key, v]) => ({
        key,
        label: v.label,
        hint: [`${v.doses} mũi`, Array.from(v.ages).slice(0, 3).join(', ')].filter(Boolean).join(' · '),
      }))
      .sort((x, y) => x.label.localeCompare(y.label, 'vi'));
  }, [allLifetimeVaccines]);

  const handleSaveTracking = async (hidden: string[]) => {
    try {
      const saved = await vaccineService.setTracking(memberId, hidden);
      setHiddenDiseases(saved);
      setShowTrackingModal(false);
      setTrackingFirstSetup(false);
      await fetchVaccines(false);
    } catch (e: any) {
      showAppAlert('Lỗi', e?.response?.data?.message || 'Không thể lưu danh sách mũi tiêm theo dõi.');
    }
  };

  // Phân tích các mũi tiêm trong năm dựa vào tuổi hiện tại từ danh mục trọn đời
  const upcomingYearAnalysis = useMemo(() => {
    if (!memberAgeInfo) {
      return {
        overdue: [],
        dueThisMonth: [],
        upcomingYear: [],
        annualBoosterNeeded: false,
        completedThisYear: [],
        totalActionRequired: 0,
      };
    }

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const thirtyDaysLater = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const thirtyDaysStr = thirtyDaysLater.toISOString().slice(0, 10);
    const oneYearLater = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
    const oneYearStr = oneYearLater.toISOString().slice(0, 10);

    const overdue: VaccineScheduleItem[] = [];
    const dueThisMonth: VaccineScheduleItem[] = [];
    const upcomingYear: VaccineScheduleItem[] = [];
    const completedThisYear: VaccineScheduleItem[] = [];

    lifetimeVaccines.forEach((item) => {
      if (item.status === 'skipped') {
        return;
      }
      const isCompleted = item.status === 'completed';
      const scheduled = item.scheduled_date ? item.scheduled_date.slice(0, 10) : '';
      const administered = item.administered_date ? item.administered_date.slice(0, 10) : '';
      const targetMonths = item.target_age_months ?? -1;

      if (isCompleted) {
        if (administered) {
          const admDate = new Date(administered);
          const diffDays = (now.getTime() - admDate.getTime()) / (1000 * 60 * 60 * 24);
          if (diffDays >= 0 && diffDays <= 365) {
            completedThisYear.push(item);
          }
        }
        return;
      }

      // Chưa tiêm: bỏ qua các bệnh không có độ tuổi tiêm cố định (chỉ tiêm khi có chỉ định/phơi nhiễm như bệnh Dại, Tả...)
      if (isNonFixedAgeDisease(item.disease_prevented || item.vaccine_name, item.target_age_group)) {
        return;
      }

      const isPastDate = Boolean(scheduled && scheduled < todayStr);
      const isPastAge = Boolean(scheduled && targetMonths >= 0 && targetMonths < memberAgeInfo.months);

      if (isPastDate || isPastAge || item.status === 'overdue') {
        overdue.push(item);
      } else if (scheduled && scheduled <= thirtyDaysStr) {
        dueThisMonth.push(item);
      } else if (
        (scheduled && scheduled <= oneYearStr) ||
        (targetMonths >= memberAgeInfo.months && targetMonths <= memberAgeInfo.months + 12)
      ) {
        upcomingYear.push(item);
      }
    });

    // Kiểm tra Cúm mùa định kỳ hàng năm
    const hasFluPastYear = lifetimeVaccines.some((s) => {
      const isFlu = /cúm/i.test(s.vaccine_name || '') || /cúm/i.test(s.disease_prevented || '');
      if (!isFlu || s.status !== 'completed' || !s.administered_date) return false;
      const adm = new Date(s.administered_date);
      const diffDays = (now.getTime() - adm.getTime()) / (1000 * 60 * 60 * 24);
      return diffDays >= 0 && diffDays <= 365;
    });

    const annualBoosterNeeded = memberAgeInfo.months >= 6 && !hasFluPastYear;
    const totalActionRequired = overdue.length + dueThisMonth.length + upcomingYear.length + (annualBoosterNeeded ? 1 : 0);

    return {
      overdue,
      dueThisMonth,
      upcomingYear,
      annualBoosterNeeded,
      completedThisYear,
      totalActionRequired,
    };
  }, [lifetimeVaccines, memberAgeInfo]);

  const diseaseCards = useMemo(() => {
    const groups = new Map<string, { name: string; items: VaccineScheduleItem[] }>();
    lifetimeVaccines.forEach((item) => {
      getSingleDiseaseNames(item.disease_prevented || item.vaccine_name).forEach((name) => {
        if (isHiddenName(name)) return;
        const key = name.toLocaleLowerCase('vi');
        if (!groups.has(key)) groups.set(key, { name, items: [] });
        groups.get(key)!.items.push(item);
      });
    });

    return [...groups.values()].map((group) => {
      const dedupedItems = deduplicateDiseaseDoses(group.items);
      const completed = dedupedItems.filter((item) => item.status === 'completed').length;
      const total = dedupedItems.length;
      const ages = [...new Set(dedupedItems.map((item) => getAgeOnlyLabel(item.target_age_group, item.target_age_months, group.name)))];
      // Mũi gần nhất cần tiêm (chưa tiêm / chưa bỏ qua) & mũi đã tiêm gần đây nhất
      const pendingDates = dedupedItems
        .filter((item) => item.status !== 'completed' && item.status !== 'skipped' && item.scheduled_date)
        .map((item) => item.scheduled_date.slice(0, 10))
        .sort();
      const doneDates = dedupedItems
        .filter((item) => item.status === 'completed')
        .map((item) => String(item.administered_date || item.scheduled_date || '').slice(0, 10))
        .filter(Boolean)
        .sort();
      // Mũi "quá hạn" từ hơn 1 năm trước (VD mũi trẻ em của người lớn tuổi chưa từng ghi nhận) không còn là việc gấp
      const oneYearAgo = (() => {
        const d = new Date();
        d.setFullYear(d.getFullYear() - 1);
        return d.toISOString().slice(0, 10);
      })();
      const nextDueDate = pendingDates.find((d) => d >= oneYearAgo) || '';
      const longMissedDate = !nextDueDate && pendingDates.length > 0 ? pendingDates[0] : '';
      const lastDoneDate = doneDates[doneDates.length - 1] || '';
      return { ...group, completed, total, ages, items: dedupedItems, nextDueDate, lastDoneDate, longMissedDate };
    }).sort((a, b) => {
      // 1. Mũi cần tiêm (quá hạn trong 1 năm hoặc sắp tới): ngày gần nhất lên đầu
      if (a.nextDueDate && b.nextDueDate) return a.nextDueDate.localeCompare(b.nextDueDate) || a.name.localeCompare(b.name, 'vi');
      if (a.nextDueDate) return -1;
      if (b.nextDueDate) return 1;
      // 2. Bệnh đã có mũi tiêm: mũi tiêm gần đây nhất lên trước
      if (a.lastDoneDate && b.lastDoneDate) return b.lastDoneDate.localeCompare(a.lastDoneDate);
      if (a.lastDoneDate) return -1;
      if (b.lastDoneDate) return 1;
      // 3. Mũi theo độ tuổi chưa từng ghi nhận từ lâu
      return a.name.localeCompare(b.name, 'vi');
    });
  }, [lifetimeVaccines, deduplicateDiseaseDoses, isHiddenName]);

  const currentFilterOption = useMemo(() => {
    return AGE_FILTER_OPTIONS.find((o) => o.id === selectedFilter) || AGE_FILTER_OPTIONS[0];
  }, [selectedFilter]);

  // Filter cards by selected filter in combobox
  const filteredCards = useMemo(() => {
    if (selectedFilter === 'all') return diseaseCards;
    return diseaseCards.filter((card) => {
      if (selectedFilter === 'upcoming_year') {
        const now = new Date();
        const todayStr = now.toISOString().slice(0, 10);
        let currentMonths = memberAgeInfo?.months;
        if (currentMonths === undefined && suggestedBirthDate) {
          const [bY, bM] = suggestedBirthDate.slice(0, 10).split('-').map(Number);
          currentMonths = (now.getFullYear() - bY) * 12 + (now.getMonth() + 1 - bM);
        }
        if (currentMonths === undefined) currentMonths = 0;

        return card.items.some((item) => {
          if (item.status === 'completed' || item.status === 'skipped') return false;
          // Bỏ qua các bệnh không có độ tuổi tiêm cố định (chỉ tiêm khi có chỉ định/phơi nhiễm như Dại, Tả...)
          if (isNonFixedAgeDisease(item.disease_prevented || item.vaccine_name, item.target_age_group)) {
            return false;
          }

          // Mũi tiếp theo (dose_order > 1): nếu mũi 1 chưa tiêm thì chưa thể đến lịch mũi sau
          if (Number(item.dose_order) > 1 && !item.scheduled_date) return false;

          const targetMonths = item.target_age_months ?? -1;
          const scheduled = item.scheduled_date ? item.scheduled_date.slice(0, 10) : '';

          // ĐÃ ĐỦ TUỔI ĐỂ TIÊM dựa vào ngày sinh đã nhập:
          // 1. Ngày hẹn dự kiến theo ngày sinh <= ngày hôm nay (đã đến hoặc quá hạn)
          const isDateReached = Boolean(scheduled && scheduled <= todayStr);

          // 2. Độ tuổi quy định của mũi tiêm <= độ tuổi hiện tại tính theo ngày sinh
          const isAgeReached = targetMonths >= 0 && targetMonths <= currentMonths;

          // 3. Vắc xin Cúm mùa: Người từ đủ 6 tháng tuổi trở lên đã đủ tuổi tiêm
          const isFlu = /cúm/i.test(card.name) && currentMonths >= 6;

          return isDateReached || isAgeReached || isFlu;
        });
      }

      return card.items.some((item) => {
        const months = item.target_age_months ?? -1;
        const group = (item.target_age_group || '').toLowerCase();
        if (selectedFilter === 'infant') {
          return months <= 12 || group.includes('sơ sinh') || group.includes('tháng') || group.includes('dưới 1 tuổi');
        }
        if (selectedFilter === 'toddler') {
          return (months > 12 && months <= 72) || group.includes('1 tuổi') || group.includes('2 tuổi') || group.includes('3 tuổi') || group.includes('4 tuổi') || group.includes('5 tuổi') || group.includes('6 tuổi');
        }
        if (selectedFilter === 'teen') {
          return (months > 72 && months <= 216) || group.includes('7 tuổi') || group.includes('9 tuổi') || group.includes('12 tuổi') || group.includes('vị thành niên');
        }
        if (selectedFilter === 'adult') {
          return (months > 216 && months < 600) || group.includes('người lớn') || group.includes('trưởng thành') || group.includes('thai');
        }
        if (selectedFilter === 'senior') {
          return months >= 600 || group.includes('người cao tuổi') || group.includes('50') || group.includes('60') || group.includes('già');
        }
        return true;
      });
    });
  }, [diseaseCards, selectedFilter, memberAgeInfo]);

  const fetchVaccines = useCallback(async (isInitial = false) => {
    if (!memberId) return;
    if (isInitial && schedules.length === 0) setLoading(true);
    try {
      const [catalogRes, memberRes] = await Promise.all([
        vaccineService.getCatalog().catch(() => []),
        vaccineService.getMemberSchedule(memberId, true),
      ]);
      setCatalogTemplates(catalogRes || []);
      const memberVaccines = memberRes?.vaccines || [];
      setSchedules(memberVaccines);
      setHiddenDiseases(memberRes?.hiddenDiseases || []);
      const isProfileCreated = Boolean(memberRes?.hasProfile ?? (memberVaccines.length > 0));
      setHasProfile(isProfileCreated);
      setNeedsBirthDate(Boolean(memberRes?.needsBirthDate));
      setSuggestedBirthDate(memberRes?.birthDate);
      syncVaccineReminders(memberVaccines, memberName, memberId).catch(() => { });
    } catch (e) {
      console.warn('Lỗi lấy lịch tiêm chủng:', e);
    } finally {
      setLoading(false);
    }
  }, [memberId, memberName, schedules.length]);

  useFocusEffect(useCallback(() => {
    fetchVaccines(true);
  }, [fetchVaccines]));

  const handleBirthDateConfirm = async (birthDate: string) => {
    setGenerating(true);
    try {
      await familyService.updateMemberBirthDate(memberId, memberName, birthDate);
      await requestLocalNotificationPermission();
      await vaccineService.generateSchedule(memberId, birthDate);
      setHasProfile(true);
      setNeedsBirthDate(false);
      setShowBirthDateModal(false);
      await fetchVaccines(false);
      // Vừa tạo hồ sơ: mời người dùng chọn ngay các mũi tiêm muốn theo dõi
      if (!hasProfile) {
        setTrackingFirstSetup(true);
        setShowTrackingModal(true);
      } else {
        showAppAlert('Thành công', `Đã cập nhật hồ sơ tiêm chủng cho ${memberName}.`);
      }
    } catch (e: any) {
      const msg = e?.response?.data?.message || e?.message || 'Không thể tạo lịch tiêm chủng.';
      showAppAlert('Lỗi', msg);
      throw e;
    } finally {
      setGenerating(false);
    }
  };

  const handleOpenDoseModal = (item: VaccineScheduleItem) => {
    if (!canEdit) return;
    const todayStr = new Date().toISOString().slice(0, 10);
    setSelectedDoseItem(item);
    setDoseModalVaccineName(item.vaccine_name || '');
    setDoseModalBatch(item.batch_number || '');
    setDoseModalLocation(item.administered_location || '');
    setDoseModalDate(item.administered_date ? item.administered_date.slice(0, 10) : todayStr);
    setDoseModalNotes(item.notes || '');
  };

  const executeSubmitDoseModal = async (action: 'completed' | 'skipped', item: VaccineScheduleItem) => {
    const today = new Date().toISOString().slice(0, 10);
    const chosenDate = doseModalDate.trim() || today;
    const finalVaccineName = doseModalVaccineName.trim() || item.vaccine_name;
    const finalLocation = doseModalLocation.trim() || undefined;
    const finalBatch = doseModalBatch.trim() || undefined;
    const finalNotes = doseModalNotes.trim() || (action === 'completed' ? 'Đã tiêm chủng đầy đủ' : 'Đã bỏ qua mũi này');

    setSubmittingDoseAction(true);
    setSelectedDoseItem(null);

    const prevSchedules = [...schedules];

    // Cập nhật realtime ngay lập tức trên UI (Optimistic update)
    setSchedules((prev) => {
      const isExisting = prev.some((s) => s.id === item.id || (
        item.catalog_template_id && s.catalog_template_id === item.catalog_template_id
      ) || (
        s.disease_prevented === item.disease_prevented && s.dose_order === item.dose_order
      ));

      const updatedFields: Partial<VaccineScheduleItem> = {
        status: action,
        administered_date: chosenDate,
        vaccine_name: finalVaccineName,
        administered_location: finalLocation,
        batch_number: finalBatch,
        notes: finalNotes,
      };

      if (isExisting) {
        return prev.map((s) => {
          const isMatch = s.id === item.id || (
            item.catalog_template_id && s.catalog_template_id === item.catalog_template_id
          ) || (
            s.disease_prevented === item.disease_prevented && s.dose_order === item.dose_order
          );
          if (isMatch) {
            return {
              ...s,
              ...updatedFields,
            };
          }
          return s;
        });
      }

      return [
        ...prev,
        {
          ...item,
          ...updatedFields,
        },
      ];
    });

    try {
      if (item.id && !item.id.startsWith('catalog-')) {
        const res = await vaccineService.recordShot(item.id, {
          administeredDate: chosenDate,
          administeredLocation: finalLocation,
          batchNumber: finalBatch,
          notes: finalNotes,
          status: action,
          vaccineName: finalVaccineName,
        });
        if (res?.id) {
          setSchedules((prev) => prev.map((s) => s.id === item.id ? { ...s, ...res } : s));
        }
      } else {
        const res = await vaccineService.addCustomVaccine({
          familyMemberId: memberId,
          vaccineName: finalVaccineName,
          diseasePrevented: item.disease_prevented,
          doseName: item.dose_name,
          doseOrder: item.dose_order,
          targetAgeGroup: item.target_age_group,
          scheduledDate: item.scheduled_date || today,
          administeredDate: chosenDate,
          administeredLocation: finalLocation,
          batchNumber: finalBatch,
          notes: finalNotes,
          status: action,
        });
        if (res?.id) {
          setSchedules((prev) => prev.map((s) => (s.id === item.id || (s.disease_prevented === item.disease_prevented && s.dose_order === item.dose_order)) ? { ...s, id: res.id, status: action } : s));
        }
      }
    } catch (e: any) {
      setSchedules(prevSchedules);
      showAppAlert('Lỗi', e?.response?.data?.message || 'Không thể cập nhật thông tin mũi tiêm.');
    } finally {
      setSubmittingDoseAction(false);
    }
  };

  const handleSubmitDoseModal = async (action: 'completed' | 'skipped') => {
    if (!canEdit) {
      showAppAlert('Chế độ chỉ xem', 'Bạn chỉ có quyền xem lịch tiêm chủng của thành viên này.');
      return;
    }
    if (!selectedDoseItem) return;
    const item = selectedDoseItem;
    const today = new Date().toISOString().slice(0, 10);
    const chosenDate = doseModalDate.trim() || today;
    const scheduledKey = item.scheduled_date ? String(item.scheduled_date).slice(0, 10) : '';

    if (action === 'completed' && scheduledKey && (scheduledKey > today || chosenDate < scheduledKey)) {
      confirmDialog(
        '⚠️ Cảnh báo chưa đến ngày khuyến nghị',
        `Mũi tiêm này có ngày khuyến nghị là ${formatVNDate(scheduledKey)} (chưa đến ngày khuyến nghị so với ngày tiêm ${formatVNDate(chosenDate)}). Tiêm sớm hơn khuyến nghị có thể ảnh hưởng hiệu quả miễn dịch. Bạn có chắc chắn muốn xác nhận đã tiêm không?`,
        () => {
          executeSubmitDoseModal(action, item);
        },
        'Vẫn xác nhận tiêm'
      );
      return;
    }

    await executeSubmitDoseModal(action, item);
  };

  const handleUndoFromModal = async () => {
    if (!selectedDoseItem) return;
    const item = selectedDoseItem;
    setSelectedDoseItem(null);
    await handleUndoComplete(item);
  };

  const executeToggleComplete = async (item: VaccineScheduleItem) => {
    const today = new Date().toISOString().slice(0, 10);
    const prevSchedules = [...schedules];

    // Cập nhật realtime ngay lập tức trên UI (Optimistic update)
    setSchedules((prev) => {
      const isExisting = prev.some((s) => s.id === item.id || (
        item.catalog_template_id && s.catalog_template_id === item.catalog_template_id
      ) || (
          s.disease_prevented === item.disease_prevented && s.dose_order === item.dose_order
        ));

      if (isExisting) {
        return prev.map((s) => {
          const isMatch = s.id === item.id || (
            item.catalog_template_id && s.catalog_template_id === item.catalog_template_id
          ) || (
              s.disease_prevented === item.disease_prevented && s.dose_order === item.dose_order
            );
          if (isMatch) {
            return {
              ...s,
              status: 'completed',
              administered_date: today,
              notes: item.notes || 'Đã tiêm chủng đầy đủ',
            };
          }
          return s;
        });
      }

      return [
        ...prev,
        {
          ...item,
          status: 'completed',
          administered_date: today,
          notes: item.notes || 'Đã tiêm chủng đầy đủ',
        },
      ];
    });

    try {
      if (item.id && !item.id.startsWith('catalog-')) {
        const res = await vaccineService.recordShot(item.id, {
          administeredDate: today,
          status: 'completed',
          notes: item.notes || 'Đã tiêm chủng đầy đủ',
        });
        if (res?.id) {
          setSchedules((prev) => prev.map((s) => s.id === item.id ? { ...s, ...res } : s));
        }
      } else {
        const res = await vaccineService.addCustomVaccine({
          familyMemberId: memberId,
          vaccineName: item.vaccine_name,
          diseasePrevented: item.disease_prevented,
          doseName: item.dose_name,
          doseOrder: item.dose_order,
          targetAgeGroup: item.target_age_group,
          scheduledDate: item.scheduled_date || today,
          administeredDate: today,
          status: 'completed',
          notes: item.notes || 'Đã tiêm chủng đầy đủ',
        });
        if (res?.id) {
          setSchedules((prev) => prev.map((s) => (s.id === item.id || (s.disease_prevented === item.disease_prevented && s.dose_order === item.dose_order)) ? { ...s, id: res.id, status: 'completed' } : s));
        }
      }
    } catch (e: any) {
      setSchedules(prevSchedules);
      showAppAlert('Lỗi', e?.response?.data?.message || 'Không thể cập nhật trạng thái mũi tiêm.');
    }
  };

  const handleToggleComplete = async (item: VaccineScheduleItem) => {
    if (!canEdit) {
      showAppAlert('Chế độ chỉ xem', 'Bạn chỉ có quyền xem lịch tiêm chủng của thành viên này.');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const scheduledKey = item.scheduled_date ? String(item.scheduled_date).slice(0, 10) : '';
    if (scheduledKey && scheduledKey > today) {
      confirmDialog(
        '⚠️ Cảnh báo chưa đến ngày khuyến nghị',
        `Mũi tiêm này có ngày khuyến nghị là ${formatVNDate(scheduledKey)} (chưa đến ngày khuyến nghị). Tiêm sớm hơn khuyến nghị có thể ảnh hưởng hiệu quả miễn dịch. Bạn có chắc chắn muốn xác nhận đã tiêm không?`,
        () => {
          executeToggleComplete(item);
        },
        'Vẫn xác nhận tiêm'
      );
      return;
    }
    await executeToggleComplete(item);
  };

  const handleUndoComplete = async (item: VaccineScheduleItem) => {
    if (!canEdit) {
      showAppAlert('Chế độ chỉ xem', 'Bạn chỉ có quyền xem lịch tiêm chủng của thành viên này.');
      return;
    }
    const prevSchedules = [...schedules];

    // Cập nhật realtime ngay lập tức
    setSchedules((prev) =>
      prev.map((s) => {
        const isMatch = s.id === item.id || (
          item.catalog_template_id && s.catalog_template_id === item.catalog_template_id
        ) || (
            s.disease_prevented === item.disease_prevented && s.dose_order === item.dose_order
          );
        if (isMatch) {
          return {
            ...s,
            status: 'upcoming',
            administered_date: undefined,
            notes: '',
          };
        }
        return s;
      })
    );

    try {
      if (item.id && !item.id.startsWith('catalog-')) {
        await vaccineService.recordShot(item.id, {
          administeredDate: item.scheduled_date || new Date().toISOString().slice(0, 10),
          status: 'upcoming',
          notes: '',
        });
      }
    } catch (e: any) {
      setSchedules(prevSchedules);
      showAppAlert('Lỗi', 'Không thể hoàn tác.');
    }
  };

  const handleSkipDose = async (item: VaccineScheduleItem) => {
    if (!canEdit) {
      showAppAlert('Chế độ chỉ xem', 'Bạn chỉ có quyền xem lịch tiêm chủng của thành viên này.');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const prevSchedules = [...schedules];

    // Cập nhật realtime ngay lập tức
    setSchedules((prev) => {
      const isExisting = prev.some((s) => s.id === item.id || (
        item.catalog_template_id && s.catalog_template_id === item.catalog_template_id
      ) || (
          s.disease_prevented === item.disease_prevented && s.dose_order === item.dose_order
        ));

      if (isExisting) {
        return prev.map((s) => {
          const isMatch = s.id === item.id || (
            item.catalog_template_id && s.catalog_template_id === item.catalog_template_id
          ) || (
              s.disease_prevented === item.disease_prevented && s.dose_order === item.dose_order
            );
          if (isMatch) {
            return {
              ...s,
              status: 'skipped' as const,
              notes: 'Đã bỏ qua mũi này theo tư vấn bác sĩ',
            };
          }
          return s;
        });
      }

      return [
        ...prev,
        {
          ...item,
          status: 'skipped' as const,
          notes: 'Đã bỏ qua mũi này theo tư vấn bác sĩ',
        },
      ];
    });

    try {
      if (item.id && !item.id.startsWith('catalog-')) {
        const res = await vaccineService.recordShot(item.id, {
          administeredDate: item.scheduled_date || today,
          status: 'skipped',
          notes: 'Đã bỏ qua mũi này theo tư vấn bác sĩ',
        });
        if (res?.id) {
          setSchedules((prev) => prev.map((s) => s.id === item.id ? { ...s, ...res } : s));
        }
      } else {
        const res = await vaccineService.addCustomVaccine({
          familyMemberId: memberId,
          vaccineName: item.vaccine_name,
          diseasePrevented: item.disease_prevented,
          doseName: item.dose_name,
          doseOrder: item.dose_order,
          targetAgeGroup: item.target_age_group,
          scheduledDate: item.scheduled_date || today,
          status: 'skipped',
          notes: 'Đã bỏ qua mũi này theo tư vấn bác sĩ',
        });
        if (res?.id) {
          setSchedules((prev) => prev.map((s) => (s.id === item.id || (s.disease_prevented === item.disease_prevented && s.dose_order === item.dose_order)) ? { ...s, id: res.id, status: 'skipped' as const } : s));
        }
      }
    } catch (e: any) {
      setSchedules(prevSchedules);
      showAppAlert('Lỗi', 'Không thể đánh dấu bỏ qua mũi tiêm.');
    }
  };

  const handleSaveCustomVaccine = async () => {
    const trimmed = customVaccineName.trim();
    if (!trimmed) {
      showAppAlert('Thiếu thông tin', 'Vui lòng nhập tên phác đồ hoặc loại vắc-xin.');
      return;
    }
    const count = Math.max(1, Math.min(20, Number(customDoseCount) || 1));
    const todayIso = new Date().toISOString().slice(0, 10);
    setSavingCustom(true);
    try {
      for (let i = 1; i <= count; i++) {
        const doseItem = customDosesList[i - 1];
        const doseDate = doseItem?.date || customScheduledDate || todayIso;
        const isDoseDone = Boolean(doseItem?.completed);

        await vaccineService.addCustomVaccine({
          familyMemberId: memberId,
          vaccineName: trimmed,
          diseasePrevented: trimmed,
          doseName: `Mũi ${i}`,
          doseOrder: i,
          targetAgeGroup: customApplyToAll ? 'Cả gia đình' : 'Theo chỉ định',
          scheduledDate: doseDate,
          administeredDate: isDoseDone ? doseDate : undefined,
          administeredLocation: isDoseDone ? (customLocation.trim() || undefined) : undefined,
          batchNumber: isDoseDone ? (customBatch.trim() || undefined) : undefined,
          notes: customNotes.trim() || undefined,
          status: isDoseDone ? 'completed' : 'scheduled',
          memberIds: canApplyToMany ? customExtraMemberIds : [],
          checkInterval: i === 1,
        });
      }

      const planText = count > 1 ? `\nLịch các mũi: ${customDosePlan.map((d) => formatVNDate(d)).join(' → ')}` : '';
      const protectionText = customRule ? `\nThời gian bảo vệ: ${customRule.protection}` : '';
      showAppAlert(
        'Thành công',
        (canApplyToMany && customExtraMemberIds.length > 0
          ? `Đã thêm phác đồ "${trimmed}" (${count} mũi) cho ${customExtraMemberIds.length + 1} thành viên thành công!`
          : `Đã thêm phác đồ "${trimmed}" (${count} mũi) thành công!`) + planText + protectionText
      );
      setCustomIntervalDays(null);
      setCustomIntervalInput('');
      setShowAddCustomModal(false);
      setCustomVaccineName('');
      setCustomDoseCount(1);
      setCustomIsCompleted(false);
      setCustomScheduledDate(todayIso);
      setCustomAdministeredDate('');
      setCustomDosesList([{ date: todayIso, completed: false }]);
      setEditingCustomDoseIdx(null);
      setCustomLocation('');
      setCustomBatch('');
      setCustomNotes('');
      setCustomExtraMemberIds([]);
      fetchVaccines();
    } catch (e: any) {
      showAppAlert('Lỗi', e?.response?.data?.message || 'Không thể thêm phác đồ mới.');
    } finally {
      setSavingCustom(false);
    }
  };

  const handleQuickAddFluShot = () => {
    const today = new Date().toISOString().slice(0, 10);
    setCustomVaccineName('Vắc xin cúm mùa hàng năm');
    setCustomDoseCount(1);
    setCustomScheduledDate(today);
    setCustomAdministeredDate(today);
    setCustomDosesList([{ date: today, completed: false }]);
    setEditingCustomDoseIdx(null);
    setCustomNotes('Tiêm nhắc cúm mùa định kỳ hàng năm bảo vệ hô hấp');
    setShowAddCustomModal(true);
  };

  const getDiseaseInfoForCard = (name: string): VaccineDiseaseInfo | undefined => {
    const norm = name.toLowerCase();
    for (const key of Object.keys(diseaseInfoMap)) {
      if (norm.includes(key) || key.includes(norm)) {
        return diseaseInfoMap[key];
      }
    }
    return undefined;
  };

  const totalCount = lifetimeVaccines.length;

  if (loading) {
    return (
      <View style={styles.loadingBox}>
        <ActivityIndicator size="large" color="#0D9488" />
        <Text style={styles.loadingText}>Đang tải sổ tiêm chủng...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <VaccineTrackingModal
        visible={showTrackingModal}
        memberName={memberName}
        diseases={trackingDiseases}
        hiddenDiseases={hiddenDiseases}
        isFirstSetup={trackingFirstSetup}
        onClose={() => {
          setShowTrackingModal(false);
          setTrackingFirstSetup(false);
        }}
        onSave={handleSaveTracking}
      />

      {/* Modal xác nhận/chọn ngày sinh tạo hồ sơ tiêm chủng */}
      <BirthDateInputModal
        visible={showBirthDateModal}
        memberName={memberName}
        initialBirthDate={suggestedBirthDate}
        isCreatingProfile={!hasProfile}
        onConfirm={handleBirthDateConfirm}
        onCancel={() => setShowBirthDateModal(false)}
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* ========================================================================= */}
        {/* KHI CHƯA CÓ HỒ SƠ TIÊM CHỦNG: HIỆN NÚT TẠO HỒ SƠ THAY VÌ DANH SÁCH MŨI TIÊM */}
        {/* ========================================================================= */}
        {!hasProfile && (
          <View style={styles.createProfileCard}>
            <View style={styles.createProfileIconWrap}>
              <AppIcon name="needle" style={styles.createProfileIcon} standalone />
            </View>
            <Text style={styles.createProfileTitle}>Hồ sơ tiêm chủng của {memberName}</Text>
            <Text style={styles.createProfileSubtitle}>
              {suggestedBirthDate
                ? `Hồ sơ đã ghi nhận ngày sinh (${formatVNDate(suggestedBirthDate)}). Hãy nhấn nút bên dưới để xác nhận và thiết lập lộ trình tiêm phòng chuẩn cho ${memberName}.`
                : `Thành viên ${memberName} chưa có hồ sơ tiêm chủng. Hãy tạo hồ sơ để theo dõi đầy đủ các mũi tiêm phòng cần thiết trong đời theo khuyến cáo Bộ Y Tế & WHO.`}
            </Text>

            {suggestedBirthDate ? (
              <View style={styles.existingDobBadge}>
                <Text style={styles.existingDobLabel}><AppIcon name="cake-variant-outline" /> Ngày sinh đã lưu:</Text>
                <Text style={styles.existingDobValue}>{formatVNDate(suggestedBirthDate)}</Text>
              </View>
            ) : null}

            <View style={styles.profileFeatureList}>
              <View style={styles.profileFeatureItem}>
                <AppIcon name="shield-check-outline" style={styles.profileFeatureIcon} standalone />
                <Text style={styles.profileFeatureText}>Lộ trình chuẩn từ sơ sinh, trẻ nhỏ, phụ nữ mang thai đến người cao tuổi</Text>
              </View>
              <View style={styles.profileFeatureItem}>
                <AppIcon name="bell-outline" style={styles.profileFeatureIcon} standalone />
                <Text style={styles.profileFeatureText}>Tự động tính toán mốc tuổi và nhắc hẹn tiêm chính xác hàng năm</Text>
              </View>
              <View style={styles.profileFeatureItem}>
                <AppIcon name="clipboard-text-outline" style={styles.profileFeatureIcon} standalone />
                <Text style={styles.profileFeatureText}>Ghi nhận cơ sở y tế, ngày tiêm và số lô vắc xin chi tiết</Text>
              </View>
            </View>

            {canEdit && (
              <TouchableOpacity
                style={styles.btnCreateProfileSubmit}
                onPress={() => setShowBirthDateModal(true)}
                disabled={generating}
                activeOpacity={0.8}
              >
                {generating ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <AppIcon color="#FFFFFF" name="star-four-points-outline" style={styles.btnCreateProfileSubmitIcon} />
                    <Text style={styles.btnCreateProfileSubmitText}>Tạo hồ sơ tiêm chủng</Text>
                  </>
                )}
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* KHI ĐÃ CÓ HỒ SƠ NHƯNG CHƯA CÓ NGÀY SINH CỤ THỂ */}
        {hasProfile && (needsBirthDate || !suggestedBirthDate) && (
          <View style={styles.birthDateNoticeCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.birthDateNoticeTitle}>Chưa có ngày sinh của {memberName}</Text>
              <Text style={styles.birthDateNoticeDesc}>
                Nhập ngày sinh để hệ thống tính toán ngày hẹn dự kiến và phân tích chính xác các mũi tiêm theo tuổi.
              </Text>
            </View>
            {canEdit && (
              <TouchableOpacity
                style={styles.btnSetBirthDate}
                onPress={() => setShowBirthDateModal(true)}
                activeOpacity={0.8}
              >
                <Text style={styles.btnSetBirthDateText}>Nhập ngày sinh</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* KHI ĐÃ CÓ HỒ SƠ VÀ TRỐNG LỊCH */}
        {hasProfile && !needsBirthDate && totalCount === 0 && (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Chưa có lịch tiêm chủng</Text>
            <Text style={styles.emptyDesc}>
              Xác nhận ngày sinh của {memberName} để tạo lịch dự kiến theo chuẩn Tiêm chủng mở rộng Việt Nam và WHO.
            </Text>
            {canEdit && (
              <TouchableOpacity
                style={styles.btnGenerateLarge}
                onPress={() => setShowBirthDateModal(true)}
                disabled={generating}
              >
                {generating ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.btnGenerateLargeText}>Xác nhận ngày sinh để tạo lịch</Text>
                )}
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* TIÊU ĐỀ DANH MỤC MŨI TIÊM & COMBOBOX */}
        {hasProfile && (totalCount > 0 || hiddenDiseases.length > 0) && (
          <View style={styles.headerFilterRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.pageMainHeading}>Danh mục mũi tiêm</Text>
            </View>
            <TouchableOpacity
              style={styles.comboboxTrigger}
              onPress={() => {
                setTrackingFirstSetup(false);
                setShowTrackingModal(true);
              }}
              activeOpacity={0.7}
            >
              <AppIcon name="tune" size={14} color="#0F766E" standalone />
              <Text style={styles.comboboxLabel}>Tùy chỉnh</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.comboboxTrigger}
              onPress={() => setShowFilterPicker(true)}
              activeOpacity={0.7}
            >
              <Text style={styles.comboboxLabel}>{withIcons(currentFilterOption.label)}</Text>
              <Text style={styles.comboboxChevron}>▾</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ========================================================================= */}
        {/* DANH SÁCH CÁC BỆNH THEO BỘ LỌC ĐỘ TUỔI */}
        {/* ========================================================================= */}
        {totalCount > 0 && (
          <>
            {/* THẺ THÔNG TIN ĐỘ TUỔI & NHẮC CÚM KHI CHỌN LỌC TRONG NĂM */}
            {selectedFilter === 'upcoming_year' && memberAgeInfo && (
              <View style={styles.ageProfileCard}>
                <View style={styles.ageProfileTop}>
                  <View style={styles.ageProfileInfo}>
                    <Text style={styles.ageProfileName}>{memberName}</Text>
                    <TouchableOpacity
                      onPress={() => setShowBirthDateModal(true)}
                      activeOpacity={0.7}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 }}
                    >
                      <Text style={styles.ageProfileDetail}>
                        Sinh ngày: <Text style={{ fontWeight: '600', color: '#0F766E' }}>{memberAgeInfo.dobFormatted}</Text> (Chỉnh sửa)
                      </Text>
                    </TouchableOpacity>
                    <View style={styles.ageBadgeRow}>
                      <View style={styles.ageCurrentBadge}>
                        <Text style={styles.ageCurrentBadgeText}>Tuổi hiện tại: {memberAgeInfo.ageDisplay}</Text>
                      </View>
                    </View>
                  </View>
                </View>
              </View>
            )}

            {/* NHẮC NHỞ TIÊM CÚM ĐỊNH KỲ HÀNG NĂM NẾU CẦN */}
            {selectedFilter === 'upcoming_year' && upcomingYearAnalysis.annualBoosterNeeded && (
              <View style={styles.annualFluCard}>
                <View style={styles.annualFluHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.annualFluTitle}>Mũi nhắc định kỳ: Vắc xin Cúm mùa năm nay</Text>
                    <Text style={styles.annualFluDesc}>
                      Khuyến cáo WHO & Bộ Y tế: Người từ 6 tháng tuổi trở lên nên tiêm nhắc vắc xin Cúm 1 mũi mỗi năm để cập nhật chủng virus cúm mới nhất.
                    </Text>
                  </View>
                </View>
                {canEdit && (
                  <TouchableOpacity
                    style={styles.btnRecordFlu}
                    onPress={handleQuickAddFluShot}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.btnRecordFluText}>＋ Ghi nhận đã tiêm Cúm mùa năm nay</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {filteredCards.length === 0 ? (
              <View style={styles.noFilterCard}>
                <Text style={styles.noFilterText}>
                  {selectedFilter === 'upcoming_year'
                    ? 'Không có mũi tiêm nào đã đến độ tuổi tiêm (hoặc các mũi đến tuổi đều đã tiêm đủ).'
                    : 'Không có mũi tiêm nào trong nhóm tuổi này.'}
                </Text>
              </View>
            ) : (
              filteredCards.map((card) => {
                return (
                  <View key={card.name} style={styles.diseaseCardContainer}>
                    {/* Bấm vào thẻ bệnh để chuyển sang trang riêng chi tiết */}
                    <TouchableOpacity
                      style={styles.diseaseCardHeader}
                      activeOpacity={0.7}
                      onPress={() => {
                        navigation.navigate('VaccineDiseaseDetails', {
                          memberId,
                          memberName,
                          diseaseName: card.name,
                          canEdit,
                          initialItems: card.items,
                        });
                      }}
                    >
                      <View style={styles.diseaseCardTop}>
                        <View style={styles.diseaseNameWrap}>
                          <Text style={styles.diseaseCardName}>{withIcons(card.name)}</Text>
                          <Text style={styles.diseaseAge}>Độ tuổi áp dụng: {card.ages.join(', ')}</Text>
                          {card.nextDueDate ? (
                            <Text
                              style={[
                                styles.diseaseNextDue,
                                card.nextDueDate < new Date().toISOString().slice(0, 10) && styles.diseaseNextDueOverdue,
                              ]}
                            >
                              {card.nextDueDate < new Date().toISOString().slice(0, 10) ? <><AppIcon name="alert-outline" color="#D97706" />{" Quá hạn từ"}</> : <><AppIcon name="alarm" />{" Mũi gần nhất:"}</>}{' '}
                              {formatVNDate(card.nextDueDate)}
                            </Text>
                          ) : card.lastDoneDate ? (
                            <Text style={styles.diseaseLastDone}><AppIcon name="check-circle-outline" color="#16A34A" /> Tiêm gần nhất: {formatVNDate(card.lastDoneDate)}</Text>
                          ) : card.longMissedDate ? (
                            <Text style={styles.diseaseLastDone}><AppIcon name="clipboard-text-outline" /> Chưa ghi nhận (lịch theo độ tuổi từ {formatVNDate(card.longMissedDate).slice(-4)})</Text>
                          ) : null}
                        </View>
                        <View style={styles.diseaseCardMeta}>
                          <View style={[styles.progressPill, card.completed >= card.total && styles.progressPillComplete]}>
                            <Text style={[styles.diseaseProgress, card.completed >= card.total && styles.diseaseProgressComplete]}>
                              {card.completed}/{card.total} mũi
                            </Text>
                          </View>
                          <Text style={styles.expandChevron}>›</Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  </View>
                );
              })
            )}

            {canEdit && (
              <TouchableOpacity
                style={styles.btnAddCustom}
                onPress={() => {
                  const todayIso = new Date().toISOString().slice(0, 10);
                  setCustomVaccineName('');
                  setCustomDoseCount(1);
                  setCustomIsCompleted(false);
                  setCustomScheduledDate(todayIso);
                  setCustomDosesList([{ date: todayIso, completed: false }]);
                  setEditingCustomDoseIdx(null);
                  setCustomLocation('');
                  setCustomBatch('');
                  setCustomNotes('');
                  setCustomExtraMemberIds([]);
                  setCustomIntervalDays(null);
                  setCustomIntervalInput('');
                  setShowAddCustomModal(true);
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.btnAddCustomText}>＋ Thêm phác đồ mới</Text>
              </TouchableOpacity>
            )}
          </>
        )}

        {/* THÔNG BÁO GHI CHÚ DUY NHẤT Ở CUỐI TRANG: NHẮC TRƯỚC 1 TUẦN */}
        <View style={styles.advanceAlertBottomBox}>
          <View style={{ flex: 1 }}>
            <Text style={styles.advanceAlertBottomTitle}>Ghi chú thông báo nhắc lịch tiêm</Text>
            <Text style={styles.advanceAlertBottomDesc}>
              Hệ thống sẽ tự động gửi thông báo nhắc lịch tiêm trước 1 tuần (7 ngày) trước ngày khuyến nghị để gia đình kịp thời chuẩn bị và liên hệ cơ sở y tế.
            </Text>
          </View>
        </View>

        {/* BANNER NGUỒN GỐC DỮ LIỆU CHUẨN Y KHOA (ĐẶT Ở CUỐI TRANG) */}
        <View style={styles.sourceBanner}>
          <View style={styles.sourceBannerHeader}>
            <Text style={styles.sourceBannerTitle}>Nguồn dữ liệu tiêm chủng chuẩn quốc gia & quốc tế</Text>
          </View>
          <Text style={styles.sourceBannerDesc}>
            • <Text style={{ fontWeight: '700' }}>Bộ Y tế Việt Nam:</Text> Thông tư 52/2025/TT-BYT & QĐ 1575/QĐ-BYT về Tiêm chủng mở rộng (TCMR) quốc gia.{'\n'}
            • <Text style={{ fontWeight: '700' }}>Tổ chức Y tế Thế giới (WHO) & CDC Hoa Kỳ:</Text> Khuyến nghị phác đồ tiêm chủng suốt vòng đời.{'\n'}
            • <Text style={{ fontWeight: '700' }}>Hệ thống Tiêm chủng VNVC & Viện VSDT TW:</Text> Phác đồ vắc xin dịch vụ theo từng nhóm tuổi.
          </Text>
        </View>
      </ScrollView>

      {/* MODAL COMBOBOX BỘ LỌC ĐỘ TUỔI */}
      <Modal visible={showFilterPicker} transparent animationType="fade" onRequestClose={() => setShowFilterPicker(false)}>
        <TouchableOpacity style={styles.dropdownModalOverlay} activeOpacity={1} onPress={() => setShowFilterPicker(false)}>
          <View style={styles.dropdownModalCard}>
            <View style={styles.dropdownModalHeader}>
              <Text style={styles.dropdownModalTitle}>Chọn độ tuổi hiển thị</Text>
              <TouchableOpacity onPress={() => setShowFilterPicker(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <AppIcon name="close" style={styles.dropdownModalClose} standalone />
              </TouchableOpacity>
            </View>
            {AGE_FILTER_OPTIONS.map((opt) => {
              const isSelected = selectedFilter === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.dropdownModalItem, isSelected && styles.dropdownModalItemActive]}
                  onPress={() => {
                    setSelectedFilter(opt.id);
                    setShowFilterPicker(false);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.dropdownModalItemText, isSelected && styles.dropdownModalItemTextActive]}>
                    {withIcons(opt.label)}
                  </Text>
                  {isSelected && <AppIcon name="check" style={styles.dropdownCheckmark} standalone />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* MODAL THÊM PHÁC ĐỒ MỚI */}
      <Modal visible={showAddCustomModal} transparent animationType="slide" onRequestClose={() => setShowAddCustomModal(false)}>
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowAddCustomModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.modalContainer}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Thêm phác đồ mới</Text>
                <TouchableOpacity onPress={() => setShowAddCustomModal(false)} style={styles.modalCloseBtn}>
                  <AppIcon name="close" style={styles.modalClose} standalone />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScroll} keyboardShouldPersistTaps="handled">
                <View style={styles.familySyncNote}>
                  <Text style={styles.familySyncNoteText}>
                    <Text style={{ fontWeight: '700' }}>Phác đồ tiêm chủng:</Text> Thêm bệnh hoặc loại vắc-xin mới vào sổ theo dõi tiêm chủng của thành viên/gia đình.
                  </Text>
                </View>

                <Text style={styles.fieldLabel}>Tên phác đồ / Loại bệnh / Vắc xin (*)</Text>
                <TextInput
                  style={styles.input}
                  value={customVaccineName}
                  onChangeText={setCustomVaccineName}
                  placeholder="Ví dụ: Vắc-xin Sốt xuất huyết, Viêm não mô cầu B..."
                  placeholderTextColor="#94A3B8"
                />

                <Text style={styles.fieldLabel}>Số lượng mũi trong phác đồ (*)</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, marginBottom: 8 }}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    value={customDoseCount ? String(customDoseCount) : ''}
                    onChangeText={(val) => {
                      const cleanVal = val.replace(/\D/g, '');
                      setCustomDoseCount(cleanVal ? parseInt(cleanVal, 10) : 0);
                    }}
                    placeholder="Nhập số lượng mũi (VD: 1, 2, 3...)"
                    placeholderTextColor="#94A3B8"
                    keyboardType="number-pad"
                  />
                  <Text style={{ marginLeft: 10, fontSize: 13, fontWeight: '700', color: '#64748B' }}>
                    mũi
                  </Text>
                </View>

                {/* THỜI GIAN BẢO VỆ & KHOẢNG CÁCH GIỮA CÁC MŨI */}
                <View style={styles.customIntervalBox}>
                  <Text style={styles.customIntervalTitle}>
                    <AppIcon name="shield-check-outline" /> {customRule ? customRule.label : 'Thông tin vắc-xin'}
                  </Text>
                  <Text style={styles.customIntervalLine}>
                    {customRule
                      ? `Thời gian bảo vệ: ${customRule.protection}`
                      : 'Chưa có dữ liệu riêng cho vắc-xin này — mặc định các mũi cách nhau tối thiểu 4 tuần, hãy làm theo chỉ định của bác sĩ.'}
                  </Text>
                  {customRule?.boosterText ? (
                    <Text style={styles.customIntervalLine}>Nhắc lại: {customRule.boosterText}</Text>
                  ) : null}
                  {customRule ? <Text style={styles.customIntervalLine}>Phác đồ: {customRule.scheduleText}</Text> : null}
                </View>

                <Text style={styles.fieldLabel}>Lịch tiêm cụ thể cho từng mũi (*)</Text>
                <View style={styles.customDoseListContainer}>
                  {Array.from({ length: Math.max(1, Math.min(20, Number(customDoseCount) || 1)) }, (_, idx) => {
                    const doseItem = customDosesList[idx] || {
                      date: customScheduledDate || new Date().toISOString().slice(0, 10),
                      completed: false,
                    };
                    return (
                      <View
                        key={idx}
                        style={[
                          styles.customDoseBar,
                          doseItem.completed && styles.customDoseBarCompleted,
                        ]}
                      >
                        {/* Bên trái: Ô tích chọn + ngay kế bên ghi Mũi 1, Mũi 2... */}
                        <TouchableOpacity
                          style={styles.customDoseLeftTouch}
                          activeOpacity={0.75}
                          onPress={() => {
                            setCustomDosesList((prev) =>
                              prev.map((d, i) => (i === idx ? { ...d, completed: !d.completed } : d))
                            );
                          }}
                        >
                          <View
                            style={[
                              styles.customDoseCheckbox,
                              doseItem.completed && styles.customDoseCheckboxChecked,
                            ]}
                          >
                            {doseItem.completed ? (
                              <AppIcon name="check" size={14} color="#FFFFFF" standalone />
                            ) : null}
                          </View>
                          <Text
                            style={[
                              styles.customDoseLabelText,
                              doseItem.completed && styles.customDoseLabelTextCompleted,
                            ]}
                          >
                            Mũi {idx + 1}
                          </Text>
                        </TouchableOpacity>

                        {/* Bên phải: Ngày đã chọn + Icon lịch chọn ngày đồng bộ với chương trình */}
                        <TouchableOpacity
                          style={styles.customDoseDateBtn}
                          activeOpacity={0.75}
                          onPress={() => {
                            setEditingCustomDoseIdx(idx);
                            setShowCustomDatePicker(true);
                          }}
                        >
                          <Text style={styles.customDoseDateText}>
                            {formatVNDate(doseItem.date)}
                          </Text>
                          <AppIcon name="calendar-month-outline" size={18} color="#0D9488" standalone />
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                  <Text style={styles.customDoseFootnote}>
                    * Chú thích: Tích chọn nếu đã tiêm
                  </Text>
                </View>

                {customDosesList.some((d) => d.completed) && (
                  <>
                    <Text style={styles.fieldLabel}>Cơ sở tiêm chủng (tùy chọn)</Text>
                    <TextInput
                      style={styles.input}
                      value={customLocation}
                      onChangeText={setCustomLocation}
                      placeholder="Ví dụ: Trung tâm Tiêm chủng VNVC, Trạm Y tế..."
                      placeholderTextColor="#94A3B8"
                    />

                    <Text style={styles.fieldLabel}>Số lô vắc xin (tùy chọn)</Text>
                    <TextInput
                      style={styles.input}
                      value={customBatch}
                      onChangeText={setCustomBatch}
                      placeholder="Lot No. trên nhãn hoặc sổ tiêm"
                      placeholderTextColor="#94A3B8"
                    />
                  </>
                )}

                <Text style={styles.fieldLabel}>Ghi chú (tùy chọn)</Text>
                <TextInput
                  style={[styles.input, { height: 60 }]}
                  value={customNotes}
                  onChangeText={setCustomNotes}
                  placeholder="Ghi chú thêm về phản ứng hoặc phác đồ..."
                  placeholderTextColor="#94A3B8"
                  multiline
                />

                {canApplyToMany && otherMembers.length > 0 ? (
                  <View style={styles.applyBox}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={styles.applyTitle}>Thành viên cùng áp dụng</Text>
                      <TouchableOpacity
                        onPress={() =>
                          setCustomExtraMemberIds(customApplyToAll ? [] : otherMembers.map((m) => m.member_id))
                        }
                      >
                        <Text style={styles.applyAll}>{customApplyToAll ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}</Text>
                      </TouchableOpacity>
                    </View>
                    <Text style={styles.applyHint}>
                      Phác đồ luôn thêm cho {memberName}. Chọn thêm một hoặc nhiều thành viên dùng chung phác đồ này.
                    </Text>
                    <View style={styles.applyChips}>
                      <View style={[styles.applyChip, styles.applyChipOn]}>
                        <AppIcon name="check" size={14} color="#FFFFFF" standalone />
                        <Text style={[styles.applyChipText, styles.applyChipTextOn]}>{memberName}</Text>
                      </View>
                      {otherMembers.map((m) => {
                        const on = customExtraMemberIds.includes(m.member_id);
                        return (
                          <TouchableOpacity
                            key={m.member_id}
                            style={[styles.applyChip, on && styles.applyChipOn]}
                            onPress={() => toggleCustomMember(m.member_id)}
                            activeOpacity={0.7}
                          >
                            {on && <AppIcon name="check" size={14} color="#FFFFFF" standalone />}
                            <Text style={[styles.applyChipText, on && styles.applyChipTextOn]}>{m.display_name}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                ) : null}
              </ScrollView>

              <View style={styles.modalFooter}>
                <TouchableOpacity style={styles.btnCancel} onPress={() => setShowAddCustomModal(false)}>
                  <Text style={styles.btnCancelText}>Hủy</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btnConfirm, savingCustom && { opacity: 0.6 }]}
                  onPress={handleSaveCustomVaccine}
                  disabled={savingCustom}
                >
                  {savingCustom ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.btnConfirmText}>Lưu Phác Đồ</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* DATE PICKER CHO PHÁC ĐỒ TÙY CHỈNH */}
      <Modal
        visible={showCustomDatePicker}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setShowCustomDatePicker(false);
          setEditingCustomDoseIdx(null);
        }}
      >
        <TouchableOpacity
          style={styles.customCalendarOverlay}
          activeOpacity={1}
          onPress={() => {
            setShowCustomDatePicker(false);
            setEditingCustomDoseIdx(null);
          }}
        >
          <TouchableWithoutFeedback>
            <View style={styles.customCalendarCard}>
              <View style={styles.customCalendarHeader}>
                <Text style={styles.modalTitle}>
                  {editingCustomDoseIdx !== null
                    ? `Chọn ngày cho Mũi ${editingCustomDoseIdx + 1}`
                    : customIsCompleted
                      ? 'Chọn ngày đã tiêm mũi 1'
                      : 'Chọn ngày dự kiến tiêm mũi 1'}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setShowCustomDatePicker(false);
                    setEditingCustomDoseIdx(null);
                  }}
                >
                  <AppIcon name="close" style={styles.modalClose} standalone />
                </TouchableOpacity>
              </View>
              <CalendarPicker
                value={
                  editingCustomDoseIdx !== null
                    ? (customDosesList[editingCustomDoseIdx]?.date || new Date().toISOString().slice(0, 10))
                    : (customScheduledDate || new Date().toISOString().slice(0, 10))
                }
                maxDate={
                  editingCustomDoseIdx !== null
                    ? (customDosesList[editingCustomDoseIdx]?.completed ? new Date().toISOString().slice(0, 10) : undefined)
                    : (customIsCompleted ? new Date().toISOString().slice(0, 10) : undefined)
                }
                locale="vi"
                onDateChange={(date) => {
                  const todayIso = new Date().toISOString().slice(0, 10);
                  if (editingCustomDoseIdx !== null) {
                    const targetDose = customDosesList[editingCustomDoseIdx];
                    if (targetDose?.completed && date > todayIso) {
                      showAppAlert('Ngày không hợp lệ', 'Ngày tiêm thực tế của mũi đã tiêm không thể ở tương lai.');
                      return;
                    }
                    setCustomDosesList((prev) =>
                      prev.map((d, i) => (i === editingCustomDoseIdx ? { ...d, date } : d))
                    );
                    if (editingCustomDoseIdx === 0) {
                      setCustomScheduledDate(date);
                    }
                    setEditingCustomDoseIdx(null);
                    setShowCustomDatePicker(false);
                    return;
                  }
                  if (customIsCompleted && date > todayIso) {
                    showAppAlert('Ngày không hợp lệ', 'Ngày tiêm thực tế không thể ở tương lai.');
                    return;
                  }
                  setCustomScheduledDate(date);
                  setCustomAdministeredDate(date);
                  setCustomDosesList((prev) =>
                    prev.map((d, i) => (i === 0 ? { ...d, date } : d))
                  );
                  setShowCustomDatePicker(false);
                }}
              />
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* MODAL GHI NHẬN / ĐIỀN THÔNG TIN MŨI TIÊM (TÊN VẮC-XIN, SỐ LÔ, CƠ SỞ, NGÀY, GHI CHÚ) */}
      <Modal
        visible={Boolean(selectedDoseItem)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedDoseItem(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setSelectedDoseItem(null)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.modalContainer}>
              <View style={styles.modalHeader}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.modalTitle} numberOfLines={1}>
                    {selectedDoseItem?.disease_prevented || selectedDoseItem?.vaccine_name || 'Thông tin mũi tiêm'}
                  </Text>
                  {selectedDoseItem ? (
                    <Text style={styles.modalSubtitle}>
                      {formatCleanDoseTitle(selectedDoseItem)}
                      {selectedDoseItem.scheduled_date ? ` • Khuyến nghị: ${formatVNDate(selectedDoseItem.scheduled_date)}` : ''}
                    </Text>
                  ) : null}
                </View>
                <TouchableOpacity onPress={() => setSelectedDoseItem(null)} style={styles.modalCloseBtn}>
                  <AppIcon name="close" style={styles.modalClose} standalone />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScroll} keyboardShouldPersistTaps="handled">
                <Text style={styles.optionalNoteHeader}>
                  Điền các thông tin dưới đây (tất cả đều không bắt buộc nhập):
                </Text>

                {/* 1. Tên vắc-xin */}
                <Text style={styles.fieldLabel}>Tên vắc-xin</Text>
                <TextInput
                  style={styles.input}
                  value={doseModalVaccineName}
                  onChangeText={setDoseModalVaccineName}
                  placeholder="Ví dụ: Hexaxim, Infanrix, Synflorix..."
                  placeholderTextColor="#94A3B8"
                />

                {/* 2. Số lô */}
                <Text style={styles.fieldLabel}>Số lô vắc-xin</Text>
                <TextInput
                  style={styles.input}
                  value={doseModalBatch}
                  onChangeText={setDoseModalBatch}
                  placeholder="Lot No. trên nhãn hoặc sổ tiêm"
                  placeholderTextColor="#94A3B8"
                />

                {/* 3. Cơ sở tiêm */}
                <Text style={styles.fieldLabel}>Cơ sở tiêm chủng</Text>
                <TextInput
                  style={styles.input}
                  value={doseModalLocation}
                  onChangeText={setDoseModalLocation}
                  placeholder="Ví dụ: Trung tâm VNVC, Trạm Y tế..."
                  placeholderTextColor="#94A3B8"
                />

                {/* 4. Ngày tiêm */}
                <Text style={styles.fieldLabel}>Ngày tiêm</Text>
                <TouchableOpacity
                  style={styles.customDateField}
                  onPress={() => setShowDoseDatePicker(true)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.customDateValue}>
                    {formatVNDate(doseModalDate || new Date().toISOString().slice(0, 10))}
                  </Text>
                  <Text style={styles.customDateIcon}><AppIcon name="calendar-month-outline" /> ›</Text>
                </TouchableOpacity>

                {/* 5. Ghi chú */}
                <Text style={styles.fieldLabel}>Ghi chú</Text>
                <TextInput
                  style={[styles.input, { height: 60, textAlignVertical: 'top' }]}
                  value={doseModalNotes}
                  onChangeText={setDoseModalNotes}
                  placeholder="Ghi chú phản ứng sau tiêm, vị trí tiêm..."
                  placeholderTextColor="#94A3B8"
                  multiline
                />

                {/* Hai nút Hoàn thành và Bỏ qua ở cuối form */}
                <View style={styles.doseModalActionRow}>
                  <TouchableOpacity
                    style={styles.btnDoseModalSkip}
                    onPress={() => handleSubmitDoseModal('skipped')}
                    disabled={submittingDoseAction}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.btnDoseModalSkipText}>Bỏ qua</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.btnDoseModalDone}
                    onPress={() => handleSubmitDoseModal('completed')}
                    disabled={submittingDoseAction}
                    activeOpacity={0.8}
                  >
                    {submittingDoseAction ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.btnDoseModalDoneText}>Hoàn thành</Text>
                    )}
                  </TouchableOpacity>
                </View>

                {/* Nút Hoàn tác nếu mũi này đã được tiêm hoặc đã bỏ qua */}
                {(selectedDoseItem?.status === 'completed' || selectedDoseItem?.status === 'skipped') && (
                  <TouchableOpacity
                    style={styles.btnDoseModalUndo}
                    onPress={handleUndoFromModal}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.btnDoseModalUndoText}>Hoàn tác (Đưa về chưa tiêm)</Text>
                  </TouchableOpacity>
                )}
              </ScrollView>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* DATE PICKER CHO DOSE MODAL */}
      <Modal visible={showDoseDatePicker} transparent animationType="slide" onRequestClose={() => setShowDoseDatePicker(false)}>
        <TouchableOpacity
          style={styles.customCalendarOverlay}
          activeOpacity={1}
          onPress={() => setShowDoseDatePicker(false)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.customCalendarCard}>
              <View style={styles.customCalendarHeader}>
                <Text style={styles.modalTitle}>Chọn ngày tiêm</Text>
                <TouchableOpacity onPress={() => setShowDoseDatePicker(false)}>
                  <AppIcon name="close" style={styles.modalClose} standalone />
                </TouchableOpacity>
              </View>
              <CalendarPicker
                value={doseModalDate || new Date().toISOString().slice(0, 10)}
                maxDate={new Date().toISOString().slice(0, 10)}
                locale="vi"
                onDateChange={(date) => {
                  const todayStr = new Date().toISOString().slice(0, 10);
                  if (date > todayStr) {
                    showAppAlert('Ngày không hợp lệ', 'Ngày tiêm thực tế không thể ở tương lai.');
                    return;
                  }
                  setDoseModalDate(date);
                  setShowDoseDatePicker(false);
                }}
              />
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* MODAL THÊM MŨI THEO TỪNG BỆNH & HÃNG VẮC-XIN */}
      {Boolean(addDoseDisease) && (
        <AddDoseForDiseaseModal
          visible={Boolean(addDoseDisease)}
          diseaseName={addDoseDisease!}
          memberId={memberId}
          memberName={memberName}
          onClose={() => setAddDoseDisease(null)}
          onSuccess={async () => {
            await fetchVaccines(false);
          }}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  applyBox: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 10,
    padding: 12,
    marginTop: 14,
  },
  applyTitle: { fontSize: 13, fontWeight: '700', color: '#1E293B' },
  applyHint: { fontSize: 11.5, color: '#64748B', marginTop: 4, marginBottom: 8 },
  applyChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  applyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  applyChipOn: { backgroundColor: '#0D9488', borderColor: '#0D9488' },
  applyChipText: { fontSize: 13, color: '#334155', fontWeight: '600' },
  applyChipTextOn: { color: '#FFFFFF' },
  applyAll: { fontSize: 12.5, fontWeight: '700', color: '#0F766E' },
  diseaseNextDue: { fontSize: 12, fontWeight: '700', color: '#0D9488', marginTop: 3 },
  diseaseNextDueOverdue: { color: '#DC2626' },
  diseaseLastDone: { fontSize: 12, color: '#64748B', marginTop: 3 },
  customIntervalBox: {
    backgroundColor: '#F0F9FF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    padding: 10,
    marginTop: 4,
    marginBottom: 8,
  },
  customIntervalTitle: { fontSize: 13, fontWeight: '800', color: '#0369A1', marginBottom: 4 },
  customIntervalLine: { fontSize: 12, color: '#334155', lineHeight: 18 },
  customIntervalChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4, marginBottom: 8 },
  customIntervalChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  customIntervalChipActive: { borderColor: '#0D9488', backgroundColor: '#F0FDFA' },
  customIntervalChipDisabled: { opacity: 0.4 },
  customIntervalChipText: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  customIntervalChipTextActive: { color: '#0D9488', fontWeight: '700' },
  customIntervalWarn: { fontSize: 12, color: '#B91C1C', marginTop: 4 },
  customIntervalPlan: { fontSize: 12, color: '#0F766E', marginTop: 6, marginBottom: 8, lineHeight: 18 },
  customDoseListContainer: {
    marginTop: 6,
    marginBottom: 10,
    gap: 8,
  },
  customDoseBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  customDoseBarCompleted: {
    backgroundColor: '#F0FDFA',
    borderColor: '#0D9488',
  },
  customDoseLeftTouch: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 8,
  },
  customDoseCheckbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  customDoseCheckboxChecked: {
    backgroundColor: '#0D9488',
    borderColor: '#0D9488',
  },
  customDoseLabelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  customDoseLabelTextCompleted: {
    color: '#0F766E',
  },
  customDoseDateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  customDoseDateText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  customDoseFootnote: {
    fontSize: 11.5,
    fontStyle: 'italic',
    color: '#64748B',
    marginTop: 2,
  },
  container: { flex: 1 },
  scrollContent: { paddingBottom: 32 },
  loadingBox: {
    flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 60,
  },
  loadingText: {
    fontSize: 13, color: '#64748B', marginTop: 10,
  },

  // Authority source banner
  sourceBanner: {
    backgroundColor: '#F0FDFA',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#CCFBF1',
  },
  birthDateNoticeCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  birthDateNoticeTitle: { fontSize: 13, fontWeight: '700', color: '#B45309' },
  birthDateNoticeDesc: { fontSize: 11, color: '#92400E', marginTop: 2, lineHeight: 16 },
  btnSetBirthDate: {
    backgroundColor: '#D97706',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  btnSetBirthDateText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  sourceBannerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
    gap: 6,
  },
  sourceBannerIcon: { fontSize: 16 },
  sourceBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  sourceBannerDesc: {
    fontSize: 11,
    color: '#115E59',
    lineHeight: 17,
  },

  // Main Title & Combobox Filter Row
  headerFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 12,
  },
  pageMainHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  comboboxTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 6,
  },
  comboboxLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0F766E',
  },
  comboboxChevron: {
    fontSize: 12,
    color: '#64748B',
  },

  // Combobox Modal
  dropdownModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dropdownModalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 6,
  },
  dropdownModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
    marginBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  dropdownModalTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  dropdownModalClose: {
    fontSize: 16,
    color: '#94A3B8',
    padding: 2,
  },
  dropdownModalItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginVertical: 2,
  },
  dropdownModalItemActive: {
    backgroundColor: '#F0FDFA',
  },
  dropdownModalItemText: {
    fontSize: 13,
    color: '#334155',
    fontWeight: '500',
  },
  dropdownModalItemTextActive: {
    color: '#0D9488',
    fontWeight: '700',
  },
  dropdownCheckmark: {
    fontSize: 14,
    color: '#0D9488',
    fontWeight: '800',
  },

  // Main tab switcher
  mainTabNavWrapper: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 4,
    marginBottom: 14,
    gap: 6,
  },
  mainTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
    gap: 8,
  },
  mainTabBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  mainTabBtnIcon: {
    fontSize: 20,
    opacity: 0.6,
  },
  mainTabBtnIconActive: {
    opacity: 1,
  },
  mainTabBtnTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  mainTabBtnTitleActive: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0D9488',
  },
  mainTabBtnSub: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 1,
  },
  mainTabBtnSubActive: {
    color: '#0F766E',
    fontWeight: '600',
  },
  badgeActionCount: {
    backgroundColor: '#DC2626',
    borderRadius: 10,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  badgeActionCountText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },

  // Age filter tabs for Lifetime schedule
  ageFilterWrapper: {
    marginBottom: 12,
  },
  ageFilterScroll: {
    gap: 8,
    paddingVertical: 2,
  },
  ageTabChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  ageTabChipActive: {
    backgroundColor: '#0D9488',
    borderColor: '#0D9488',
  },
  ageTabChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  ageTabChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  // Màn hình chào mừng tạo hồ sơ tiêm chủng lần đầu
  createProfileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#CCFBF1',
    marginVertical: 14,
    shadowColor: '#0D9488',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  createProfileIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#F0FDFA',
    borderWidth: 1.5,
    borderColor: '#99F6E4',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  createProfileIcon: {
    fontSize: 32,
  },
  createProfileTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
    textAlign: 'center',
  },
  createProfileSubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
    paddingHorizontal: 8,
  },
  existingDobBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDF4',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    marginBottom: 16,
  },
  existingDobLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#15803D',
  },
  existingDobValue: {
    fontSize: 14,
    fontWeight: '800',
    color: '#166534',
  },
  profileFeatureList: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 14,
    gap: 10,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  profileFeatureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  profileFeatureIcon: {
    fontSize: 16,
  },
  profileFeatureText: {
    flex: 1,
    fontSize: 12,
    color: '#334155',
    lineHeight: 18,
    fontWeight: '500',
  },
  btnCreateProfileSubmit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0D9488',
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 14,
    gap: 8,
    width: '100%',
    shadowColor: '#0D9488',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  btnCreateProfileSubmitIcon: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  btnCreateProfileSubmitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },

  // Empty state
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginVertical: 16,
  },
  emptyIcon: { fontSize: 48, marginBottom: 10 },
  emptyTitle: {
    fontSize: 16, fontWeight: '700', color: '#1E293B', marginBottom: 6, textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 13, color: '#64748B', textAlign: 'center', lineHeight: 18, marginBottom: 18,
  },
  btnGenerateLarge: {
    backgroundColor: '#0D9488', paddingHorizontal: 20, paddingVertical: 12,
    borderRadius: 12, alignItems: 'center',
  },
  btnGenerateLargeText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },

  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  overviewTitle: {
    fontSize: 14, fontWeight: '700', color: '#0F172A',
  },
  overviewSub: {
    fontSize: 11, color: '#64748B', marginTop: 1,
  },
  overviewCountBadge: {
    fontSize: 12,
    color: '#0D9488',
    fontWeight: '600',
    backgroundColor: '#E6F4F1',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  noFilterCard: {
    backgroundColor: '#FFFFFF',
    padding: 20,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginVertical: 10,
  },
  noFilterText: {
    fontSize: 13,
    color: '#64748B',
    fontStyle: 'italic',
  },

  // Disease Card Container
  diseaseCardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  diseaseCardHeader: {
    padding: 14,
  },
  diseaseCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  diseaseNameWrap: {
    flex: 1,
    marginRight: 10,
  },
  diseaseCardName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  diseaseAge: {
    marginTop: 4,
    fontSize: 11,
    color: '#64748B',
  },
  diseaseCardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  progressPillComplete: {
    backgroundColor: '#DCFCE7',
  },
  diseaseProgress: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F766E',
  },
  diseaseProgressComplete: {
    color: '#15803D',
  },
  expandChevron: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '700',
  },

  // Button Thêm mũi theo hãng & liều lượng cho từng bệnh
  btnAddDoseForDisease: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDFA',
    borderWidth: 1.5,
    borderColor: '#0D9488',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 8,
    marginBottom: 8,
  },
  btnAddDoseForDiseaseLeft: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#0D9488',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  btnAddDoseForDiseasePlus: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 18,
  },
  btnAddDoseForDiseaseContent: {
    flex: 1,
  },
  btnAddDoseForDiseaseTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  btnAddDoseForDiseaseSub: {
    fontSize: 11,
    color: '#115E59',
    marginTop: 2,
  },

  // Accordion Body
  accordionBody: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    padding: 14,
    backgroundColor: '#FAFAFA',
  },
  protocolBox: {
    backgroundColor: '#EFF6FF',
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  protocolHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  protocolTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E40AF',
  },
  protocolInterval: {
    fontSize: 11,
    color: '#1E3A8A',
    lineHeight: 16,
  },
  doseItemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  doseItemCardDone: {
    backgroundColor: '#F8FAFC',
    borderColor: '#BBF7D0',
  },
  doseItemCardSkipped: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    opacity: 0.85,
  },
  doseItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  doseItemInfo: {
    flex: 1,
    marginRight: 10,
  },
  doseItemName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  doseItemNameDone: {
    color: '#15803D',
  },
  doseItemDetailLine: {
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2.5,
    lineHeight: 18,
  },
  doseItemDetailBold: {
    fontWeight: '600',
    color: '#334155',
  },
  dateUpcoming: {
    color: '#0284C7',
    fontWeight: '700',
  },
  dateDone: {
    color: '#15803D',
    fontWeight: '700',
  },
  dateSkipped: {
    color: '#94A3B8',
    fontWeight: '600',
  },
  doseItemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  doseAgeBadgeRow: {
    marginTop: 4,
    marginBottom: 4,
    flexDirection: 'row',
  },
  doseAgeBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    alignSelf: 'flex-start',
  },
  doseAgeBadgeDone: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  doseAgeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1E40AF',
  },
  doseAgeBadgeTextDone: {
    color: '#166534',
  },
  doseItemVaccineName: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2.5,
  },
  doseMetaWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  doseMetaTag: {
    fontSize: 10,
    color: '#475569',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  doseItemNotes: {
    fontSize: 11,
    color: '#64748B',
    fontStyle: 'italic',
    marginTop: 3,
    lineHeight: 15,
  },
  doseItemDate: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
  doseItemReminder: {
    fontSize: 10,
    color: '#0284C7',
    marginTop: 2,
    fontWeight: '500',
  },
  advanceAlertBottomBox: {
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  advanceAlertBottomIcon: {
    fontSize: 18,
    marginTop: 1,
  },
  advanceAlertBottomTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0369A1',
    marginBottom: 2,
  },
  advanceAlertBottomDesc: {
    fontSize: 12,
    color: '#0C4A6E',
    lineHeight: 18,
  },
  doseItemActions: {
    alignItems: 'flex-end',
  },
  doneWrap: {
    alignItems: 'flex-end',
    gap: 4,
  },
  doneBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  doneBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
  },
  skippedBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  skippedBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  pendingBadge: {
    backgroundColor: '#F0FDFA',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  pendingBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F766E',
  },
  btnUndo: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  btnUndoText: {
    fontSize: 10,
    color: '#94A3B8',
    textDecorationLine: 'underline',
  },
  actionBtnRow: {
    flexDirection: 'row',
    gap: 6,
  },
  btnCheckDone: {
    backgroundColor: '#0D9488',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  btnCheckDoneText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  btnSkip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  btnSkipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },

  // Disease Info Toggle & Dropdown
  btnToggleDiseaseInfo: {
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    alignItems: 'center',
  },
  btnToggleDiseaseInfoText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  diseaseDetailsDropdown: {
    marginTop: 8,
    padding: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dropdownHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F766E',
    marginTop: 6,
    marginBottom: 2,
  },
  dropdownBody: {
    fontSize: 11,
    color: '#475569',
    lineHeight: 16,
  },

  btnAddCustom: {
    backgroundColor: '#F0FDF4',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderStyle: 'dashed',
    marginTop: 10,
  },
  btnAddCustomText: { fontSize: 13, fontWeight: '700', color: '#15803D' },

  // =====================================================================
  // STYLES DÀNH CHO TAB MŨI TIÊM SẮP TỚI TRONG NĂM (UPCOMING YEAR)
  // =====================================================================
  upcomingYearSection: {
    paddingTop: 2,
  },
  ageProfileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  ageProfileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  ageAvatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ageAvatarIcon: { fontSize: 22 },
  ageProfileInfo: { flex: 1 },
  ageProfileName: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  ageProfileDetail: { fontSize: 12, color: '#64748B', marginTop: 2 },
  ageBadgeRow: { marginTop: 4, flexDirection: 'row' },
  ageCurrentBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  ageCurrentBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#065F46',
  },
  ageStatsRow: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  ageStatItem: { flex: 1, alignItems: 'center' },
  ageStatNum: { fontSize: 16, fontWeight: '800' },
  ageStatLabel: { fontSize: 10, color: '#64748B', marginTop: 2, fontWeight: '500' },
  ageStatDivider: { width: 1, height: 24, backgroundColor: '#E2E8F0' },

  // Group styles
  upcomingGroup: { marginBottom: 14 },
  groupHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 10,
    marginBottom: 8,
    gap: 8,
  },
  groupHeadingIcon: { fontSize: 18 },
  groupHeadingOverdue: { backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA' },
  groupHeadingTitleOverdue: { fontSize: 13, fontWeight: '800', color: '#991B1B' },
  groupHeadingSubOverdue: { fontSize: 11, color: '#B91C1C', marginTop: 2, lineHeight: 15 },

  groupHeadingThisMonth: { backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A' },
  groupHeadingTitleThisMonth: { fontSize: 13, fontWeight: '800', color: '#92400E' },
  groupHeadingSubThisMonth: { fontSize: 11, color: '#B45309', marginTop: 2, lineHeight: 15 },

  groupHeadingUpcoming: { backgroundColor: '#F0F9FF', borderWidth: 1, borderColor: '#BAE6FD' },
  groupHeadingTitleUpcoming: { fontSize: 13, fontWeight: '800', color: '#075985' },
  groupHeadingSubUpcoming: { fontSize: 11, color: '#0369A1', marginTop: 2, lineHeight: 15 },

  groupHeadingDone: { backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#BBF7D0' },
  groupHeadingTitleDone: { fontSize: 13, fontWeight: '800', color: '#166534' },
  groupHeadingSubDone: { fontSize: 11, color: '#15803D', marginTop: 2, lineHeight: 15 },

  upcomingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  upcomingCardOverdue: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FFFDFD',
  },
  upcomingCardThisMonth: {
    borderColor: '#FCD34D',
    backgroundColor: '#FFFFFE',
  },
  upcomingCardDone: {
    borderColor: '#BBF7D0',
    backgroundColor: '#F7FDF9',
  },
  upcomingCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  upcomingStatusTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  tagOverdue: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  tagOverdueText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  tagThisMonth: {
    backgroundColor: '#F59E0B',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  tagThisMonthText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  tagUpcoming: {
    backgroundColor: '#0284C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  tagUpcomingText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  tagAgeGroup: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
  },
  upcomingVaccineName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  upcomingVaccineNameDone: {
    fontSize: 13,
    fontWeight: '700',
    color: '#15803D',
  },
  upcomingDoseName: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
  upcomingDateText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  upcomingDateDoneText: {
    fontSize: 11,
    color: '#16A34A',
    marginTop: 2,
  },
  upcomingActionCol: {
    marginLeft: 10,
    alignItems: 'flex-end',
    gap: 4,
  },
  btnDoneUpcoming: {
    backgroundColor: '#0D9488',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  btnDoneUpcomingText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  btnSkipUpcoming: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  btnSkipUpcomingText: {
    color: '#94A3B8',
    fontSize: 11,
    textDecorationLine: 'underline',
  },
  btnUndoUpcoming: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  btnUndoUpcomingText: {
    color: '#64748B',
    fontSize: 11,
    textDecorationLine: 'underline',
  },

  // Annual Flu Card
  annualFluCard: {
    backgroundColor: '#F0FDFA',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#99F6E4',
    marginBottom: 12,
  },
  annualFluHeader: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  annualFluIcon: { fontSize: 24 },
  annualFluTitle: { fontSize: 13, fontWeight: '800', color: '#0F766E' },
  annualFluDesc: { fontSize: 11, color: '#115E59', marginTop: 2, lineHeight: 16 },
  btnRecordFlu: {
    backgroundColor: '#0D9488',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  btnRecordFluText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },

  // All clear card
  allClearCard: {
    backgroundColor: '#F0FDF4',
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    marginBottom: 12,
  },
  allClearIcon: { fontSize: 40, marginBottom: 8 },
  allClearTitle: { fontSize: 15, fontWeight: '800', color: '#15803D', marginBottom: 4 },
  allClearDesc: { fontSize: 12, color: '#166534', textAlign: 'center', lineHeight: 18, marginBottom: 8 },
  allClearTip: {
    fontSize: 11,
    color: '#14532D',
    backgroundColor: '#DCFCE7',
    padding: 8,
    borderRadius: 8,
    lineHeight: 16,
    marginBottom: 12,
    textAlign: 'center',
  },
  btnAddCustomClear: {
    backgroundColor: '#15803D',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  btnAddCustomClearText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },

  // Custom date modal
  customDateField: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
  },
  customDateValue: { fontSize: 13, color: '#0F172A', fontWeight: '600' },
  customDatePlaceholder: { fontSize: 13, color: '#94A3B8' },
  customDateIcon: { fontSize: 18, color: '#0D9488' },
  customCalendarOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  customCalendarCard: { padding: 16, backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  customCalendarHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },

  // Modal styles
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    maxHeight: '92%', paddingBottom: 8,
  },
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 16, borderBottomWidth: 1, borderBottomColor: '#F1F5F9',
  },
  modalTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  modalCloseBtn: { padding: 4 },
  modalClose: { fontSize: 18, color: '#64748B' },
  modalScroll: { maxHeight: 380, paddingHorizontal: 16, paddingTop: 4 },
  fieldLabel: {
    fontSize: 12, fontWeight: '600', color: '#334155', marginBottom: 4, marginTop: 12,
  },
  input: {
    backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9,
    fontSize: 13, color: '#0F172A',
  },
  modalFooter: {
    flexDirection: 'row', gap: 10, padding: 16,
    borderTopWidth: 1, borderTopColor: '#F1F5F9',
  },
  btnCancel: {
    flex: 1, paddingVertical: 12, borderRadius: 12,
    backgroundColor: '#F1F5F9', alignItems: 'center',
  },
  btnCancelText: { fontSize: 13, fontWeight: '600', color: '#64748B' },
  btnConfirm: {
    flex: 2, paddingVertical: 12, borderRadius: 12,
    backgroundColor: '#0D9488', alignItems: 'center',
  },
  btnConfirmText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  familySyncNote: {
    backgroundColor: '#EFF6FF',
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  familySyncNoteText: {
    fontSize: 11,
    color: '#1E40AF',
    lineHeight: 16,
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  optionalNoteHeader: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 4,
    lineHeight: 18,
  },
  btnClearDate: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  btnClearDateText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  doseModalActionRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
    marginBottom: 10,
  },
  btnDoseModalSkip: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  btnDoseModalSkipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  btnDoseModalDone: {
    flex: 1.5,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#0D9488',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDoseModalDoneText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  btnDoseModalUndo: {
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  btnDoseModalUndoText: {
    fontSize: 12,
    color: '#DC2626',
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
