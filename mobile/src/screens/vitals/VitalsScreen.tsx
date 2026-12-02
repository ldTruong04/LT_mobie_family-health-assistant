import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  TouchableOpacity,
  Modal,
  ScrollView,
  Alert,
  ActivityIndicator,
  TouchableWithoutFeedback,
} from 'react-native';
import { Header } from '../../components/common/Header';
import { WarningBadge } from '../../components/common/WarningBadge';
import { TrendChart, ChartDataPoint, TimeRange } from '../../components/common/TrendChart';
import { LoadingState, EmptyState } from '../../components/common/LoadingState';
import { MemberSelectorBar } from '../../components/common/MemberSelectorBar';
import { VitalsTrendInsightCard } from '../../components/insights/VitalsTrendInsightCard';
import { VitalHistoryCard } from '../../components/vitals/VitalHistoryCard';
import { AddVitalModal } from './AddVitalModal';
import { FamilyModal } from '../family/FamilyModal';
import { useFamily } from '../../context/FamilyContext';
import { useSeniorMode } from '../../context/SeniorModeContext';
import { vitalsService } from '../../api/vitals.service';
import { VitalSign } from '../../types';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { confirmDialog } from '../../utils/confirmDialog';

import { AppIcon, withIcons } from '../../components/common/AppIcon';
export type VitalTypeKey =
  | 'blood_pressure'
  | 'heart_rate'
  | 'blood_glucose'
  | 'spo2'
  | 'temperature'
  | 'weight'
  | 'height'
  | 'other';

export type HistoryFilterMode = 'all' | 'today' | 'yesterday' | '7d' | 'custom';

const VITAL_TYPE_OPTIONS: { key: VitalTypeKey; label: string; unit: string; icon: string }[] = [
  { key: 'blood_pressure', label: 'Huyết áp', unit: 'mmHg', icon: '🩺' },
  { key: 'heart_rate', label: 'Nhịp tim', unit: 'bpm', icon: '💓' },
  { key: 'blood_glucose', label: 'Đường huyết', unit: 'mg/dL', icon: '🩸' },
  { key: 'spo2', label: 'Oxy máu (SpO2)', unit: '%', icon: '🫁' },
  { key: 'temperature', label: 'Nhiệt độ', unit: '°C', icon: '🌡️' },
  { key: 'weight', label: 'Cân nặng', unit: 'kg', icon: '⚖️' },
  { key: 'height', label: 'Chiều cao', unit: 'cm', icon: '📏' },
];

export const VitalsScreen: React.FC = () => {
  const { activeMember, canOperateActiveMember } = useFamily();
  const { scaleFont } = useSeniorMode();
  const [vitals, setVitals] = useState<VitalSign[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingVital, setEditingVital] = useState<VitalSign | null>(null);
  const [showFamilyModal, setShowFamilyModal] = useState(false);
  const [timeframe, setTimeframe] = useState<TimeRange>('7d');
  const [selectedVitalType, setSelectedVitalType] = useState<VitalTypeKey>('blood_pressure');
  const [showVitalTypeModal, setShowVitalTypeModal] = useState(false);

  // Chức năng lọc lịch sử theo ngày (Chọn trực tiếp qua lịch)
  const [historyFilterMode, setHistoryFilterMode] = useState<HistoryFilterMode>('all');
  const [selectedFilterDateObj, setSelectedFilterDateObj] = useState<Date | null>(null);
  const [showHistoryDateModal, setShowHistoryDateModal] = useState(false);

  // Lịch chọn trực tiếp state
  const [calFilterMonth, setCalFilterMonth] = useState(new Date().getMonth() + 1);
  const [calFilterYear, setCalFilterYear] = useState(new Date().getFullYear());

  // Phân trang danh sách lịch sử đo: hiển thị 10 cái đầu tiên, vuốt xuống tải tiếp 10 cái
  const PAGE_SIZE = 10;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);

  // Reset về 10 bản ghi khi đổi thành viên hoặc đổi bộ lọc ngày
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [activeMember?.memberId, historyFilterMode, selectedFilterDateObj]);

  const fetchVitals = useCallback(async () => {
    if (!activeMember?.memberId) return;
    setLoading(true);
    try {
      const data = await vitalsService.getMemberVitalSigns(activeMember.memberId);
      setVitals(data);
    } catch (e) {
      console.warn('Lỗi lấy danh sách sinh hiệu:', e);
    } finally {
      setLoading(false);
    }
  }, [activeMember?.memberId]);

  useEffect(() => {
    fetchVitals();
  }, [fetchVitals]);

  const onRefresh = async () => {
    setRefreshing(true);
    setVisibleCount(PAGE_SIZE);
    await fetchVitals();
    setRefreshing(false);
  };

  const handleDeleteVital = (target: VitalSign) => {
    confirmDialog(
      'Xác nhận xóa',
      'Bạn có chắc chắn muốn xóa bản ghi sinh hiệu này không?',
      async () => {
        try {
          await vitalsService.deleteVitalSign(target.id);
          fetchVitals();
        } catch (e: any) {
          Alert.alert('Lỗi', e?.response?.data?.message || 'Không thể xóa bản ghi sinh hiệu.');
        }
      },
      'Xóa'
    );
  };

  const currentVitalOption =
    VITAL_TYPE_OPTIONS.find((v) => v.key === selectedVitalType) || VITAL_TYPE_OPTIONS[0];

  // Convert vitals data into TrendChart format dynamically based on selectedVitalType & timeframe
  const getChartPoints = (): ChartDataPoint[] => {
    if (!vitals || vitals.length === 0) return [];

    const now = new Date();
    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);

    const getVitalValue = (v: VitalSign): number | null => {
      if (selectedVitalType === 'blood_pressure') {
        const val = Number(v.systolic_bp ?? v.systolicBp ?? 0);
        return Number.isFinite(val) && val > 0 ? val : null;
      }
      if (selectedVitalType === 'heart_rate') {
        const val = Number(v.heart_rate ?? v.heartRate ?? 0);
        return Number.isFinite(val) && val > 0 ? val : null;
      }
      if (selectedVitalType === 'blood_glucose') {
        const val = Number(v.blood_glucose ?? v.bloodGlucose ?? 0);
        return Number.isFinite(val) && val > 0 ? val : null;
      }
      if (selectedVitalType === 'spo2') {
        const val = Number(v.spo2 ?? (v as any).spO2 ?? 0);
        return Number.isFinite(val) && val > 0 ? val : null;
      }
      if (selectedVitalType === 'weight') {
        const val = Number(v.weight ?? 0);
        return Number.isFinite(val) && val > 0 ? val : null;
      }
      if (selectedVitalType === 'height') {
        const val = Number(v.height ?? 0);
        return Number.isFinite(val) && val > 0 ? val : null;
      }
      if (selectedVitalType === 'temperature') {
        const val = Number(v.temperature ?? 0);
        return Number.isFinite(val) && val > 0 ? val : null;
      }
      return null;
    };

    // Mốc đầu kỳ tính từ đầu ngày, khớp với trục thời gian của biểu đồ
    const DAY = 24 * 60 * 60 * 1000;
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const rangeDays = timeframe === '7d' ? 7 : timeframe === '1m' ? 30 : timeframe === '1y' ? 365 : 1095;
    const startTs = timeframe === 'all' ? -Infinity : startOfToday - (rangeDays - 1) * DAY;

    return vitals
      .map((v) => ({ v, dateStr: v.measured_at || v.measuredAt || '', value: getVitalValue(v) }))
      .filter(({ dateStr, value }) => {
        const ts = new Date(dateStr).getTime();
        return value !== null && Number.isFinite(ts) && ts >= startTs;
      })
      .sort((a, b) => new Date(a.dateStr).getTime() - new Date(b.dateStr).getTime())
      .map(({ v, dateStr, value }) => {
        const d = new Date(dateStr);
        return {
          label: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`,
          value,
          secondaryValue:
            selectedVitalType === 'blood_pressure'
              ? Number(v.diastolic_bp ?? v.diastolicBp) || undefined
              : undefined,
          dateStr: `${pad(d.getHours())}:${pad(d.getMinutes())} - ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`,
          measuredAt: dateStr,
          warningLevel: v.warning_level || v.warningLevel || 'normal',
        };
      });
  };

  // Label hiển thị trên nút lọc theo ngày
  const getHistoryFilterLabel = (): string => {
    if (historyFilterMode === 'all') return 'Tất cả ngày';
    if (historyFilterMode === 'today') return 'Hôm nay';
    if (historyFilterMode === 'yesterday') return 'Hôm qua';
    if (historyFilterMode === '7d') return '7 ngày qua';
    if (historyFilterMode === 'custom' && selectedFilterDateObj) {
      const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
      return `${pad(selectedFilterDateObj.getDate())}/${pad(selectedFilterDateObj.getMonth() + 1)}/${selectedFilterDateObj.getFullYear()}`;
    }
    return 'Lọc ngày';
  };

  // Filter danh sách lịch sử đo ghi nhận theo ngày đã chọn
  const getFilteredVitalsHistory = (): VitalSign[] => {
    let list = vitals;
    if (selectedVitalType === 'other') {
      list = list.filter((v) => !!(v.custom_vital_name || (v as any).customVitalName));
    }

    if (historyFilterMode === 'all') return list;

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    return list.filter((v) => {
      const measuredDate = new Date(v.measured_at || v.measuredAt || 0);
      if (isNaN(measuredDate.getTime())) return false;
      const itemDayStart = new Date(
        measuredDate.getFullYear(),
        measuredDate.getMonth(),
        measuredDate.getDate()
      ).getTime();

      if (historyFilterMode === 'today') {
        return itemDayStart === todayStart;
      }
      if (historyFilterMode === 'yesterday') {
        const yesterdayStart = todayStart - 86400000;
        return itemDayStart === yesterdayStart;
      }
      if (historyFilterMode === '7d') {
        const diffDays = (todayStart - itemDayStart) / 86400000;
        return diffDays >= 0 && diffDays <= 7;
      }
      if (historyFilterMode === 'custom' && selectedFilterDateObj) {
        const customTargetStart = new Date(
          selectedFilterDateObj.getFullYear(),
          selectedFilterDateObj.getMonth(),
          selectedFilterDateObj.getDate()
        ).getTime();
        return itemDayStart === customTargetStart;
      }
      return true;
    });
  };

  // Trực quan hóa Lịch chọn ngày trực tiếp (Visual Calendar Matrix)
  const renderFilterCalendarMatrix = () => {
    const firstDay = new Date(calFilterYear, calFilterMonth - 1, 1).getDay(); // 0 = Sun
    const totalDays = new Date(calFilterYear, calFilterMonth, 0).getDate();

    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= totalDays; d++) {
      cells.push(d);
    }

    const handlePrevMonth = () => {
      if (calFilterMonth === 1) {
        setCalFilterMonth(12);
        setCalFilterYear(calFilterYear - 1);
      } else {
        setCalFilterMonth(calFilterMonth - 1);
      }
    };

    const handleNextMonth = () => {
      if (calFilterMonth === 12) {
        setCalFilterMonth(1);
        setCalFilterYear(calFilterYear + 1);
      } else {
        setCalFilterMonth(calFilterMonth + 1);
      }
    };

    const handleSelectDay = (dayNum: number) => {
      const selected = new Date(calFilterYear, calFilterMonth - 1, dayNum);
      setSelectedFilterDateObj(selected);
      setHistoryFilterMode('custom');
      setShowHistoryDateModal(false);
    };

    return (
      <View style={styles.calendarContainer}>
        <View style={styles.calHeaderNav}>
          <TouchableOpacity onPress={handlePrevMonth} style={styles.calNavArrow}>
            <Text style={styles.calNavArrowText}>‹</Text>
          </TouchableOpacity>
          <Text style={styles.calHeaderTitle}>
            Tháng {calFilterMonth}, {calFilterYear}
          </Text>
          <TouchableOpacity onPress={handleNextMonth} style={styles.calNavArrow}>
            <Text style={styles.calNavArrowText}>›</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.calWeekDaysRow}>
          {['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'].map((w, idx) => (
            <Text key={idx} style={styles.calWeekDayText}>
              {w}
            </Text>
          ))}
        </View>

        <View style={styles.calGrid}>
          {cells.map((dayNum, idx) => {
            if (dayNum === null) {
              return <View key={idx} style={styles.calCellEmpty} />;
            }

            const isSelected =
              historyFilterMode === 'custom' &&
              selectedFilterDateObj &&
              selectedFilterDateObj.getDate() === dayNum &&
              selectedFilterDateObj.getMonth() + 1 === calFilterMonth &&
              selectedFilterDateObj.getFullYear() === calFilterYear;

            return (
              <TouchableOpacity
                key={idx}
                style={[styles.calCell, isSelected && styles.calCellSelected]}
                onPress={() => handleSelectDay(dayNum)}
              >
                <Text style={[styles.calCellText, isSelected && styles.calCellTextSelected]}>
                  {dayNum}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    );
  };

  const renderVitalItem = ({ item }: { item: VitalSign }) => (
    <VitalHistoryCard
      item={item}
      onPressCard={canOperateActiveMember ? (vital) => {
        setEditingVital(vital);
        setShowAddModal(true);
      } : undefined}
      onDelete={canOperateActiveMember ? (vital) => {
        handleDeleteVital(vital);
      } : undefined}
    />
  );

  const chartData = getChartPoints();
  const historyVitals = getFilteredVitalsHistory();

  // Danh sách hiển thị phân trang 10 cái đầu tiên
  const displayedVitals = useMemo(() => {
    return historyVitals.slice(0, visibleCount);
  }, [historyVitals, visibleCount]);

  const handleLoadMore = () => {
    if (loadingMore) return;
    if (visibleCount < historyVitals.length) {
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
          <Text style={styles.loadMoreText}>Đang tải...</Text>
        </View>
      );
    }
    if (historyVitals.length > PAGE_SIZE && visibleCount < historyVitals.length) {
      return (
        <TouchableOpacity
          style={styles.loadMoreBtn}
          onPress={handleLoadMore}
          activeOpacity={0.7}
        >
          <Text style={styles.loadMoreBtnText}>
            Vuốt hoặc chạm để tải tiếp 10 bản ghi ({historyVitals.length - visibleCount} còn lại)
          </Text>
        </TouchableOpacity>
      );
    }
    if (historyVitals.length > PAGE_SIZE && visibleCount >= historyVitals.length) {
      return (
        <View style={styles.endOfListContainer}>
          <Text style={styles.endOfListText}>
            <AppIcon name="check" /> Đã hiển thị đầy đủ {historyVitals.length} bản ghi đo
          </Text>
        </View>
      );
    }
    return null;
  };

  return (
    <View style={styles.container}>
      <Header
        title="Nhật ký Sinh hiệu"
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
        <MemberSelectorBar style={{ marginHorizontal: 0, marginTop: spacing.xs, marginBottom: spacing.xs }} />

        {/* Thông báo chế độ chỉ xem khi không có quyền thao tác */}
        {!canOperateActiveMember && (
          <View style={styles.readOnlyBanner}>
            <Text style={styles.readOnlyBannerText}>
              <AppIcon name="eye-outline" /> Chế độ chỉ xem: Bạn chỉ có quyền xem dữ liệu sinh hiệu của thành viên này.
            </Text>
          </View>
        )}

        {loading && !refreshing ? (
          <LoadingState message="Đang tải lịch sử chỉ số sinh hiệu..." />
        ) : vitals.length === 0 ? (
          <EmptyState
            title="Chưa có dữ liệu lịch sử"
            description="Chưa tìm thấy chỉ số sinh hiệu nào cho thành viên này."
            actionTitle={canOperateActiveMember ? "+ Ghi nhận ngay" : undefined}
            onAction={canOperateActiveMember ? () => setShowAddModal(true) : undefined}
          />
        ) : (
          <FlatList
            data={displayedVitals}
            keyExtractor={(item) => item.id}
            renderItem={renderVitalItem}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.3}
            ListFooterComponent={renderListFooter}
            ListHeaderComponent={
              <View style={styles.chartSection}>
                {/* AI phân tích xu hướng sinh hiệu 7/30/90 ngày & cảnh báo sớm */}
                <VitalsTrendInsightCard memberId={activeMember?.memberId} refreshKey={vitals[0]?.id || vitals.length} />

                {selectedVitalType === 'other' ? (
                  <View style={styles.otherChartCard}>
                    <View style={styles.otherChartTopRow}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={styles.otherChartTitle}><AppIcon name="clipboard-text-outline" /> Chỉ số đo tùy chỉnh (Khác)</Text>
                        <Text style={styles.otherChartSubtitle}>
                          Toàn bộ chỉ số đo tùy chỉnh được lưu lại và hiển thị chi tiết trong danh sách Lịch sử ghi nhận bên dưới.
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={styles.vitalTypeDropdownBtn}
                        onPress={() => setShowVitalTypeModal(true)}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.vitalTypeDropdownText}>
                          {withIcons(currentVitalOption.icon)} {withIcons(currentVitalOption.label)}
                        </Text>
                        <Text style={styles.vitalTypeDropdownChevron}> ▾</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <TrendChart
                    title="Xu hướng chỉ số"
                    data={chartData}
                    unit={currentVitalOption.unit}
                    type="line"
                    onRangeChange={(range) => setTimeframe(range)}
                    headerRight={
                      <TouchableOpacity
                        style={styles.vitalTypeDropdownBtn}
                        onPress={() => setShowVitalTypeModal(true)}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.vitalTypeDropdownText}>
                          {withIcons(currentVitalOption.icon)} {withIcons(currentVitalOption.label)}
                        </Text>
                        <Text style={styles.vitalTypeDropdownChevron}> ▾</Text>
                      </TouchableOpacity>
                    }
                  />
                )}

                {/* Hàng tiêu đề Lịch sử đo ghi nhận & Nút Lọc theo ngày trên cùng 1 hàng */}
                <View style={styles.historyHeaderRow}>
                  <Text style={styles.historyListTitle}>Lịch sử đo ghi nhận:</Text>

                  <TouchableOpacity
                    style={[
                      styles.historyDateFilterBtn,
                      historyFilterMode !== 'all' && styles.historyDateFilterBtnActive,
                    ]}
                    onPress={() => setShowHistoryDateModal(true)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.historyDateFilterText,
                        historyFilterMode !== 'all' && styles.historyDateFilterTextActive,
                      ]}
                    >
                      <AppIcon name="calendar-month-outline" /> {getHistoryFilterLabel()}
                    </Text>
                    <Text
                      style={[
                        styles.historyDateFilterChevron,
                        historyFilterMode !== 'all' && styles.historyDateFilterTextActive,
                      ]}
                    >
                      {' '}
                      ▾
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            }
            ListEmptyComponent={
              <View style={styles.filterEmptyCard}>
                <Text style={styles.filterEmptyText}>
                  Không tìm thấy bản ghi sinh hiệu cho ngày đã chọn ({getHistoryFilterLabel()}).
                </Text>
                <TouchableOpacity
                  style={styles.clearFilterChip}
                  onPress={() => {
                    setHistoryFilterMode('all');
                    setSelectedFilterDateObj(null);
                  }}
                >
                  <Text style={styles.clearFilterChipText}>Xem tất cả ngày</Text>
                </TouchableOpacity>
              </View>
            }
          />
        )}
      </View>

      {/* Modal 1: Chọn loại chỉ số vẽ biểu đồ */}
      <Modal
        visible={showVitalTypeModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowVitalTypeModal(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowVitalTypeModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Chọn loại</Text>
                <TouchableOpacity onPress={() => setShowVitalTypeModal(false)}>
                  <Text style={styles.modalCloseText}>Đóng</Text>
                </TouchableOpacity>
              </View>
              <ScrollView style={{ maxHeight: 320 }}>
                {VITAL_TYPE_OPTIONS.map((opt) => (
                  <TouchableOpacity
                    key={opt.key}
                    style={[
                      styles.typeOptionItem,
                      selectedVitalType === opt.key && styles.typeOptionActive,
                    ]}
                    onPress={() => {
                      setSelectedVitalType(opt.key);
                      setShowVitalTypeModal(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.typeOptionText,
                        selectedVitalType === opt.key && styles.typeOptionTextActive,
                      ]}
                    >
                      {withIcons(opt.icon)} {withIcons(opt.label)} ({opt.unit})
                    </Text>
                    {selectedVitalType === opt.key && <AppIcon name="check" style={styles.checkmarkIcon} standalone />}
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* Modal 2: Lọc lịch sử đo theo ngày (Chọn trực tiếp qua lịch) */}
      <Modal
        visible={showHistoryDateModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowHistoryDateModal(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowHistoryDateModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Lọc theo ngày</Text>
                <TouchableOpacity onPress={() => setShowHistoryDateModal(false)}>
                  <Text style={styles.modalCloseText}>Đóng</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
                <View style={styles.quickChipsRow}>
                  <TouchableOpacity
                    style={[
                      styles.quickChip,
                      historyFilterMode === 'all' && styles.quickChipActive,
                    ]}
                    onPress={() => {
                      setHistoryFilterMode('all');
                      setSelectedFilterDateObj(null);
                      setShowHistoryDateModal(false);
                    }}
                  >
                    <Text style={[styles.quickChipText, historyFilterMode === 'all' && styles.quickChipTextActive]}>
                      Tất cả
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.quickChip,
                      historyFilterMode === 'today' && styles.quickChipActive,
                    ]}
                    onPress={() => {
                      setHistoryFilterMode('today');
                      setSelectedFilterDateObj(new Date());
                      setShowHistoryDateModal(false);
                    }}
                  >
                    <Text style={[styles.quickChipText, historyFilterMode === 'today' && styles.quickChipTextActive]}>
                      Hôm nay
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.quickChip,
                      historyFilterMode === 'yesterday' && styles.quickChipActive,
                    ]}
                    onPress={() => {
                      setHistoryFilterMode('yesterday');
                      const y = new Date();
                      y.setDate(y.getDate() - 1);
                      setSelectedFilterDateObj(y);
                      setShowHistoryDateModal(false);
                    }}
                  >
                    <Text style={[styles.quickChipText, historyFilterMode === 'yesterday' && styles.quickChipTextActive]}>
                      Hôm qua
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.quickChip,
                      historyFilterMode === '7d' && styles.quickChipActive,
                    ]}
                    onPress={() => {
                      setHistoryFilterMode('7d');
                      setShowHistoryDateModal(false);
                    }}
                  >
                    <Text style={[styles.quickChipText, historyFilterMode === '7d' && styles.quickChipTextActive]}>
                      7 ngày qua
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.calendarHeaderSub}>Hoặc chọn trực tiếp:</Text>

                {/* Lịch trực quan chọn ngày trực tiếp */}
                {renderFilterCalendarMatrix()}
              </ScrollView>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      <AddVitalModal
        visible={showAddModal}
        initialData={editingVital}
        onClose={() => {
          setShowAddModal(false);
          setEditingVital(null);
        }}
        onSuccess={() => {
          setEditingVital(null);
          fetchVitals();
        }}
      />
      <FamilyModal visible={showFamilyModal} onClose={() => setShowFamilyModal(false)} />

    </View>
  );
};

const styles = StyleSheet.create({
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
  listContent: {
    paddingVertical: spacing.md,
  },
  chartSection: {
    marginBottom: spacing.md,
  },
  vitalTypeDropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#C8E6C9',
  },
  vitalTypeDropdownText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#15803D',
  },
  vitalTypeDropdownChevron: {
    fontSize: 12,
    color: '#15803D',
  },
  historyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  historyListTitle: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  historyDateFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  historyDateFilterBtnActive: {
    backgroundColor: '#E8F5E9',
    borderColor: '#C8E6C9',
  },
  historyDateFilterText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  historyDateFilterTextActive: {
    color: '#15803D',
    fontWeight: '700',
  },
  historyDateFilterChevron: {
    fontSize: 12,
    color: '#475569',
  },
  filterEmptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 12,
  },
  filterEmptyText: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 12,
  },
  clearFilterChip: {
    backgroundColor: '#E8F5E9',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  clearFilterChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#15803D',
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: spacing.md,
    maxHeight: '75%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    marginBottom: spacing.xs,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalCloseText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#129477',
  },
  typeOptionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F1F5F9',
  },
  typeOptionActive: {
    backgroundColor: '#E8F5E9',
    borderRadius: 8,
  },
  typeOptionText: {
    fontSize: 15,
    color: '#0F172A',
  },
  typeOptionTextActive: {
    color: '#129477',
    fontWeight: '700',
  },
  checkmarkIcon: {
    fontSize: 16,
    fontWeight: '700',
    color: '#129477',
  },
  quickChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 12,
  },
  quickChip: {
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginRight: 6,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  quickChipActive: {
    backgroundColor: '#E8F5E9',
    borderColor: '#C8E6C9',
  },
  quickChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  quickChipTextActive: {
    color: '#15803D',
    fontWeight: '700',
  },
  calendarHeaderSub: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    marginTop: 6,
    marginBottom: 8,
  },
  calendarContainer: {
    paddingVertical: 4,
  },
  calHeaderNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  calHeaderTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  calNavArrow: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  calNavArrowText: {
    fontSize: 20,
    fontWeight: '600',
    color: '#129477',
  },
  calWeekDaysRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    marginBottom: 6,
  },
  calWeekDayText: {
    width: 36,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
  },
  calGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
  },
  calCellEmpty: {
    width: `${100 / 7}%`,
    height: 38,
  },
  calCell: {
    width: `${100 / 7}%`,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 19,
  },
  calCellSelected: {
    backgroundColor: '#129477',
  },
  calCellText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#0F172A',
  },
  calCellTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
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
  otherChartCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...shadows.soft,
  },
  otherChartTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  otherChartTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  otherChartSubtitle: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
  },
  readOnlyBanner: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginHorizontal: spacing.md,
    marginBottom: spacing.xs,
  },
  readOnlyBannerText: {
    fontSize: 12,
    color: '#92400E',
    fontWeight: '600',
    textAlign: 'center',
  },
});
