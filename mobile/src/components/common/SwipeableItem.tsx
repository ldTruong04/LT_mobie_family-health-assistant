import React, { useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  PanResponder,
  Animated,
  TouchableOpacity,
  StyleProp,
  ViewStyle,
} from 'react-native';

import { AppIcon } from './AppIcon';
const SWIPE_THRESHOLD = 60;

export interface SwipeableItemProps {
  children: React.ReactNode;
  mode?: 'actions' | 'complete';
  disabled?: boolean;
  onComplete?: () => void;
  completeLabel?: string;
  onViewDetail?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  /** Ẩn nút Xem chi tiết */
  hideViewDetail?: boolean;
  viewLabel?: string;
  editLabel?: string;
  deleteLabel?: string;
  wrapperStyle?: StyleProp<ViewStyle>;
}

export const SwipeableItem: React.FC<SwipeableItemProps> = ({
  children,
  mode = 'actions',
  disabled = false,
  onComplete,
  completeLabel = 'Hoàn thành',
  onViewDetail,
  onEdit,
  onDelete,
  hideViewDetail = false,
  viewLabel = 'Xem',
  editLabel = 'Sửa',
  deleteLabel = 'Xóa',
  wrapperStyle,
}) => {
  const translateX = useRef(new Animated.Value(0)).current;
  const isOpenRef = useRef(false);
  const currentXRef = useRef(0);
  const [isOpen, setIsOpen] = useState(false);

  const isCompleteMode = mode === 'complete';
  const numButtons = [!hideViewDetail && onViewDetail, onEdit, onDelete].filter(Boolean).length;
  const totalWidth = isCompleteMode ? 100 : numButtons * 64;

  const openActions = useCallback(() => {
    Animated.spring(translateX, {
      toValue: -totalWidth,
      useNativeDriver: true,
      tension: 80,
      friction: 12,
    }).start();
    currentXRef.current = -totalWidth;
    isOpenRef.current = true;
    setIsOpen(true);
  }, [translateX, totalWidth]);

  const closeActions = useCallback(() => {
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: true,
      tension: 80,
      friction: 12,
    }).start();
    currentXRef.current = 0;
    isOpenRef.current = false;
    setIsOpen(false);
  }, [translateX]);

  const handleComplete = useCallback(() => {
    closeActions();
    onComplete?.();
  }, [closeActions, onComplete]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) => {
        if (disabled) return false;
        return (
          Math.abs(gestureState.dx) > 10 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5
        );
      },
      onPanResponderGrant: () => {
        translateX.setOffset(currentXRef.current);
        translateX.setValue(0);
      },
      onPanResponderMove: (_, gestureState) => {
        if (isCompleteMode) {
          // Chỉ cho phép kéo sang trái (dx <= 0)
          const pullLeft = Math.min(0, gestureState.dx);
          translateX.setValue(pullLeft);
        } else {
          const clamped = Math.max(-totalWidth - 25, Math.min(0, gestureState.dx));
          translateX.setValue(clamped);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        translateX.flattenOffset();
        const { dx, vx } = gestureState;

        // Chế độ hoàn thành khi vuốt từ phải sang hết trái
        if (isCompleteMode) {
          // Vuốt sang trái vượt ngưỡng 90px hoặc quẹt dứt khoát sang trái
          if (dx < -90 || (dx < -40 && vx < -0.5)) {
            // Hiệu ứng trượt hẳn sang trái rồi kích hoạt hoàn thành
            Animated.timing(translateX, {
              toValue: -500,
              duration: 180,
              useNativeDriver: true,
            }).start(() => {
              translateX.setValue(0);
              currentXRef.current = 0;
              onComplete?.();
            });
          } else {
            // Chưa đủ ngưỡng thì nảy trở về vị trí cũ
            Animated.spring(translateX, {
              toValue: 0,
              useNativeDriver: true,
              tension: 80,
              friction: 12,
            }).start(() => {
              currentXRef.current = 0;
            });
          }
          return;
        }

        // Chế độ menu hành động (chi tiết, sửa, xóa)
        if (!isOpenRef.current) {
          if (dx < -SWIPE_THRESHOLD || vx < -0.5) {
            openActions();
          } else {
            closeActions();
          }
        } else {
          if (dx > SWIPE_THRESHOLD || vx > 0.5) {
            closeActions();
          } else {
            openActions();
          }
        }
      },
      onPanResponderTerminate: () => {
        translateX.flattenOffset();
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
        }).start(() => {
          currentXRef.current = 0;
        });
      },
    })
  ).current;

  const handleViewDetail = () => {
    closeActions();
    onViewDetail?.();
  };

  const handleEdit = () => {
    closeActions();
    onEdit?.();
  };

  const handleDelete = () => {
    closeActions();
    onDelete?.();
  };

  return (
    <View style={[styles.wrapper, wrapperStyle]}>
      {/* Nền hiển thị khi vuốt */}
      {isCompleteMode ? (
        <View style={styles.completeBackground}>
          <View style={styles.completeContent}>
            <AppIcon name="check" style={styles.completeIcon} standalone />
            <Text style={styles.completeText}>{completeLabel}</Text>
          </View>
        </View>
      ) : (
        <View style={[styles.actionsBackground, { width: totalWidth }]}>
          {!hideViewDetail && onViewDetail && (
            <TouchableOpacity
              style={[styles.actionBtn, styles.actionBtnView]}
              onPress={handleViewDetail}
              activeOpacity={0.8}
            >
              <Text style={styles.actionBtnLabel}>{viewLabel}</Text>
            </TouchableOpacity>
          )}
          {onEdit && (
            <TouchableOpacity
              style={[styles.actionBtn, styles.actionBtnEdit]}
              onPress={handleEdit}
              activeOpacity={0.8}
            >
              <Text style={styles.actionBtnLabel}>{editLabel}</Text>
            </TouchableOpacity>
          )}
          {onDelete && (
            <TouchableOpacity
              style={[styles.actionBtn, styles.actionBtnDelete]}
              onPress={handleDelete}
              activeOpacity={0.8}
            >
              <Text style={styles.actionBtnLabel}>{deleteLabel}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Nội dung item (có thể vuốt) */}
      <Animated.View
        style={[styles.itemContainer, { transform: [{ translateX }] }]}
        {...panResponder.panHandlers}
      >
        {children}
        {/* Overlay tap-to-close khi swipe đang mở (cho chế độ actions) */}
        {!isCompleteMode && isOpen && (
          <TouchableOpacity
            style={[StyleSheet.absoluteFill, { zIndex: 10 }]}
            onPress={closeActions}
            activeOpacity={1}
          />
        )}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
  },
  completeBackground: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#10B981',
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingRight: 24,
  },
  completeContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  completeIcon: {
    fontSize: 24,
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  completeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
    marginTop: 2,
    letterSpacing: 0.3,
  },
  actionsBackground: {
    position: 'absolute',
    right: -1,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'stretch',
    overflow: 'visible',
    backgroundColor: '#60A5FA',
    borderTopLeftRadius: 12,
    borderBottomLeftRadius: 12,
  },
  actionBtn: {
    width: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnView: {
    backgroundColor: '#60A5FA',
    width: 76,
    marginLeft: -12,
  },
  actionBtnComplete: {
    backgroundColor: '#10B981',
  },
  actionBtnEdit: {
    backgroundColor: '#F59E0B',
  },
  actionBtnDelete: {
    backgroundColor: '#F87171',
  },
  actionBtnLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  itemContainer: {
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
});
