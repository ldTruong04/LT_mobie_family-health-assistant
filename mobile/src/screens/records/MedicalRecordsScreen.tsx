import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  TouchableOpacity,
  TextInput,
  Modal,
  ScrollView,
  Image,
  ActivityIndicator,
  TouchableWithoutFeedback,
} from 'react-native';
import { Header } from '../../components/common/Header';
import { LoadingState, EmptyState } from '../../components/common/LoadingState';
import { MemberSelectorBar } from '../../components/common/MemberSelectorBar';
import { AddMedicalRecordModal } from './AddMedicalRecordModal';
import { MedicalDocumentCameraModal } from '../../components/common/MedicalDocumentCameraModal';
import { FamilyModal } from '../family/FamilyModal';
import { useFamily } from '../../context/FamilyContext';
import { useToast } from '../../context/ToastContext';
import { useSeniorMode } from '../../context/SeniorModeContext';
import { useNotifications } from '../../context/NotificationContext';
import { Button } from '../../components/common/Button';
import { recordsService } from '../../api/records.service';
import { MedicalRecord, OCRResultData, RecordType } from '../../types';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { parseDocumentImages } from '../../utils/cameraHelper';
import { PeriodicCompareModal } from './PeriodicCompareModal';
import { MainTabParamList } from '../../types';

import { AppIcon, withIcons } from '../../components/common/AppIcon';
type FilterKey = 'all' | RecordType;
/** Trùng với các loại bệnh án ở màn thêm bệnh án (kèm Tiêm chủng do sổ tiêm chủng tạo ra). */
const FILTERS: { key: FilterKey; label: string; icon: string }[] = [
  { key: 'all', label: 'Tất cả', icon: 'clipboard-text-outline' },
  { key: 'new_exam', label: 'Khám bệnh', icon: '🩺' },
  { key: 're_exam', label: 'Tái khám', icon: '🔄' },
  { key: 'periodic_exam', label: 'Khám định kỳ', icon: '📅' },
  { key: 'lab_test', label: 'Xét nghiệm', icon: '🧪' },
  { key: 'inpatient', label: 'Nằm viện', icon: '🏥' },
  { key: 'vaccination', label: 'Tiêm chủng', icon: '💉' },
];
const TYPE_META: Record<RecordType, { icon: string; label: string }> = {
  new_exam: { icon: '🩺', label: 'Khám bệnh' },
  re_exam: { icon: '🔄', label: 'Tái khám' },
  periodic_exam: { icon: '📅', label: 'Khám định kỳ' },
  lab_test: { icon: '🧪', label: 'Xét nghiệm' },
  inpatient: { icon: '🏥', label: 'Nằm viện' },
  vaccination: { icon: '💉', label: 'Tiêm chủng' },
};
const MONTHS_VI = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'];

/** "2026-11-05" hoặc ISO → Date theo giờ địa phương (không lệch múi giờ) */
const toLocalDate = (v?: string | null): Date | null => {
  if (!v) return null;
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m && String(v).length <= 10) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
};
const fmtDate = (d: Date | null) =>
  d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '';
const daysUntil = (d: Date) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
};

export const MedicalRecordsScreen: React.FC = () => {
  const { activeMember, canOperateActiveMember } = useFamily();
  const { showSuccess, showError } = useToast();
  const { scaleFont } = useSeniorMode();
  const { refreshNotifications } = useNotifications();
  const [records, setRecords] = useState<MedicalRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [showFamilyModal, setShowFamilyModal] = useState(false);
  const [ocrExtractedData, setOcrExtractedData] = useState<OCRResultData | null>(null);
  const [previewImageUri, setPreviewImageUri] = useState<string | null>(null);

  // 3-dots menu & action states
  const [selectedRecordForAction, setSelectedRecordForAction] = useState<MedicalRecord | null>(null);
  const [showActionModal, setShowActionModal] = useState(false);
  const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<MedicalRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRecordType, setSelectedRecordType] = useState<FilterKey>('all');
  const [showTypeFilterModal, setShowTypeFilterModal] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showCompare, setShowCompare] = useState(false);
  const listRef = useRef<FlatList<MedicalRecord>>(null);
  const route = useRoute<RouteProp<MainTabParamList, 'RecordsTab'>>();
  const navigation = useNavigation<any>();
  const focusRecordId = route.params?.focusRecordId;

  // Phân trang danh sách bệnh án: hiển thị 10 cái đầu tiên, vuốt xuống tải tiếp 10 cái
  const PAGE_SIZE = 10;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);

  // Reset về 10 khi đổi thành viên, tìm kiếm hoặc bộ lọc loại hồ sơ
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [activeMember?.memberId, searchQuery, selectedRecordType]);

  const fetchRecords = useCallback(async () => {
    if (!activeMember?.memberId) return;
    setLoading(true);
    try {
      const data = await recordsService.getMemberRecords(activeMember.memberId);
      setRecords(Array.isArray(data) ? data : []);
    } catch (e: any) {
      console.warn('Lỗi lấy danh sách hồ sơ khám:', e);
      showError(e?.response?.data?.message || 'Không thể tải danh sách hồ sơ khám.');
    } finally {
      setLoading(false);
    }
  }, [activeMember, showError]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  const onRefresh = async () => {
    setRefreshing(true);
    setVisibleCount(PAGE_SIZE);
    await fetchRecords();
    setRefreshing(false);
  };

  const handleDeleteRecord = async () => {
    if (!selectedRecordForAction) return;
    setDeleting(true);
    try {
      await recordsService.deleteMedicalRecord(selectedRecordForAction.id);
      showSuccess('Đã xóa hồ sơ khám bệnh thành công!');
      setShowDeleteConfirmModal(false);
      setSelectedRecordForAction(null);
      fetchRecords();
    } catch (e: any) {
      showError(e?.response?.data?.message || 'Không thể xóa hồ sơ khám bệnh.');
    } finally {
      setDeleting(false);
    }
  };

  // Called when phone camera snaps document and AI OCR extracts JSON
  const handleCameraScanCompleted = (ocrData: OCRResultData) => {
    setOcrExtractedData(ocrData);
    setShowAddModal(true);
  };

  // Helper function to normalize record_type from various stored values (code, Vietnamese string, reason, etc.)
  const normalizeRecordType = (typeStr?: string, reason?: string, diagnosis?: string): RecordType => {
    if (!typeStr) return 'new_exam';
    if ((Object.keys(TYPE_META) as string[]).includes(typeStr)) return typeStr as RecordType;
    const s = `${typeStr} ${reason || ''} ${diagnosis || ''}`.toLowerCase().trim();
    if (s.includes('inpatient') || s.includes('nằm viện') || s.includes('nội trú') || s.includes('ra viện')) {
      return 'inpatient';
    }
    if (s.includes('vaccin') || s.includes('tiêm') || s.includes('tiem')) {
      return 'vaccination';
    }
    if (s.includes('xét nghiệm') || s.includes('xet_nghiem') || s.includes('lab_test') || s.includes('cận lâm sàng')) {
      return 'lab_test';
    }
    if (s.includes('định kỳ') || s.includes('dinh_ky') || s.includes('periodic') || s.includes('tổng quát') || s.includes('tong_quat')) {
      return 'periodic_exam';
    }
    if (s.includes('tái khám') || s.includes('tai_kham') || s.includes('re_exam') || s.includes('tai-kham')) {
      return 're_exam';
    }
    return 'new_exam';
  };

  // Filter records by keyword search & record type
  const filteredRecords = records.filter((r) => {
    // 1. Record type filter with normalization
    const rType = normalizeRecordType(
      r.record_type || r.recordType,
      r.reason_for_visit || r.reasonForVisit,
      r.preliminary_diagnosis || r.preliminaryDiagnosis
    );
    if (selectedRecordType !== 'all' && rType !== selectedRecordType) return false;

    // 2. Keyword search
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const facility = (r.medical_facility || r.medicalFacility || '').toLowerCase();
    const reason = (r.reason_for_visit || r.reasonForVisit || '').toLowerCase();
    const diagnosis = (r.preliminary_diagnosis || r.preliminaryDiagnosis || '').toLowerCase();
    const extra = `${r.icd_code || ''} ${r.department || ''} ${r.doctor_name || ''} ${(r.lab_results || []).map((l) => l.test_name).join(' ')} ${(r.prescriptions?.[0]?.medications || []).map((m: any) => m.name).join(' ')}`.toLowerCase();
    return facility.includes(q) || reason.includes(q) || diagnosis.includes(q) || extra.includes(q);
  });

  // Các lần khám định kỳ / xét nghiệm có số liệu (chỉ số xét nghiệm hoặc sinh hiệu) để đối chiếu
  const periodicRecords = useMemo(
    () =>
      records.filter((r) => {
        const t = normalizeRecordType(r.record_type || r.recordType, r.reason_for_visit, r.preliminary_diagnosis);
        if (t !== 'periodic_exam' && t !== 'lab_test') return false;
        return (r.lab_results || []).length > 0 || Boolean(r.details?.visitVitals);
      }),
    [records]
  );
  const periodicCount = periodicRecords.length;

  useEffect(() => {
    if (!focusRecordId || loading || records.length === 0) return;
    const idx = records.findIndex((r) => r.id === focusRecordId);
    if (idx < 0) return;
    setSearchQuery('');
    setSelectedRecordType('all');
    setVisibleCount((c) => Math.max(c, idx + 1));
    setExpandedId(focusRecordId);
    navigation.setParams({ focusRecordId: undefined });
    setTimeout(() => {
      try {
        listRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.1 });
      } catch {
        // danh sách chưa dựng xong hàng cần cuộn tới
      }
    }, 350);
  }, [focusRecordId, loading, records, navigation]);

  const formatExamDateTime = (examDateStr?: string, createdAtStr?: string) => {
    const str = examDateStr || createdAtStr || '';
    if (!str) return '';

    if (/^\d{4}-\d{2}-\d{2}$/.test(str.trim())) {
      const [y, m, d] = str.trim().split('-');
      if (createdAtStr) {
        const createdDate = new Date(createdAtStr);
        if (!isNaN(createdDate.getTime())) {
          const hh = String(createdDate.getHours()).padStart(2, '0');
          const mm = String(createdDate.getMinutes()).padStart(2, '0');
          return `${hh}:${mm} ${d}/${m}/${y}`;
        }
      }
      return `08:00 ${d}/${m}/${y}`;
    }

    const parsed = new Date(str);
    if (isNaN(parsed.getTime())) {
      return str;
    }

    const d = String(parsed.getDate()).padStart(2, '0');
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const y = parsed.getFullYear();
    const hh = String(parsed.getHours()).padStart(2, '0');
    const mm = String(parsed.getMinutes()).padStart(2, '0');

    if (hh === '00' && mm === '00' && createdAtStr) {
      const createdDate = new Date(createdAtStr);
      if (!isNaN(createdDate.getTime())) {
        const cHH = String(createdDate.getHours()).padStart(2, '0');
        const cMM = String(createdDate.getMinutes()).padStart(2, '0');
        return `${cHH}:${cMM} ${d}/${m}/${y}`;
      }
    }

    return `${hh}:${mm} ${d}/${m}/${y}`;
  };

  // Lịch hẹn tái khám sắp tới (ghim trên đầu danh sách)
  const upcomingFollowUps = useMemo(() => {
    return records
      .map((r) => ({ r, d: toLocalDate(r.follow_up_date) }))
      .filter((x) => x.d && daysUntil(x.d as Date) >= 0)
      .sort((a, b) => (a.d as Date).getTime() - (b.d as Date).getTime())
      .slice(0, 2);
  }, [records]);

  const renderTimelineItem = ({ item, index }: { item: MedicalRecord; index: number }) => {
    const examDateObj = toLocalDate(item.examination_date || item.examinationDate || item.created_at);
    const prev = index > 0 ? displayedRecords[index - 1] : null;
    const prevDate = prev ? toLocalDate(prev.examination_date || prev.examinationDate || prev.created_at) : null;
    const showMonthHeader =
      !!examDateObj &&
      (!prevDate || prevDate.getMonth() !== examDateObj.getMonth() || prevDate.getFullYear() !== examDateObj.getFullYear());

    const facility = item.medical_facility || item.medicalFacility || '';
    const reason = item.reason_for_visit || item.reasonForVisit || '';
    const diagnosis = item.preliminary_diagnosis || item.preliminaryDiagnosis || '';
    const conclusion = item.doctor_conclusion || item.doctorConclusion || '';
    const meds: any[] = item.prescriptions?.[0]?.medications || [];
    const labs = item.lab_results || [];
    const abnormal = labs.filter((l) => l.flag === 'high' || l.flag === 'low');
    const details: any = item.details || {};
    const vac = details.vaccine;
    const recordType = normalizeRecordType(item.record_type || item.recordType, reason, diagnosis);
    const meta = TYPE_META[recordType];
    const title =
      recordType === 'vaccination'
        ? vac?.name
          ? `${vac.name}${vac.doseOrder ? ` · mũi ${vac.doseOrder}` : ''}`
          : reason
        : recordType === 'lab_test'
          ? reason || 'Xét nghiệm'
          : diagnosis || reason;
    const followUp = toLocalDate(item.follow_up_date);
    const discharge = toLocalDate(item.discharge_date);
    const expanded = expandedId === item.id;
    const documentImgs = parseDocumentImages(
      item.document_images || item.documentImages || item.document_image_url || item.documentImageUrl
    );
    const expList = item.expenses && item.expenses.length > 0 ? item.expenses : item.expense ? [item.expense] : [];
    const totalCost = expList.reduce((sum: number, e: any) => sum + Number(e.total_amount ?? e.amount ?? 0), 0);

    return (
      <View>
        {showMonthHeader && examDateObj ? (
          <Text style={styles.monthHeader}>
            {MONTHS_VI[examDateObj.getMonth()]}/{examDateObj.getFullYear()}
          </Text>
        ) : null}
        <TouchableOpacity
          style={[styles.recordCard, expanded && styles.recordCardExpanded]}
          activeOpacity={0.85}
          onPress={() => setExpandedId(expanded ? null : item.id)}
        >
          <View style={styles.recordHeadRow}>
            <View style={styles.recordIconBubble}>
              <AppIcon name={meta.icon} style={styles.recordIcon} standalone />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.recordTitleRow}>
                <Text style={styles.recordTitle} numberOfLines={expanded ? undefined : 2}>
                  {title || meta.label}
                </Text>
                {item.icd_code ? <Text style={styles.icdBadge}>{item.icd_code}</Text> : null}
              </View>
              <Text style={styles.recordSub} numberOfLines={1}>
                {facility}
                {item.department ? ` · ${item.department}` : ''}
              </Text>
              <Text style={styles.recordSub}>
                {withIcons(meta.label)} · {fmtDate(examDateObj)}
                {recordType === 'inpatient' && discharge
                  ? ` → ${fmtDate(discharge)} (${Math.max(1, Math.round((discharge.getTime() - (examDateObj?.getTime() || 0)) / 86400000))} ngày)`
                  : ''}
              </Text>
            </View>
            {canOperateActiveMember ? (
              <TouchableOpacity
                style={styles.moreOptionsBtn}
                onPress={(e) => {
                  e?.stopPropagation?.();
                  setSelectedRecordForAction(item);
                  setShowActionModal(true);
                }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={styles.moreOptionsText}>⋮</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Dòng tóm tắt */}
          <View style={styles.summaryChipsRow}>
            {abnormal.length > 0 ? (
              <Text style={[styles.summaryChip, styles.summaryChipDanger]}>
                {abnormal.length} chỉ số bất thường
              </Text>
            ) : labs.length > 0 ? (
              <Text style={[styles.summaryChip, styles.summaryChipOk]}>{labs.length} chỉ số bình thường</Text>
            ) : null}
            {meds.length > 0 ? <Text style={styles.summaryChip}><AppIcon name="pill" /> {meds.length} thuốc</Text> : null}
            {followUp ? (
              <Text style={[styles.summaryChip, daysUntil(followUp) >= 0 ? styles.summaryChipWarn : null]}>
                <AppIcon name="bell-outline" /> Hẹn {fmtDate(followUp)}
              </Text>
            ) : null}
            {totalCost > 0 ? <Text style={styles.summaryChip}><AppIcon name="cash" /> {totalCost.toLocaleString('vi-VN')}đ</Text> : null}
            {documentImgs.length > 0 ? <Text style={styles.summaryChip}><AppIcon name="paperclip" /> {documentImgs.length}</Text> : null}
          </View>
          {!expanded && abnormal.length > 0 ? (
            <Text style={styles.abnormalPreview} numberOfLines={1}>
              {abnormal
                .slice(0, 3)
                .map((l) => `${l.test_name} ${l.result_value}${l.flag === 'high' ? '↑' : '↓'}`)
                .join(' · ')}
            </Text>
          ) : null}

          {/* Chi tiết khi mở rộng */}
          {expanded ? (
            <View style={styles.expandBody}>
              {recordType !== 'vaccination' && recordType !== 'lab_test' && reason && reason !== title ? (
                <Text style={styles.detailLine}>
                  <Text style={styles.detailLabel}>{recordType === 'inpatient' ? 'Lý do vào viện: ' : 'Lý do khám: '}</Text>
                  {reason}
                </Text>
              ) : null}
              {recordType === 'lab_test' && diagnosis ? (
                <Text style={styles.detailLine}>
                  <Text style={styles.detailLabel}>Chẩn đoán: </Text>
                  {diagnosis}
                </Text>
              ) : null}
              {item.doctor_name ? (
                <Text style={styles.detailLine}>
                  <Text style={styles.detailLabel}>Bác sĩ: </Text>
                  {item.doctor_name}
                </Text>
              ) : null}
              {details.visitVitals ? (
                <Text style={styles.detailLine}>
                  <Text style={styles.detailLabel}>Sinh hiệu: </Text>
                  {[
                    details.visitVitals.systolicBp && details.visitVitals.diastolicBp
                      ? `HA ${details.visitVitals.systolicBp}/${details.visitVitals.diastolicBp}`
                      : '',
                    details.visitVitals.pulse ? `mạch ${details.visitVitals.pulse}` : '',
                    details.visitVitals.temperature ? `${details.visitVitals.temperature}°C` : '',
                    details.visitVitals.weight ? `${details.visitVitals.weight} kg` : '',
                    details.visitVitals.spo2 ? `SpO₂ ${details.visitVitals.spo2}%` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              ) : null}
              {details.treatmentMethod ? (
                <Text style={styles.detailLine}>
                  <Text style={styles.detailLabel}>Điều trị: </Text>
                  {details.treatmentMethod}
                </Text>
              ) : null}
              {vac ? (
                <Text style={styles.detailLine}>
                  <Text style={styles.detailLabel}>Vắc-xin: </Text>
                  {[vac.disease ? `phòng ${vac.disease}` : '', vac.lotNumber ? `lô ${vac.lotNumber}` : '', vac.reaction ? `phản ứng: ${vac.reaction}` : '']
                    .filter(Boolean)
                    .join(' · ') || vac.name}
                </Text>
              ) : null}

              {labs.length > 0 ? (
                <View style={styles.labTable}>
                  {labs.map((l, i) => (
                    <View key={i} style={[styles.labTableRow, i % 2 === 1 && styles.labTableRowAlt]}>
                      <Text style={styles.labTableName} numberOfLines={1}>{l.test_name}</Text>
                      <Text
                        style={[
                          styles.labTableValue,
                          l.flag === 'high' || l.flag === 'low' ? styles.labTableValueBad : null,
                        ]}
                      >
                        {l.result_value}
                        {l.flag === 'high' ? ' ↑' : l.flag === 'low' ? ' ↓' : ''}
                      </Text>
                      <Text style={styles.labTableRef} numberOfLines={1}>
                        {[l.unit, l.reference_range].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {conclusion ? (
                <View style={styles.diagnosisBox}>
                  <Text style={styles.diagnosisTitle}>
                    {recordType === 'lab_test' ? 'Kết luận' : recordType === 'inpatient' ? 'Lời dặn khi ra viện' : 'Lời dặn của bác sĩ'}
                  </Text>
                  <Text style={styles.diagnosisContent}>{conclusion}</Text>
                </View>
              ) : null}

              {meds.length > 0 ? (
                <View style={styles.prescriptionBox}>
                  <Text style={styles.prescTitle}><AppIcon name="pill" /> Đơn thuốc</Text>
                  {meds.map((med: any, mIdx: number) => (
                    <View key={mIdx} style={styles.medRow}>
                      <Text style={styles.medName}>
                        • {withIcons(med.name)}
                        {med.total_quantity || med.quantity ? ` — SL: ${med.total_quantity || med.quantity}` : med.dosage ? ` (${med.dosage})` : ''}
                      </Text>
                      <Text style={styles.medFreq}>{med.usage_instructions || med.usage || med.frequency}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {totalCost > 0 ? (
                <Text style={styles.detailLine}>
                  <Text style={styles.detailLabel}>Chi phí: </Text>
                  {totalCost.toLocaleString('vi-VN')}đ
                </Text>
              ) : null}

              {documentImgs.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.attachedImagesScroll}>
                  {documentImgs.map((imgUri, imgIdx) => (
                    <TouchableOpacity key={imgIdx} onPress={() => setPreviewImageUri(imgUri)} activeOpacity={0.8}>
                      <Image source={{ uri: imgUri }} style={styles.attachedImageThumb} />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              ) : null}

              {canOperateActiveMember ? (
                <TouchableOpacity
                  style={styles.editInlineBtn}
                  onPress={() => {
                    setEditingRecord(item);
                    setShowAddModal(true);
                  }}
                >
                  <Text style={styles.editInlineText}><AppIcon name="pencil-outline" /> Sửa bệnh án</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </TouchableOpacity>
      </View>
    );
  };
  // Danh sách hiển thị phân trang 10 cái đầu tiên
  const displayedRecords = useMemo(() => {
    return filteredRecords.slice(0, visibleCount);
  }, [filteredRecords, visibleCount]);

  const handleLoadMore = () => {
    if (loadingMore) return;
    if (visibleCount < filteredRecords.length) {
      setLoadingMore(true);
      setTimeout(() => {
        setVisibleCount((prev) => prev + PAGE_SIZE);
        setLoadingMore(false);
      }, 250);
    }
  };

  const renderListFooter = () => {
    if (loadingMore) {
      return (
        <View style={styles.loadMoreContainer}>
          <ActivityIndicator size="small" color="#129477" />
          <Text style={styles.loadMoreText}>Đang tải tiếp 10 hồ sơ...</Text>
        </View>
      );
    }
    if (filteredRecords.length > PAGE_SIZE && visibleCount < filteredRecords.length) {
      return (
        <TouchableOpacity
          style={styles.loadMoreBtn}
          onPress={handleLoadMore}
          activeOpacity={0.7}
        >
          <Text style={styles.loadMoreBtnText}>
            Vuốt hoặc chạm để tải tiếp 10 hồ sơ ({filteredRecords.length - visibleCount} còn lại)
          </Text>
        </TouchableOpacity>
      );
    }
    if (filteredRecords.length > PAGE_SIZE && visibleCount >= filteredRecords.length) {
      return (
        <View style={styles.endOfListContainer}>
          <Text style={styles.endOfListText}>
            <AppIcon name="check" /> Đã hiển thị đầy đủ {filteredRecords.length} hồ sơ bệnh án
          </Text>
        </View>
      );
    }
    return null;
  };

  const renderSearchAndFilter = () => (
    <>
      {periodicCount > 0 ? (
        <TouchableOpacity style={styles.compareBanner} onPress={() => setShowCompare(true)} activeOpacity={0.85}>
          <AppIcon name="chart-line" size={20} color="#0F766E" standalone />
          <View style={{ flex: 1 }}>
            <Text style={styles.compareTitle}>Đối chiếu kết quả khám định kỳ</Text>
            <Text style={styles.compareSub}>
              So sánh chỉ số qua {periodicCount} lần khám, xét nghiệm và nhờ AI nhận xét xu hướng
            </Text>
          </View>
          <AppIcon name="chevron-right" size={20} color="#0F766E" standalone />
        </TouchableOpacity>
      ) : null}

      {upcomingFollowUps.map(({ r, d }) => {
        const n = daysUntil(d as Date);
        return (
          <View key={r.id} style={styles.followUpBanner}>
            <Text style={styles.followUpText}>
              <AppIcon name="bell-outline" /> {normalizeRecordType(r.record_type) === 'vaccination' ? 'Hẹn mũi tiếp' : 'Tái khám'} {r.medical_facility}
              {r.department ? ` · ${r.department}` : ''}
            </Text>
            <Text style={styles.followUpDate}>
              {fmtDate(d)} · {n === 0 ? 'hôm nay' : n === 1 ? 'ngày mai' : `còn ${n} ngày`}
            </Text>
          </View>
        );
      })}
    </>
  );

  return (
    <View style={styles.container}>
      <Header
        title="Hồ sơ Bệnh án"
        showMemberSelector
        onMemberSelectorPress={() => setShowFamilyModal(true)}
        rightAction={
          canOperateActiveMember ? (
            <TouchableOpacity style={styles.addIconBtn} onPress={() => setShowAddModal(true)}>
              <Text style={styles.addIconText}>+</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      <View style={styles.body}>
        {/* Thanh chọn nhanh thành viên gia đình */}
        <MemberSelectorBar style={{ marginBottom: spacing.xs }} />

        {/* Thông báo chế độ chỉ xem khi không có quyền thao tác */}
        {!canOperateActiveMember && (
          <View style={styles.readOnlyBanner}>
            <Text style={styles.readOnlyBannerText}>
              <AppIcon name="eye-outline" /> Chế độ chỉ xem: Bạn chỉ có quyền xem hồ sơ bệnh án của thành viên này.
            </Text>
          </View>
        )}

        {/* Thanh tìm kiếm và bộ lọc luôn cố định, không nằm trong danh sách */}
        <View style={styles.searchFilterRow}>
          <View style={styles.searchBox}>
            <AppIcon name="magnify" style={styles.searchIcon} standalone />
            <TextInput
              style={styles.searchInput}
              placeholder="Tìm bệnh viện, chẩn đoán, thuốc, chỉ số..."
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <AppIcon name="close" style={styles.clearIcon} standalone />
              </TouchableOpacity>
            ) : null}
          </View>
          <TouchableOpacity
            style={[styles.filterBtn, selectedRecordType !== 'all' && styles.filterBtnActive]}
            onPress={() => setShowTypeFilterModal(true)}
            activeOpacity={0.7}
          >
            <Text style={styles.filterBtnIcon}>≡</Text>
            <Text
              style={[styles.filterBtnText, selectedRecordType !== 'all' && styles.filterBtnTextActive]}
              numberOfLines={1}
            >
              {FILTERS.find((f) => f.key === selectedRecordType)?.label || 'Tất cả'}
            </Text>
          </TouchableOpacity>
        </View>

        {loading && !refreshing ? (
          <LoadingState message="Đang tải danh sách hồ sơ khám..." />
        ) : filteredRecords.length === 0 ? (
          <>
            {renderSearchAndFilter()}
            <EmptyState
              title={searchQuery || selectedRecordType !== 'all' ? "Không tìm thấy hồ sơ" : "Chưa có hồ sơ khám bệnh"}
              description={
                searchQuery || selectedRecordType !== 'all'
                  ? `Không có hồ sơ nào phù hợp với bộ lọc hiện tại. Nhấn nút bên dưới để quay lại xem tất cả.`
                  : "Chụp ảnh sổ khám/đơn thuốc để AI tự động nhận diện và lưu hồ sơ."
              }
              actionTitle={
                searchQuery || selectedRecordType !== 'all'
                  ? "✕ Bỏ bộ lọc (Xem tất cả)"
                  : canOperateActiveMember
                  ? "📷 Quét giấy tờ"
                  : undefined
              }
              onAction={
                searchQuery || selectedRecordType !== 'all'
                  ? () => {
                      setSelectedRecordType('all');
                      setSearchQuery('');
                    }
                  : canOperateActiveMember
                  ? () => setShowCameraModal(true)
                  : undefined
              }
            />
          </>
        ) : (
          <FlatList
            ref={listRef}
            onScrollToIndexFailed={(info) => {
              listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true });
            }}
            data={displayedRecords}
            keyExtractor={(item) => item.id}
            renderItem={renderTimelineItem}
            ListHeaderComponent={renderSearchAndFilter()}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.3}
            ListFooterComponent={renderListFooter}
          />
        )}
      </View>

      <MedicalDocumentCameraModal
        visible={showCameraModal}
        onClose={() => setShowCameraModal(false)}
        onScanCompleted={handleCameraScanCompleted}
      />

      <AddMedicalRecordModal
        visible={showAddModal}
        onRequestScan={() => {
          setShowAddModal(false);
          setShowCameraModal(true);
        }}
        initialData={ocrExtractedData}
        editingRecord={editingRecord}
        onClose={() => {
          setShowAddModal(false);
          setOcrExtractedData(null);
          setEditingRecord(null);
        }}
        onSuccess={() => {
          setOcrExtractedData(null);
          setEditingRecord(null);
          fetchRecords();
          refreshNotifications();
        }}
      />
      <FamilyModal visible={showFamilyModal} onClose={() => setShowFamilyModal(false)} />

      <PeriodicCompareModal
        visible={showCompare}
        onClose={() => setShowCompare(false)}
        memberId={activeMember?.memberId || ''}
        memberName={activeMember?.displayName || ''}
        records={periodicRecords}
      />

      <Modal
        visible={showTypeFilterModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowTypeFilterModal(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowTypeFilterModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.filterModalCard}>
              <Text style={styles.filterModalTitle}>Loại bệnh án</Text>
              {FILTERS.map((filter) => {
                const active = selectedRecordType === filter.key;
                return (
                  <TouchableOpacity
                    key={filter.key}
                    style={[styles.filterOptionRow, active && styles.filterOptionRowActive]}
                    onPress={() => {
                      setSelectedRecordType(filter.key);
                      setShowTypeFilterModal(false);
                    }}
                  >
                    <Text style={styles.filterOptionIcon}>
                      <AppIcon name={filter.icon} />
                    </Text>
                    <Text style={[styles.filterOptionText, active && styles.filterOptionTextActive]}>
                      {filter.label}
                    </Text>
                    {active ? <AppIcon name="check" style={styles.checkmarkIcon} standalone /> : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* Action Menu Modal (3 dots options: Sửa / Xóa) */}
      <Modal visible={showActionModal} transparent animationType="fade" onRequestClose={() => setShowActionModal(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowActionModal(false)}>
          <TouchableWithoutFeedback>
            <View style={styles.actionModalCard}>
              <Text style={styles.actionModalTitle}>Tùy chọn hồ sơ khám</Text>

              <TouchableOpacity
                style={styles.actionModalRow}
                onPress={() => {
                  setEditingRecord(selectedRecordForAction);
                  setShowActionModal(false);
                  setShowAddModal(true);
                }}
              >
                <AppIcon name="pencil-outline" style={styles.actionModalIcon} standalone />
                <Text style={styles.actionModalText}>Chỉnh sửa hồ sơ khám</Text>
              </TouchableOpacity>

              <View style={styles.actionHairline} />

              <TouchableOpacity
                style={styles.actionModalRow}
                onPress={() => {
                  setShowActionModal(false);
                  setShowDeleteConfirmModal(true);
                }}
              >
                <AppIcon name="trash-can-outline" style={styles.actionModalIcon} standalone />
                <Text style={[styles.actionModalText, { color: colors.error }]}>Xóa hồ sơ khám</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.actionCancelBtn} onPress={() => setShowActionModal(false)}>
                <Text style={styles.actionCancelText}>Hủy</Text>
              </TouchableOpacity>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* Confirmation Modal for Delete Record */}
      <Modal visible={showDeleteConfirmModal} transparent animationType="fade" onRequestClose={() => setShowDeleteConfirmModal(false)}>
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowDeleteConfirmModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={[styles.deleteConfirmCard, shadows.medium]}>
              <AppIcon name="trash-can-outline" style={styles.deleteIcon} standalone />
              <Text style={styles.deleteTitle}>Xóa hồ sơ khám bệnh</Text>
              <Text style={styles.deleteSub}>
                Bạn có chắc chắn muốn xóa hồ sơ khám tại "{selectedRecordForAction?.medical_facility || selectedRecordForAction?.medicalFacility}" không? Hành động này không thể hoàn tác.
              </Text>
              <View style={styles.deleteActions}>
                <Button
                  title="Hủy"
                  variant="outline"
                  onPress={() => setShowDeleteConfirmModal(false)}
                  style={{ flex: 1, marginRight: spacing.xs }}
                />
                <Button
                  title="Xóa hồ sơ"
                  loading={deleting}
                  onPress={handleDeleteRecord}
                  style={{ flex: 1, marginLeft: spacing.xs, backgroundColor: colors.error }}
                />
              </View>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

    {/* Modal xem ảnh bệnh án đầy đủ */}
    <Modal visible={Boolean(previewImageUri)} transparent animationType="fade" onRequestClose={() => setPreviewImageUri(null)}>
      <TouchableOpacity
        style={styles.imageViewerOverlay}
        activeOpacity={1}
        onPress={() => setPreviewImageUri(null)}
      >
        <TouchableOpacity
          style={styles.imageViewerCloseBtn}
          onPress={() => setPreviewImageUri(null)}
          hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
        >
          <Text style={styles.imageViewerCloseText}><AppIcon name="close" /> Đóng</Text>
        </TouchableOpacity>
        {previewImageUri ? (
          <TouchableWithoutFeedback>
            <Image
              source={{ uri: previewImageUri }}
              style={styles.imageViewerFull}
              resizeMode="contain"
            />
          </TouchableWithoutFeedback>
        ) : null}
      </TouchableOpacity>
    </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  compareBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  compareTitle: { fontSize: 14, fontWeight: '800', color: '#0F766E' },
  compareSub: { fontSize: 12, color: '#475569', marginTop: 2 },
  quickActionsRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  quickActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  quickActionPrimary: { backgroundColor: '#129477', borderColor: '#129477' },
  quickActionIcon: { fontSize: 18 },
  quickActionText: { fontSize: 15, fontWeight: '700', color: '#334155' },
  quickActionTextPrimary: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  followUpBanner: {
    backgroundColor: '#FFF7E6',
    borderWidth: 1,
    borderColor: '#F6CF7A',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
  },
  followUpText: { fontSize: 13, fontWeight: '700', color: '#8A5A00' },
  followUpDate: { fontSize: 12, color: '#A06A00', marginTop: 2 },
  filterChipRow: { gap: 8, paddingVertical: 8 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  filterChipActive: { backgroundColor: '#E6F6F1', borderColor: '#129477' },
  filterChipText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  filterChipTextActive: { color: '#0B6B53' },
  monthHeader: { fontSize: 13, fontWeight: '700', color: '#64748B', marginTop: 12, marginBottom: 6, marginLeft: 2 },
  recordCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginBottom: 8,
  },
  recordCardExpanded: { borderColor: '#9FDCC8' },
  recordHeadRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  recordIconBubble: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordIcon: { fontSize: 18 },
  recordTitleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  recordTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: '#0F172A' },
  icdBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  recordSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  summaryChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  summaryChip: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
  summaryChipDanger: { color: '#B42318', backgroundColor: '#FDECEC' },
  summaryChipOk: { color: '#0B6B53', backgroundColor: '#E6F6F1' },
  summaryChipWarn: { color: '#8A5A00', backgroundColor: '#FFF4D6' },
  abnormalPreview: { fontSize: 12, color: '#B42318', marginTop: 6 },
  expandBody: { marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E2E8F0', paddingTop: 8, gap: 6 },
  detailLine: { fontSize: 13, color: '#334155', lineHeight: 19 },
  detailLabel: { fontWeight: '700', color: '#0F172A' },
  labTable: { borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden' },
  labTableRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 6, gap: 6 },
  labTableRowAlt: { backgroundColor: '#F8FAFC' },
  labTableName: { flex: 1.4, fontSize: 12, color: '#0F172A' },
  labTableValue: { flex: 0.7, fontSize: 13, fontWeight: '700', color: '#0F172A', textAlign: 'right' },
  labTableValueBad: { color: '#B42318' },
  labTableRef: { flex: 1.3, fontSize: 11, color: '#64748B', textAlign: 'right' },
  editInlineBtn: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  editInlineText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  body: {
    flex: 1,
    paddingHorizontal: 0,
  },
  addIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addIconText: {
    color: colors.textInverted,
    fontSize: 22,
    fontWeight: '600',
    lineHeight: 24,
  },
  searchFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: spacing.sm,
  },
  activeFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
    paddingHorizontal: 4,
  },
  activeFilterBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E0F2FE',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  activeFilterText: {
    fontSize: 12,
    color: '#0369A1',
    fontWeight: '600',
  },
  activeFilterClose: {
    marginLeft: 6,
    fontSize: 13,
    color: '#0369A1',
    fontWeight: 'bold',
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: spacing.xs + 2,
  },
  searchIcon: {
    fontSize: 16,
    marginRight: spacing.xs,
  },
  searchInput: {
    flex: 1,
    height: 40,
    ...typography.bodyRegular,
    color: colors.textPrimary,
  },
  clearIcon: {
    fontSize: 16,
    color: colors.textSecondary,
    padding: spacing.xs,
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm + 2,
    height: 40,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterBtnActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  filterBtnIcon: {
    fontSize: 14,
    marginRight: 4,
  },
  filterBtnText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  filterBtnTextActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  listContent: {
    paddingVertical: spacing.sm,
  },
  timelineRow: {
    flexDirection: 'row',
    marginBottom: spacing.md,
  },
  timelineLeft: {
    width: 24,
    alignItems: 'center',
  },
  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.primary,
    marginTop: 18,
  },
  timelineLine: {
    flex: 1,
    width: 2,
    backgroundColor: colors.border,
    marginTop: 4,
  },
  timelineCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginLeft: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.soft,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  facilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.xs,
  },
  facilityIcon: {
    fontSize: 18,
    marginRight: 6,
  },
  facilityName: {
    ...typography.h3,
    color: colors.primaryDark,
    flexShrink: 1,
  },
  headerBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timeSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs + 2,
  },
  timeSubIcon: {
    fontSize: 12,
    marginRight: 4,
    color: colors.textSecondary,
  },
  dateBadgeText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  typeBadge: {
    ...typography.caption,
    backgroundColor: colors.surfaceSecondary,
    color: colors.textSecondary,
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
    fontWeight: '600',
    marginRight: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dateBadge: {
    ...typography.caption,
    backgroundColor: colors.primaryLight,
    color: colors.primary,
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
    fontWeight: '600',
  },
  reasonText: {
    ...typography.bodyRegular,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  textBold: {
    color: colors.textPrimary,
    fontWeight: '600',
  },
  diagnosisBox: {
    backgroundColor: colors.statusWarningBg,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    marginVertical: spacing.xs,
  },
  diagnosisTitle: {
    ...typography.caption,
    color: colors.statusWarning,
    fontWeight: '700',
  },
  diagnosisContent: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  conclusionText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  attachedImagesContainer: {
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
  },
  attachedImagesTitle: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  attachedImagesScroll: {
    flexDirection: 'row',
  },
  attachedImageThumb: {
    width: 60,
    height: 60,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: spacing.xs,
  },
  prescriptionBox: {
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceSecondary,
  },
  prescTitle: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  medRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  medName: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  medFreq: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  filterModalCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    ...shadows.medium,
  },
  filterModalTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  filterOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    marginBottom: spacing.xs,
    backgroundColor: colors.surfaceSecondary,
  },
  filterOptionRowActive: {
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primary + '40',
  },
  filterOptionIcon: {
    fontSize: 18,
    marginRight: spacing.xs + 2,
  },
  filterOptionText: {
    flex: 1,
    ...typography.bodyBold,
    color: colors.textSecondary,
  },
  filterOptionTextActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  checkmarkIcon: {
    fontSize: 16,
    color: colors.primary,
    fontWeight: '800',
  },
  closeFilterBtn: {
    marginTop: spacing.md,
    paddingVertical: spacing.xs + 4,
    alignItems: 'center',
    backgroundColor: colors.surfaceSecondary,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  closeFilterBtnText: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  moreOptionsBtn: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginLeft: 6,
  },
  moreOptionsText: {
    fontSize: 20,
    color: colors.textSecondary,
    fontWeight: '700',
    lineHeight: 22,
  },
  actionModalCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
  },
  actionModalTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  actionModalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm + 2,
  },
  actionModalIcon: {
    fontSize: 20,
    marginRight: spacing.sm,
  },
  actionModalText: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    fontSize: 15,
  },
  actionHairline: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 4,
  },
  actionCancelBtn: {
    marginTop: spacing.md,
    paddingVertical: spacing.xs + 4,
    alignItems: 'center',
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionCancelText: {
    ...typography.bodyBold,
    color: colors.textSecondary,
  },
  deleteConfirmCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    alignItems: 'center',
  },
  deleteIcon: {
    fontSize: 40,
    marginBottom: spacing.xs,
  },
  deleteTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
    textAlign: 'center',
  },
  deleteSub: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  deleteActions: {
    flexDirection: 'row',
    width: '100%',
  },
  // Expense section styles
  expenseCardSection: {
    marginTop: spacing.xs + 4,
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.md,
    padding: spacing.xs + 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  expenseHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  expenseTitleText: {
    fontWeight: '700',
    color: colors.primary,
    fontSize: 13,
  },
  expenseTotalText: {
    fontWeight: '800',
    color: '#059669',
    fontSize: 14,
  },
  expenseBreakdownList: {
    marginTop: 4,
  },
  expenseItemText: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  expenseNotesText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontStyle: 'italic',
    marginTop: 2,
  },
  imageViewerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  imageViewerCloseBtn: {
    position: 'absolute',
    top: 50,
    right: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    zIndex: 10,
  },
  imageViewerCloseText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  imageViewerFull: {
    width: '100%',
    height: '80%',
    borderRadius: borderRadius.md,
  },
  loadMoreContainer: {
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadMoreText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  loadMoreBtn: {
    paddingVertical: 12,
    marginVertical: 12,
    marginHorizontal: 16,
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  loadMoreBtnText: {
    fontSize: 13,
    color: '#0F766E',
    fontWeight: '600',
  },
  endOfListContainer: {
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endOfListText: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '500',
  },
  readOnlyBanner: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: spacing.xs,
  },
  readOnlyBannerText: {
    fontSize: 12,
    color: '#92400E',
    fontWeight: '600',
    textAlign: 'center',
  },
});
