import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Reminder } from '../../types';
import { isReminderActiveOnDate } from '../../utils/datetime';
import { vaccineService } from '../../api/vaccine.service';
import { REMINDER_COLORS, getReminderColorCategory } from '../../utils/reminderColors';

/**
 * Lịch tháng trực quan: mỗi ngày hiện chấm màu theo loại lịch (uống thuốc, tái khám/khám, xét nghiệm/đo chỉ số,
 * tiêm chủng, khác). Chạm vào ngày để xem danh sách lịch của ngày đó.
 */

type Category = 'medication' | 'appointment' | 'lab' | 'vaccine' | 'other';

const CATEGORY_META: Record<Category, { color: string; label: string }> = {
  medication: { color: REMINDER_COLORS.medication, label: 'Uống thuốc' },
  appointment: { color: REMINDER_COLORS.appointment, label: 'Khám bệnh' },
  lab: { color: REMINDER_COLORS.vital, label: 'Đo chỉ số' },
  vaccine: { color: REMINDER_COLORS.vaccine, label: 'Tiêm chủng' },
  other: { color: REMINDER_COLORS.other, label: 'Khác' },
};

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
/** Thứ tự trong danh sách của ngày: sự kiện một lần (khám, xét nghiệm, tiêm) lên trước lịch lặp lại */
const SORT_PRIORITY: Record<Category, number> = { appointment: 0, lab: 1, vaccine: 2, other: 3, medication: 4 };

const categoryOf = (r: Reminder): Category => {
  const category = getReminderColorCategory(r);
  if (category === 'vital') return 'lab';
  if (category === 'vaccine') return 'vaccine';
  if (category === 'appointment') return 'appointment';
  if (category === 'medication') return 'medication';
  return 'other';
};

const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

interface DayEvent {
  id: string;
  category: Category;
  title: string;
  time?: string;
  notes?: string;
}

interface Props {
  memberId?: string;
  reminders: Reminder[];
  selectedDate: Date;
  onSelectDate: (d: Date) => void;
  onOpenDay: (d: Date) => void;
  hideHeader?: boolean;
}

export const MonthCalendarView: React.FC<Props> = ({ memberId, reminders, selectedDate, onSelectDate, onOpenDay, hideHeader = false }) => {
  const [cursor, setCursor] = useState(() => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
  const [vaccineDoses, setVaccineDoses] = useState<{ id: string; date: string; title: string }[]>([]);

  useEffect(() => {
    setCursor((current) => {
      if (
        current.getFullYear() === selectedDate.getFullYear() &&
        current.getMonth() === selectedDate.getMonth()
      ) {
        return current;
      }
      return new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    });
  }, [selectedDate]);

  // Mũi tiêm đã hẹn / sắp tới trong Sổ tiêm chủng
  useEffect(() => {
    let cancelled = false;
    if (!memberId) return;
    vaccineService
      .getMemberSchedule(memberId)
      .then((res: any) => {
        if (cancelled) return;
        const list = (res?.vaccines || [])
          .filter((v: any) => v.scheduled_date && v.status !== 'completed' && v.status !== 'skipped')
          .map((v: any) => ({
            id: String(v.id),
            date: String(v.scheduled_date).slice(0, 10),
            title: `${v.disease_prevented || v.vaccine_name} · ${v.dose_name || `mũi ${v.dose_order}`}`,
          }));
        setVaccineDoses(list);
      })
      .catch(() => !cancelled && setVaccineDoses([]));
    return () => {
      cancelled = true;
    };
  }, [memberId]);

  // Ô lịch của tháng (bắt đầu từ thứ Hai)
  const cells = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const arr: (Date | null)[] = Array.from({ length: offset }, () => null);
    for (let d = 1; d <= daysInMonth; d++) arr.push(new Date(cursor.getFullYear(), cursor.getMonth(), d, 12));
    while (arr.length % 7 !== 0) arr.push(null);
    return arr;
  }, [cursor]);

  // Sự kiện theo từng ngày trong tháng
  const eventsByDay = useMemo(() => {
    const map: Record<string, DayEvent[]> = {};
    cells.forEach((d) => {
      if (!d) return;
      const k = keyOf(d);
      const evs: DayEvent[] = [];
      reminders.forEach((r) => {
        if (!isReminderActiveOnDate(r, d)) return;
        evs.push({
          id: r.id,
          category: categoryOf(r),
          title: r.title,
          time: (r.reminder_times || []).map((t) => String(t).slice(0, 5)).join(', '),
          notes: (r.notes || '').replace(/\[Loại:.*?\]/g, '').replace(/\[Hạn:.*?\]/g, '').trim(),
        });
      });
      vaccineDoses.filter((v) => v.date === k).forEach((v) => evs.push({ id: `vac-${v.id}`, category: 'vaccine', title: `Tiêm ${v.title}` }));
      map[k] = evs;
    });
    return map;
  }, [cells, reminders, vaccineDoses]);

  const todayKey = keyOf(new Date());
  const selectedKey = keyOf(selectedDate);
  const selectedEvents = eventsByDay[selectedKey] || [];
  // Số sự kiện một lần trong tháng (khám, xét nghiệm, tiêm) để hiện cạnh chú thích
  const monthCounts = useMemo(() => {
    const c: Record<Category, number> = { medication: 0, appointment: 0, lab: 0, vaccine: 0, other: 0 };
    Object.values(eventsByDay).forEach((evs) => evs.forEach((e) => (c[e.category] += 1)));
    return c;
  }, [eventsByDay]);

  const shiftMonth = (delta: number) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1));

  return (
    <View style={styles.wrap}>
      {!hideHeader && <View style={styles.headerRow}>
        <TouchableOpacity style={styles.navBtn} onPress={() => shiftMonth(-1)}>
          <Text style={styles.navText}>‹</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => {
            const now = new Date();
            setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
            onSelectDate(now);
          }}
        >
          <Text style={styles.monthTitle}>
            Tháng {cursor.getMonth() + 1}/{cursor.getFullYear()}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navBtn} onPress={() => shiftMonth(1)}>
          <Text style={styles.navText}>›</Text>
        </TouchableOpacity>
      </View>}

      <View style={styles.weekRow}>
        {WEEKDAYS.map((w) => (
          <Text key={w} style={[styles.weekText, w === 'CN' && { color: '#DC2626' }]}>
            {w}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {Array.from({ length: cells.length / 7 }, (_, weekIndex) => (
          <View key={weekIndex} style={styles.calendarWeekRow}>
            {cells.slice(weekIndex * 7, weekIndex * 7 + 7).map((d, dayIndex) => {
              const cellKey = weekIndex * 7 + dayIndex;
              if (!d) return <View key={cellKey} style={styles.cell} />;
              const k = keyOf(d);
              const evs = eventsByDay[k] || [];
              const cats = (Object.keys(CATEGORY_META) as Category[]).filter((c) => evs.some((e) => e.category === c));
              const isSel = k === selectedKey;
              const isToday = k === todayKey;
              // Tô nền những ngày có sự kiện một lần quan trọng (khám, xét nghiệm, tiêm)
              const hasImportant = cats.some((c) => c === 'appointment' || c === 'lab' || c === 'vaccine');
              return (
                <TouchableOpacity key={cellKey} style={styles.cell} onPress={() => onSelectDate(d)} activeOpacity={0.7}>
                  <View style={[styles.dayBubble, hasImportant && styles.dayBubbleImportant, isToday && styles.dayBubbleToday, isSel && styles.dayBubbleSelected]}>
                    <Text style={[styles.dayNum, isToday && styles.dayNumToday, isSel && styles.dayNumSelected]}>{d.getDate()}</Text>
                  </View>
                  <View style={styles.dotRow}>
                    {cats.slice(0, 4).map((c) => (
                      <View key={c} style={[styles.dot, { backgroundColor: CATEGORY_META[c].color }]} />
                    ))}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>

      <View style={styles.legendRow}>
        {(Object.keys(CATEGORY_META) as Category[]).map((c) => (
          <View key={c} style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: CATEGORY_META[c].color }]} />
            <Text style={styles.legendText}>
              {CATEGORY_META[c].label}
              {(c === 'appointment' || c === 'lab' || c === 'vaccine') && monthCounts[c] ? ` (${monthCounts[c]})` : ''}
            </Text>
          </View>
        ))}
      </View>

    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', padding: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  navBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F0FDFA', alignItems: 'center', justifyContent: 'center' },
  navText: { fontSize: 22, color: '#129477', marginTop: -2 },
  monthTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  weekRow: { flexDirection: 'row', marginBottom: 4 },
  weekText: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', color: '#64748B' },
  grid: { flexDirection: 'column' },
  calendarWeekRow: { flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 4, minHeight: 48 },
  dayBubble: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dayBubbleImportant: { backgroundColor: '#ECFDF5' },
  dayBubbleToday: { borderWidth: 1.5, borderColor: '#129477' },
  dayBubbleSelected: { backgroundColor: '#129477' },
  dayNum: { fontSize: 14, color: '#0F172A', fontWeight: '600' },
  dayNumToday: { color: '#129477' },
  dayNumSelected: { color: '#FFFFFF' },
  dotRow: { flexDirection: 'row', gap: 2, marginTop: 2, height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E2E8F0' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendText: { fontSize: 11, color: '#475569' },
  agenda: { marginTop: 12 },
  agendaHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  agendaTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  agendaLink: { fontSize: 13, fontWeight: '600', color: '#129477' },
  emptyText: { fontSize: 13, color: '#94A3B8', paddingVertical: 8 },
  agendaItem: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 12,
    paddingVertical: 16,
    paddingHorizontal: 16,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  agendaAccent: {
    width: 4,
    borderRadius: 2,
    marginLeft: -16,
    marginRight: 12,
  },
  agendaItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  agendaTypePill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  agendaTypeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  agendaTypeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  agendaTime: {
    fontSize: 14,
    color: '#111827',
    fontWeight: '700',
  },
  agendaItemTitle: {
    marginTop: 10,
    marginBottom: 8,
    fontSize: 15,
    color: '#1F2937',
    fontWeight: '700',
  },
  agendaNoteRow: {
    flexDirection: 'row',
  },
  agendaNoteLabel: {
    width: '30%',
    color: '#6B7280',
    fontSize: 13,
  },
  agendaNoteText: {
    width: '70%',
    color: '#111827',
    fontSize: 13,
    fontWeight: '500',
  },
});
