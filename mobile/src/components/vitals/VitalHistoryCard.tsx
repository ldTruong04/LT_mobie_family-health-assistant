import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { VitalSign } from '../../types';
import { WarningBadge } from '../common/WarningBadge';
import { SwipeableItem } from '../common/SwipeableItem';
import { useSeniorMode } from '../../context/SeniorModeContext';
import { useFamily } from '../../context/FamilyContext';
import { colors, spacing, borderRadius } from '../../theme';
import { formatDateTimeVN } from '../../utils/datetime';

import { AppIcon } from '../common/AppIcon';
export interface VitalHistoryCardProps {
  item: VitalSign;
  memberName?: string;
  onPressCard?: (vital: VitalSign) => void;
  onDelete?: (vital: VitalSign) => void;
}

const formatMeasuredTimeAndDate = (dateStr?: string): string => {
  if (!dateStr) return formatDateTimeVN(new Date());
  return formatDateTimeVN(dateStr);
};

export const VitalHistoryCard: React.FC<VitalHistoryCardProps> = ({
  item,
  memberName,
  onPressCard,
  onDelete,
}) => {
  const { scaleFont } = useSeniorMode();
  const { activeMember } = useFamily();

  const measuredDate = item.measured_at || item.measuredAt || '';
  const warningLevel = item.warning_level || item.warningLevel || 'normal';

  const displayName =
    memberName ||
    item.member_name ||
    (item as any).memberName ||
    (item as any).family_member_name ||
    activeMember?.displayName ||
    'Tên thành viên';

  const systolic = item.systolic_bp || item.systolicBp;
  const diastolic = item.diastolic_bp || item.diastolicBp;
  const glucose = item.blood_glucose || item.bloodGlucose;
  const glucoseState = item.glucose_state || item.glucoseState || 'fasting';
  const heartRate = item.heart_rate || item.heartRate;

  let temperatureVal = item.temperature;
  let rawNotes = item.notes || '';
  let cleanNotes = rawNotes;

  if (rawNotes.includes('[Nhiệt độ:')) {
    const tempMatch = rawNotes.match(/\[Nhiệt độ:\s*([\d.]+)\s*°C/i);
    if (!temperatureVal && tempMatch && tempMatch[1]) {
      temperatureVal = parseFloat(tempMatch[1]);
    }
    cleanNotes = rawNotes.replace(/\[Nhiệt độ:[^\]]+\]\s*(?:-\s*)?/gi, '').trim();
  }

  const formatGlucoseState = (stateStr: string) => {
    switch (stateStr) {
      case 'fasting':
        return 'Lúc đói';
      case 'before_meal':
        return 'Trước ăn';
      case 'after_meal':
        return 'Sau ăn';
      case 'before_sleep':
        return 'Trước ngủ';
      case 'random':
        return 'Bất kỳ';
      case 'other':
        return 'Khác';
      default:
        return stateStr;
    }
  };

  const metricParts: string[] = [];

  if (systolic || diastolic) {
    metricParts.push(`Huyết áp ${systolic}/${diastolic} mmHg`);
  }

  if (glucose) {
    const gUnit = Number(glucose) < 35 ? 'mmol/L' : 'mg/dL';
    metricParts.push(`Đường huyết ${glucose} ${gUnit} (${formatGlucoseState(glucoseState)})`);
  }

  if (heartRate) {
    metricParts.push(`Nhịp tim ${heartRate} bpm`);
  }

  const spo2Val = item.spo2 ?? item.spO2;
  if (spo2Val) {
    metricParts.push(`SpO2 ${spo2Val}%`);
  }

  if (item.weight) {
    metricParts.push(`Cân nặng ${item.weight} kg`);
  }

  if (item.height) {
    metricParts.push(`Chiều cao ${item.height} cm`);
  }

  if (temperatureVal) {
    metricParts.push(`Nhiệt độ ${temperatureVal} °C`);
  }

  if (item.bmi) {
    metricParts.push(`BMI ${item.bmi} kg/m²`);
  }

  const customName = item.custom_vital_name || (item as any).customVitalName;
  const customValue = item.custom_vital_value || (item as any).customVitalValue;
  if (customName) {
    metricParts.push(`${customName}: ${customValue || 'Đã ghi nhận'}`);
  }

  const metricsSummaryText =
    metricParts.length > 0 ? metricParts.join(' · ') : 'Chưa có chỉ số';

  return (
    <SwipeableItem
      wrapperStyle={styles.swipeWrapper}
      onViewDetail={onPressCard ? () => onPressCard(item) : undefined}
      onDelete={onDelete ? () => onDelete(item) : undefined}
      viewLabel="Chi tiết"
    >
      <TouchableOpacity
        style={styles.historyCard}
        activeOpacity={onPressCard ? 0.8 : 1}
        onPress={() => {
          if (onPressCard) {
            onPressCard(item);
          }
        }}
      >
        <View style={styles.cardHeader}>
          <View style={styles.headerLeftCol}>
            <Text style={[styles.mainInfoText, { fontSize: scaleFont(13) }]}>
              <Text style={styles.boldText}>{displayName}: </Text>
              <Text style={styles.boldText}>{metricsSummaryText}</Text>
            </Text>

            <Text style={[styles.dateTimeSubtext, { fontSize: scaleFont(11) }]}>
              {formatMeasuredTimeAndDate(measuredDate)}
              {item.recorder_name ? ` • Ghi nhận: ${item.recorder_name}` : ''}
            </Text>
          </View>

          <View style={styles.cardTopRight}>
            <WarningBadge level={warningLevel} size="sm" />
          </View>
        </View>

        {cleanNotes ? (
          <Text style={[styles.notesText, { fontSize: scaleFont(11) }]}>
            <AppIcon name="note-edit-outline" /> Ghi chú: {cleanNotes}
          </Text>
        ) : null}
      </TouchableOpacity>
    </SwipeableItem>
  );
};

const styles = StyleSheet.create({
  historyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  swipeWrapper: {
    marginBottom: spacing.xs + 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  headerLeftCol: {
    flex: 1,
    marginRight: spacing.sm,
  },
  mainInfoText: {
    color: '#0F172A',
    lineHeight: 18,
  },
  boldText: {
    fontWeight: 'bold',
    color: '#0F172A',
  },
  dateTimeSubtext: {
    color: '#64748B',
    fontWeight: '600',
    marginTop: 3,
  },
  cardTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  notesText: {
    marginTop: 4,
    color: colors.textSecondary,
    fontStyle: 'italic',
  },
});
