import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Header } from '../../components/common/Header';
import { LoadingState } from '../../components/common/LoadingState';
import { useFamily } from '../../context/FamilyContext';
import { reportsService, FamilySummaryReport } from '../../api/reports.service';

import { AppIcon } from '../../components/common/AppIcon';
/**
 * Báo cáo - thống kê sức khỏe gia đình: gom chi phí y tế, lượt khám, xét nghiệm bất thường,
 * tuân thủ uống thuốc, sinh hiệu và tiêm chủng của mọi thành viên vào một màn theo kỳ 3/6/12 tháng.
 */

const PERIODS = [3, 6, 12];
const TYPE_LABEL: Record<string, string> = {
  new_exam: 'Khám bệnh',
  re_exam: 'Tái khám',
  periodic_exam: 'Định kỳ',
  lab_test: 'Xét nghiệm',
  inpatient: 'Nằm viện',
  vaccination: 'Tiêm chủng',
};
const STATUS_META: Record<string, { label: string; color: string; bg: string }> = {
  good: { label: 'Ổn định', color: '#0B6B53', bg: '#E6F6F1' },
  watch: { label: 'Cần theo dõi', color: '#8A5A00', bg: '#FFF4D6' },
  concern: { label: 'Đáng lo', color: '#B42318', bg: '#FDECEC' },
  no_data: { label: 'Chưa đủ dữ liệu', color: '#64748B', bg: '#F1F5F9' },
};

/** Số tiền gọn: 4.430.000 → "4,4 tr", 560.000 → "560k" */
const money = (n: number) => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace('.0', '').replace('.', ',')} tr`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return `${Math.round(n)}`;
};
const monthLabel = (ym: string) => `T${Number(ym.slice(5, 7))}`;
const fmtDate = (s: string) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '');

/** Nhóm tháng liên tục trong kỳ (kể cả tháng không có dữ liệu) */
const fillMonths = <T extends { month: string }>(rows: T[], months: number, empty: (m: string) => T): T[] => {
  const out: T[] = [];
  const now = new Date();
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    out.push(rows.find((r) => r.month === key) || empty(key));
  }
  return out;
};

export const ReportsScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { activeMember } = useFamily();
  const [months, setMonths] = useState(6);
  const [report, setReport] = useState<FamilySummaryReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetScopeId = activeMember?.familyId || activeMember?.memberId;

  const load = useCallback(async () => {
    if (!targetScopeId) return;
    setLoading(true);
    setError(null);
    try {
      setReport(await reportsService.getFamilySummary(targetScopeId, months));
    } catch (e: any) {
      setError(e?.response?.data?.message || 'Không tải được báo cáo.');
    } finally {
      setLoading(false);
    }
  }, [targetScopeId, months]);

  useEffect(() => {
    load();
  }, [load]);

  const expenseMonths = report ? fillMonths(report.expenses.monthly, months, (m) => ({ month: m, total: 0 })) : [];
  const visitMonths = report ? fillMonths(report.visits.monthly, months, (m) => ({ month: m, count: 0 })) : [];
  const maxExpense = Math.max(1, ...expenseMonths.map((m) => m.total));
  const maxVisits = Math.max(1, ...visitMonths.map((m) => m.count));
  const maxCat = Math.max(1, ...(report?.expenses.byCategory || []).map((c) => c.total));

  return (
    <View style={styles.container}>
      <Header title="Báo cáo & thống kê" showBack onBackPress={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
        <View style={styles.periodRow}>
          {PERIODS.map((p) => (
            <TouchableOpacity key={p} style={[styles.periodChip, months === p && styles.periodChipActive]} onPress={() => setMonths(p)}>
              <Text style={[styles.periodText, months === p && styles.periodTextActive]}>{p} tháng</Text>
            </TouchableOpacity>
          ))}
        </View>

        {loading && !report ? <LoadingState message="Đang tổng hợp báo cáo..." /> : null}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {report ? (
          <>
            {/* Tổng quan */}
            <View style={styles.kpiGrid}>
              <View style={styles.kpi}>
                <Text style={styles.kpiLabel}>Chi phí y tế</Text>
                <Text style={styles.kpiValue}>{money(report.overview.totalExpense)}</Text>
                <Text style={styles.kpiSub}>Trong {months} tháng gần nhất</Text>
              </View>
              <View style={styles.kpi}>
                <Text style={styles.kpiLabel}>Lượt khám</Text>
                <Text style={styles.kpiValue}>{report.overview.visits}</Text>
                <Text style={styles.kpiSub}>{months} tháng qua</Text>
              </View>
              <View style={styles.kpi}>
                <Text style={styles.kpiLabel}>Tuân thủ thuốc</Text>
                <Text style={styles.kpiValue}>{report.overview.avgAdherence !== null ? `${report.overview.avgAdherence}%` : '—'}</Text>
                <Text style={styles.kpiSub}>trung bình 30 ngày</Text>
              </View>
              <View style={styles.kpi}>
                <Text style={styles.kpiLabel}>XN bất thường</Text>
                <Text style={[styles.kpiValue, report.overview.abnormalLabs > 0 && { color: '#B42318' }]}>
                  {report.overview.abnormalLabs}
                </Text>
                <Text style={styles.kpiSub}>/ {report.overview.totalLabs} chỉ số</Text>
              </View>
            </View>

            {/* Từng thành viên */}
            <Text style={styles.sectionTitle}>Tình trạng từng thành viên</Text>
            <View style={styles.card}>
              {report.members.map((m, i) => {
                const st = STATUS_META[m.vitalsStatus] || STATUS_META.no_data;
                return (
                  <View key={m.memberId} style={[styles.memberRow, i > 0 && styles.rowDivider]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.memberName}>{m.name}</Text>
                      <Text style={styles.memberSub} numberOfLines={2}>
                        {m.alerts.length ? m.alerts.map((a) => a.title).join(' · ') : `${m.measurements} lần đo / 30 ngày`}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Text style={[styles.statusPill, { color: st.color, backgroundColor: st.bg }]}>{st.label}</Text>
                      <Text style={styles.memberSub}>
                        <AppIcon name="pill" /> {m.adherenceRate !== null ? `${m.adherenceRate}%` : '—'} · <AppIcon name="cash" /> {money(m.expenseTotal)}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* Chi phí theo tháng */}
            <Text style={styles.sectionTitle}>Chi phí tự trả theo tháng</Text>
            <View style={styles.card}>
              <View style={styles.barChart}>
                {expenseMonths.map((m) => (
                  <View key={m.month} style={styles.barCol}>
                    <Text style={styles.barValue}>{m.total > 0 ? money(m.total) : ''}</Text>
                    <View style={styles.barTrack}>
                      <View style={[styles.bar, { height: `${(m.total / maxExpense) * 100}%` }]} />
                    </View>
                    <Text style={styles.barLabel}>{monthLabel(m.month)}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.legendRow}>
                <View style={[styles.legendDot, { backgroundColor: '#129477' }]} />
                <Text style={styles.legendText}>Tự chi trả (triệu/nghìn đồng)</Text>
              </View>
              {report.expenses.byCategory.length ? (
                <View style={{ marginTop: 12, gap: 8 }}>
                  {report.expenses.byCategory.map((c) => (
                    <View key={c.category}>
                      <View style={styles.catRow}>
                        <Text style={styles.catName}>{c.category}</Text>
                        <Text style={styles.catValue}>{c.total.toLocaleString('vi-VN')}đ</Text>
                      </View>
                      <View style={styles.hTrack}>
                        <View style={[styles.hBar, { width: `${(c.total / maxCat) * 100}%` }]} />
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.emptyText}>Chưa có khoản chi nào trong kỳ.</Text>
              )}
            </View>

            {/* Khám bệnh */}
            <Text style={styles.sectionTitle}>Khám bệnh & xét nghiệm</Text>
            <View style={styles.card}>
              <View style={[styles.barChart, { height: 110 }]}>
                {visitMonths.map((m) => (
                  <View key={m.month} style={styles.barCol}>
                    <Text style={styles.barValue}>{m.count || ''}</Text>
                    <View style={styles.barTrack}>
                      <View style={[styles.bar, styles.barVisits, { height: `${(m.count / maxVisits) * 100}%` }]} />
                    </View>
                    <Text style={styles.barLabel}>{monthLabel(m.month)}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.typeChips}>
                {report.visits.byType.map((t) => (
                  <Text key={t.record_type} style={styles.typeChip}>
                    {TYPE_LABEL[t.record_type] || t.record_type}: {t.count}
                  </Text>
                ))}
              </View>
              {report.visits.topDiagnoses.length ? (
                <>
                  <Text style={styles.subTitle}>Chẩn đoán gặp nhiều</Text>
                  {report.visits.topDiagnoses.map((d, i) => (
                    <View key={i} style={styles.diagRow}>
                      <Text style={styles.diagName} numberOfLines={1}>
                        {d.diagnosis}
                      </Text>
                      {d.icd_code ? <Text style={styles.icd}>{d.icd_code}</Text> : null}
                      <Text style={styles.diagCount}>×{d.count}</Text>
                    </View>
                  ))}
                </>
              ) : null}
            </View>

            {/* Tiêm chủng & lịch hẹn */}
            <Text style={styles.sectionTitle}>Tiêm chủng & lịch hẹn sắp tới</Text>
            <View style={styles.card}>
              <View style={styles.vacRow}>
                <View style={styles.vacItem}>
                  <Text style={styles.vacNum}>{report.vaccines.completed}</Text>
                  <Text style={styles.vacLabel}>Đã tiêm trong kỳ</Text>
                </View>
                <View style={styles.vacItem}>
                  <Text style={[styles.vacNum, { color: '#8A5A00' }]}>{report.vaccines.upcoming}</Text>
                  <Text style={styles.vacLabel}>Sắp tới (60 ngày)</Text>
                </View>
                <View style={styles.vacItem}>
                  <Text style={[styles.vacNum, { color: '#B42318' }]}>{report.vaccines.overdue}</Text>
                  <Text style={styles.vacLabel}>Quá hạn</Text>
                </View>
              </View>
              {report.upcomingAppointments.length ? (
                report.upcomingAppointments.map((a) => (
                  <View key={a.id} style={[styles.apptRow, styles.rowDivider]}>
                    <Text style={styles.apptDate}>{fmtDate(a.date)}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.apptTitle} numberOfLines={1}>
                        {a.title}
                      </Text>
                      <Text style={styles.memberSub}>{a.memberName}</Text>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={styles.emptyText}>Không có lịch khám / tiêm trong 30 ngày tới.</Text>
              )}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, paddingBottom: 40 },
  periodRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  periodChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#FFF' },
  periodChipActive: { backgroundColor: '#129477', borderColor: '#129477' },
  periodText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  periodTextActive: { color: '#FFF' },
  errorText: { color: '#B42318', marginBottom: 8 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpi: { width: '48%', flexGrow: 1, backgroundColor: '#FFF', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', padding: 12 },
  kpiLabel: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  kpiValue: { fontSize: 22, fontWeight: '800', color: '#0F172A', marginTop: 4 },
  kpiSub: { fontSize: 11, color: '#94A3B8', marginTop: 2 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A', marginTop: 18, marginBottom: 8 },
  subTitle: { fontSize: 13, fontWeight: '700', color: '#334155', marginTop: 12, marginBottom: 4 },
  card: { backgroundColor: '#FFF', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', padding: 12 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E2E8F0' },
  memberName: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  memberSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  statusPill: { fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  barChart: { flexDirection: 'row', alignItems: 'flex-end', height: 150, gap: 6 },
  barCol: { flex: 1, alignItems: 'center', height: '100%' },
  barValue: { fontSize: 10, color: '#475569', height: 14 },
  barTrack: { flex: 1, width: '70%', justifyContent: 'flex-end' },
  bar: { width: '100%', backgroundColor: '#129477', borderTopLeftRadius: 4, borderTopRightRadius: 4, justifyContent: 'flex-end', overflow: 'hidden', minHeight: 2 },
  barVisits: { backgroundColor: '#3B82F6' },
  barLabel: { fontSize: 11, color: '#64748B', marginTop: 4 },
  legendRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  legendDot: { width: 8, height: 8, borderRadius: 4, marginRight: 4 },
  legendText: { fontSize: 11, color: '#475569' },
  catRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 },
  catName: { fontSize: 13, color: '#334155' },
  catValue: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  hTrack: { height: 6, backgroundColor: '#F1F5F9', borderRadius: 3, overflow: 'hidden' },
  hBar: { height: 6, backgroundColor: '#129477', borderRadius: 3 },
  typeChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  typeChip: { fontSize: 12, color: '#334155', backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  diagRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  diagName: { flex: 1, fontSize: 13, color: '#0F172A' },
  icd: { fontSize: 11, fontWeight: '700', color: '#475569', backgroundColor: '#F1F5F9', paddingHorizontal: 6, borderRadius: 6, overflow: 'hidden' },
  diagCount: { fontSize: 13, fontWeight: '700', color: '#64748B' },
  vacRow: { flexDirection: 'row', marginBottom: 6 },
  vacItem: { flex: 1, alignItems: 'center' },
  vacNum: { fontSize: 22, fontWeight: '800', color: '#0B6B53' },
  vacLabel: { fontSize: 11, color: '#64748B', textAlign: 'center' },
  apptRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  apptDate: { fontSize: 13, fontWeight: '800', color: '#129477', width: 44 },
  apptTitle: { fontSize: 13, fontWeight: '600', color: '#0F172A' },
  emptyText: { fontSize: 13, color: '#94A3B8', paddingVertical: 6 },
});
