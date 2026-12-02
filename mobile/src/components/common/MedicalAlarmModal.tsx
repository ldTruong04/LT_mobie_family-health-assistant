import React, { useEffect, useState, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Animated,
} from 'react-native';
import { colors, typography, spacing, borderRadius } from '../../theme';
import { soundManager } from '../../utils/soundHelper';

import { AppIcon, withIcons } from './AppIcon';
export interface MedicalAlarmData {
  id: string;
  reminderId?: string;
  title: string;
  time: string;
  type?: 'medication' | 'vital_check' | 'appointment' | 'custom';
  dosage?: string;
  instructions?: string;
  memberName?: string;
}

interface MedicalAlarmModalProps {
  visible: boolean;
  data: MedicalAlarmData | null;
  onClose: () => void;
  onComplete: (data: MedicalAlarmData) => Promise<void> | void;
  onSkip?: (data: MedicalAlarmData) => Promise<void> | void;
  onSnooze?: (data: MedicalAlarmData) => void;
}

export const MedicalAlarmModal: React.FC<MedicalAlarmModalProps> = ({
  visible,
  data,
  onClose,
  onComplete,
  onSkip,
  onSnooze,
}) => {
  const [isMuted, setIsMuted] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (visible && data) {
      setIsMuted(false);
      soundManager.startAlarm();

      // Hiệu ứng nhấp nháy / rung chuông báo
      const pulseLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.18,
            duration: 600,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 600,
            useNativeDriver: true,
          }),
        ])
      );
      pulseLoop.start();

      return () => {
        pulseLoop.stop();
        soundManager.stopAlarm();
      };
    } else {
      soundManager.stopAlarm();
    }
  }, [visible, data]);

  if (!visible || !data) return null;

  const toggleSound = () => {
    if (isMuted) {
      soundManager.startAlarm();
      setIsMuted(false);
    } else {
      soundManager.stopAlarm();
      setIsMuted(true);
    }
  };

  const handleDismiss = () => {
    soundManager.stopAlarm();
    onClose();
  };

  const handleCompletePress = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    soundManager.stopAlarm();
    try {
      await onComplete(data);
    } finally {
      setIsProcessing(false);
    }
    onClose();
  };

  const handleSkipPress = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    soundManager.stopAlarm();
    try {
      if (onSkip) {
        await onSkip(data);
      }
    } finally {
      setIsProcessing(false);
    }
    onClose();
  };

  const handleSnoozePress = () => {
    soundManager.stopAlarm();
    if (onSnooze) {
      onSnooze(data);
    }
    onClose();
  };

  const getBadgeInfo = () => {
    switch (data.type) {
      case 'medication':
        return { label: '💊 GIỜ UỐNG THUỐC', color: '#10B981' };
      case 'vital_check':
        return { label: '🩺 GIỜ ĐO SINH HIỆU', color: '#0EA5E9' };
      case 'appointment':
        return { label: '🏥 LỊCH HẸN BÁC SĨ', color: '#F59E0B' };
      default:
        return { label: '⏰ LỊCH NHẮC Y TẾ', color: colors.primary };
    }
  };

  const badge = getBadgeInfo();

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleDismiss}>
      <View style={styles.overlay}>
        <SafeAreaView style={styles.container}>
          {/* Top Mute Toggle Bar */}
          <View style={styles.topBar}>
            <View style={[styles.typeBadge, { backgroundColor: badge.color + '20', borderColor: badge.color }]}>
              <Text style={[styles.typeBadgeText, { color: badge.color }]}>{withIcons(badge.label)}</Text>
            </View>

            <TouchableOpacity style={styles.muteBtn} onPress={toggleSound}>
              <Text style={styles.muteIcon}>{isMuted ? <AppIcon name="volume-off" /> : <AppIcon name="bell-outline" />}</Text>
              <Text style={styles.muteText}>{isMuted ? 'Đã tắt tiếng' : 'Đang đổ chuông'}</Text>
            </TouchableOpacity>
          </View>

          {/* Central Pulsing Bell Icon */}
          <View style={styles.bellSection}>
            <Animated.View style={[styles.bellCircle, { transform: [{ scale: pulseAnim }] }]}>
              <AppIcon name="alarm" style={styles.bellEmoji} standalone />
            </Animated.View>

            {/* Scheduled Time Large Digits */}
            <Text style={styles.digitalClockText}>{data.time || '08:00'}</Text>
            <Text style={styles.subAlarmNotice}>Đã đến giờ nhắc nhở theo lịch hẹn</Text>
          </View>

          {/* Reminder Card Details */}
          <View style={styles.detailsCard}>
            <Text style={styles.reminderTitle}>{withIcons(data.title)}</Text>
            {data.dosage ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Liều lượng:</Text>
                <Text style={styles.detailValue}>{data.dosage}</Text>
              </View>
            ) : null}
            {data.instructions ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Hướng dẫn:</Text>
                <Text style={styles.detailValue}>{data.instructions}</Text>
              </View>
            ) : null}
            {data.memberName ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Dành cho:</Text>
                <Text style={styles.detailValue}>{data.memberName}</Text>
              </View>
            ) : null}
          </View>

          {/* Bottom Action Controls */}
          <View style={styles.actionButtons}>
            <TouchableOpacity
              style={[styles.completeBtn, isProcessing && { opacity: 0.7 }]}
              onPress={handleCompletePress}
              activeOpacity={0.8}
              disabled={isProcessing}
            >
              <Text style={styles.completeBtnIcon}>{isProcessing ? <AppIcon name="timer-sand" /> : <AppIcon name="check" />}</Text>
              <Text style={styles.completeBtnText}>
                {isProcessing
                  ? 'Đang lưu...'
                  : data.type === 'medication'
                  ? 'Đã uống thuốc xong'
                  : 'Xác nhận đã hoàn thành'}
              </Text>
            </TouchableOpacity>

            <View style={styles.secondaryRow}>
              <TouchableOpacity
                style={[styles.skipBtn, isProcessing && { opacity: 0.7 }]}
                onPress={handleSkipPress}
                activeOpacity={0.7}
                disabled={isProcessing}
              >
                <Text style={styles.skipBtnText}>{isProcessing ? '...' : <><AppIcon name="close" />{" Bỏ qua hôm nay"}</>}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.snoozeBtn}
                onPress={handleSnoozePress}
                activeOpacity={0.7}
              >
                <Text style={styles.snoozeBtnText}><AppIcon name="alarm" /> Báo lại sau 10 phút</Text>
              </TouchableOpacity>
            </View>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    width: '100%',
    maxWidth: 420,
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
  },
  typeBadge: {
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
  },
  typeBadgeText: {
    ...typography.caption,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  muteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    gap: 6,
  },
  muteIcon: {
    fontSize: 16,
  },
  muteText: {
    ...typography.caption,
    color: '#94A3B8',
    fontWeight: '600',
  },
  bellSection: {
    alignItems: 'center',
    marginVertical: spacing.lg,
  },
  bellCircle: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderWidth: 3,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 18,
    elevation: 8,
  },
  bellEmoji: {
    fontSize: 54,
  },
  digitalClockText: {
    fontSize: 54,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 3,
    fontVariant: ['tabular-nums'],
  },
  subAlarmNotice: {
    ...typography.bodyRegular,
    color: '#94A3B8',
    marginTop: spacing.xs,
  },
  detailsCard: {
    width: '100%',
    backgroundColor: '#1E293B',
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: '#334155',
  },
  reminderTitle: {
    ...typography.h2,
    color: '#FFFFFF',
    fontSize: 20,
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  detailLabel: {
    ...typography.caption,
    color: '#94A3B8',
    fontWeight: '600',
  },
  detailValue: {
    ...typography.bodyRegular,
    color: '#F1F5F9',
    fontWeight: '700',
  },
  actionButtons: {
    width: '100%',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  completeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 18,
    borderRadius: borderRadius.lg,
    gap: 8,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 5,
  },
  completeBtnIcon: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
  },
  completeBtnText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  skipBtn: {
    flex: 1,
    backgroundColor: '#F59E0B',
    paddingVertical: 14,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBtnText: {
    color: '#FFF7ED',
    fontSize: 14,
    fontWeight: '700',
  },
  snoozeBtn: {
    flex: 1,
    backgroundColor: '#F59E0B20',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingVertical: 14,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  snoozeBtnText: {
    color: '#F59E0B',
    fontSize: 14,
    fontWeight: '700',
  },
});
