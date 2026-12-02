import React, { useState, useEffect, useCallback } from 'react';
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
} from 'react-native';
import { treatmentService } from '../../api/treatment.service';
import { TreatmentRoadmap, TreatmentMedication, CycleStatus } from '../../types';
import { colors, typography, spacing, borderRadius } from '../../theme';
import { CalendarPicker } from '../../components/common/CalendarPicker';

import { AppIcon, withIcons } from '../../components/common/AppIcon';
import { useFamily } from '../../context/FamilyContext';
// Helper format date sang chuẩn Việt Nam DD/MM/YYYY
const formatVNDate = (dateStr?: string): string => {
  if (!dateStr) return '';
  const clean = dateStr.split('T')[0];
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
};

interface TreatmentRoadmapViewProps {
  memberId: string;
  memberName: string;
  canEdit?: boolean;
}

export const TreatmentRoadmapView: React.FC<TreatmentRoadmapViewProps> = ({
  memberId,
  memberName,
  canEdit = true,
}) => {
  const { families, activeMember, currentUserRole } = useFamily();
  const canApplyToMany = currentUserRole === 'owner' || currentUserRole === 'deputy';
  // Các thành viên khác trong cùng nhóm để cùng áp dụng phác đồ
  const otherMembers = React.useMemo(
    () =>
      families.filter(
        (f) => f.family_id === activeMember?.familyId && f.member_id && f.member_id !== memberId
      ),
    [families, activeMember?.familyId, memberId]
  );
  const [extraMemberIds, setExtraMemberIds] = useState<string[]>([]);
  const toggleExtraMember = (id: string) =>
    setExtraMemberIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const [roadmaps, setRoadmaps] = useState<TreatmentRoadmap[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [pickerTarget, setPickerTarget] = useState<'start' | 'end' | null>(null);

  // Form states for adding roadmap
  const [title, setTitle] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().split('T')[0];
  });
  const [cycleDaysOn, setCycleDaysOn] = useState('7');
  const [cycleDaysOff, setCycleDaysOff] = useState('3');
  const [notes, setNotes] = useState('');

  // Drug items inside new roadmap
  const [meds, setMeds] = useState<
    Array<{
      name: string;
      dosage: string;
      instructions: 'before_meal' | 'after_meal' | 'with_meal' | 'before_sleep';
      timing: {
        morning?: string;
        noon?: string;
        evening?: string;
        bedtime?: string;
      };
    }>
  >([
    {
      name: '',
      dosage: '1 viên',
      instructions: 'after_meal',
      timing: {
        morning: '08:00',
        evening: '20:00',
      },
    },
  ]);

  const fetchRoadmaps = useCallback(async () => {
    if (!memberId) return;
    setLoading(true);
    try {
      const data = await treatmentService.getMemberRoadmaps(memberId);
      setRoadmaps(data);
    } catch (e) {
      console.warn('Lỗi lấy danh sách lộ trình thuốc:', e);
    } finally {
      setLoading(false);
    }
  }, [memberId]);

  useEffect(() => {
    fetchRoadmaps();
  }, [fetchRoadmaps]);

  const handleAddMedicationRow = () => {
    setMeds([
      ...meds,
      {
        name: '',
        dosage: '1 viên',
        instructions: 'after_meal',
        timing: {
          morning: '08:00',
        },
      },
    ]);
  };

  const handleSaveRoadmap = async () => {
    if (!title.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập tên đợt điều trị / bệnh lý.');
      return;
    }
    const validMeds = meds.filter((m) => m.name.trim().length > 0);
    if (validMeds.length === 0) {
      Alert.alert('Thiếu thông tin', 'Vui lòng thêm ít nhất 1 loại thuốc trong đơn.');
      return;
    }

    try {
      await treatmentService.createRoadmap({
        familyMemberId: memberId,
        extraMemberIds: canApplyToMany ? extraMemberIds : [],
        title: title.trim(),
        diagnosis: diagnosis.trim(),
        startDate,
        endDate,
        cycleDaysOn: parseInt(cycleDaysOn) || 7,
        cycleDaysOff: parseInt(cycleDaysOff) || 0,
        notes: notes.trim(),
        medications: validMeds,
      });

      const total = 1 + (canApplyToMany ? extraMemberIds.length : 0);
      Alert.alert(
        'Thành công',
        total > 1
          ? `Đã áp dụng lộ trình điều trị cho ${total} thành viên.`
          : 'Đã khởi tạo lộ trình điều trị thuốc thành công!'
      );
      setShowAddModal(false);
      resetForm();
      fetchRoadmaps();
    } catch (e: any) {
      Alert.alert('Lỗi', e?.response?.data?.message || 'Không thể tạo lộ trình điều trị.');
    }
  };

  const resetForm = () => {
    setExtraMemberIds([]);
    setTitle('');
    setDiagnosis('');
    setNotes('');
    setCycleDaysOn('7');
    setCycleDaysOff('3');
    setMeds([
      {
        name: '',
        dosage: '1 viên',
        instructions: 'after_meal',
        timing: {
          morning: '08:00',
          evening: '20:00',
        },
      },
    ]);
  };

  const handleLogDose = async (roadmapId: string, medId: string | undefined, slot: string) => {
    try {
      const today = new Date().toISOString().split('T')[0];
      await treatmentService.logDose({
        roadmapId,
        medicationId: medId,
        timeSlot: slot,
        logDate: today,
        status: 'taken',
      });
      await fetchRoadmaps();
      Alert.alert('Ghi nhận', `Đã điểm danh uống liều ${slot.toUpperCase()} thành công!`);
    } catch (e: any) {
      Alert.alert('Lỗi', e?.response?.data?.message || 'Không thể ghi nhận liều uống.');
    }
  };

  const handleDeleteRoadmap = (roadmapId: string) => {
    Alert.alert('Xác nhận', 'Bạn có chắc muốn xóa đợt điều trị này không?', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          try {
            await treatmentService.deleteRoadmap(roadmapId);
            fetchRoadmaps();
          } catch (e) {
            Alert.alert('Lỗi', 'Không thể xóa lộ trình.');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      {/* Header Bar */}
      <View style={styles.topBar}>
        <View style={styles.topBarLeft}>
          <Text style={styles.sectionHeading}><AppIcon name="pill" /> Lộ Trình Điều Trị Theo Đợt</Text>
          <Text style={styles.sectionSubtitle}>
            Hồ sơ thuốc của {memberName} • Chu kỳ uống/nghỉ khoa học
          </Text>
        </View>
        {canEdit && (
          <TouchableOpacity
            style={styles.btnAddRoadmap}
            onPress={() => setShowAddModal(true)}
            activeOpacity={0.8}
          >
            <Text style={styles.btnAddRoadmapText}>+ Thêm Lộ Trình Mới</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Banner giải thích lộ trình điều trị */}
      <View style={styles.infoBanner}>
        <AppIcon name="lightbulb-on-outline" style={styles.infoBannerIcon} standalone />
        <View style={styles.infoBannerContent}>
          <Text style={styles.infoBannerTitle}>Lộ trình điều trị là gì?</Text>
          <Text style={styles.infoBannerText}>
            Là phác đồ dùng thuốc có thời hạn (ví dụ: đợt kháng sinh 7 ngày, đơn thuốc huyết áp 1 tháng, hoặc chu kỳ uống liên tục và nghỉ ngơi khoa học). Giúp theo dõi đúng ngày, đúng liều và không bị quên hay dừng thuốc tùy tiện.
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.loadingText}>Đang tải lộ trình điều trị...</Text>
        </View>
      ) : roadmaps.length === 0 ? (
        <View style={styles.emptyCard}>
          <AppIcon name="pill" style={styles.emptyIcon} standalone />
          <Text style={styles.emptyTitle}>Chưa có lộ trình điều trị nào</Text>
          <Text style={styles.emptyDesc}>
            Thiết lập đợt điều trị (ngày bắt đầu/kết thúc, chu kỳ uống X ngày nghỉ Y ngày) để AI nhắc nhở chính xác.
          </Text>
          {canEdit && (
            <TouchableOpacity
              style={styles.btnStartNow}
              onPress={() => setShowAddModal(true)}
            >
              <Text style={styles.btnStartNowText}>+ Bắt đầu đợt điều trị mới</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false}>
          {roadmaps.map((rm) => {
            const cycleStatus = rm.cycleStatus;
            const isOnCycle = cycleStatus ? cycleStatus.phase === 'on' : true;
            const pct = rm.progressPercent || 0;

            return (
              <View key={rm.id} style={styles.roadmapCard}>
                {/* Status Badge & Actions */}
                <View style={styles.cardHeader}>
                  <View style={styles.cardHeaderLeft}>
                    <Text style={styles.roadmapTitle}>{withIcons(rm.title)}</Text>
                    {rm.diagnosis ? (
                      <Text style={styles.diagnosisText}>Chẩn đoán: {rm.diagnosis}</Text>
                    ) : null}
                  </View>
                  <View style={styles.badgeWrap}>
                    <View
                      style={[
                        styles.phaseBadge,
                        { backgroundColor: isOnCycle ? '#DCFCE7' : '#FEF3C7' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.phaseBadgeText,
                          { color: isOnCycle ? '#15803D' : '#B45309' },
                        ]}
                      >
                        {isOnCycle ? <><AppIcon name="circle" color="#16A34A" />{" Giai đoạn UỐNG"}</> : <><AppIcon name="pause" />{" Giai đoạn NGHỈ"}</>}
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Progress bar */}
                <View style={styles.progressContainer}>
                  <View style={styles.progressHeader}>
                    <Text style={styles.progressLabel}>
                      {cycleStatus?.message || `Chu kỳ: Uống ${rm.cycle_days_on || 7} ngày ➔ Nghỉ ${rm.cycle_days_off || 0} ngày`}
                    </Text>
                    <Text style={styles.progressPct}>{pct}%</Text>
                  </View>
                  <View style={styles.progressBarTrack}>
                    <View style={[styles.progressBarFill, { width: `${pct}%` }]} />
                  </View>
                  <Text style={styles.cycleNote}>
                    <AppIcon name="calendar-month-outline" /> Thời gian đợt: {formatVNDate(rm.start_date)} ➔ {formatVNDate(rm.end_date)}
                  </Text>
                </View>

                {/* Medications List */}
                <View style={styles.medsSection}>
                  <Text style={styles.medsHeading}><AppIcon name="clipboard-text-outline" /> Danh sách thuốc ({rm.medications?.length || 0}):</Text>
                  {rm.medications && rm.medications.length > 0 ? (
                    rm.medications.map((m, idx) => {
                      const timingObj = typeof m.timing === 'object' ? m.timing : {};
                      return (
                        <View key={m.id || idx} style={styles.medItem}>
                          <View style={styles.medItemMain}>
                            <Text style={styles.medName}>• {withIcons(m.name)}</Text>
                            <Text style={styles.medDose}>
                              Liều: {m.dosage} •{' '}
                              {m.instructions === 'before_meal'
                                ? 'Trước khi ăn'
                                : m.instructions === 'after_meal'
                                ? 'Sau khi ăn'
                                : m.instructions === 'with_meal'
                                ? 'Trong bữa ăn'
                                : 'Trước khi ngủ'}
                            </Text>
                            {/* Dosing time slots */}
                            <View style={styles.slotRow}>
                              {(['morning', 'noon', 'afternoon', 'evening', 'bedtime'] as const).map((slotKey) => {
                                const slotVal = timingObj?.[slotKey];
                                if (!slotVal) return null;
                                const slotLabel =
                                  slotKey === 'morning'
                                    ? '🌅 Sáng'
                                    : slotKey === 'noon'
                                    ? '☀️ Trưa'
                                    : slotKey === 'afternoon'
                                    ? '🌤️ Chiều'
                                    : slotKey === 'evening'
                                    ? '🌙 Tối'
                                    : '🛌 Đi ngủ';
                                const timeDisplay = typeof slotVal === 'string' ? ` ${slotVal}` : '';
                                const isTakenToday =
                                  Array.isArray((rm as any).todayLogs) &&
                                  (rm as any).todayLogs.some(
                                    (l: any) =>
                                      l.time_slot === slotKey &&
                                      l.status === 'taken' &&
                                      (!l.medication_id || l.medication_id === m.id)
                                  );
                                return (
                                  <TouchableOpacity
                                    key={slotKey}
                                    style={[
                                      styles.slotChip,
                                      isTakenToday && {
                                        backgroundColor: '#DCFCE7',
                                        borderColor: '#16A34A',
                                      },
                                    ]}
                                    onPress={() => handleLogDose(rm.id, m.id, slotKey)}
                                  >
                                    <Text
                                      style={[
                                        styles.slotChipText,
                                        isTakenToday && { color: '#15803D', fontWeight: '800' },
                                      ]}
                                    >
                                      {slotLabel}{timeDisplay}{isTakenToday ? <AppIcon name="check" /> : ''}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}
                            </View>
                          </View>
                        </View>
                      );
                    })
                  ) : (
                    <Text style={styles.emptyMedsText}>Không có chi tiết thuốc.</Text>
                  )}
                </View>

                {/* Delete button */}
                {canEdit && (
                  <View style={styles.cardFooter}>
                    <TouchableOpacity
                      style={styles.btnDelete}
                      onPress={() => handleDeleteRoadmap(rm.id)}
                    >
                      <Text style={styles.btnDeleteText}><AppIcon name="trash-can-outline" /> Xóa đợt này</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* Modal Add Roadmap */}
      <Modal visible={showAddModal} transparent animationType="slide" onRequestClose={() => setShowAddModal(false)}>
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowAddModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.modalContainer}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>+ Tạo Lộ Trình Điều Trị Mới</Text>
                <TouchableOpacity onPress={() => setShowAddModal(false)}>
                  <AppIcon name="close" style={styles.modalClose} standalone />
                </TouchableOpacity>
              </View>

            <ScrollView style={styles.modalScroll}>
              {canApplyToMany && otherMembers.length > 0 && (
                <View style={styles.applyBox}>
                  <Text style={styles.fieldLabel}>Thành viên áp dụng</Text>
                  <Text style={styles.applyHint}>
                    Phác đồ luôn áp dụng cho {memberName}. Chọn thêm thành viên khác dùng chung phác đồ này.
                  </Text>
                  <View style={styles.applyChips}>
                    <View style={[styles.applyChip, styles.applyChipOn]}>
                      <AppIcon name="check" size={14} color="#FFFFFF" standalone />
                      <Text style={[styles.applyChipText, styles.applyChipTextOn]}>{memberName}</Text>
                    </View>
                    {otherMembers.map((m) => {
                      const on = extraMemberIds.includes(m.member_id);
                      return (
                        <TouchableOpacity
                          key={m.member_id}
                          style={[styles.applyChip, on && styles.applyChipOn]}
                          onPress={() => toggleExtraMember(m.member_id)}
                          activeOpacity={0.7}
                        >
                          {on && <AppIcon name="check" size={14} color="#FFFFFF" standalone />}
                          <Text style={[styles.applyChipText, on && styles.applyChipTextOn]}>{m.display_name}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <TouchableOpacity
                    onPress={() =>
                      setExtraMemberIds(
                        extraMemberIds.length === otherMembers.length ? [] : otherMembers.map((m) => m.member_id)
                      )
                    }
                  >
                    <Text style={styles.applyAll}>
                      {extraMemberIds.length === otherMembers.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả thành viên'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              <Text style={styles.fieldLabel}>Tên lộ trình điều trị / Bệnh lý (*)</Text>
              <TextInput
                style={styles.input}
                placeholder="Ví dụ: Đơn thuốc Huyết Áp & Tim Mạch Tháng 10"
                value={title}
                onChangeText={setTitle}
              />

              <Text style={styles.fieldLabel}>Chẩn đoán bệnh</Text>
              <TextInput
                style={styles.input}
                placeholder="Ví dụ: Tăng huyết áp độ 2, Rối loạn mỡ máu"
                value={diagnosis}
                onChangeText={setDiagnosis}
              />

              <View style={styles.rowInputs}>
                <View style={styles.halfInput}>
                  <Text style={styles.fieldLabel}>Ngày bắt đầu (DD/MM/YYYY) (*)</Text>
                  <TouchableOpacity
                    style={styles.datePickerBtn}
                    onPress={() => setPickerTarget('start')}
                    activeOpacity={0.7}
                  >
                    <AppIcon name="calendar-month-outline" style={styles.datePickerBtnIcon} standalone />
                    <Text style={styles.datePickerBtnText}>{formatVNDate(startDate)}</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.halfInput}>
                  <Text style={styles.fieldLabel}>Ngày kết thúc (DD/MM/YYYY) (*)</Text>
                  <TouchableOpacity
                    style={styles.datePickerBtn}
                    onPress={() => setPickerTarget('end')}
                    activeOpacity={0.7}
                  >
                    <AppIcon name="calendar-month-outline" style={styles.datePickerBtnIcon} standalone />
                    <Text style={styles.datePickerBtnText}>{formatVNDate(endDate)}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Cycle config */}
              <View style={styles.cycleBox}>
                <Text style={styles.cycleTitle}><AppIcon name="refresh" /> Cấu hình chu kỳ uống / nghỉ ngắt quãng</Text>
                <View style={styles.rowInputs}>
                  <View style={styles.halfInput}>
                    <Text style={styles.fieldLabel}>Số ngày uống liên tục</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      value={cycleDaysOn}
                      onChangeText={setCycleDaysOn}
                    />
                  </View>
                  <View style={styles.halfInput}>
                    <Text style={styles.fieldLabel}>Số ngày nghỉ ngắt quãng</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      value={cycleDaysOff}
                      onChangeText={setCycleDaysOff}
                    />
                  </View>
                </View>
                <Text style={styles.cycleHint}>
                  Ví dụ: Uống 7 ngày liên tục ➔ Nghỉ 3 ngày ➔ Tự động nhắc chu kỳ mới.
                </Text>
              </View>

              {/* Drug items */}
              <View style={styles.medsHeaderRow}>
                <Text style={styles.fieldLabel}>Danh sách thuốc kê đơn (*):</Text>
                <TouchableOpacity onPress={handleAddMedicationRow}>
                  <Text style={styles.btnAddMedText}>+ Thêm thuốc</Text>
                </TouchableOpacity>
              </View>

              {meds.map((m, idx) => (
                <View key={idx} style={styles.medEditCard}>
                  <Text style={styles.medNumber}>Thuốc #{idx + 1}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Tên thuốc (Ví dụ: Amlodipine 5mg)"
                    value={m.name}
                    onChangeText={(text) => {
                      const updated = [...meds];
                      updated[idx].name = text;
                      setMeds(updated);
                    }}
                  />
                  <TextInput
                    style={[styles.input, { marginTop: 6 }]}
                    placeholder="Liều lượng (VD: 1 viên)"
                    value={m.dosage}
                    onChangeText={(text) => {
                      const updated = [...meds];
                      updated[idx].dosage = text;
                      setMeds(updated);
                    }}
                  />

                  {/* Meal timing */}
                  <View style={styles.mealToggleRow}>
                    <TouchableOpacity
                      style={[
                        styles.togglePill,
                        m.instructions === 'after_meal' && styles.togglePillActive,
                      ]}
                      onPress={() => {
                        const updated = [...meds];
                        updated[idx].instructions = 'after_meal';
                        setMeds(updated);
                      }}
                    >
                      <Text
                        style={[
                          styles.togglePillText,
                          m.instructions === 'after_meal' && styles.togglePillTextActive,
                        ]}
                      >
                        Sau ăn
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.togglePill,
                        m.instructions === 'before_meal' && styles.togglePillActive,
                      ]}
                      onPress={() => {
                        const updated = [...meds];
                        updated[idx].instructions = 'before_meal';
                        setMeds(updated);
                      }}
                    >
                      <Text
                        style={[
                          styles.togglePillText,
                          m.instructions === 'before_meal' && styles.togglePillTextActive,
                        ]}
                      >
                        Trước ăn 30p
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Dosing slots */}
                  <Text style={styles.slotSelectLabel}>Thời điểm uống trong ngày:</Text>
                  <View style={styles.slotCheckboxes}>
                    {[
                      { key: 'morning', label: 'Sáng 08:00', defaultTime: '08:00' },
                      { key: 'noon', label: 'Trưa 12:00', defaultTime: '12:00' },
                      { key: 'evening', label: 'Tối 20:00', defaultTime: '20:00' },
                    ].map((slot) => {
                      const isChecked = Boolean((m.timing as any)[slot.key]);
                      return (
                        <TouchableOpacity
                          key={slot.key}
                          style={[
                            styles.slotCheckbox,
                            isChecked && styles.slotCheckboxChecked,
                          ]}
                          onPress={() => {
                            const updated = [...meds];
                            if (isChecked) {
                              delete (updated[idx].timing as any)[slot.key];
                            } else {
                              (updated[idx].timing as any)[slot.key] = slot.defaultTime;
                            }
                            setMeds(updated);
                          }}
                        >
                          <Text
                            style={[
                              styles.slotCheckboxText,
                              isChecked && styles.slotCheckboxTextChecked,
                            ]}
                          >
                            {isChecked ? <AppIcon name="check" /> : ''}
                            {withIcons(slot.label)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ))}

              <Text style={styles.fieldLabel}>Ghi chú thêm</Text>
              <TextInput
                style={[styles.input, { height: 60 }]}
                placeholder="Lời dặn của bác sĩ..."
                multiline
                value={notes}
                onChangeText={setNotes}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.btnCancel}
                onPress={() => setShowAddModal(false)}
              >
                <Text style={styles.btnCancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.btnConfirm}
                onPress={handleSaveRoadmap}
              >
                <Text style={styles.btnConfirmText}>Lưu Lộ Trình</Text>
              </TouchableOpacity>
            </View>
          </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* Modal chọn ngày bằng CalendarPicker */}
      <Modal visible={pickerTarget !== null} transparent animationType="fade" onRequestClose={() => setPickerTarget(null)}>
        <TouchableOpacity
          style={styles.dateModalOverlay}
          activeOpacity={1}
          onPress={() => setPickerTarget(null)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.dateModalContent}>
              <View style={styles.dateModalHeader}>
                <Text style={styles.dateModalTitle}>
                  {pickerTarget === 'start' ? <><AppIcon name="calendar-month-outline" />{" Chọn ngày bắt đầu lộ trình"}</> : <><AppIcon name="calendar-month-outline" />{" Chọn ngày kết thúc lộ trình"}</>}
                </Text>
                <TouchableOpacity onPress={() => setPickerTarget(null)}>
                  <AppIcon name="close" style={styles.modalClose} standalone />
                </TouchableOpacity>
              </View>
              <CalendarPicker
                value={pickerTarget === 'start' ? startDate : endDate}
                onDateChange={(newDate) => {
                  if (pickerTarget === 'start') {
                    setStartDate(newDate);
                  } else {
                    setEndDate(newDate);
                  }
                  setPickerTarget(null);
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
  applyBox: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 10,
    padding: 12,
    marginBottom: 6,
  },
  applyHint: { fontSize: 12, color: '#475569', marginBottom: 8 },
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
  applyAll: { marginTop: 10, fontSize: 13, fontWeight: '700', color: '#0F766E' },
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    paddingHorizontal: 4,
  },
  topBarLeft: {
    flex: 1,
    marginRight: 8,
  },
  sectionHeading: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  sectionSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  btnAddRoadmap: {
    backgroundColor: '#0D9488',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  btnAddRoadmapText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  loadingBox: {
    padding: 30,
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 8,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginVertical: 12,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 4,
  },
  emptyDesc: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  btnStartNow: {
    backgroundColor: '#0D9488',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  btnStartNowText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  roadmapCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  cardHeaderLeft: {
    flex: 1,
    marginRight: 8,
  },
  roadmapTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  diagnosisText: {
    fontSize: 12,
    color: '#0D9488',
    fontWeight: '500',
    marginTop: 2,
  },
  badgeWrap: {
    alignItems: 'flex-end',
  },
  phaseBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  phaseBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  progressContainer: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    marginVertical: 6,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  progressLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  progressPct: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0D9488',
  },
  progressBarTrack: {
    height: 6,
    backgroundColor: '#E2E8F0',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#0D9488',
    borderRadius: 3,
  },
  cycleNote: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 6,
  },
  medsSection: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 8,
    marginTop: 6,
  },
  medsHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  medItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    padding: 8,
    borderRadius: 8,
    marginBottom: 6,
  },
  medItemMain: {
    flex: 1,
  },
  medName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  medDose: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  slotRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  slotChip: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  slotChipText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#0284C7',
  },
  emptyMedsText: {
    fontSize: 11,
    color: '#94A3B8',
    fontStyle: 'italic',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  btnDelete: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  btnDeleteText: {
    fontSize: 11,
    color: '#EF4444',
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalClose: {
    fontSize: 18,
    color: '#64748B',
    padding: 4,
  },
  modalScroll: {
    maxHeight: 460,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 4,
    marginTop: 8,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0F172A',
  },
  rowInputs: {
    flexDirection: 'row',
    gap: 8,
  },
  halfInput: {
    flex: 1,
  },
  cycleBox: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    borderRadius: 10,
    padding: 10,
    marginVertical: 10,
  },
  cycleTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F766E',
    marginBottom: 4,
  },
  cycleHint: {
    fontSize: 11,
    color: '#0D9488',
    marginTop: 4,
    fontStyle: 'italic',
  },
  medsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 4,
  },
  btnAddMedText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0D9488',
  },
  medEditCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  medNumber: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 4,
  },
  mealToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  togglePill: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  togglePillActive: {
    backgroundColor: '#0D9488',
    borderColor: '#0D9488',
  },
  togglePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  togglePillTextActive: {
    color: '#FFFFFF',
  },
  slotSelectLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
    marginTop: 8,
    marginBottom: 4,
  },
  slotCheckboxes: {
    flexDirection: 'row',
    gap: 6,
  },
  slotCheckbox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 5,
    borderRadius: 6,
    alignItems: 'center',
  },
  slotCheckboxChecked: {
    backgroundColor: '#E0F2FE',
    borderColor: '#38BDF8',
  },
  slotCheckboxText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  slotCheckboxTextChecked: {
    color: '#0369A1',
    fontWeight: '700',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  btnCancel: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  btnCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  btnConfirm: {
    flex: 2,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#0D9488',
    alignItems: 'center',
  },
  btnConfirmText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    borderRadius: 12,
    padding: 12,
    marginBottom: spacing.sm,
    gap: 8,
  },
  infoBannerIcon: {
    fontSize: 18,
  },
  infoBannerContent: {
    flex: 1,
  },
  infoBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
    marginBottom: 2,
  },
  infoBannerText: {
    fontSize: 11,
    lineHeight: 16,
    color: '#115E59',
  },
  datePickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  datePickerBtnIcon: {
    fontSize: 14,
  },
  datePickerBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  dateModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  dateModalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    width: '100%',
    maxWidth: 380,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 5,
  },
  dateModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  dateModalTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
});
