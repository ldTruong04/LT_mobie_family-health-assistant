import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Modal, Animated, Easing } from 'react-native';

import { AppIcon } from './AppIcon';
interface SOSHoldingOverlayProps {
  visible: boolean;
  progress: number; // 0 to 1
  countdownSeconds: number; // 3, 2, 1
  isTriggered?: boolean;
}

export const SOSHoldingOverlay: React.FC<SOSHoldingOverlayProps> = ({
  visible,
  progress,
  countdownSeconds,
  isTriggered = false,
}) => {
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rippleAnim1 = useRef(new Animated.Value(1)).current;
  const rippleOpacity1 = useRef(new Animated.Value(0.8)).current;
  const rippleAnim2 = useRef(new Animated.Value(1)).current;
  const rippleOpacity2 = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    if (visible && !isTriggered) {
      // Pulse animation for center badge
      const pulseLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.12,
            duration: 350,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 350,
            easing: Easing.in(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      );

      // Sonar ripple wave 1
      const rippleLoop1 = Animated.loop(
        Animated.parallel([
          Animated.timing(rippleAnim1, {
            toValue: 2.2,
            duration: 1000,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(rippleOpacity1, {
            toValue: 0,
            duration: 1000,
            useNativeDriver: true,
          }),
        ])
      );

      // Sonar ripple wave 2
      const rippleLoop2 = Animated.loop(
        Animated.sequence([
          Animated.delay(400),
          Animated.parallel([
            Animated.timing(rippleAnim2, {
              toValue: 2.5,
              duration: 1000,
              easing: Easing.out(Easing.ease),
              useNativeDriver: true,
            }),
            Animated.timing(rippleOpacity2, {
              toValue: 0,
              duration: 1000,
              useNativeDriver: true,
            }),
          ]),
        ])
      );

      pulseLoop.start();
      rippleLoop1.start();
      rippleLoop2.start();

      return () => {
        pulseLoop.stop();
        rippleLoop1.stop();
        rippleLoop2.stop();
        pulseAnim.setValue(1);
        rippleAnim1.setValue(1);
        rippleOpacity1.setValue(0.8);
        rippleAnim2.setValue(1);
        rippleOpacity2.setValue(0.6);
      };
    }
  }, [visible, isTriggered]);

  if (!visible) return null;

  const progressPercent = Math.min(100, Math.max(0, Math.round(progress * 100)));

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.contentCard}>
          {/* Radar Ripple Waves */}
          {!isTriggered && (
            <>
              <Animated.View
                style={[
                  styles.rippleRing,
                  {
                    transform: [{ scale: rippleAnim1 }],
                    opacity: rippleOpacity1,
                  },
                ]}
              />
              <Animated.View
                style={[
                  styles.rippleRing,
                  {
                    transform: [{ scale: rippleAnim2 }],
                    opacity: rippleOpacity2,
                  },
                ]}
              />
            </>
          )}

          {/* Center Glowing Badge */}
          <Animated.View
            style={[
              styles.centerBadge,
              isTriggered ? styles.centerBadgeSuccess : styles.centerBadgeActive,
              { transform: [{ scale: pulseAnim }] },
            ]}
          >
            <Text style={styles.badgeEmoji}>{isTriggered ? <AppIcon name="check-circle-outline" color="#16A34A" /> : <AppIcon name="alarm-light-outline" color="#DC2626" />}</Text>
            <Text style={styles.countdownNumber}>
              {isTriggered ? 'SOS' : Math.max(1, countdownSeconds)}
            </Text>
          </Animated.View>

          {/* Progress Bar */}
          {!isTriggered && (
            <View style={styles.progressBarTrack}>
              <View style={[styles.progressBarFill, { width: `${progressPercent}%` }]} />
            </View>
          )}

          {/* Information Texts */}
          <Text style={styles.titleText}>
            {isTriggered ? 'ĐÃ KÍCH HOẠT CẤP CỨU SOS!' : 'ĐANG KÍCH HOẠT SOS KHẨN CẤP'}
          </Text>

          <Text style={styles.descText}>
            {isTriggered
              ? 'Vị trí GPS đã được gửi đến người thân. Đang tự động kết nối cuộc gọi...'
              : `Giữ thêm ${countdownSeconds}s để tự động định vị & gọi điện khẩn cấp.`}
          </Text>

          {!isTriggered && (
            <View style={styles.cancelHintBox}>
              <Text style={styles.cancelHintText}><AppIcon name="hand-back-right-outline" /> Thả tay ra ngay để hủy</Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  contentCard: {
    width: '100%',
    maxWidth: 320,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  rippleRing: {
    position: 'absolute',
    top: 20,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(239, 68, 68, 0.35)',
    borderWidth: 2,
    borderColor: '#EF4444',
  },
  centerBadge: {
    width: 140,
    height: 140,
    borderRadius: 70,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.6,
    shadowRadius: 18,
    elevation: 12,
    borderWidth: 4,
    marginBottom: 28,
  },
  centerBadgeActive: {
    backgroundColor: '#DC2626',
    borderColor: '#FEE2E2',
  },
  centerBadgeSuccess: {
    backgroundColor: '#16A34A',
    borderColor: '#DCFCE7',
  },
  badgeEmoji: {
    fontSize: 42,
    marginBottom: 2,
  },
  countdownNumber: {
    fontSize: 26,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  progressBarTrack: {
    width: '80%',
    height: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 20,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#EF4444',
    borderRadius: 4,
  },
  titleText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 10,
    letterSpacing: 0.5,
  },
  descText: {
    fontSize: 14,
    color: '#E2E8F0',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  cancelHintBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  cancelHintText: {
    fontSize: 13,
    color: '#F8FAFC',
    fontWeight: '600',
  },
});

