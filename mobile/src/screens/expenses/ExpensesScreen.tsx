import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Modal,
  Image,
  TouchableWithoutFeedback,
} from 'react-native';
import { Header } from '../../components/common/Header';
import { LoadingState } from '../../components/common/LoadingState';
import { AddExpenseModal } from './AddExpenseModal';
import { useFamily } from '../../context/FamilyContext';
import { useToast } from '../../context/ToastContext';
import { expensesService } from '../../api/expenses.service';
import { FamilyExpenseStats, MedicalExpense } from '../../types';
import { confirmDialog } from '../../utils/confirmDialog';
import { AppIcon } from '../../components/common/AppIcon';
import {
  compactVND,
  detectExpenseFlags,
  expenseAmount,
  expenseDateKey,
  fmtVNDate,
  formatVND,
  groupByVisit,
  VisitGroup,
} from '../../utils/expenseAnalysis';

const CATEGORY_META: Record<string, { icon: string; color: string }> = {
  'Khám bệnh': { icon: 'stethoscope', color: '#EF4444' },
  'Mua thuốc': { icon: 'pill', color: '#3B82F6' },
  'Xét nghiệm': { icon: 'test-tube', color: '#F59E0B' },
  'Tiền viện phí': { icon: 'hospital-building', color: '#8B5CF6' },
  'Tiêm phòng': { icon: 'needle', color: '#EC4899' },
  'Thiết bị y tế': { icon: 'medical-bag', color: '#06B6D4' },
  Khác: { icon: 'clipboard-text-outline', color: '#6B7280' },
};
const catMeta = (c?: string) => CATEGORY_META[c || 'Khác'] || CATEGORY_META['Khác'];

const RECORD_TYPE_LABEL: Record<string, string> = {
  new_exam: 'Khám bệnh',
  re_exam: 'Tái khám',
  periodic_exam: 'Khám định kỳ',
  lab_test: 'Xét nghiệm',
  inpatient: 'Nằm viện',
  vaccination: 'Tiêm chủng',
};

interface ExpensesScreenProps {
  onClose?: () => void;
  /** Mở bệnh án gắn với khoản chi. */
  onOpenRecord?: (recordId: string, memberId: string) => void;
}

export const ExpensesScreen: React.FC<ExpensesScreenProps> = ({ onClose, onOpenRecord }) => {
  const { activeMember, families, canOperateMember, canOperateActiveMember } = useFamily();
  const { showSuccess, showError } = useToast();
  const now = new Date();
  const [stats, setStats] = useState<FamilyExpenseStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [memberFilter, setMemberFilter] = useState<string>('all');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState<number | null>(now.getMonth());
  const [listMode, setListMode] = useState<'visit' | 'item'>('visit');
  const [detail, setDetail] = useState<MedicalExpense | null>(null);

  const targetScopeId = activeMember?.familyId || activeMember?.memberId;

  const fetchData = useCallback(async () => {
    if (!targetScopeId) return;
    setLoading(true);
    try {
      setStats(await expensesService.getFamilyExpensesStats(targetScopeId));
    } catch (e) {
      console.warn('Lỗi lấy dữ liệu chi phí y tế:', e);
    } finally {
      setLoading(false);
    }
  }, [targetScopeId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  };

  const members = useMemo(
    () =>
      families.filter(
        (f) => (f.family_id || null) === (activeMember?.familyId || null)
      ),
    [families, activeMember?.familyId]
  );

  const all = useMemo(() => {
    const list = stats?.allExpenses || [];
    return memberFilter === 'all' ? list : list.filter((e) => e.family_member_id === memberFilter);
  }, [stats?.allExpenses, memberFilter]);

  const flags = useMemo(() => detectExpenseFlags(all), [all]);

  const yearList = useMemo(() => all.filter((e) => expenseDateKey(e).startsWith(`${year}-`)), [all, year]);

  const monthTotals = useMemo(() => {
    const sums = Array(12).fill(0) as number[];
    yearList.forEach((e) => {
      const m = Number(expenseDateKey(e).slice(5, 7)) - 1;
      if (m >= 0 && m < 12) sums[m] += expenseAmount(e);
    });
    return sums;
  }, [yearList]);

  const yearTotal = monthTotals.reduce((a, b) => a + b, 0);
  const maxMonth = Math.max(...monthTotals, 0);
  const activeMonths = monthTotals.filter((x) => x > 0);
  const avgMonth = activeMonths.length ? yearTotal / activeMonths.length : 0;

  // Tháng chi tăng đột biến: gấp đôi trung bình các tháng có phát sinh chi phí
  const spikeMonths = useMemo(
    () =>
      activeMonths.length >= 3
        ? monthTotals.map((v) => v > 0 && v >= avgMonth * 2)
        : monthTotals.map(() => false),
    [monthTotals, avgMonth, activeMonths.length]
  );

  const periodList = useMemo(
    () =>
      month === null
        ? yearList
        : yearList.filter((e) => Number(expenseDateKey(e).slice(5, 7)) - 1 === month),
    [yearList, month]
  );
  const periodTotal = periodList.reduce((s, e) => s + expenseAmount(e), 0);
  const periodVisits = useMemo(() => groupByVisit(periodList), [periodList]);
  const yearVisitCount = useMemo(() => groupByVisit(yearList).filter((g) => g.recordId).length, [yearList]);

  const prevMonthTotal =
    month === null ? null : month > 0 ? monthTotals[month - 1] : null;
  const monthChange =
    prevMonthTotal && prevMonthTotal > 0 && month !== null
      ? Math.round(((monthTotals[month] - prevMonthTotal) / prevMonthTotal) * 100)
      : null;

  const categoryBreakdown = useMemo(() => {
    const map: Record<string, { total: number; count: number }> = {};
    periodList.forEach((e) => {
      const c = e.category || 'Khác';
      map[c] = map[c] || { total: 0, count: 0 };
      map[c].total += expenseAmount(e);
      map[c].count += 1;
    });
    return Object.entries(map)
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.total - a.total);
  }, [periodList]);

  const flaggedInPeriod = periodList.filter((e) => flags[e.id]?.length);
  const periodLabel = month === null ? `năm ${year}` : `tháng ${month + 1}/${year}`;

  const openVisit = (g: VisitGroup) => {
    if (g.recordId && onOpenRecord) onOpenRecord(g.recordId, g.memberId);
    else setDetail(g.items[0]);
  };

  const handleDelete = (e: MedicalExpense) => {
    confirmDialog('Xóa khoản chi', `Xóa khoản chi ${formatVND(expenseAmount(e))} ngày ${fmtVNDate(expenseDateKey(e))}?`, async () => {
      try {
        await expensesService.deleteExpense(e.id);
        showSuccess('Đã xóa khoản chi.');
        setDetail(null);
        fetchData();
      } catch (err: any) {
        showError(err?.response?.data?.message || 'Không thể xóa khoản chi.');
      }
    }, 'Xóa');
  };

  const renderFlagBadge = (e: MedicalExpense) => {
    const f = flags[e.id];
    if (!f?.length) return null;
    const danger = f.some((x) => x.level === 'danger');
    return (
      <View style={[styles.flagBadge, danger && styles.flagBadgeDanger]}>
        <AppIcon name="alert-outline" size={12} color={danger ? '#B91C1C' : '#B45309'} standalone />
        <Text style={[styles.flagBadgeText, danger && { color: '#B91C1C' }]}>Cần kiểm tra</Text>
      </View>
    );
  };

  const renderExpenseRow = (e: MedicalExpense) => {
    const meta = catMeta(e.category);
    return (
      <TouchableOpacity key={e.id} style={styles.itemRow} onPress={() => setDetail(e)} activeOpacity={0.8}>
        <View style={[styles.catDot, { backgroundColor: `${meta.color}1A` }]}>
          <AppIcon name={meta.icon} size={18} color={meta.color} standalone />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.itemTitle} numberOfLines={1}>
            {e.category || 'Chi phí khám chữa bệnh'}
          </Text>
          <Text style={styles.itemSub} numberOfLines={1}>
            {fmtVNDate(expenseDateKey(e))}
            {memberFilter === 'all' && e.member_name ? ` · ${e.member_name}` : ''}
            {e.notes ? ` · ${e.notes}` : ''}
          </Text>
          {renderFlagBadge(e)}
        </View>
        <Text style={styles.itemAmount}>{formatVND(expenseAmount(e))}</Text>
      </TouchableOpacity>
    );
  };

  const detailRecordLabel = detail?.record_type ? RECORD_TYPE_LABEL[detail.record_type] || 'Bệnh án' : 'Bệnh án';

  return (
    <View style={styles.container}>
      <Header
        title="Chi phí y tế"
        showBack={!!onClose}
        onBackPress={onClose}
        rightAction={
          canOperateActiveMember ? (
            <TouchableOpacity style={styles.addIconBtn} onPress={() => setShowAdd(true)} activeOpacity={0.7}>
              <Text style={styles.addIconText}>+</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#10B981']} />}
      >
        {loading && !refreshing && !stats ? (
          <LoadingState message="Đang tải dữ liệu chi phí y tế..." />
        ) : (
          <>
            {/* Lọc theo thành viên */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {[{ member_id: 'all', display_name: 'Cả gia đình' }, ...members].map((m) => {
                const on = memberFilter === m.member_id;
                return (
                  <TouchableOpacity
                    key={m.member_id}
                    style={[styles.chip, on && styles.chipOn]}
                    onPress={() => setMemberFilter(m.member_id)}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{m.display_name}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Tổng tháng và năm */}
            <View style={styles.summaryRow}>
              <View style={[styles.summaryCard, styles.summaryCardPrimary]}>
                <Text style={styles.summaryLabelLight}>
                  {month === null ? 'Tổng năm' : `Tháng ${month + 1}/${year}`}
                </Text>
                <Text style={styles.summaryValueLight}>{formatVND(month === null ? yearTotal : monthTotals[month])}</Text>
                {monthChange !== null ? (
                  <Text style={styles.summarySubLight}>
                    {monthChange >= 0 ? '▲' : '▼'} {Math.abs(monthChange)}% so với tháng trước
                  </Text>
                ) : (
                  <Text style={styles.summarySubLight}>{periodVisits.filter((g) => g.recordId).length} lần khám</Text>
                )}
              </View>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>Năm {year}</Text>
                <Text style={styles.summaryValue}>{formatVND(yearTotal)}</Text>
                <Text style={styles.summarySub}>
                  {yearVisitCount} lần khám · TB {compactVND(avgMonth) || '0'}/tháng
                </Text>
              </View>
            </View>

            {/* Biểu đồ 12 tháng */}
            <View style={styles.card}>
              <View style={styles.cardHeadRow}>
                <Text style={styles.cardTitle}>Chi phí theo tháng</Text>
                <View style={styles.yearSwitch}>
                  <TouchableOpacity onPress={() => setYear(year - 1)} hitSlop={8}>
                    <AppIcon name="chevron-left" size={22} color="#0F766E" standalone />
                  </TouchableOpacity>
                  <Text style={styles.yearText}>{year}</Text>
                  <TouchableOpacity onPress={() => setYear(year + 1)} hitSlop={8} disabled={year >= now.getFullYear()}>
                    <AppIcon name="chevron-right" size={22} color={year >= now.getFullYear() ? '#CBD5E1' : '#0F766E'} standalone />
                  </TouchableOpacity>
                </View>
              </View>
              <View style={styles.chart}>
                {monthTotals.map((v, i) => {
                  const h = maxMonth > 0 ? Math.max(v > 0 ? 6 : 0, Math.round((v / maxMonth) * 120)) : 0;
                  const selected = month === i;
                  return (
                    <TouchableOpacity
                      key={i}
                      style={styles.barCol}
                      onPress={() => setMonth(selected ? null : i)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.barValue, selected && styles.barValueOn]} numberOfLines={1}>
                        {compactVND(v)}
                      </Text>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.bar,
                            { height: h },
                            spikeMonths[i] && styles.barSpike,
                            selected && styles.barSelected,
                          ]}
                        />
                      </View>
                      <Text style={[styles.barLabel, selected && styles.barLabelOn]}>T{i + 1}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {avgMonth > 0 ? (
                <Text style={styles.chartNote}>
                  Chạm vào cột để xem chi tiết tháng; chạm lại để xem cả năm.
                  {spikeMonths.some(Boolean) ? ' Cột đỏ là tháng chi cao gấp đôi mức trung bình.' : ''}
                </Text>
              ) : (
                <Text style={styles.chartNote}>Chưa có khoản chi nào trong năm {year}.</Text>
              )}
            </View>

            {/* Cơ cấu chi phí */}
            {categoryBreakdown.length > 0 ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Cơ cấu chi phí {periodLabel}</Text>
                {categoryBreakdown.map((c) => {
                  const meta = catMeta(c.category);
                  const pct = periodTotal > 0 ? Math.round((c.total / periodTotal) * 100) : 0;
                  return (
                    <View key={c.category} style={styles.catRow}>
                      <View style={styles.catRowHead}>
                        <AppIcon name={meta.icon} size={16} color={meta.color} standalone />
                        <Text style={styles.catName}>
                          {c.category} <Text style={styles.catCount}>({c.count})</Text>
                        </Text>
                        <Text style={styles.catTotal}>{formatVND(c.total)}</Text>
                      </View>
                      <View style={styles.catTrack}>
                        <View style={[styles.catFill, { width: `${pct}%`, backgroundColor: meta.color }]} />
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}

            {/* Khoản chi cần kiểm tra */}
            {flaggedInPeriod.length > 0 ? (
              <View style={[styles.card, styles.warnCard]}>
                <Text style={styles.warnTitle}>
                  <AppIcon name="alert-outline" /> {flaggedInPeriod.length} khoản chi cần kiểm tra ({periodLabel})
                </Text>
                {flaggedInPeriod.slice(0, 5).map((e) => (
                  <TouchableOpacity key={e.id} style={styles.warnRow} onPress={() => setDetail(e)}>
                    <Text style={styles.warnRowTitle}>
                      {e.category || 'Khoản chi'} · {fmtVNDate(expenseDateKey(e))} · {formatVND(expenseAmount(e))}
                    </Text>
                    {flags[e.id].map((f, i) => (
                      <Text key={i} style={styles.warnReason}>• {f.reason}</Text>
                    ))}
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {/* Danh sách theo lần khám / từng khoản */}
            <View style={styles.listHead}>
              <Text style={styles.cardTitle}>Chi tiết {periodLabel}</Text>
              <View style={styles.segment}>
                {(['visit', 'item'] as const).map((k) => (
                  <TouchableOpacity
                    key={k}
                    style={[styles.segmentBtn, listMode === k && styles.segmentBtnOn]}
                    onPress={() => setListMode(k)}
                  >
                    <Text style={[styles.segmentText, listMode === k && styles.segmentTextOn]}>
                      {k === 'visit' ? 'Theo lần khám' : 'Từng khoản'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {periodList.length === 0 ? (
              <Text style={styles.emptyText}>Không có khoản chi nào trong {periodLabel}.</Text>
            ) : listMode === 'visit' ? (
              periodVisits.map((g) => {
                const hasFlag = g.items.some((e) => flags[e.id]?.length);
                return (
                  <TouchableOpacity key={g.key} style={styles.visitCard} onPress={() => openVisit(g)} activeOpacity={0.85}>
                    <View style={styles.visitHead}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.visitTitle} numberOfLines={2}>{g.title}</Text>
                        <Text style={styles.itemSub} numberOfLines={1}>
                          {fmtVNDate(g.date)}
                          {g.facility ? ` · ${g.facility}` : ''}
                          {memberFilter === 'all' && g.memberName ? ` · ${g.memberName}` : ''}
                        </Text>
                      </View>
                      <Text style={styles.visitTotal}>{formatVND(g.total)}</Text>
                    </View>
                    <View style={styles.visitChips}>
                      {g.items.map((e) => (
                        <Text key={e.id} style={styles.visitChip}>
                          {e.category || 'Khác'}: {compactVND(expenseAmount(e)) || '0'}
                        </Text>
                      ))}
                    </View>
                    <View style={styles.visitFoot}>
                      {g.recordId ? (
                        <Text style={styles.linkText}>
                          <AppIcon name="clipboard-text-outline" /> Xem bệnh án
                        </Text>
                      ) : (
                        <Text style={styles.itemSub}>Khoản chi nhập riêng</Text>
                      )}
                      {hasFlag ? (
                        <Text style={styles.flagInline}>
                          <AppIcon name="alert-outline" /> Cần kiểm tra
                        </Text>
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              })
            ) : (
              <View style={styles.card}>{periodList.map(renderExpenseRow)}</View>
            )}

            {canOperateActiveMember ? (
              <TouchableOpacity style={styles.addBtn} onPress={() => setShowAdd(true)} activeOpacity={0.85}>
                <Text style={styles.addBtnText}>+ Ghi nhận khoản chi</Text>
              </TouchableOpacity>
            ) : null}
          </>
        )}
      </ScrollView>

      <AddExpenseModal visible={showAdd} onClose={() => setShowAdd(false)} onSuccess={fetchData} />

      {/* Chi tiết một khoản chi */}
      <Modal visible={!!detail} transparent animationType="fade" onRequestClose={() => setDetail(null)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setDetail(null)}>
          <TouchableWithoutFeedback>
            <View style={styles.detailCard}>
              {detail ? (
                <ScrollView>
                  <View style={styles.cardHeadRow}>
                    <Text style={styles.detailTitle}>{detail.category || 'Khoản chi'}</Text>
                    <TouchableOpacity onPress={() => setDetail(null)} hitSlop={10}>
                      <AppIcon name="close" size={22} color="#64748B" standalone />
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.detailAmount}>{formatVND(expenseAmount(detail))}</Text>
                  {flags[detail.id]?.map((f, i) => (
                    <Text key={i} style={[styles.warnReason, { marginBottom: 4 }]}>
                      <AppIcon name="alert-outline" /> {f.reason}
                    </Text>
                  ))}
                  <View style={styles.detailTable}>
                    {[
                      ['Ngày chi', fmtVNDate(expenseDateKey(detail))],
                      ['Thành viên', detail.member_name || ''],
                      ['Tiền khám', Number(detail.consultation_fee) > 0 ? formatVND(Number(detail.consultation_fee)) : ''],
                      ['Tiền xét nghiệm', Number(detail.lab_test_fee) > 0 ? formatVND(Number(detail.lab_test_fee)) : ''],
                      ['Tiền thuốc', Number(detail.medicine_fee) > 0 ? formatVND(Number(detail.medicine_fee)) : ''],
                      ['Ghi chú', detail.notes || ''],
                    ]
                      .filter(([, v]) => v)
                      .map(([k, v]) => (
                        <View key={k} style={styles.detailRow}>
                          <Text style={styles.detailKey}>{k}</Text>
                          <Text style={styles.detailVal}>{v}</Text>
                        </View>
                      ))}
                  </View>
                  {detail.medical_record_id ? (
                    <TouchableOpacity
                      style={styles.recordLink}
                      onPress={() => {
                        const rid = detail.medical_record_id as string;
                        const mid = detail.family_member_id;
                        setDetail(null);
                        onOpenRecord?.(rid, mid);
                      }}
                    >
                      <AppIcon name="clipboard-text-outline" size={18} color="#4F46E5" standalone />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.recordLinkTitle}>
                          {detailRecordLabel}: {detail.record_diagnosis || detail.record_reason || 'Xem chi tiết'}
                        </Text>
                        <Text style={styles.itemSub}>
                          {[detail.record_facility, fmtVNDate(detail.record_date)].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <AppIcon name="chevron-right" size={20} color="#4F46E5" standalone />
                    </TouchableOpacity>
                  ) : null}
                  {detail.receipt_url ? (
                    <Image source={{ uri: detail.receipt_url }} style={styles.receipt} resizeMode="contain" />
                  ) : null}
                  {canOperateMember(detail.family_member_id) ? (
                    <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(detail)}>
                      <Text style={styles.deleteBtnText}>Xóa khoản chi</Text>
                    </TouchableOpacity>
                  ) : null}
                </ScrollView>
              ) : null}
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  body: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40, maxWidth: 760, width: '100%', alignSelf: 'center' },
  addIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addIconText: { color: '#FFFFFF', fontSize: 22, fontWeight: '700', marginTop: -2 },
  chipRow: { gap: 8, paddingBottom: 12 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  chipOn: { backgroundColor: '#0F766E', borderColor: '#0F766E' },
  chipText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  chipTextOn: { color: '#FFFFFF' },
  summaryRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  summaryCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  summaryCardPrimary: { backgroundColor: '#0F766E', borderColor: '#0F766E' },
  summaryLabel: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  summaryValue: { fontSize: 18, fontWeight: '800', color: '#0F172A', marginTop: 4 },
  summarySub: { fontSize: 11.5, color: '#64748B', marginTop: 4 },
  summaryLabelLight: { fontSize: 12, color: '#CCFBF1', fontWeight: '600' },
  summaryValueLight: { fontSize: 18, fontWeight: '800', color: '#FFFFFF', marginTop: 4 },
  summarySubLight: { fontSize: 11.5, color: '#CCFBF1', marginTop: 4 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  cardHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A', marginBottom: 6 },
  yearSwitch: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  yearText: { fontSize: 14, fontWeight: '700', color: '#0F766E', minWidth: 40, textAlign: 'center' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 160, gap: 3 },
  barCol: { flex: 1, alignItems: 'center' },
  barValue: { fontSize: 9, color: '#94A3B8', marginBottom: 2 },
  barValueOn: { color: '#0F766E', fontWeight: '700' },
  barTrack: { height: 122, width: '72%', justifyContent: 'flex-end' },
  bar: { width: '100%', backgroundColor: '#5EEAD4', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barSpike: { backgroundColor: '#F87171' },
  barSelected: { backgroundColor: '#0F766E' },
  barLabel: { fontSize: 10.5, color: '#64748B', marginTop: 4 },
  barLabelOn: { color: '#0F766E', fontWeight: '800' },
  chartNote: { fontSize: 11.5, color: '#64748B', marginTop: 8 },
  catRow: { marginTop: 8 },
  catRowHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  catName: { flex: 1, fontSize: 13, fontWeight: '600', color: '#1E293B' },
  catCount: { color: '#94A3B8', fontWeight: '400' },
  catTotal: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  catTrack: { height: 6, backgroundColor: '#F1F5F9', borderRadius: 3, marginTop: 5, overflow: 'hidden' },
  catFill: { height: 6, borderRadius: 3 },
  warnCard: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  warnTitle: { fontSize: 14, fontWeight: '800', color: '#92400E', marginBottom: 6 },
  warnRow: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#FEF3C7' },
  warnRowTitle: { fontSize: 13, fontWeight: '700', color: '#78350F' },
  warnReason: { fontSize: 12, color: '#B45309', marginTop: 2 },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, marginBottom: 8, flexWrap: 'wrap', gap: 8 },
  segment: { flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 10, padding: 3 },
  segmentBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  segmentBtnOn: { backgroundColor: '#FFFFFF' },
  segmentText: { fontSize: 12, color: '#475569', fontWeight: '600' },
  segmentTextOn: { color: '#0F766E', fontWeight: '800' },
  emptyText: { fontSize: 13, color: '#64748B', textAlign: 'center', paddingVertical: 20 },
  visitCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  visitHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  visitTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  visitTotal: { fontSize: 15, fontWeight: '800', color: '#DC2626' },
  visitChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  visitChip: {
    fontSize: 11.5,
    color: '#334155',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  visitFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  linkText: { fontSize: 12.5, color: '#4F46E5', fontWeight: '700' },
  flagInline: { fontSize: 12, color: '#B45309', fontWeight: '700' },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  catDot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  itemSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  itemAmount: { fontSize: 14, fontWeight: '800', color: '#DC2626' },
  flagBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 4,
  },
  flagBadgeDanger: { backgroundColor: '#FEE2E2' },
  flagBadgeText: { fontSize: 10.5, color: '#B45309', fontWeight: '700' },
  addBtn: {
    marginTop: 6,
    borderWidth: 1.5,
    borderColor: '#10B981',
    borderStyle: 'dashed',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  addBtnText: { fontSize: 14, fontWeight: '700', color: '#059669' },
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'center', padding: 16 },
  detailCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    maxHeight: '88%',
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  detailTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  detailAmount: { fontSize: 24, fontWeight: '800', color: '#DC2626', marginBottom: 8 },
  detailTable: { borderTopWidth: 1, borderTopColor: '#F1F5F9', marginTop: 6 },
  detailRow: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  detailKey: { width: 120, fontSize: 13, color: '#64748B' },
  detailVal: { flex: 1, fontSize: 13, color: '#0F172A', fontWeight: '600' },
  recordLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EEF2FF',
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
  },
  recordLinkTitle: { fontSize: 13.5, fontWeight: '700', color: '#3730A3' },
  receipt: { width: '100%', height: 220, marginTop: 12, borderRadius: 10, backgroundColor: '#F1F5F9' },
  deleteBtn: { marginTop: 14, paddingVertical: 11, borderRadius: 10, backgroundColor: '#FEE2E2', alignItems: 'center' },
  deleteBtnText: { fontSize: 14, fontWeight: '700', color: '#DC2626' },
});
