import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AppIcon } from '../../components/common/AppIcon';
import { apiClient } from '../../api/client';
import { MedicalRecord } from '../../types';

interface Props {
  visible: boolean;
  onClose: () => void;
  memberId: string;
  memberName: string;
  /** Các lần khám định kỳ / xét nghiệm đã có số liệu. */
  records: MedicalRecord[];
}

interface Cell {
  value: string;
  num: number | null;
  flag?: string | null;
  unit?: string | null;
  ref?: string | null;
}

interface Row {
  key: string;
  label: string;
  group: 'vitals' | 'lab';
  cells: (Cell | null)[];
}

const toNum = (v: string): number | null => {
  const m = String(v).replace(',', '.').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};

/** Ngày khám YYYY-MM-DD theo giờ máy (chuỗi ISO giờ UTC được đổi về ngày địa phương). */
const dateKey = (r: MedicalRecord) => {
  const raw = String(r.examination_date || r.examinationDate || r.created_at || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fmt = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(k) ? `${k.slice(8, 10)}/${k.slice(5, 7)}/${k.slice(0, 4)}` : k);

/** Hiển thị đoạn văn AI có tiêu đề **in đậm**. */
const RichText: React.FC<{ text: string }> = ({ text }) => (
  <View>
    {text.split('\n').map((line, i) => {
      const trimmed = line.trim();
      if (!trimmed) return <View key={i} style={{ height: 6 }} />;
      const parts = trimmed
        .replace(/^[*-]\s+/, '• ')
        .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1$2')
        .split(/(\*\*[^*]+\*\*)/g);
      return (
        <Text key={i} style={styles.aiLine}>
          {parts.map((p, j) =>
            p.startsWith('**') && p.endsWith('**') ? (
              <Text key={j} style={styles.aiBold}>
                {p.slice(2, -2)}
              </Text>
            ) : (
              <Text key={j}>{p}</Text>
            )
          )}
        </Text>
      );
    })}
  </View>
);

/**
 * Bảng đối chiếu kết quả các lần khám định kỳ và xét nghiệm (mỗi cột là một lần khám),
 * kèm mũi tên xu hướng so với lần trước và nút nhờ AI nhận xét.
 */
export const PeriodicCompareModal: React.FC<Props> = ({ visible, onClose, memberId, memberName, records }) => {
  const [onlyAbnormal, setOnlyAbnormal] = useState(false);
  const [aiText, setAiText] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const visits = useMemo(
    () =>
      [...records]
        .sort((a, b) => (dateKey(a) < dateKey(b) ? -1 : 1))
        .slice(-6),
    [records]
  );

  const rows = useMemo<Row[]>(() => {
    const map = new Map<string, Row>();
    const ensure = (key: string, label: string, group: Row['group']) => {
      if (!map.has(key)) map.set(key, { key, label, group, cells: visits.map(() => null) });
      return map.get(key)!;
    };
    visits.forEach((r, idx) => {
      const v: any = r.details?.visitVitals || {};
      if (v.systolicBp && v.diastolicBp)
        ensure('bp', 'Huyết áp (mmHg)', 'vitals').cells[idx] = {
          value: `${v.systolicBp}/${v.diastolicBp}`,
          num: Number(v.systolicBp),
          flag: Number(v.systolicBp) >= 140 || Number(v.diastolicBp) >= 90 ? 'high' : null,
        };
      if (v.pulse) ensure('pulse', 'Mạch (lần/phút)', 'vitals').cells[idx] = { value: String(v.pulse), num: Number(v.pulse) };
      if (v.weight) ensure('weight', 'Cân nặng (kg)', 'vitals').cells[idx] = { value: String(v.weight), num: Number(v.weight) };
      if (v.spo2) ensure('spo2', 'SpO₂ (%)', 'vitals').cells[idx] = { value: String(v.spo2), num: Number(v.spo2) };
      (r.lab_results || []).forEach((l) => {
        const key = `lab:${l.test_name.trim().toLowerCase()}`;
        ensure(key, l.test_name.trim(), 'lab').cells[idx] = {
          value: l.result_value,
          num: toNum(l.result_value),
          flag: l.flag,
          unit: l.unit,
          ref: l.reference_range,
        };
      });
    });
    const list = Array.from(map.values());
    return onlyAbnormal ? list.filter((row) => row.cells.some((c) => c?.flag === 'high' || c?.flag === 'low')) : list;
  }, [visits, onlyAbnormal]);

  const runAi = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await apiClient.post(`/ai/periodic-review/${memberId}`, {}, { timeout: 60000 });
      setAiText(res.data?.data?.summary || res.data?.message || 'Chưa có dữ liệu để đối chiếu.');
    } catch (e: any) {
      setAiError(e?.response?.data?.message || 'Không thể phân tích lúc này, vui lòng thử lại.');
    } finally {
      setAiLoading(false);
    }
  };

  const trendIcon = (row: Row, idx: number) => {
    const cur = row.cells[idx];
    if (!cur || cur.num === null) return null;
    for (let j = idx - 1; j >= 0; j--) {
      const prev = row.cells[j];
      if (prev && prev.num !== null) {
        if (Math.abs(cur.num - prev.num) < Math.max(0.01, Math.abs(prev.num) * 0.02)) return '→';
        return cur.num > prev.num ? '↑' : '↓';
      }
    }
    return null;
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <AppIcon name="arrow-left" size={24} color="#0F172A" standalone />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Đối chiếu khám định kỳ</Text>
            <Text style={styles.subtitle}>
              {memberName} · {visits.length} lần khám và xét nghiệm gần nhất
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          {visits.length === 0 ? (
            <Text style={styles.empty}>
              Chưa có bệnh án khám định kỳ nào. Khi thêm bệnh án, chọn loại "Định kỳ" và nhập sinh hiệu, các chỉ số xét
              nghiệm để ứng dụng đối chiếu giữa các lần khám.
            </Text>
          ) : (
            <>
              <View style={styles.aiCard}>
                <View style={styles.aiHead}>
                  <AppIcon name="robot-outline" size={20} color="#4F46E5" standalone />
                  <Text style={styles.aiTitle}>AI đọc kết quả khám</Text>
                </View>
                {aiText ? (
                  <RichText text={aiText} />
                ) : (
                  <Text style={styles.aiHint}>
                    AI so sánh các lần khám để cho biết sức khỏe đang cải thiện hay có nguy cơ cần chú ý.
                  </Text>
                )}
                {aiError ? <Text style={styles.aiError}>{aiError}</Text> : null}
                <TouchableOpacity style={styles.aiBtn} onPress={runAi} disabled={aiLoading}>
                  {aiLoading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.aiBtnText}>{aiText ? 'Phân tích lại' : 'Phân tích xu hướng sức khỏe'}</Text>
                  )}
                </TouchableOpacity>
                <Text style={styles.disclaimer}>Kết quả chỉ để tham khảo, không thay thế chẩn đoán của bác sĩ.</Text>
              </View>

              <View style={styles.tableHead}>
                <Text style={styles.sectionTitle}>Bảng chỉ số qua các lần khám</Text>
                <TouchableOpacity
                  style={[styles.toggle, onlyAbnormal && styles.toggleOn]}
                  onPress={() => setOnlyAbnormal(!onlyAbnormal)}
                >
                  <Text style={[styles.toggleText, onlyAbnormal && styles.toggleTextOn]}>Chỉ chỉ số bất thường</Text>
                </TouchableOpacity>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator>
                <View>
                  <View style={[styles.tr, styles.trHead]}>
                    <Text style={[styles.tdName, styles.th]}>Chỉ số</Text>
                    {visits.map((r) => (
                      <View key={r.id} style={styles.tdCol}>
                        <Text style={styles.th}>{fmt(dateKey(r))}</Text>
                        <Text style={styles.thSub} numberOfLines={1}>
                          {r.medical_facility || r.medicalFacility || ''}
                        </Text>
                      </View>
                    ))}
                    <Text style={[styles.tdRef, styles.th]}>Tham chiếu</Text>
                  </View>
                  {rows.length === 0 ? (
                    <Text style={styles.empty}>Không có chỉ số nào phù hợp.</Text>
                  ) : (
                    rows.map((row, ri) => {
                      const refCell = row.cells.find((c) => c?.ref || c?.unit);
                      return (
                        <View key={row.key} style={[styles.tr, ri % 2 === 1 && styles.trAlt]}>
                          <Text style={styles.tdName} numberOfLines={2}>
                            {row.label}
                          </Text>
                          {row.cells.map((c, i) => {
                            const bad = c?.flag === 'high' || c?.flag === 'low';
                            const t = trendIcon(row, i);
                            return (
                              <View key={i} style={styles.tdCol}>
                                <Text style={[styles.cell, bad && styles.cellBad]}>
                                  {c ? c.value : '–'}
                                  {c?.flag === 'high' ? ' (cao)' : c?.flag === 'low' ? ' (thấp)' : ''}
                                </Text>
                                {t ? <Text style={styles.trend}>{t} so với lần trước</Text> : null}
                              </View>
                            );
                          })}
                          <Text style={styles.tdRef} numberOfLines={2}>
                            {[refCell?.ref, refCell?.unit].filter(Boolean).join(' ')}
                          </Text>
                        </View>
                      );
                    })
                  )}
                </View>
              </ScrollView>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  title: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  subtitle: { fontSize: 12.5, color: '#64748B', marginTop: 2 },
  body: { padding: 16, paddingBottom: 40, maxWidth: 900, width: '100%', alignSelf: 'center' },
  empty: { fontSize: 13.5, color: '#64748B', lineHeight: 20, padding: 16 },
  aiCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    padding: 14,
    marginBottom: 16,
  },
  aiHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  aiTitle: { fontSize: 15, fontWeight: '800', color: '#3730A3' },
  aiHint: { fontSize: 13, color: '#475569', lineHeight: 19 },
  aiLine: { fontSize: 13.5, color: '#1E293B', lineHeight: 20 },
  aiBold: { fontWeight: '800', color: '#0F172A' },
  aiError: { fontSize: 12.5, color: '#DC2626', marginTop: 8 },
  aiBtn: { marginTop: 12, backgroundColor: '#4F46E5', borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  aiBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  disclaimer: { fontSize: 11, color: '#94A3B8', marginTop: 8, textAlign: 'center' },
  tableHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8, flexWrap: 'wrap' },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  toggle: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderWidth: 1, borderColor: '#CBD5E1' },
  toggleOn: { backgroundColor: '#FEE2E2', borderColor: '#FCA5A5' },
  toggleText: { fontSize: 12, color: '#475569', fontWeight: '600' },
  toggleTextOn: { color: '#B91C1C' },
  tr: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  trHead: { backgroundColor: '#F0FDFA' },
  trAlt: { backgroundColor: '#FAFAFA' },
  th: { fontSize: 12, fontWeight: '800', color: '#0F766E' },
  thSub: { fontSize: 10.5, color: '#64748B', marginTop: 2 },
  tdName: { width: 150, padding: 10, fontSize: 12.5, fontWeight: '600', color: '#1E293B' },
  tdCol: { width: 116, padding: 10 },
  tdRef: { width: 120, padding: 10, fontSize: 11.5, color: '#64748B' },
  cell: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  cellBad: { color: '#DC2626' },
  trend: { fontSize: 10.5, color: '#64748B', marginTop: 2 },
});
