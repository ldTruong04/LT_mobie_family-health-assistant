import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { CalendarPicker } from '../../components/common/CalendarPicker';
import { vaccineService, VaccineDiseaseInfo } from '../../api/vaccine.service';
import { VaccineScheduleItem, RootStackParamList } from '../../types';
import { normalizeVaccineDiseaseName } from './normalizeVaccineDiseaseName';
import { confirmDialog } from '../../utils/confirmDialog';

import { AppIcon } from '../../components/common/AppIcon';
type Props = NativeStackScreenProps<RootStackParamList, 'VaccineDiseaseDetails'>;

const getDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatDate = (value?: string) => {
  if (!value) return '';
  const [year, month, day] = value.slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
};

const getDiseaseMatchKeys = (value: string): string[] => {
  const cleaned = (value || '').replace(/\([^)]*\)/g, '').trim();
  if (!cleaned) return [];

  const candidates = [cleaned, cleaned.replace(/^vắc\s*xin\s+/i, ''), cleaned.replace(/^bệnh\s+do\s+/i, '')];
  const normalized = candidates
    .map((item) => normalizeVaccineDiseaseName(item))
    .filter(Boolean);

  return [...new Set(normalized)];
};

const matchesSelectedDisease = (item: VaccineScheduleItem, selectedDiseaseName: string) => {
  const selectedKey = normalizeVaccineDiseaseName(selectedDiseaseName);
  const itemKeys = [
    item.disease_prevented,
    item.vaccine_name,
    item.dose_name,
  ].flatMap((value) => getDiseaseMatchKeys(value || ''));

  if (!selectedKey || itemKeys.length === 0) return false;

  return itemKeys.includes(selectedKey) || itemKeys.some((key) => key.includes(selectedKey) || selectedKey.includes(key));
};

const ageLabel = (item: VaccineScheduleItem) => {
  const value = item.target_age_group || '';
  if (/sơ sinh/i.test(value)) return 'Sơ sinh';
  const match = value.match(/(?:từ|trên|dưới)\s+\d+\s*(?:(?:đến|[–-])\s*(?:dưới\s+)?\d+\s*)?(?:tuần|tháng|tuổi)|\d+\s*(?:(?:đến|[–-])\s*(?:dưới\s+)?\d+\s*)?(?:tuần|tháng|tuổi)/i);
  if (match) return match[0].replace(/\s+/g, ' ').trim();
  const months = item.target_age_months;
  if (months === undefined) return 'Theo lịch bác sĩ';
  if (months === 0) return 'Sơ sinh';
  if (months < 12) return `${months} tháng`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest ? `${years} tuổi ${rest} tháng` : `${years} tuổi`;
};

// Phác đồ chuẩn & khoảng cách giữa các mũi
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

export const VaccineDiseaseDetailsScreen: React.FC<Props> = ({ route, navigation }) => {
  const { memberId, memberName, diseaseName, canEdit, initialItems } = route.params;
  const [diseaseInfo, setDiseaseInfo] = useState<VaccineDiseaseInfo | null>(null);
  const [items, setItems] = useState<VaccineScheduleItem[]>(initialItems || []);
  const [loading, setLoading] = useState<boolean>(!initialItems || initialItems.length === 0);
  const [selected, setSelected] = useState<VaccineScheduleItem | null>(null);
  const [administeredDate, setAdministeredDate] = useState('');
  const [location, setLocation] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [showCalendar, setShowCalendar] = useState(false);
  const [saving, setSaving] = useState(false);

  // Trạng thái thu gọn/mở rộng thông tin tham khảo (mặc định gọn gàng)
  const [showReferenceDetails, setShowReferenceDetails] = useState(false);

  // Modal thêm mũi tiêm mới cho bệnh này
  const [showAddDoseModal, setShowAddDoseModal] = useState(false);
  const [newDoseName, setNewDoseName] = useState('');
  const [newDoseOrder, setNewDoseOrder] = useState<number>(1);
  const [newDoseDate, setNewDoseDate] = useState(() => getDateKey(new Date()));
  const [newDoseIsCompleted, setNewDoseIsCompleted] = useState(false);
  const [newDoseLocation, setNewDoseLocation] = useState('');
  const [newDoseBatch, setNewDoseBatch] = useState('');
  const [newDoseNotes, setNewDoseNotes] = useState('');
  const [showNewDoseDatePicker, setShowNewDoseDatePicker] = useState(false);
  const [savingNewDose, setSavingNewDose] = useState(false);

  const loadSchedule = useCallback(async (force = true) => {
    try {
      const response = await vaccineService.getMemberSchedule(memberId, force);
      const filtered = response.vaccines.filter((item) => matchesSelectedDisease(item, diseaseName));
      if (filtered.length > 0) {
        setItems(filtered.sort((a, b) => Number(a.dose_order) - Number(b.dose_order) || a.scheduled_date.localeCompare(b.scheduled_date)));
      }
    } catch (error: any) {
      if (!initialItems || initialItems.length === 0) {
        Alert.alert('Lỗi', error?.response?.data?.message || 'Không thể tải chi tiết lịch tiêm.');
      }
    } finally {
      setLoading(false);
    }
  }, [diseaseName, memberId, initialItems]);

  useEffect(() => {
    vaccineService
      .getDiseaseInfo()
      .then((diseases) => {
        const key = normalizeVaccineDiseaseName(diseaseName);
        setDiseaseInfo(diseases.find((item) => normalizeVaccineDiseaseName(item.disease_key) === key) || null);
      })
      .catch(() => setDiseaseInfo(null));
  }, [diseaseName]);

  useEffect(() => {
    loadSchedule();
  }, [loadSchedule]);

  // Kiểm tra mũi 1 đã tiêm chưa để tính hiển thị ngày khuyến nghị cho các mũi sau
  const isDose1Completed = useMemo(() => {
    return items.some((item) => Number(item.dose_order) === 1 && item.status === 'completed');
  }, [items]);

  const progress = useMemo(() => {
    const byDose = new Map<number, VaccineScheduleItem[]>();
    items.forEach((item) => {
      const dose = Number(item.dose_order) || 1;
      byDose.set(dose, [...(byDose.get(dose) || []), item]);
    });
    return {
      complete: [...byDose.values()].filter((doseItems) => doseItems.some((item) => item.status === 'completed')).length,
      total: Math.max(items.length, ...byDose.keys()),
    };
  }, [items]);

  const protocolInfo = useMemo(() => {
    return getStandardScheduleInfo(diseaseName, progress.total || items.length);
  }, [diseaseName, progress.total, items.length]);

  const startRecording = (item: VaccineScheduleItem) => {
    setSelected(item);
    setAdministeredDate(item.administered_date || (item.status === 'completed' ? item.scheduled_date : getDateKey(new Date())));
    setLocation(item.administered_location || '');
    setBatchNumber(item.batch_number || '');
    setNotes(item.notes || '');
  };

  const executeSaveRecord = async () => {
    if (!selected || !administeredDate) return;
    setSaving(true);
    try {
      let updatedItem: VaccineScheduleItem | null = null;
      if (selected.id && !selected.id.startsWith('catalog-')) {
        updatedItem = await vaccineService.recordShot(selected.id, {
          administeredDate,
          administeredLocation: location || undefined,
          batchNumber: batchNumber || undefined,
          notes: notes || undefined,
          status: 'completed',
        });
      } else {
        updatedItem = await vaccineService.addCustomVaccine({
          familyMemberId: memberId,
          vaccineName: selected.vaccine_name || diseaseName,
          diseasePrevented: selected.disease_prevented || diseaseName,
          doseName: selected.dose_name,
          doseOrder: selected.dose_order,
          targetAgeGroup: selected.target_age_group,
          scheduledDate: selected.scheduled_date || administeredDate,
          administeredDate,
          administeredLocation: location || undefined,
          batchNumber: batchNumber || undefined,
          notes: notes || undefined,
          status: 'completed',
        });
      }

      if (updatedItem) {
        setItems((prev) => {
          const exists = prev.some((item) => item.id === updatedItem?.id);
          const next = exists
            ? prev.map((item) => (item.id === updatedItem?.id ? updatedItem : item))
            : [...prev, updatedItem];
          return next.sort((a, b) => Number(a.dose_order) - Number(b.dose_order));
        });
      }
      setSelected(null);
      await loadSchedule(true);
      Alert.alert('Đã lưu', 'Thông tin mũi tiêm đã được cập nhật thành công.');
    } catch (error: any) {
      Alert.alert('Lỗi', error?.response?.data?.message || 'Không thể lưu thông tin mũi tiêm.');
    } finally {
      setSaving(false);
    }
  };

  const saveRecord = async () => {
    if (!selected || !administeredDate) {
      Alert.alert('Thiếu thông tin', 'Vui lòng chọn ngày tiêm thực tế.');
      return;
    }

    const todayKey = getDateKey(new Date());
    const scheduledKey = selected.scheduled_date ? String(selected.scheduled_date).slice(0, 10) : '';
    const order = Number(selected.dose_order) || 1;
    const isNotYetRecommended =
      (scheduledKey && (scheduledKey > todayKey || administeredDate < scheduledKey)) ||
      (order > 1 && !isDose1Completed);

    if (isNotYetRecommended) {
      const warningText =
        order > 1 && !isDose1Completed
          ? `Mũi ${order} chưa đến lịch khuyến nghị do Mũi 1 chưa được ghi nhận tiêm. Bạn có chắc chắn muốn xác nhận đã tiêm mũi này không?`
          : `Mũi tiêm này có ngày khuyến nghị là ${formatDate(scheduledKey)} (chưa đến ngày khuyến nghị so với ngày tiêm ${formatDate(administeredDate)}). Tiêm sớm hơn lịch khuyến nghị có thể ảnh hưởng hiệu quả miễn dịch. Bạn có chắc chắn muốn xác nhận đã tiêm không?`;

      confirmDialog(
        '⚠️ Cảnh báo chưa đến ngày khuyến nghị',
        warningText,
        () => {
          executeSaveRecord();
        },
        'Vẫn xác nhận tiêm'
      );
      return;
    }

    await executeSaveRecord();
  };

  const handleRevertShot = async () => {
    if (!selected) return;
    Alert.alert(
      'Xác nhận hoàn tác',
      'Bạn có chắc chắn muốn đưa mũi này về trạng thái chưa tiêm?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Đồng ý',
          style: 'destructive',
          onPress: async () => {
            setSaving(true);
            try {
              if (selected.id && !selected.id.startsWith('catalog-')) {
                await vaccineService.recordShot(selected.id, {
                  administeredDate: undefined,
                  administeredLocation: undefined,
                  batchNumber: undefined,
                  notes: undefined,
                  status: 'upcoming',
                });
                setItems((prev) => prev.map((item) =>
                  item.id === selected.id
                    ? {
                        ...item,
                        status: 'upcoming',
                        administered_date: undefined,
                        administered_location: undefined,
                        batch_number: undefined,
                        notes: undefined,
                      }
                    : item
                ));
              }
              setSelected(null);
              await loadSchedule(true);
              Alert.alert('Thành công', 'Đã hoàn tác mũi tiêm về trạng thái chưa tiêm.');
            } catch (err: any) {
              Alert.alert('Lỗi', err?.response?.data?.message || 'Không thể hoàn tác mũi tiêm.');
            } finally {
              setSaving(false);
            }
          },
        },
      ]
    );
  };

  const handleSaveNewDose = async () => {
    const trimmed = newDoseName.trim();
    if (!trimmed) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập tên mũi tiêm.');
      return;
    }
    setSavingNewDose(true);
    try {
      await vaccineService.addCustomVaccine({
        familyMemberId: memberId,
        vaccineName: diseaseName,
        diseasePrevented: diseaseName,
        doseName: trimmed,
        doseOrder: Number(newDoseOrder) || items.length + 1,
        targetAgeGroup: 'Theo chỉ định',
        scheduledDate: newDoseDate,
        administeredDate: newDoseIsCompleted ? newDoseDate : undefined,
        administeredLocation: newDoseIsCompleted ? (newDoseLocation.trim() || undefined) : undefined,
        batchNumber: newDoseIsCompleted ? (newDoseBatch.trim() || undefined) : undefined,
        notes: newDoseNotes.trim() || undefined,
        status: newDoseIsCompleted ? 'completed' : 'scheduled',
      });
      setShowAddDoseModal(false);
      await loadSchedule();
      Alert.alert('Thành công', `Đã thêm ${trimmed} vào phác đồ ${diseaseName}!`);
    } catch (err: any) {
      Alert.alert('Lỗi', err?.response?.data?.message || 'Không thể thêm mũi tiêm mới.');
    } finally {
      setSavingNewDose(false);
    }
  };

  const getDoseScheduleLabel = (item: VaccineScheduleItem) => {
    if (item.status === 'completed') {
      return `Đã tiêm: ${formatDate(item.administered_date || item.scheduled_date)}`;
    }
    const order = Number(item.dose_order) || 1;
    if (order > 1 && !isDose1Completed) {
      return 'Khuyến nghị: Chờ tiêm mũi 1';
    }
    if (item.scheduled_date) {
      return `Khuyến nghị: ${formatDate(item.scheduled_date)}`;
    }
    return 'Khuyến nghị: Theo phác đồ bác sĩ';
  };

  if (loading && items.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0D9488" />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {diseaseName}
          </Text>
          <Text style={styles.headerSub}>
            {memberName} • {progress.complete}/{progress.total} mũi đã tiêm
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* 1. DANH SÁCH CÁC MŨI TIÊM (ĐẶT Ở TRÊN CÙNG) */}
        <View style={styles.doseListContainer}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionHeader}>Danh sách các mũi tiêm</Text>
            <Text style={styles.sectionSubHeader}>
              {progress.complete}/{progress.total} mũi hoàn thành
            </Text>
          </View>

          {items.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>Chưa có mũi tiêm nào trong lịch.</Text>
            </View>
          ) : (
            items.map((item) => {
              const isDone = item.status === 'completed';
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.doseRow, isDone && styles.doseRowDone]}
                  activeOpacity={0.7}
                  onPress={() => startRecording(item)}
                >
                  <View style={{ flex: 1 }}>
                    <View style={styles.doseRowTop}>
                      <Text style={styles.doseTitle}>
                        Mũi {item.dose_order}
                        {item.dose_name && !/mũi\s*\d+/i.test(item.dose_name)
                          ? ` (${item.dose_name.replace(/\((.*?)\)/, '$1')})`
                          : ''}
                      </Text>
                      <View style={[styles.statusBadge, isDone ? styles.statusBadgeDone : styles.statusBadgePending]}>
                        <Text style={[styles.doseStatus, isDone && styles.done]}>
                          {isDone ? <><AppIcon name="check" />{" Đã tiêm"}</> : 'Chưa tiêm'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.detailLine}>Độ tuổi: {ageLabel(item)}</Text>
                    <Text style={styles.detailLine}>{getDoseScheduleLabel(item)}</Text>
                    {isDone && item.administered_location ? (
                      <Text style={styles.detailLineSub}><AppIcon name="map-marker-outline" /> Nơi tiêm: {item.administered_location}</Text>
                    ) : null}
                  </View>
                  <Text style={styles.chevron}>›</Text>
                </TouchableOpacity>
              );
            })
          )}

          {/* Nút Thêm Mũi Tiêm Mới */}
          {canEdit && (
            <TouchableOpacity
              style={styles.btnAddDose}
              activeOpacity={0.8}
              onPress={() => {
                setNewDoseName(`Mũi ${items.length + 1}`);
                setNewDoseOrder(items.length + 1);
                setNewDoseDate(getDateKey(new Date()));
                setNewDoseIsCompleted(false);
                setNewDoseLocation('');
                setNewDoseBatch('');
                setNewDoseNotes('');
                setShowAddDoseModal(true);
              }}
            >
              <Text style={styles.btnAddDoseIcon}>＋</Text>
              <Text style={styles.btnAddDoseText}>Thêm mũi tiêm mới cho bệnh này</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* 3. THÔNG TIN THAM KHẢO TINH GỌN, ĐỒNG BỘ */}
        <View style={styles.referenceCard}>
          <TouchableOpacity
            style={styles.referenceHeader}
            activeOpacity={0.7}
            onPress={() => setShowReferenceDetails((prev) => !prev)}
          >
            <View style={styles.referenceHeaderLeft}>
              <View style={styles.referenceIconBadge}>
                <Text style={styles.referenceIconText}>i</Text>
              </View>
              <Text style={styles.referenceTitle}>Thông tin & Phác đồ chuẩn</Text>
            </View>
            <Text style={styles.referenceToggle}>
              {showReferenceDetails ? 'Thu gọn ▲' : 'Chi tiết ▼'}
            </Text>
          </TouchableOpacity>

          {/* Tóm tắt phác đồ ngắn gọn, dễ nhìn */}
          <View style={styles.referenceSummaryBox}>
            <Text style={styles.referenceProtocolText}>
              <Text style={{ fontWeight: '700', color: '#0D9488' }}>{protocolInfo.doseCountText}: </Text>
              {protocolInfo.intervalText}
            </Text>
          </View>

          {/* Chi tiết mở rộng khi bấm */}
          {showReferenceDetails && (
            <View style={styles.referenceDetailsBox}>
              {diseaseInfo?.summary ? (
                <View style={styles.referenceItemRow}>
                  <Text style={styles.referenceItemLabel}>Tổng quan bệnh:</Text>
                  <Text style={styles.referenceItemValue}>{diseaseInfo.summary}</Text>
                </View>
              ) : null}

              {diseaseInfo?.transmission ? (
                <View style={styles.referenceItemRow}>
                  <Text style={styles.referenceItemLabel}>Đường lây truyền:</Text>
                  <Text style={styles.referenceItemValue}>{diseaseInfo.transmission}</Text>
                </View>
              ) : null}

              {diseaseInfo?.concern ? (
                <View style={styles.referenceItemRow}>
                  <Text style={styles.referenceItemLabel}>Lưu ý phòng bệnh:</Text>
                  <Text style={styles.referenceItemValue}>{diseaseInfo.concern}</Text>
                </View>
              ) : null}

              {diseaseInfo?.source_url ? (
                <TouchableOpacity
                  style={styles.sourceBtn}
                  onPress={() => diseaseInfo.source_url && Linking.openURL(diseaseInfo.source_url)}
                >
                  <Text style={styles.sourceBtnText}>
                    Nguồn tham khảo: Tổ chức Y tế Thế giới (WHO) ↗
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>
      </ScrollView>

      {/* MODAL FORM ĐIỀN THÔNG TIN / CẬP NHẬT MŨI TIÊM */}
      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <TouchableOpacity
          style={styles.calendarOverlay}
          activeOpacity={1}
          onPress={() => setSelected(null)}
        >
          <TouchableWithoutFeedback>
            <View style={[styles.calendarCard, { maxHeight: '90%' }]}>
              <View style={styles.calendarHeader}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.calendarTitle}>
                    {selected?.status === 'completed'
                      ? `Thông tin Mũi ${selected.dose_order}`
                      : `Ghi nhận Mũi ${selected?.dose_order || ''}`}
                  </Text>
                  <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
                    {diseaseName} • {selected ? ageLabel(selected) : ''}
                    {selected?.scheduled_date ? ` • Khuyến nghị: ${formatDate(selected.scheduled_date)}` : ''}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setSelected(null)}>
                  <AppIcon name="close" style={styles.closeText} standalone />
                </TouchableOpacity>
              </View>

              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                {/* Trạng thái hiện tại */}
                <View style={styles.modalStatusRow}>
                  <Text style={styles.modalStatusLabel}>Trạng thái hiện tại:</Text>
                  <View style={[styles.statusBadge, selected?.status === 'completed' ? styles.statusBadgeDone : styles.statusBadgePending]}>
                    <Text style={[styles.doseStatus, selected?.status === 'completed' && styles.done]}>
                      {selected?.status === 'completed' ? <><AppIcon name="check" />{" Đã tiêm"}</> : <><AppIcon name="timer-sand" />{" Chưa tiêm"}</>}
                    </Text>
                  </View>
                </View>

                {/* Ngày tiêm thực tế */}
                <Text style={styles.fieldLabel}>
                  {selected?.status === 'completed' ? 'Ngày đã tiêm (*)' : 'Ngày tiêm thực tế (*)'}
                </Text>
                <TouchableOpacity style={styles.dateField} onPress={() => setShowCalendar(true)}>
                  <Text style={administeredDate ? styles.dateValue : styles.datePlaceholder}>
                    {administeredDate ? formatDate(administeredDate) : 'Chọn ngày tiêm'}
                  </Text>
                  <Text style={styles.calendarIcon}>▦</Text>
                </TouchableOpacity>

                {/* Cơ sở tiêm chủng */}
                <Text style={styles.fieldLabel}>Cơ sở tiêm chủng (tùy chọn)</Text>
                <TextInput
                  style={styles.input}
                  value={location}
                  onChangeText={setLocation}
                  placeholder="Ví dụ: VNVC, Trạm Y tế Phường..."
                />

                {/* Số lô vắc-xin */}
                <Text style={styles.fieldLabel}>Số lô vắc-xin (tùy chọn)</Text>
                <TextInput
                  style={styles.input}
                  value={batchNumber}
                  onChangeText={setBatchNumber}
                  placeholder="Nhập số lô ghi trên phiếu/sổ tiêm"
                />

                {/* Ghi chú */}
                <Text style={styles.fieldLabel}>Ghi chú (tùy chọn)</Text>
                <TextInput
                  style={[styles.input, styles.notesInput]}
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Phản ứng sau tiêm, chỉ định bổ sung..."
                  multiline
                />

                {/* Các nút hành động */}
                {canEdit && (
                  <TouchableOpacity
                    style={[styles.saveButton, saving && styles.disabled]}
                    onPress={saveRecord}
                    disabled={saving}
                  >
                    {saving ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.saveButtonText}>
                        {selected?.status === 'completed' ? 'Lưu chỉnh sửa' : 'Xác nhận đã tiêm'}
                      </Text>
                    )}
                  </TouchableOpacity>
                )}

                {/* Nút đổi lại chưa tiêm nếu mũi đã tiêm */}
                {canEdit && selected?.status === 'completed' && !selected.id.startsWith('catalog-') && (
                  <TouchableOpacity
                    style={[styles.revertButton, saving && styles.disabled]}
                    onPress={handleRevertShot}
                    disabled={saving}
                  >
                    <Text style={styles.revertButtonText}><AppIcon name="refresh" /> Đổi lại chưa tiêm</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => setSelected(null)}
                  disabled={saving}
                >
                  <Text style={styles.cancelButtonText}>Đóng</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* Modal chọn ngày tiêm cho form ghi nhận mũi đã chọn */}
      <Modal visible={showCalendar} transparent animationType="slide" onRequestClose={() => setShowCalendar(false)}>
        <TouchableOpacity
          style={styles.calendarOverlay}
          activeOpacity={1}
          onPress={() => setShowCalendar(false)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.calendarCard}>
              <View style={styles.calendarHeader}>
                <Text style={styles.calendarTitle}>Chọn ngày tiêm thực tế</Text>
                <TouchableOpacity onPress={() => setShowCalendar(false)}>
                  <AppIcon name="close" style={styles.closeText} standalone />
                </TouchableOpacity>
              </View>
              <CalendarPicker
                value={administeredDate || getDateKey(new Date())}
                maxDate={getDateKey(new Date())}
                locale="vi"
                onDateChange={(date) => {
                  if (date > getDateKey(new Date())) {
                    Alert.alert('Ngày không hợp lệ', 'Ngày tiêm thực tế không thể ở tương lai.');
                    return;
                  }
                  setAdministeredDate(date);
                  setShowCalendar(false);
                }}
              />
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* MODAL THÊM MŨI TIÊM MỚI CHO BỆNH NÀY */}
      <Modal visible={showAddDoseModal} transparent animationType="slide" onRequestClose={() => setShowAddDoseModal(false)}>
        <TouchableOpacity
          style={styles.calendarOverlay}
          activeOpacity={1}
          onPress={() => setShowAddDoseModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={[styles.calendarCard, { maxHeight: '90%' }]}>
              <View style={styles.calendarHeader}>
                <Text style={styles.calendarTitle}>Thêm mũi tiêm mới ({diseaseName})</Text>
                <TouchableOpacity onPress={() => setShowAddDoseModal(false)}>
                  <AppIcon name="close" style={styles.closeText} standalone />
                </TouchableOpacity>
              </View>

              <ScrollView keyboardShouldPersistTaps="handled">
                <Text style={styles.fieldLabel}>Tên mũi tiêm (*)</Text>
                <TextInput
                  style={styles.input}
                  value={newDoseName}
                  onChangeText={setNewDoseName}
                  placeholder={`Ví dụ: Mũi ${items.length + 1}, Mũi nhắc lại...`}
                />

                <Text style={styles.fieldLabel}>Số thứ tự mũi</Text>
                <TextInput
                  style={styles.input}
                  value={String(newDoseOrder)}
                  onChangeText={(val) => setNewDoseOrder(Number(val.replace(/\D/g, '')) || 1)}
                  keyboardType="numeric"
                  placeholder="1, 2, 3..."
                />

                {/* Chọn trạng thái */}
                <Text style={styles.fieldLabel}>Trạng thái mũi tiêm</Text>
                <View style={styles.statusToggleRow}>
                  <TouchableOpacity
                    style={[styles.statusToggleBtn, !newDoseIsCompleted && styles.statusToggleBtnActive]}
                    onPress={() => setNewDoseIsCompleted(false)}
                  >
                    <Text style={[styles.statusToggleText, !newDoseIsCompleted && styles.statusToggleTextActive]}>
                      Chưa tiêm (Lên lịch)
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.statusToggleBtn, newDoseIsCompleted && styles.statusToggleBtnActive]}
                    onPress={() => setNewDoseIsCompleted(true)}
                  >
                    <Text style={[styles.statusToggleText, newDoseIsCompleted && styles.statusToggleTextActive]}>
                      <AppIcon name="check" /> Đã tiêm
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Ngày */}
                <Text style={styles.fieldLabel}>
                  {newDoseIsCompleted ? 'Ngày đã tiêm (*)' : 'Ngày dự kiến tiêm (*)'}
                </Text>
                <TouchableOpacity
                  style={styles.dateField}
                  onPress={() => setShowNewDoseDatePicker(true)}
                >
                  <Text style={newDoseDate ? styles.dateValue : styles.datePlaceholder}>
                    {newDoseDate ? formatDate(newDoseDate) : 'Chọn ngày'}
                  </Text>
                  <Text style={styles.calendarIcon}>▦</Text>
                </TouchableOpacity>

                {newDoseIsCompleted && (
                  <>
                    <Text style={styles.fieldLabel}>Cơ sở tiêm chủng</Text>
                    <TextInput
                      style={styles.input}
                      value={newDoseLocation}
                      onChangeText={setNewDoseLocation}
                      placeholder="Ví dụ: VNVC, Trạm Y tế..."
                    />

                    <Text style={styles.fieldLabel}>Số lô vắc-xin</Text>
                    <TextInput
                      style={styles.input}
                      value={newDoseBatch}
                      onChangeText={setNewDoseBatch}
                      placeholder="Số lô trên nhãn lọ"
                    />
                  </>
                )}

                <Text style={styles.fieldLabel}>Ghi chú</Text>
                <TextInput
                  style={[styles.input, styles.notesInput]}
                  value={newDoseNotes}
                  onChangeText={setNewDoseNotes}
                  placeholder="Ghi chú thêm về mũi tiêm..."
                  multiline
                />

                <TouchableOpacity
                  style={[styles.saveButton, savingNewDose && styles.disabled, { marginTop: 20 }]}
                  onPress={handleSaveNewDose}
                  disabled={savingNewDose}
                >
                  {savingNewDose ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.saveButtonText}>Lưu mũi tiêm mới</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => setShowAddDoseModal(false)}
                >
                  <Text style={styles.cancelButtonText}>Hủy</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* Date picker cho Modal thêm mũi mới */}
      <Modal visible={showNewDoseDatePicker} transparent animationType="slide" onRequestClose={() => setShowNewDoseDatePicker(false)}>
        <TouchableOpacity
          style={styles.calendarOverlay}
          activeOpacity={1}
          onPress={() => setShowNewDoseDatePicker(false)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.calendarCard}>
              <View style={styles.calendarHeader}>
                <Text style={styles.calendarTitle}>
                  {newDoseIsCompleted ? 'Chọn ngày đã tiêm' : 'Chọn ngày dự kiến tiêm'}
                </Text>
                <TouchableOpacity onPress={() => setShowNewDoseDatePicker(false)}>
                  <AppIcon name="close" style={styles.closeText} standalone />
                </TouchableOpacity>
              </View>
              <CalendarPicker
                value={newDoseDate || getDateKey(new Date())}
                maxDate={newDoseIsCompleted ? getDateKey(new Date()) : undefined}
                locale="vi"
                onDateChange={(date) => {
                  if (newDoseIsCompleted && date > getDateKey(new Date())) {
                    Alert.alert('Ngày không hợp lệ', 'Ngày tiêm thực tế không thể ở tương lai.');
                    return;
                  }
                  setNewDoseDate(date);
                  setShowNewDoseDatePicker(false);
                }}
              />
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
  },
  backText: { fontSize: 28, lineHeight: 30, color: '#334155' },
  headerTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  headerSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  content: { padding: 16, paddingBottom: 40 },

  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionHeader: { fontSize: 14, fontWeight: '800', color: '#1E293B' },
  sectionSubHeader: { fontSize: 12, fontWeight: '600', color: '#0D9488' },
  doseListContainer: { marginBottom: 14 },
  emptyCard: {
    padding: 18,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyText: { fontSize: 13, color: '#64748B' },

  doseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    marginBottom: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  doseRowDone: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
  },
  doseRowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  doseTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadgeDone: {
    backgroundColor: '#DCFCE7',
  },
  statusBadgePending: {
    backgroundColor: '#FEF3C7',
  },
  doseStatus: { fontSize: 11, fontWeight: '700', color: '#B45309' },
  done: { color: '#15803D' },
  detailLine: { fontSize: 12, color: '#64748B', marginTop: 3 },
  detailLineSub: { fontSize: 12, color: '#0D9488', marginTop: 3, fontWeight: '500' },
  chevron: { fontSize: 22, color: '#94A3B8', paddingLeft: 6 },
  modalStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    marginTop: 4,
    marginBottom: 8,
  },
  modalStatusLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },

  btnAddDose: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderStyle: 'dashed',
    borderRadius: 12,
    marginTop: 4,
  },
  btnAddDoseIcon: { fontSize: 16, color: '#0D9488', fontWeight: '800' },
  btnAddDoseText: { fontSize: 13, fontWeight: '700', color: '#0D9488' },

  selectedDoseContainer: {
    marginBottom: 14,
  },
  detailCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  detailCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },

  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  formCardTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A', marginBottom: 8 },
  fieldLabel: { fontSize: 12, color: '#334155', fontWeight: '700', marginTop: 12, marginBottom: 6 },
  dateField: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
  },
  dateValue: { fontSize: 14, color: '#0F172A', fontWeight: '600' },
  datePlaceholder: { fontSize: 14, color: '#94A3B8' },
  calendarIcon: { fontSize: 18, color: '#0D9488' },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  notesInput: { minHeight: 72, paddingTop: 10, textAlignVertical: 'top' },

  statusToggleRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  statusToggleBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  statusToggleBtnActive: {
    borderColor: '#0D9488',
    backgroundColor: '#F0FDFA',
  },
  statusToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  statusToggleTextActive: {
    color: '#0D9488',
    fontWeight: '700',
  },

  saveButton: {
    marginTop: 18,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0D9488',
    borderRadius: 10,
  },
  saveButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },

  revertButton: {
    marginTop: 10,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
  },
  revertButtonText: { color: '#DC2626', fontSize: 13, fontWeight: '700' },

  cancelButton: {
    marginTop: 10,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: { color: '#64748B', fontSize: 13, fontWeight: '600' },

  // Thông tin tham khảo tinh gọn
  referenceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 8,
  },
  referenceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  referenceHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  referenceIconBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  referenceIconText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0D9488',
  },
  referenceTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  referenceToggle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0D9488',
  },
  referenceSummaryBox: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  referenceProtocolText: {
    fontSize: 12,
    lineHeight: 18,
    color: '#475569',
  },
  referenceDetailsBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 8,
  },
  referenceItemRow: {
    marginBottom: 4,
  },
  referenceItemLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 2,
  },
  referenceItemValue: {
    fontSize: 12,
    lineHeight: 18,
    color: '#475569',
  },
  sourceBtn: {
    marginTop: 4,
    paddingVertical: 4,
  },
  sourceBtnText: {
    fontSize: 11,
    color: '#0D9488',
    fontWeight: '600',
    textDecorationLine: 'underline',
  },

  disabled: { opacity: 0.6 },
  calendarOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  calendarCard: { padding: 16, backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  calendarHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  calendarTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  closeText: { fontSize: 20, color: '#64748B', padding: 4 },
});
