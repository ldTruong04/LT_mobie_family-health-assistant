import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  StyleProp,
  ViewStyle,
} from 'react-native';

export interface CalendarPickerProps {
  value?: string; // Format: "YYYY-MM-DD"
  onDateChange?: (dateString: string) => void;
  minDate?: string; // Optional format: "YYYY-MM-DD"
  maxDate?: string; // Optional format: "YYYY-MM-DD"
  style?: StyleProp<ViewStyle>;
  locale?: 'en' | 'vi';
}

const MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const MONTH_NAMES_VI = [
  'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6',
  'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'
];

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

const ITEM_HEIGHT = 44;
const YEARS_ARRAY = Array.from({ length: 2035 - 1930 + 1 }, (_, i) => 1930 + i);

// Helper to format Date to YYYY-MM-DD
const formatDateISO = (d: Date): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// Helper to parse YYYY-MM-DD string into Date object
const parseDateISO = (str?: string): Date => {
  if (str && /^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const parts = str.split('-').map((n) => parseInt(n, 10));
    const parsed = new Date(parts[0], parts[1] - 1, parts[2]);
    if (!isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date();
};

export const CalendarPicker: React.FC<CalendarPickerProps> = ({
  value,
  onDateChange,
  minDate,
  maxDate,
  style,
  locale = 'vi',
}) => {
  const initialDate = parseDateISO(value);

  // Selected date state
  const [selectedDateObj, setSelectedDateObj] = useState<Date>(initialDate);

  // View state (which month/year is being viewed)
  const [viewYear, setViewYear] = useState<number>(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(initialDate.getMonth()); // 0-11

  // Dual Scroll Wheel Modal State
  const [showWheelModal, setShowWheelModal] = useState<boolean>(false);

  const monthScrollRef = useRef<any>(null);
  const yearScrollRef = useRef<any>(null);

  const maxDateObj = maxDate ? parseDateISO(maxDate) : null;
  const minDateObj = minDate ? parseDateISO(minDate) : null;

  const yearsList = React.useMemo(() => {
    const endY = maxDateObj ? maxDateObj.getFullYear() : 2035;
    const startY = minDateObj ? minDateObj.getFullYear() : 1930;
    const arr: number[] = [];
    for (let y = startY; y <= endY; y++) {
      arr.push(y);
    }
    return arr;
  }, [maxDateObj, minDateObj]);

  const isNextMonthDisabled = maxDateObj
    ? viewYear > maxDateObj.getFullYear() ||
      (viewYear === maxDateObj.getFullYear() && viewMonth >= maxDateObj.getMonth())
    : false;

  const isPrevMonthDisabled = minDateObj
    ? viewYear < minDateObj.getFullYear() ||
      (viewYear === minDateObj.getFullYear() && viewMonth <= minDateObj.getMonth())
    : false;

  const isDateDisabled = (year: number, month: number, day: number): boolean => {
    const cellISO = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (maxDate && cellISO > maxDate) return true;
    if (minDate && cellISO < minDate) return true;
    return false;
  };

  // Sync state if value prop changes
  useEffect(() => {
    if (value) {
      const p = parseDateISO(value);
      setSelectedDateObj(p);
      setViewYear(p.getFullYear());
      setViewMonth(p.getMonth());
    }
  }, [value]);

  // When opening wheel modal, auto-scroll to current viewMonth and viewYear
  useEffect(() => {
    if (showWheelModal) {
      setTimeout(() => {
        monthScrollRef.current?.scrollTo({
          y: viewMonth * ITEM_HEIGHT,
          animated: false,
        });

        const yearIndex = yearsList.indexOf(viewYear);
        if (yearIndex !== -1) {
          yearScrollRef.current?.scrollTo({
            y: yearIndex * ITEM_HEIGHT,
            animated: false,
          });
        }
      }, 50);
    }
  }, [showWheelModal, viewMonth, viewYear, yearsList]);

  // Navigate to previous month
  const handlePrevMonth = () => {
    if (isPrevMonthDisabled) return;
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  // Navigate to next month
  const handleNextMonth = () => {
    if (isNextMonthDisabled) return;
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // Select a specific day
  const handleSelectDate = (year: number, month: number, day: number) => {
    if (isDateDisabled(year, month, day)) return;
    const newDate = new Date(year, month, day);
    setSelectedDateObj(newDate);
    setViewYear(year);
    setViewMonth(month);

    const formatted = formatDateISO(newDate);
    if (onDateChange) {
      onDateChange(formatted);
    }
  };

  const handleWheelConfirm = () => {
    if (maxDateObj) {
      if (viewYear > maxDateObj.getFullYear()) {
        setViewYear(maxDateObj.getFullYear());
        setViewMonth(maxDateObj.getMonth());
      } else if (viewYear === maxDateObj.getFullYear() && viewMonth > maxDateObj.getMonth()) {
        setViewMonth(maxDateObj.getMonth());
      }
    }
    setShowWheelModal(false);
  };

  // Wheel scroll handlers
  const handleMonthScrollEnd = (e: any) => {
    const y = e.nativeEvent.contentOffset.y;
    const idx = Math.min(11, Math.max(0, Math.round(y / ITEM_HEIGHT)));
    if (maxDateObj && viewYear === maxDateObj.getFullYear() && idx > maxDateObj.getMonth()) {
      setViewMonth(maxDateObj.getMonth());
      monthScrollRef.current?.scrollTo({
        y: maxDateObj.getMonth() * ITEM_HEIGHT,
        animated: true,
      });
      return;
    }
    setViewMonth(idx);
  };

  const handleYearScrollEnd = (e: any) => {
    const y = e.nativeEvent.contentOffset.y;
    const idx = Math.min(yearsList.length - 1, Math.max(0, Math.round(y / ITEM_HEIGHT)));
    const chosenYear = yearsList[idx];
    setViewYear(chosenYear);
    if (maxDateObj && chosenYear === maxDateObj.getFullYear() && viewMonth > maxDateObj.getMonth()) {
      setViewMonth(maxDateObj.getMonth());
    }
  };

  // Calculate grid days
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInCurrentMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  interface GridDay {
    year: number;
    month: number;
    day: number;
    isCurrentMonth: boolean;
  }

  const gridDays: GridDay[] = [];

  // 1. Previous month padding days
  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const prevM = viewMonth === 0 ? 11 : viewMonth - 1;
    const prevY = viewMonth === 0 ? viewYear - 1 : viewYear;
    gridDays.push({
      year: prevY,
      month: prevM,
      day: daysInPrevMonth - i,
      isCurrentMonth: false,
    });
  }

  // 2. Current month days
  for (let d = 1; d <= daysInCurrentMonth; d++) {
    gridDays.push({
      year: viewYear,
      month: viewMonth,
      day: d,
      isCurrentMonth: true,
    });
  }

  // 3. Next month padding days
  const remainingCells = (7 - (gridDays.length % 7)) % 7;
  for (let d = 1; d <= remainingCells; d++) {
    const nextM = viewMonth === 11 ? 0 : viewMonth + 1;
    const nextY = viewMonth === 11 ? viewYear + 1 : viewYear;
    gridDays.push({
      year: nextY,
      month: nextM,
      day: d,
      isCurrentMonth: false,
    });
  }

  const monthNames = locale === 'vi' ? MONTH_NAMES_VI : MONTH_NAMES_EN;
  const currentMonthLabel = monthNames[viewMonth];

  return (
    <View style={[styles.cardContainer, style]}>
      {/* Header bar: Mũi tên trái | Nút hợp nhất [Tháng & Năm ▾] | Mũi tên phải */}
      <View style={styles.headerRow}>
        <TouchableOpacity
          onPress={handlePrevMonth}
          style={[styles.navArrowBtn, isPrevMonthDisabled && styles.navArrowBtnDisabled]}
          disabled={isPrevMonthDisabled}
          activeOpacity={0.6}
        >
          <Text style={[styles.navArrowText, isPrevMonthDisabled && styles.navArrowTextDisabled]}>‹</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.dropdownBtnCombined}
          onPress={() => setShowWheelModal(true)}
          activeOpacity={0.7}
        >
          <Text style={styles.headerCombinedText}>
            {currentMonthLabel}, {viewYear}
          </Text>
          <Text style={styles.dropdownIcon}>▾</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleNextMonth}
          style={[styles.navArrowBtn, isNextMonthDisabled && styles.navArrowBtnDisabled]}
          disabled={isNextMonthDisabled}
          activeOpacity={0.6}
        >
          <Text style={[styles.navArrowText, isNextMonthDisabled && styles.navArrowTextDisabled]}>›</Text>
        </TouchableOpacity>
      </View>

      {/* Weekday Row: SU, MO, TU, WE, TH, FR, SA */}
      <View style={styles.weekdayRow}>
        {WEEKDAYS.map((w, idx) => (
          <Text key={idx} style={styles.weekdayText}>
            {w}
          </Text>
        ))}
      </View>

      {/* Days Grid */}
      <View style={styles.gridContainer}>
        {gridDays.map((item, index) => {
          const isSelected =
            selectedDateObj.getFullYear() === item.year &&
            selectedDateObj.getMonth() === item.month &&
            selectedDateObj.getDate() === item.day;
          const disabled = isDateDisabled(item.year, item.month, item.day);

          return (
            <TouchableOpacity
              key={index}
              style={[styles.dayCell, disabled && styles.dayCellDisabled]}
              onPress={() => !disabled && handleSelectDate(item.year, item.month, item.day)}
              disabled={disabled}
              activeOpacity={disabled ? 1 : 0.8}
            >
              <View
                style={[
                  styles.dayNumberContainer,
                  isSelected && styles.selectedDayCircle,
                  disabled && styles.disabledDayCircle,
                ]}
              >
                <Text
                  style={[
                    styles.dayText,
                    !item.isCurrentMonth && styles.otherMonthDayText,
                    isSelected && styles.selectedDayText,
                    disabled && styles.disabledDayText,
                  ]}
                >
                  {item.day}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Modal Cuộn chọn Tháng & Năm (Giao diện đơn giản dạng Scroll Wheel chọn giờ) */}
      <Modal
        visible={showWheelModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowWheelModal(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowWheelModal(false)}
        >
          <TouchableOpacity activeOpacity={1} style={styles.wheelModalCard}>
            <View style={styles.wheelModalHeader}>
              <Text style={styles.wheelModalTitle}>Chọn Tháng & Năm</Text>
              <TouchableOpacity onPress={handleWheelConfirm}>
                <Text style={styles.wheelConfirmText}>Xác nhận</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.wheelContainer}>
              {/* Highlight box nằm ở giữa */}
              <View style={styles.wheelHighlight} pointerEvents="none" />

              {/* Cột Tháng (Month Scroll Wheel) */}
              <View style={styles.wheelColumn}>
                <Text style={styles.wheelColLabel}>Tháng</Text>
                <ScrollView
                  ref={monthScrollRef}
                  snapToInterval={ITEM_HEIGHT}
                  decelerationRate="fast"
                  showsVerticalScrollIndicator={false}
                  onMomentumScrollEnd={handleMonthScrollEnd}
                  onScrollEndDrag={handleMonthScrollEnd}
                  contentContainerStyle={{
                    paddingVertical: ITEM_HEIGHT * 2,
                  }}
                >
                  {monthNames.map((mName, idx) => {
                    const isMonthDisabled = !!(maxDateObj && viewYear === maxDateObj.getFullYear() && idx > maxDateObj.getMonth()) ||
                      !!(minDateObj && viewYear === minDateObj.getFullYear() && idx < minDateObj.getMonth());
                    return (
                      <TouchableOpacity
                        key={idx}
                        style={[styles.wheelItem, isMonthDisabled && { opacity: 0.25 }]}
                        disabled={isMonthDisabled}
                        onPress={() => {
                          if (isMonthDisabled) return;
                          setViewMonth(idx);
                          monthScrollRef.current?.scrollTo({
                            y: idx * ITEM_HEIGHT,
                            animated: true,
                          });
                        }}
                      >
                        <Text
                          style={[
                            styles.wheelItemText,
                            viewMonth === idx && styles.wheelItemTextSelected,
                            isMonthDisabled && { color: '#CBD5E1' },
                          ]}
                        >
                          {mName}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              {/* Đường phân cách nhẹ giữa 2 cột */}
              <View style={styles.wheelSeparator} />

              {/* Cột Năm (Year Scroll Wheel) */}
              <View style={styles.wheelColumn}>
                <Text style={styles.wheelColLabel}>Năm</Text>
                <ScrollView
                  ref={yearScrollRef}
                  snapToInterval={ITEM_HEIGHT}
                  decelerationRate="fast"
                  showsVerticalScrollIndicator={false}
                  onMomentumScrollEnd={handleYearScrollEnd}
                  onScrollEndDrag={handleYearScrollEnd}
                  contentContainerStyle={{
                    paddingVertical: ITEM_HEIGHT * 2,
                  }}
                >
                  {yearsList.map((yr, idx) => (
                    <TouchableOpacity
                      key={yr}
                      style={styles.wheelItem}
                      onPress={() => {
                        setViewYear(yr);
                        if (maxDateObj && yr === maxDateObj.getFullYear() && viewMonth > maxDateObj.getMonth()) {
                          setViewMonth(maxDateObj.getMonth());
                        }
                        yearScrollRef.current?.scrollTo({
                          y: idx * ITEM_HEIGHT,
                          animated: true,
                        });
                      }}
                    >
                      <Text
                        style={[
                          styles.wheelItemText,
                          viewYear === yr && styles.wheelItemTextSelected,
                        ]}
                      >
                        {yr}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  dropdownBtnCombined: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  headerCombinedText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  dropdownIcon: {
    fontSize: 12,
    color: '#6B7280',
    marginLeft: 4,
  },
  navArrowBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  navArrowBtnDisabled: {
    opacity: 0.25,
  },
  navArrowText: {
    fontSize: 22,
    fontWeight: '300',
    color: '#10B981',
  },
  navArrowTextDisabled: {
    color: '#9CA3AF',
  },
  weekdayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  weekdayText: {
    width: '14.28%',
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7280',
    letterSpacing: 0.5,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.28%',
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumberContainer: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedDayCircle: {
    backgroundColor: '#10B981', // Green circle highlight
  },
  dayText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },
  otherMonthDayText: {
    color: '#9CA3AF', // Faint gray for prev/next month dates
    fontWeight: '400',
  },
  selectedDayText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  dayCellDisabled: {
    opacity: 0.35,
  },
  disabledDayCircle: {
    backgroundColor: 'transparent',
  },
  disabledDayText: {
    color: '#9CA3AF',
  },

  // Wheel Modal Styles (Đơn giản như cuộn chọn giờ iPhone)
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  wheelModalCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  wheelModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    marginBottom: 8,
  },
  wheelModalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  wheelConfirmText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#10B981',
  },
  wheelContainer: {
    height: ITEM_HEIGHT * 5,
    flexDirection: 'row',
    position: 'relative',
    alignItems: 'center',
  },
  wheelHighlight: {
    position: 'absolute',
    top: ITEM_HEIGHT * 2,
    left: 0,
    right: 0,
    height: ITEM_HEIGHT,
    backgroundColor: '#ECFDF5',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#10B981',
    zIndex: 0,
  },
  wheelColumn: {
    flex: 1,
    height: '100%',
  },
  wheelColLabel: {
    position: 'absolute',
    top: 4,
    alignSelf: 'center',
    fontSize: 10,
    fontWeight: '700',
    color: '#9CA3AF',
    textTransform: 'uppercase',
    zIndex: 10,
  },
  wheelSeparator: {
    width: 1,
    height: ITEM_HEIGHT * 3,
    backgroundColor: '#E5E7EB',
  },
  wheelItem: {
    height: ITEM_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  wheelItemText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#9CA3AF',
  },
  wheelItemTextSelected: {
    fontSize: 17,
    fontWeight: '700',
    color: '#10B981',
  },
});
