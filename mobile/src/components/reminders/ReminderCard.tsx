import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Reminder } from '../../types';
import { Button } from '../common/Button';
import { SwipeableItem } from '../common/SwipeableItem';
import { useSeniorMode } from '../../context/SeniorModeContext';
import { colors, spacing, borderRadius } from '../../theme';
import { getReminderDateRange } from '../../utils/datetime';
import { REMINDER_COLORS, getReminderColorCategory } from '../../utils/reminderColors';

import { AppIcon, withIcons } from '../common/AppIcon';
export type ReminderCardStatus = 'completed' | 'cancelled' | 'upcoming' | 'late';

interface ReminderCardProps {
  item: Reminder;
  reminderTime: string;
  status: ReminderCardStatus;
  targetDate?: Date;
  selectedDate?: Date;
  onCheckIn?: (status: 'completed' | 'skipped', date?: Date) => void | Promise<void>;
  onOpenMenu: (reminder: Reminder, targetDate?: Date, reminderTime?: string) => void;
  onViewDetails?: (reminder: Reminder) => void;
  onEdit?: (reminder: Reminder) => void;
  onDelete?: (reminder: Reminder) => void;
}

const formatTimeHHMM = (timeStr?: string): string => {
  if (!timeStr) return '08:00';
  const match = timeStr.match(/\d{2}:\d{2}/);
  return match ? match[0] : timeStr.substring(0, 5);
};

const formatReminderDateVN = (dateInput?: string | Date): string => {
  if (!dateInput) return '';
  let d: Date;
  if (dateInput instanceof Date) {
    d = dateInput;
  } else {
    const clean = dateInput.split('T')[0];
    const parts = clean.split('-').map(Number);
    if (parts.length === 3) {
      d = new Date(parts[0], parts[1] - 1, parts[2]);
    } else {
      d = new Date(dateInput);
    }
  }
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

const isFutureDate = (date: Date): boolean => {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return startTarget > startToday;
};

export const ReminderCard: React.FC<ReminderCardProps> = ({
  item,
  reminderTime,
  status,
  targetDate,
  selectedDate = new Date(),
  onCheckIn,
  onOpenMenu,
  onViewDetails,
  onEdit,
  onDelete,
}) => {
  const { scaleFont } = useSeniorMode();
  const timeDisplay = formatTimeHHMM(reminderTime);
  const cardTargetDate = targetDate || selectedDate;
  const isFuture = isFutureDate(cardTargetDate);

  const isCheckupOrAppointment = item.reminder_type === 'checkup' || item.reminder_type === 'appointment';
  const { startDate: parsedStartDate } = getReminderDateRange(item);
  const rawDate = item.start_date || parsedStartDate || targetDate || cardTargetDate;
  const displayDateStr = formatReminderDateVN(rawDate);

  const cleanNotes = item.notes
    ? item.notes.replace(/\[Loại:.*?\]/g, '').replace(/\[Hạn:.*?\]/g, '').trim()
    : '';
  const accentColor = REMINDER_COLORS[getReminderColorCategory(item)];
  const getReminderTypeLabel = () => {
    switch (getReminderColorCategory(item)) {
      case 'medication':
        return 'Uống thuốc';
      case 'appointment':
        return 'Khám bệnh';
      case 'vital':
        return 'Đo chỉ số';
      case 'vaccine':
        return 'Tiêm chủng';
      default:
        return 'Khác';
    }
  };

  return (
    <SwipeableItem
      wrapperStyle={styles.swipeWrapper}
      mode="complete"
      disabled={isFuture || status === 'completed' || !onCheckIn}
      completeLabel="Hoàn thành"
      onComplete={() => {
        onCheckIn?.('completed', cardTargetDate);
      }}
    >
      <View
        style={[
          styles.cardContainer,
          { borderLeftColor: accentColor },
          status === 'completed' && styles.cardCompleted,
          status === 'cancelled' && styles.cardSkipped,
          status === 'late' && styles.cardLate,
        ]}
      >
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => {
          if (onEdit) {
            onEdit(item);
          } else {
            onOpenMenu(item, cardTargetDate, reminderTime);
          }
        }}
      >
        {/* HÀNG 1: Giờ + Loại lịch nhắc & Trạng thái + Menu */}
        <View style={styles.row1}>
          <View style={styles.row1Left}>
            <Text style={[styles.timeText, { fontSize: scaleFont(14) }]}>{timeDisplay}</Text>
            <Text style={[styles.typeLabel, { color: accentColor, fontSize: scaleFont(12) }]}>
              {getReminderTypeLabel()}
            </Text>
          </View>

          <View style={styles.row1Right}>
            <TouchableOpacity
              style={styles.threeDotsBtn}
              onPress={() => onOpenMenu(item, cardTargetDate, reminderTime)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.threeDotsIcon}>⋮</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* HÀNG 2: Tiêu đề */}
        <View style={styles.row2}>
          <Text
            style={[
              styles.titleText,
              { fontSize: scaleFont(16) },
              (status === 'completed' || status === 'cancelled') && styles.titleCompleted,
            ]}
            numberOfLines={2}
          >
            {withIcons(item.title)}
          </Text>
        </View>

        {/* Hàng thông tin Ghi chú */}
        {cleanNotes ? (
          <View style={styles.row3}>
            <Text style={[styles.notesLabel, { fontSize: scaleFont(13) }]}>Ghi chú:</Text>
            <Text
              style={[
                styles.notesText,
                { fontSize: scaleFont(13) },
                (status === 'completed' || status === 'cancelled') && styles.notesCompleted,
              ]}
              numberOfLines={3}
            >
              {cleanNotes}
            </Text>
          </View>
        ) : null}
      </TouchableOpacity>

      {onCheckIn && !isFuture && (status === 'upcoming' || status === 'late') ? (
        <View style={styles.actionRow}>
          <Button
            title="✓ Hoàn thành"
            size="sm"
            onPress={() => onCheckIn('completed', cardTargetDate)}
            style={styles.checkInBtn}
          />
          <Button
            title="Bỏ qua"
            size="sm"
            variant="outline"
            onPress={() => onCheckIn('skipped', cardTargetDate)}
            style={styles.skipBtn}
          />
        </View>
      ) : null}
      </View>
    </SwipeableItem>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#10B981',
    borderTopWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  swipeWrapper: {
    marginBottom: 12,
  },
  cardCompleted: {
    backgroundColor: '#F0FDF4', // Màu xanh nhẹ
    borderColor: '#86EFAC',
  },
  cardSkipped: {
    backgroundColor: '#F1F5F9', // Màu xám nhẹ
    borderColor: '#CBD5E1',
  },
  cardLate: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
  },
  row1: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
  },
  row1Left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    flex: 1,
  },
  timeText: {
    fontWeight: '700',
    color: '#111827',
    marginLeft: 2,
  },
  dateBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  dateBadgeText: {
    fontWeight: '700',
    color: '#D97706',
  },
  row1Right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  row2: {
    marginTop: 8,
    marginBottom: 8,
  },
  typeLabel: {
    marginLeft: 8,
    fontWeight: '600',
  },
  appointmentDateBox: {
    marginTop: 3,
    marginBottom: 3,
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#FEF3C7',
  },
  appointmentDateText: {
    color: '#92400E',
    fontWeight: '500',
  },
  appointmentDateBold: {
    fontWeight: '700',
    color: '#B45309',
  },
  titleText: {
    fontWeight: '700',
    color: '#1F2937',
    lineHeight: 21,
  },
  titleCompleted: {
    color: colors.textSecondary,
  },
  row3: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  notesLabel: {
    width: '30%',
    color: '#6B7280',
    lineHeight: 18,
  },
  notesText: {
    width: '70%',
    color: '#111827',
    fontWeight: '500',
    lineHeight: 18,
  },
  notesCompleted: {
    color: '#94A3B8',
  },
  actionRow: {
    flexDirection: 'row',
    marginTop: 8,
    gap: 8,
  },
  checkInBtn: {
    flex: 1,
  },
  skipBtn: {
    flex: 1,
  },
  threeDotsBtn: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  threeDotsIcon: {
    fontSize: 18,
    color: '#9CA3AF',
    fontWeight: 'bold',
  },
});
