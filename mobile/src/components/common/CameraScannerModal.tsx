import React, { useState, useEffect, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  SafeAreaView,
  ActivityIndicator,
  Image,
  Animated,
  Easing,
  Platform,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { colors, typography, spacing, borderRadius } from '../../theme';
import { Button } from './Button';
import {
  pickPhotoFromGallery,
  scanQRFromImageUri,
  extractInviteCodeFromRaw,
} from '../../utils/cameraHelper';

import { AppIcon } from './AppIcon';
interface CameraScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onCodeScanned: (code: string) => Promise<void>;
}

export const CameraScannerModal: React.FC<CameraScannerModalProps> = ({
  visible,
  onClose,
  onCodeScanned,
}) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [flashOn, setFlashOn] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [activeTab, setActiveTab] = useState<'camera' | 'manual'>('camera');
  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const hasScannedRef = useRef(false);
  const scanLineAnim = useRef(new Animated.Value(0)).current;

  // Xin quyền camera ngay khi mở modal giống Zalo & reset trạng thái quét
  useEffect(() => {
    if (visible) {
      hasScannedRef.current = false;
      setCapturedUri(null);
      setIsScanning(false);
      setFlashOn(false);
      setActiveTab('camera');
      if (!permission?.granted) {
        requestPermission().catch(() => {});
      }
    }
  }, [visible]);

  // Hiệu ứng tia laser quét liên tục trong khung QR giống Zalo
  useEffect(() => {
    if (!visible || activeTab !== 'camera') return;
    scanLineAnim.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanLineAnim, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(scanLineAnim, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [visible, activeTab]);

  // Xử lý mã quét thành công
  const handleCodeSuccess = async (code: string) => {
    const cleanCode = extractInviteCodeFromRaw(code);
    if (!cleanCode) {
      hasScannedRef.current = false;
      Alert.alert('Không nhận diện được', 'Không tìm thấy mã gia đình hợp lệ trong mã QR.');
      return;
    }

    try {
      setIsScanning(true);
      await onCodeScanned(cleanCode);
      setCapturedUri(null);
      setManualCode('');
      onClose();
    } catch (e: any) {
      hasScannedRef.current = false;
      Alert.alert(
        'Lỗi tham gia nhóm',
        e?.response?.data?.message || e.message || 'Mã mời gia đình không hợp lệ hoặc đã hết hạn.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  // Callback quét QR trực tiếp từ luồng Camera live (Zalo-style)
  const handleBarCodeScanned = ({ data }: { data: string }) => {
    if (hasScannedRef.current || isScanning || !data) return;
    hasScannedRef.current = true;
    handleCodeSuccess(data);
  };

  // Chọn ảnh QR từ Album / Thư viện ảnh
  const handlePickFromGallery = async () => {
    setIsScanning(true);
    try {
      const photo = await pickPhotoFromGallery();
      if (!photo) {
        setIsScanning(false);
        return;
      }

      setCapturedUri(photo.uri);
      const detectedCode = await scanQRFromImageUri(photo.uri, photo.base64);
      if (detectedCode) {
        await handleCodeSuccess(detectedCode);
        return;
      }

      setIsScanning(false);
      setCapturedUri(null);
      Alert.alert(
        'Không nhận diện được mã QR',
        'Ảnh được chọn không chứa mã QR hợp lệ hoặc ảnh bị mờ. Vui lòng chọn ảnh khác rõ nét hơn hoặc nhập mã thủ công.',
        [
          { text: 'Thử lại', onPress: () => {} },
          { text: 'Nhập mã thủ công', onPress: () => setActiveTab('manual') },
        ]
      );
    } catch (e: any) {
      setIsScanning(false);
      setCapturedUri(null);
      Alert.alert('Lỗi chọn ảnh', e?.message || 'Không thể đọc ảnh từ thư viện.');
    }
  };

  const handleManualSubmit = () => {
    if (!manualCode.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập mã gia đình (ví dụ: FH8888).');
      return;
    }
    handleCodeSuccess(manualCode.trim());
  };

  const laserTranslateY = scanLineAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [12, 224],
  });

  const renderCameraBody = () => {
    if (capturedUri) {
      return (
        <View style={styles.liveCameraContainer}>
          <Image source={{ uri: capturedUri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
          <View style={styles.processingOverlay}>
            <ActivityIndicator size="large" color="#38BDF8" />
            <Text style={styles.processingText}>Đang giải mã QR từ ảnh...</Text>
          </View>
        </View>
      );
    }

    if (!permission) {
      return (
        <View style={styles.permissionBox}>
          <ActivityIndicator size="large" color="#38BDF8" />
          <Text style={styles.permissionText}>Đang khởi tạo Camera...</Text>
        </View>
      );
    }

    if (!permission.granted) {
      return (
        <View style={styles.permissionBox}>
          <AppIcon name="camera-outline" style={{ fontSize: 48, marginBottom: 12 }} standalone />
          <Text style={styles.permissionTitle}>Cần quyền truy cập Camera</Text>
          <Text style={styles.permissionText}>
            Cho phép ứng dụng sử dụng Camera để quét mã QR nhóm gia đình tự động như Zalo.
          </Text>
          <Button
            title="Cấp quyền Camera ngay"
            onPress={() => requestPermission()}
            style={{ marginTop: 16, minWidth: 220 }}
          />
          <TouchableOpacity style={styles.altActionLink} onPress={handlePickFromGallery}>
            <Text style={styles.altActionLinkText}><AppIcon name="image-outline" /> Hoặc chọn ảnh QR từ thư viện</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.altActionLink} onPress={() => setActiveTab('manual')}>
            <Text style={styles.altActionLinkText}>⌨️ Nhập mã mời thủ công</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.liveCameraContainer}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={flashOn}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={handleBarCodeScanned}
        />

        {/* Lớp phủ tối xung quanh khung quét kiểu Zalo */}
        <View style={styles.zaloOverlay} pointerEvents="box-none">
          <View style={styles.zaloTopMask}>
            <Text style={styles.zaloHintTitle}>Quét mã QR nhóm gia đình</Text>
            <Text style={styles.zaloHintSub}>
              Đưa mã QR vào giữa khung, hệ thống sẽ tự động nhận diện và vào nhóm
            </Text>
          </View>

          <View style={styles.zaloMiddleRow}>
            <View style={styles.zaloSideMask} />
            <View style={styles.zaloScanBox}>
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />

              <Animated.View
                style={[styles.zaloLaserLine, { transform: [{ translateY: laserTranslateY }] }]}
              />

              {isScanning && (
                <View style={styles.scanningBadge}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.scanningBadgeText}>Đang tham gia nhóm...</Text>
                </View>
              )}
            </View>
            <View style={styles.zaloSideMask} />
          </View>

          <View style={styles.zaloBottomMask}>
            <View style={styles.zaloBottomActions}>
              {Platform.OS !== 'web' && (
                <TouchableOpacity
                  style={[styles.zaloActionBtn, flashOn && styles.zaloActionBtnActive]}
                  onPress={() => setFlashOn((prev) => !prev)}
                >
                  <View style={styles.zaloActionCircle}>
                    <Text style={styles.zaloActionIcon}>{flashOn ? <AppIcon name="lightning-bolt-outline" /> : <AppIcon name="flashlight" />}</Text>
                  </View>
                  <Text style={styles.zaloActionLabel}>{flashOn ? 'Tắt đèn' : 'Đèn pin'}</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity style={styles.zaloActionBtn} onPress={handlePickFromGallery}>
                <View style={styles.zaloActionCircle}>
                  <AppIcon name="image-outline" style={styles.zaloActionIcon} standalone />
                </View>
                <Text style={styles.zaloActionLabel}>Ảnh có sẵn</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.zaloActionBtn} onPress={() => setActiveTab('manual')}>
                <View style={styles.zaloActionCircle}>
                  <Text style={styles.zaloActionIcon}>⌨️</Text>
                </View>
                <Text style={styles.zaloActionLabel}>Nhập mã</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        {/* Header Bar */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}><AppIcon name="close" /> Đóng</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Quét mã QR nhóm</Text>
          <View style={{ width: 70 }} />
        </View>

        {/* Tab Switcher */}
        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'camera' && styles.tabBtnActive]}
            onPress={() => setActiveTab('camera')}
          >
            <Text style={[styles.tabText, activeTab === 'camera' && styles.tabTextActive]}>
              <AppIcon name="camera-outline" /> Quét QR trực tiếp
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'manual' && styles.tabBtnActive]}
            onPress={() => setActiveTab('manual')}
          >
            <Text style={[styles.tabText, activeTab === 'manual' && styles.tabTextActive]}>
              ⌨️ Nhập mã thủ công
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'camera' ? (
          renderCameraBody()
        ) : (
          <View style={styles.manualContainer}>
            <Text style={styles.manualTitle}>Nhập mã gia đình trực tiếp</Text>
            <Text style={styles.manualSub}>
              Mã mời gồm 6 - 8 ký tự được chia sẻ bởi Trưởng nhóm gia đình khi mời bạn tham gia.
            </Text>

            <TextInput
              style={styles.manualInput}
              placeholder="Nhập mã mời gia đình (VD: FH8888)"
              placeholderTextColor="#94A3B8"
              value={manualCode}
              onChangeText={setManualCode}
              autoCapitalize="characters"
              maxLength={10}
            />

            <Button
              title="Xác nhận & Gia nhập"
              onPress={handleManualSubmit}
              loading={isScanning}
              style={{ marginTop: spacing.lg }}
            />
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
};

const SCAN_BOX_SIZE = 240;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B1120',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    backgroundColor: '#0B1120',
  },
  closeBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  closeText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  headerTitle: {
    ...typography.h4,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    marginHorizontal: spacing.md,
    marginBottom: spacing.xs,
    borderRadius: borderRadius.md,
    padding: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: borderRadius.sm,
  },
  tabBtnActive: {
    backgroundColor: '#0284C7',
  },
  tabText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  liveCameraContainer: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#000000',
  },
  zaloOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'space-between',
  },
  zaloTopMask: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingBottom: 24,
  },
  zaloHintTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  zaloHintSub: {
    color: '#CBD5E1',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  zaloMiddleRow: {
    flexDirection: 'row',
    height: SCAN_BOX_SIZE,
  },
  zaloSideMask: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
  },
  zaloScanBox: {
    width: SCAN_BOX_SIZE,
    height: SCAN_BOX_SIZE,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  corner: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderColor: '#38BDF8',
    borderWidth: 4,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderTopLeftRadius: 12,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderLeftWidth: 0,
    borderBottomWidth: 0,
    borderTopRightRadius: 12,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderRightWidth: 0,
    borderTopWidth: 0,
    borderBottomLeftRadius: 12,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderLeftWidth: 0,
    borderTopWidth: 0,
    borderBottomRightRadius: 12,
  },
  zaloLaserLine: {
    position: 'absolute',
    top: 0,
    left: 10,
    right: 10,
    height: 2.5,
    backgroundColor: '#38BDF8',
    shadowColor: '#38BDF8',
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 6,
  },
  scanningBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  scanningBadgeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  zaloBottomMask: {
    flex: 1.2,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  zaloBottomActions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 32,
  },
  zaloActionBtn: {
    alignItems: 'center',
  },
  zaloActionBtnActive: {
    opacity: 1,
  },
  zaloActionCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    marginBottom: 6,
  },
  zaloActionIcon: {
    fontSize: 22,
  },
  zaloActionLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  permissionBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  permissionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  permissionText: {
    color: '#CBD5E1',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
  },
  altActionLink: {
    marginTop: 18,
    paddingVertical: 6,
  },
  altActionLinkText: {
    color: '#38BDF8',
    fontSize: 14,
    fontWeight: '600',
  },
  processingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  processingText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    marginTop: 12,
  },
  manualContainer: {
    flex: 1,
    backgroundColor: colors.surface,
    padding: spacing.xl,
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    marginTop: spacing.md,
  },
  manualTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  manualSub: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginBottom: spacing.lg,
    lineHeight: 20,
  },
  manualInput: {
    backgroundColor: colors.background,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 3,
    textAlign: 'center',
    color: colors.textPrimary,
  },
});
