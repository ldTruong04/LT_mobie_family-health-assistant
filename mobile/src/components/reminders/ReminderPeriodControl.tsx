import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export type ReminderPeriodMode = 'by_date' | 'week' | 'month';

interface Props {
  selectedDate: Date;
  mode: ReminderPeriodMode;
  onOpenDatePicker: () => void;
  onModeChange: (mode: ReminderPeriodMode) => void;
}

const MODE_OPTIONS: { mode: ReminderPeriodMode; label: string }[] = [
  { mode: 'by_date', label: 'Ngày' },
  { mode: 'week', label: 'Tuần' },
  { mode: 'month', label: 'Tháng' },
];

const formatShortDate = (date: Date) => {
  const weekday = ['CN', '2', '3', '4', '5', '6', '7'][date.getDay()];
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return weekday === 'CN' ? `CN, ${day}/${month}` : `Th ${weekday}, ${day}/${month}`;
};

export const ReminderPeriodControl: React.FC<Props> = ({
  selectedDate,
  mode,
  onOpenDatePicker,
  onModeChange,
}) => {
  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.dateTrigger}
        onPress={onOpenDatePicker}
        activeOpacity={0.75}
      >
        <Text style={styles.dateText}>{formatShortDate(selectedDate)}</Text>
        <Text style={styles.caret}>▼</Text>
      </TouchableOpacity>

      <View style={styles.segmentedControl}>
        {MODE_OPTIONS.map((option, index) => {
          const isActive = mode === option.mode;
          const showDivider =
            index > 0 &&
            !isActive &&
            mode !== MODE_OPTIONS[index - 1].mode;

          return (
            <TouchableOpacity
              key={option.mode}
              style={[
                styles.segment,
                index > 0 && styles.segmentDivider,
                showDivider && styles.segmentDividerVisible,
                isActive && styles.segmentActive,
              ]}
              onPress={() => onModeChange(option.mode)}
              activeOpacity={0.8}
            >
              <Text style={[styles.segmentText, isActive && styles.segmentTextActive]}>
                {option.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'transparent',
    paddingHorizontal: 16,
    paddingVertical: 0,
    marginTop: 0,
    marginBottom: 8,
  },
  dateTrigger: {
    minWidth: 112,
    flexDirection: 'row',
    alignItems: 'center',
  },
  dateText: {
    color: '#111827',
    fontSize: 15,
    fontWeight: '600',
  },
  caret: {
    color: '#111827',
    fontSize: 9,
    marginLeft: 6,
    marginTop: 2,
  },
  segmentedControl: {
    width: 210,
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 3,
  },
  segment: {
    flex: 1,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 7,
  },
  segmentDivider: {},
  segmentDividerVisible: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: '#E5E7EB',
  },
  segmentActive: {
    backgroundColor: '#129477',
  },
  segmentText: {
    color: '#4B5563',
    fontSize: 13,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },
});
