import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { insightsService, MetricTrend, VitalsTrendResult } from '../../api/insights.service';
import { useSeniorMode } from '../../context/SeniorModeContext';

import { AppIcon, withIcons } from '../common/AppIcon';
interface Props {
  memberId?: string;
  /** Đổi giá trị này để buộc tải lại (VD sau khi thêm số đo mới) */
  refreshKey?: number | string;
  compact?: boolean;
}

const PERIODS = [7, 30, 90];

const STATUS_META: Record<VitalsTrendResult['overallStatus'], { label: string; color: string; bg: string; icon: string }> = {
  good: { label: 'Ổn định', color: '#047857', bg: '#ECFDF5', icon: '✅' },
  watch: { label: 'Cần theo dõi', color: '#B45309', bg: '#FFFBEB', icon: '👀' },
  concern: { label: 'Cần chú ý ngay', color: '#B91C1C', bg: '#FEF2F2', icon: '🚨' },
  no_data: { label: 'Chưa phân tích', color: '#475569', bg: '#F8FAFC', icon: '📭' },
};

const ASSESS_META: Record<MetricTrend['assessment'], { label: string; color: string }> = {
  improving: { label: 'Cải thiện', color: '#047857' },
  stable: { label: 'Ổn định', color: '#0284C7' },
  worsening: { label: 'Xấu đi', color: '#DC2626' },
  insufficient: { label: 'Ít dữ liệu', color: '#94A3B8' },
};

/** Biểu đồ cột mini (không cần thư viện) thể hiện chuỗi giá trị trong kỳ */
const Sparkline: React.FC<{ values: number[]; color: string }> = ({ values, color }) => {
  if (values.length < 2) return null;
  const pts = values.slice(-24);
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  return (
    <View style={styles.sparkRow}>
      {pts.map((v, i) => (
        <View
          key={i}
          style={[styles.sparkBar, { height: 4 + ((v - min) / span) * 18, backgroundColor: color, opacity: 0.35 + (0.65 * (i + 1)) / pts.length }]}
        />
      ))}
    </View>
  );
};

export const VitalsTrendInsightCard: React.FC<Props> = ({ memberId, refreshKey, compact }) => {
  const { scaleFont } = useSeniorMode();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<VitalsTrendResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(!compact);

  const load = useCallback(async (period = days) => {
    if (!memberId) return;
    setLoading(true);
    setError(null);
    try {
      setData(await insightsService.getVitalsTrend(memberId, period));
    } catch (e: any) {
      setError(e?.response?.data?.message || 'Không tải được phân tích xu hướng.');
    } finally {
      setLoading(false);
    }
  }, [memberId, days]);

  useEffect(() => {
    setData(null);
    setError(null);
  }, [memberId, refreshKey]);

  if (!memberId) return null;
  const status = data ? STATUS_META[data.overallStatus] : STATUS_META.no_data;

  return (
    <View style={[styles.card, { borderColor: status.color + '55' }]}>
      <TouchableOpacity style={styles.header} onPress={() => setExpanded((v) => !v)} activeOpacity={0.8}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { fontSize: scaleFont(15) }]}><AppIcon name="trending-up" /> Phân tích xu hướng sinh hiệu</Text>
          {data && (
            <Text style={styles.subtitle}>
              {data.totalMeasurements} lần đo · {data.periodDays} ngày qua
            </Text>
          )}
        </View>
        <View style={[styles.statusPill, { backgroundColor: status.bg }]}>
          <Text style={[styles.statusText, { color: status.color }]}>
            {withIcons(status.icon)} {withIcons(status.label)}
          </Text>
        </View>
      </TouchableOpacity>

      {loading && !data ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator color="#129477" />
          <Text style={styles.muted}>AI đang phân tích chuỗi số đo...</Text>
        </View>
      ) : error ? (
        <TouchableOpacity onPress={() => load()}>
          <Text style={styles.errorText}><AppIcon name="alert-outline" color="#D97706" /> {error} Chạm để thử lại.</Text>
        </TouchableOpacity>
      ) : !data ? (
        <View style={styles.runRow}>
          <Text style={styles.runHint}>Chạm nút để AI phân tích chỉ số trong khoảng thời gian đã chọn.</Text>
          <TouchableOpacity style={styles.runButton} onPress={() => load()} activeOpacity={0.8}>
            <Text style={styles.runButtonText}><AppIcon name="lightning-bolt-outline" /> Phân tích xu hướng bằng AI</Text>
          </TouchableOpacity>
        </View>
      ) : data ? (
        <>
          <Text style={[styles.summary, { fontSize: scaleFont(13), lineHeight: scaleFont(20) }]}>
            {data.isAiSummary ? <AppIcon name="robot-outline" /> : ''}
            {data.summary}
          </Text>

          {data.alerts.map((a, idx) => (
            <View
              key={`${a.metric}-${idx}`}
              style={[styles.alertBox, a.level === 'danger' ? styles.alertDanger : a.level === 'warning' ? styles.alertWarning : styles.alertInfo]}
            >
              <Text style={styles.alertTitle}>
                {a.level === 'danger' ? <AppIcon name="circle" color="#DC2626" /> : a.level === 'warning' ? <AppIcon name="circle" color="#F97316" /> : <AppIcon name="information-outline" />} {withIcons(a.title)}
              </Text>
              <Text style={styles.alertDetail}>{a.detail}</Text>
              {expanded && <Text style={styles.alertAdvice}><AppIcon name="lightbulb-on-outline" /> {a.recommendation}</Text>}
            </View>
          ))}

          {expanded && (
            <>
              <View style={styles.periodRow}>
                {PERIODS.map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.periodChip, days === p && styles.periodChipActive]}
                    onPress={() => {
                      setDays(p);
                      load(p);
                    }}
                  >
                    <Text style={[styles.periodText, days === p && styles.periodTextActive]}>{p} ngày</Text>
                  </TouchableOpacity>
                ))}
                {loading && <ActivityIndicator size="small" color="#129477" style={{ marginLeft: 6 }} />}
              </View>

              {data.metrics.map((m) => {
                const meta = ASSESS_META[m.assessment];
                const arrow = m.direction === 'up' ? '↗' : m.direction === 'down' ? '↘' : '→';
                return (
                  <View key={m.key} style={styles.metricRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.metricLabel}>{withIcons(m.label)}</Text>
                      <Text style={styles.metricSub}>
                        TB {m.average} {m.unit} · {m.min}–{m.max} · {m.count} lần
                        {m.outOfRangeCount > 0 ? ` · ${m.outOfRangeCount} lần ngoài ngưỡng` : ''}
                      </Text>
                      <Text style={styles.metricSub}>Bình thường: {m.normalRange}</Text>
                    </View>
                    <View style={styles.metricRight}>
                      <Sparkline values={m.series.map((p) => p.value)} color={meta.color} />
                      <Text style={[styles.metricTrend, { color: meta.color }]}>
                        {arrow} {m.slopePerWeek ? `${m.slopePerWeek > 0 ? '+' : ''}${m.slopePerWeek}/tuần` : meta.label}
                      </Text>
                    </View>
                  </View>
                );
              })}
              <Text style={styles.disclaimer}>
                Phân tích tự động bằng hồi quy xu hướng & ngưỡng WHO/ADA — chỉ mang tính tham khảo.
              </Text>
            </>
          )}
          {compact && (
            <TouchableOpacity onPress={() => setExpanded((v) => !v)}>
              <Text style={styles.toggleText}>{expanded ? 'Thu gọn ▲' : 'Xem chi tiết từng chỉ số ▼'}</Text>
            </TouchableOpacity>
          )}
        </>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1.5, padding: 14, marginBottom: 14 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  title: { fontWeight: '800', color: '#0F172A' },
  subtitle: { fontSize: 12, color: '#64748B', marginTop: 2 },
  statusPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginLeft: 8 },
  statusText: { fontSize: 12, fontWeight: '700' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  muted: { color: '#64748B', fontSize: 13 },
  errorText: { color: '#B91C1C', fontSize: 13 },
  runRow: { paddingTop: 4 },
  runHint: { color: '#64748B', fontSize: 12, lineHeight: 18, marginBottom: 8 },
  runButton: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#129477', borderRadius: 10, paddingVertical: 10 },
  runButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  summary: { color: '#334155', marginBottom: 8 },
  alertBox: { borderRadius: 10, padding: 10, marginBottom: 8, borderWidth: 1 },
  alertDanger: { backgroundColor: '#FEF2F2', borderColor: '#FCA5A5' },
  alertWarning: { backgroundColor: '#FFFBEB', borderColor: '#FCD34D' },
  alertInfo: { backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' },
  alertTitle: { fontSize: 13, fontWeight: '800', color: '#1E293B' },
  alertDetail: { fontSize: 12, color: '#334155', marginTop: 2, lineHeight: 18 },
  alertAdvice: { fontSize: 12, color: '#475569', marginTop: 4, lineHeight: 18, fontStyle: 'italic' },
  periodRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 6 },
  periodChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: '#F1F5F9' },
  periodChipActive: { backgroundColor: '#129477' },
  periodText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  periodTextActive: { color: '#FFFFFF' },
  metricRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  metricLabel: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  metricSub: { fontSize: 11.5, color: '#64748B', marginTop: 1 },
  metricRight: { alignItems: 'flex-end', marginLeft: 8, minWidth: 96 },
  metricTrend: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  sparkRow: { flexDirection: 'row', alignItems: 'flex-end', height: 24, gap: 2 },
  sparkBar: { width: 3, borderRadius: 2 },
  disclaimer: { fontSize: 11, color: '#94A3B8', marginTop: 6 },
  toggleText: { fontSize: 12, fontWeight: '700', color: '#129477', marginTop: 4, textAlign: 'center' },
});
