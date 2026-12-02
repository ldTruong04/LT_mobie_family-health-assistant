import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { AdherenceReport, insightsService } from '../../api/insights.service';
import { useSeniorMode } from '../../context/SeniorModeContext';

import { AppIcon, withIcons } from '../common/AppIcon';
interface Props {
  memberId?: string;
  refreshKey?: number | string;
  compact?: boolean;
}

const PERIODS = [7, 30, 90];
const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const rateColor = (rate: number | null) =>
  rate === null ? '#94A3B8' : rate >= 90 ? '#059669' : rate >= 80 ? '#0D9488' : rate >= 60 ? '#D97706' : '#DC2626';

const fmtDate = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;

export const AdherenceReportCard: React.FC<Props> = ({ memberId, refreshKey, compact }) => {
  const { scaleFont } = useSeniorMode();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AdherenceReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(!compact);

  const load = useCallback(async () => {
    if (!memberId) return;
    setLoading(true);
    setError(null);
    try {
      setData(await insightsService.getAdherence(memberId, days));
    } catch (e: any) {
      setError(e?.response?.data?.message || 'Không tải được báo cáo tuân thủ.');
    } finally {
      setLoading(false);
    }
  }, [memberId, days]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  if (!memberId) return null;
  const color = rateColor(data?.overallRate ?? null);
  const last14 = (data?.daily || []).slice(-14);

  return (
    <View style={styles.card}>
      <TouchableOpacity style={styles.header} onPress={() => setExpanded((v) => !v)} activeOpacity={0.8}>
        <View style={[styles.ring, { borderColor: color }]}>
          <Text style={[styles.ringText, { color }]}>{data?.overallRate ?? '–'}%</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { fontSize: scaleFont(15) }]}><AppIcon name="pill" /> Báo cáo tuân thủ uống thuốc</Text>
          {data ? (
            <Text style={[styles.rating, { color }]}>
              {data.ratingLabel} · {data.totals.taken}/{data.totals.expected} lượt đúng lịch ({data.periodDays} ngày)
            </Text>
          ) : null}
        </View>
      </TouchableOpacity>

      {loading && !data ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator color="#129477" />
          <Text style={styles.muted}>Đang tổng hợp nhật ký uống thuốc...</Text>
        </View>
      ) : error ? (
        <TouchableOpacity onPress={load}>
          <Text style={styles.errorText}><AppIcon name="alert-outline" color="#D97706" /> {error} Chạm để thử lại.</Text>
        </TouchableOpacity>
      ) : data ? (
        <>
          {data.overallRate !== null && (
            <View style={styles.totalsRow}>
              <View style={styles.totalBox}>
                <Text style={[styles.totalNum, { color: '#059669' }]}>{data.totals.taken}</Text>
                <Text style={styles.totalLabel}>Đã uống</Text>
              </View>
              <View style={styles.totalBox}>
                <Text style={[styles.totalNum, { color: '#D97706' }]}>{data.totals.skipped}</Text>
                <Text style={styles.totalLabel}>Bỏ qua</Text>
              </View>
              <View style={styles.totalBox}>
                <Text style={[styles.totalNum, { color: '#DC2626' }]}>{data.totals.missed}</Text>
                <Text style={styles.totalLabel}>Quên / chưa xác nhận</Text>
              </View>
            </View>
          )}

          {/* Dải 14 ngày gần nhất */}
          {last14.some((d) => d.expected > 0) && (
            <View style={styles.stripRow}>
              {last14.map((d) => {
                const [y, m, dd] = d.date.split('-').map(Number);
                const dow = new Date(Date.UTC(y, m - 1, dd)).getUTCDay();
                const r = d.expected ? d.taken / d.expected : null;
                const bg = r === null ? '#F1F5F9' : r >= 1 ? '#10B981' : r > 0 ? '#FBBF24' : d.skipped > 0 ? '#FDBA74' : '#F87171';
                return (
                  <View key={d.date} style={styles.stripCell}>
                    <View style={[styles.stripDot, { backgroundColor: bg }]} />
                    <Text style={styles.stripLabel}>{DOW[dow]}</Text>
                  </View>
                );
              })}
            </View>
          )}

          {data.insights.map((t, i) => (
            <Text key={i} style={[styles.insight, { fontSize: scaleFont(12.5) }]}>
              • {t}
            </Text>
          ))}
          {data.aiAdvice ? (
            <View style={styles.aiBox}>
              <Text style={[styles.aiText, { fontSize: scaleFont(12.5) }]}><AppIcon name="robot-outline" /> {data.aiAdvice}</Text>
            </View>
          ) : null}

          {expanded && (
            <>
              <View style={styles.periodRow}>
                {PERIODS.map((p) => (
                  <TouchableOpacity key={p} style={[styles.periodChip, days === p && styles.periodChipActive]} onPress={() => setDays(p)}>
                    <Text style={[styles.periodText, days === p && styles.periodTextActive]}>{p} ngày</Text>
                  </TouchableOpacity>
                ))}
                {loading && <ActivityIndicator size="small" color="#129477" style={{ marginLeft: 6 }} />}
              </View>

              {data.weekly.filter((w) => w.rate !== null).length > 1 && (
                <View style={styles.weekRow}>
                  {data.weekly.map((w) => (
                    <View key={w.weekStart} style={styles.weekCol}>
                      <View style={styles.weekBarTrack}>
                        <View style={[styles.weekBarFill, { height: `${w.rate ?? 0}%`, backgroundColor: rateColor(w.rate) }]} />
                      </View>
                      <Text style={styles.weekLabel}>{w.rate === null ? '–' : `${w.rate}%`}</Text>
                      <Text style={styles.weekDate}>{fmtDate(w.weekStart)}</Text>
                    </View>
                  ))}
                </View>
              )}

              {data.medications.map((m) => (
                <View key={m.reminderId} style={styles.medRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.medTitle} numberOfLines={1}>
                      {withIcons(m.title)}
                    </Text>
                    <Text style={styles.medSub}>
                      {m.takenDays}/{m.expectedDays} ngày · <AppIcon name="alarm" /> {m.reminderTimes.join(', ') || '—'}
                      {withIcons(m.currentStreak >= 2 ? ` · 🔥 ${m.currentStreak} ngày liên tiếp` : '')}
                    </Text>
                    {m.missedDates.length > 0 && (
                      <Text style={styles.medMissed}>Lỡ gần đây: {m.missedDates.map(fmtDate).join(', ')}</Text>
                    )}
                  </View>
                  <View style={styles.medBarWrap}>
                    <View style={styles.medBarTrack}>
                      <View style={[styles.medBarFill, { width: `${m.adherenceRate}%`, backgroundColor: rateColor(m.adherenceRate) }]} />
                    </View>
                    <Text style={[styles.medRate, { color: rateColor(m.adherenceRate) }]}>{m.adherenceRate}%</Text>
                  </View>
                </View>
              ))}
            </>
          )}
          {compact && (
            <TouchableOpacity onPress={() => setExpanded((v) => !v)}>
              <Text style={styles.toggleText}>{expanded ? 'Thu gọn ▲' : 'Xem chi tiết từng thuốc ▼'}</Text>
            </TouchableOpacity>
          )}
        </>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', padding: 14, marginBottom: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  ring: { width: 58, height: 58, borderRadius: 29, borderWidth: 5, alignItems: 'center', justifyContent: 'center' },
  ringText: { fontSize: 15, fontWeight: '800' },
  title: { fontWeight: '800', color: '#0F172A' },
  rating: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  muted: { color: '#64748B', fontSize: 13 },
  errorText: { color: '#B91C1C', fontSize: 13 },
  totalsRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  totalBox: { flex: 1, backgroundColor: '#F8FAFC', borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  totalNum: { fontSize: 18, fontWeight: '800' },
  totalLabel: { fontSize: 10.5, color: '#64748B', textAlign: 'center', marginTop: 2 },
  stripRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  stripCell: { alignItems: 'center', flex: 1 },
  stripDot: { width: 14, height: 14, borderRadius: 4 },
  stripLabel: { fontSize: 9, color: '#94A3B8', marginTop: 2 },
  insight: { color: '#334155', lineHeight: 19, marginBottom: 2 },
  aiBox: { backgroundColor: '#F0FDFA', borderRadius: 10, padding: 10, marginTop: 6 },
  aiText: { color: '#0F766E', lineHeight: 19 },
  periodRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 10 },
  periodChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: '#F1F5F9' },
  periodChipActive: { backgroundColor: '#129477' },
  periodText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  periodTextActive: { color: '#FFFFFF' },
  weekRow: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 10 },
  weekCol: { alignItems: 'center', flex: 1 },
  weekBarTrack: { width: 18, height: 60, backgroundColor: '#F1F5F9', borderRadius: 6, justifyContent: 'flex-end', overflow: 'hidden' },
  weekBarFill: { width: '100%', borderRadius: 6 },
  weekLabel: { fontSize: 10.5, fontWeight: '700', color: '#334155', marginTop: 3 },
  weekDate: { fontSize: 9.5, color: '#94A3B8' },
  medRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  medTitle: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  medSub: { fontSize: 11.5, color: '#64748B', marginTop: 1 },
  medMissed: { fontSize: 11, color: '#DC2626', marginTop: 1 },
  medBarWrap: { width: 90, alignItems: 'flex-end', marginLeft: 8 },
  medBarTrack: { width: '100%', height: 8, backgroundColor: '#F1F5F9', borderRadius: 4, overflow: 'hidden' },
  medBarFill: { height: '100%', borderRadius: 4 },
  medRate: { fontSize: 12, fontWeight: '800', marginTop: 3 },
  toggleText: { fontSize: 12, fontWeight: '700', color: '#129477', marginTop: 6, textAlign: 'center' },
});
