import React, { useState, useEffect, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  SafeAreaView,
  Image,
  ScrollView,
} from 'react-native';
import { colors, typography, spacing, borderRadius } from '../../theme';
import { aiService } from '../../api/ai.service';
import { OCRResultData } from '../../types';
import { takePhotoWithCamera, pickPhotoFromGallery } from '../../utils/cameraHelper';

import { AppIcon, withIcons } from './AppIcon';
type DocHint = 'auto' | 'exam' | 'prescription' | 'lab_test' | 'discharge' | 'vaccination';
const DOC_HINTS: { key: DocHint; label: string; guide: string }[] = [
  { key: 'auto', label: '✨ Tự nhận diện', guide: 'giấy tờ y tế' },
  { key: 'exam', label: '📖 Phiếu khám', guide: 'phiếu khám / sổ khám' },
  { key: 'prescription', label: '💊 Đơn thuốc', guide: 'đơn thuốc' },
  { key: 'lab_test', label: '🧪 Xét nghiệm', guide: 'phiếu xét nghiệm' },
  { key: 'discharge', label: '🏥 Giấy ra viện', guide: 'giấy ra viện' },
  { key: 'vaccination', label: '💉 Phiếu tiêm', guide: 'phiếu tiêm chủng' },
];

interface MedicalDocumentCameraModalProps {
  visible: boolean;
  onClose: () => void;
  onScanCompleted: (data: OCRResultData) => void;
}

export const MedicalDocumentCameraModal: React.FC<MedicalDocumentCameraModalProps> = ({
  visible,
  onClose,
  onScanCompleted,
}) => {
  const [flashOn, setFlashOn] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewImageUri, setPreviewImageUri] = useState<string | null>(null);
  const [documentType, setDocumentType] = useState<DocHint>('auto');
  const autoLaunchedRef = useRef(false);

  // Tự động mở thẳng máy ảnh khi người dùng bấm chức năng chụp ảnh hồ sơ
  useEffect(() => {
    if (visible && !autoLaunchedRef.current) {
      autoLaunchedRef.current = true;
      setPreviewImageUri(null);
      setIsProcessing(false);
      // Mở thẳng camera hệ thống ngay lập tức (không dừng ở màn hình trung gian)
      const timer = setTimeout(() => {
        handleCameraCapture();
      }, 150);
      return () => clearTimeout(timer);
    }
    if (!visible) {
      autoLaunchedRef.current = false;
      setPreviewImageUri(null);
      setIsProcessing(false);
    }
  }, [visible]);

  // Chụp ảnh trực tiếp từ Camera của điện thoại (hỗ trợ cả Native Expo Go và Mobile Web)
  const handleCameraCapture = async () => {
    try {
      const photo = await takePhotoWithCamera();
      if (!photo) return;

      setPreviewImageUri(photo.uri);
      await executeOcrAnalysis(photo.base64, documentType, photo.uri);
    } catch (e: any) {
      console.warn('Lỗi mở camera:', e);
      Alert.alert(
        'Không thể mở Camera',
        e?.message || 'Thiết bị không hỗ trợ Camera hoặc xảy ra lỗi khi mở máy ảnh.'
      );
    }
  };

  // Chọn ảnh từ Thư viện ảnh (Gallery / Album)
  const handleGalleryPick = async () => {
    try {
      const photo = await pickPhotoFromGallery();
      if (!photo) return;

      setPreviewImageUri(photo.uri);
      await executeOcrAnalysis(photo.base64, documentType, photo.uri);
    } catch (e: any) {
      console.warn('Lỗi mở thư viện:', e);
      Alert.alert('Không thể mở Thư viện', e?.message || 'Xảy ra lỗi khi mở bộ sưu tập ảnh.');
    }
  };

  // Chạy thử với dữ liệu mẫu (cho trường hợp không có sẵn hồ sơ giấy gần đó)
  const handleSimulatedDemo = async (sampleType: DocHint) => {
    setPreviewImageUri(null);
    await executeOcrAnalysis(null, sampleType);
  };

  // Gửi ảnh Base64 lên AI Gemini Multimodal OCR
  const executeOcrAnalysis = async (base64Data?: string | null, docType: DocHint = 'auto', imageUri?: string) => {
    setIsProcessing(true);
    try {
      const result = await aiService.ocrScanDocument({
        documentType: docType as any,
        imageBase64: base64Data ? `data:image/jpeg;base64,${base64Data}` : undefined,
      });

      setIsProcessing(false);
      setPreviewImageUri(null);
      onClose();
      // Chuyển dữ liệu bóc tách sang form xác nhận bệnh án
      onScanCompleted({ ...result, scannedImageUri: imageUri });
    } catch (err: any) {
      setIsProcessing(false);
      Alert.alert(
        'Lỗi nhận diện tài liệu',
        err?.response?.data?.message || err.message || 'Không thể trích xuất văn bản từ ảnh chụp.'
      );
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={styles.safeContainer}>
        {/* Top Header */}
        <View style={styles.topHeader}>
          <TouchableOpacity
            onPress={() => {
              setPreviewImageUri(null);
              onClose();
            }}
            style={styles.iconBtn}
          >
            <Text style={styles.backArrow}>‹</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Chụp ảnh bệnh án (AI OCR)</Text>
          <TouchableOpacity
            onPress={() => setFlashOn(!flashOn)}
            style={[styles.iconBtn, flashOn && styles.iconBtnActive]}
          >
            <Text style={styles.iconSymbol}>{flashOn ? <AppIcon name="lightning-bolt-outline" /> : <AppIcon name="lightbulb-on-outline" />}</Text>
          </TouchableOpacity>
        </View>

        {/* Loại giấy tờ: mặc định để AI tự nhận diện */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.docTypeRow}>
          {DOC_HINTS.map((d) => (
            <TouchableOpacity
              key={d.key}
              style={[styles.docTypeTab, documentType === d.key && styles.docTypeTabActive]}
              onPress={() => setDocumentType(d.key)}
            >
              <Text style={[styles.docTypeText, documentType === d.key && styles.docTypeTextActive]}>{withIcons(d.label)}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Camera Viewport with Rectangular Document Frame */}
        <View style={styles.cameraViewport}>
          {isProcessing ? (
            <View style={styles.processingCard}>
              {previewImageUri ? (
                <Image source={{ uri: previewImageUri }} style={styles.previewThumbnail} />
              ) : null}
              <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: spacing.sm }} />
              <Text style={styles.processingTitle}>Đang nhận diện bệnh án...</Text>
              <Text style={styles.processingSub}>
                AI đang nhận diện loại giấy tờ và đọc các trường tương ứng (chẩn đoán, thuốc, chỉ số xét nghiệm, ngày hẹn...).
              </Text>
            </View>
          ) : (
            <View style={styles.documentFrame}>
              {/* 4 Emerald Green Corner Guides */}
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />

              {previewImageUri ? (
                <Image source={{ uri: previewImageUri }} style={styles.capturedPhotoPreview} />
              ) : (
                /* Document Placeholder Lines */
                <View style={styles.docPreviewPlaceholder}>
                  <View style={styles.docLineHeader} />
                  <View style={styles.docLine} />
                  <View style={styles.docLine} />
                  <View style={[styles.docLine, { width: '60%' }]} />
                  <View style={[styles.docLine, { marginTop: spacing.md }]} />
                  <View style={[styles.docLine, { width: '80%' }]} />
                </View>
              )}

              <Text style={styles.guideText}>
                {previewImageUri
                  ? 'Đang chuẩn bị gửi ảnh lên AI...'
                  : `Căn chỉnh ${DOC_HINTS.find((d) => d.key === documentType)?.guide || 'giấy tờ'} vào trong khung hình`}
              </Text>
            </View>
          )}

          {/* Bottom Shutter & Gallery Controls */}
          {!isProcessing ? (
            <View style={styles.bottomSection}>
              <View style={styles.bottomControls}>
                <TouchableOpacity
                  style={styles.galleryBtn}
                  onPress={handleGalleryPick}
                  activeOpacity={0.7}
                >
                  <AppIcon name="image-outline" style={styles.galleryIcon} standalone />
                  <Text style={styles.galleryLabel}>Thư viện ảnh</Text>
                </TouchableOpacity>

                {/* Main Camera Shutter Button */}
                <TouchableOpacity
                  style={styles.shutterButton}
                  onPress={handleCameraCapture}
                  activeOpacity={0.8}
                >
                  <View style={styles.shutterInner} />
                </TouchableOpacity>

                {/* Simulated Quick Test Button */}
                <TouchableOpacity
                  style={styles.galleryBtn}
                  onPress={() => handleSimulatedDemo(documentType)}
                  activeOpacity={0.7}
                >
                  <AppIcon name="star-four-points-outline" style={styles.galleryIcon} standalone />
                  <Text style={styles.galleryLabel}>Dùng mẫu thử</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.shutterHint}>
                Bấm nút tròn ở giữa để chụp ảnh trực tiếp từ Camera điện thoại
              </Text>
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safeContainer: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: '#0F172A',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1E293B',
  },
  iconBtnActive: {
    backgroundColor: colors.primary,
  },
  backArrow: {
    color: '#FFFFFF',
    fontSize: 28,
    lineHeight: 28,
  },
  headerTitle: {
    ...typography.h2,
    color: '#FFFFFF',
    fontSize: 18,
  },
  iconSymbol: {
    fontSize: 18,
  },
  docTypeRow: {
    flexDirection: 'row',
    marginHorizontal: spacing.md,
    marginVertical: spacing.sm,
    backgroundColor: '#1E293B',
    borderRadius: borderRadius.md,
    padding: 3,
  },
  docTypeTab: {
    paddingHorizontal: 12,
    paddingVertical: spacing.xs + 2,
    alignItems: 'center',
    borderRadius: borderRadius.sm,
  },
  docTypeTabActive: {
    backgroundColor: colors.primary,
  },
  docTypeText: {
    ...typography.caption,
    color: '#94A3B8',
    fontWeight: '600',
  },
  docTypeTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  cameraViewport: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
  },
  documentFrame: {
    width: '85%',
    height: '68%',
    position: 'relative',
    backgroundColor: 'rgba(30, 41, 59, 0.4)',
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  corner: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderColor: colors.primary,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 10,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 10,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 10,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 10,
  },
  docPreviewPlaceholder: {
    width: '80%',
    padding: spacing.md,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
  },
  docLineHeader: {
    width: '40%',
    height: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: 5,
    marginBottom: spacing.md,
    alignSelf: 'center',
  },
  docLine: {
    width: '100%',
    height: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 3,
    marginBottom: spacing.xs + 2,
  },
  guideText: {
    ...typography.caption,
    color: '#E2E8F0',
    textAlign: 'center',
    paddingHorizontal: spacing.sm,
    lineHeight: 18,
  },
  processingCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.xl,
    marginHorizontal: spacing.lg,
    alignItems: 'center',
    marginTop: '30%',
  },
  processingTitle: {
    ...typography.h2,
    color: colors.primary,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  processingSub: {
    ...typography.bodyRegular,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  previewThumbnail: {
    width: 120,
    height: 120,
    borderRadius: borderRadius.lg,
    borderWidth: 2,
    borderColor: colors.primary,
    marginBottom: spacing.xs,
  },
  capturedPhotoPreview: {
    width: '100%',
    height: '100%',
    borderRadius: borderRadius.lg,
    resizeMode: 'cover',
  },
  bottomSection: {
    width: '100%',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  bottomControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    width: '100%',
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.sm,
  },
  galleryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 80,
  },
  galleryIcon: {
    fontSize: 26,
    marginBottom: 4,
  },
  galleryLabel: {
    ...typography.caption,
    color: '#94A3B8',
    fontSize: 11,
    textAlign: 'center',
  },
  shutterButton: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.primary,
  },
  shutterHint: {
    ...typography.caption,
    color: '#94A3B8',
    fontSize: 11,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
});
