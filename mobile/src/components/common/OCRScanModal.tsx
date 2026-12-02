import React, { useState, useEffect, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  ScrollView,
  ActivityIndicator,
  Alert,
  Image,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { Button } from './Button';
import { aiService } from '../../api/ai.service';
import { OCRResultData } from '../../types';

import { AppIcon } from './AppIcon';
interface OCRScanModalProps {
  visible: boolean;
  onClose: () => void;
  onApplyData: (data: OCRResultData) => void;
}

export const OCRScanModal: React.FC<OCRScanModalProps> = ({
  visible,
  onClose,
  onApplyData,
}) => {
  const [loading, setLoading] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<OCRResultData | null>(null);
  const autoLaunchedRef = useRef(false);

  // Tự động mở thẳng máy ảnh khi modal quét được mở
  useEffect(() => {
    if (visible && !autoLaunchedRef.current) {
      autoLaunchedRef.current = true;
      setPreviewImage(null);
      setScanResult(null);
      const timer = setTimeout(() => {
        handleCameraCapture();
      }, 150);
      return () => clearTimeout(timer);
    }
    if (!visible) {
      autoLaunchedRef.current = false;
      setPreviewImage(null);
      setScanResult(null);
    }
  }, [visible]);

  // Chụp ảnh trực tiếp từ camera điện thoại
  const handleCameraCapture = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Quyền máy ảnh',
          'Vui lòng cấp quyền Camera trong Cài đặt để ứng dụng có thể chụp ảnh tài liệu y tế.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.5,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setPreviewImage(asset.uri);
        await processOcr(asset.base64);
      }
    } catch (e: any) {
      console.warn('Lỗi mở camera:', e);
      Alert.alert('Không thể mở Camera', e?.message || 'Xảy ra lỗi khi mở máy ảnh.');
    }
  };

  // Chọn ảnh từ thư viện
  const handleGalleryPick = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Quyền thư viện',
          'Vui lòng cấp quyền truy cập ảnh để chọn hình chụp bệnh án.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.5,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setPreviewImage(asset.uri);
        await processOcr(asset.base64);
      }
    } catch (e: any) {
      console.warn('Lỗi mở thư viện:', e);
      Alert.alert('Không thể mở Thư viện', e?.message || 'Xảy ra lỗi khi mở thư viện ảnh.');
    }
  };

  // Xử lý trích xuất văn bản AI OCR
  const processOcr = async (base64Data?: string | null, sampleType: 'prescription' | 'lab_report' | 'exam_book' = 'prescription') => {
    setLoading(true);
    setScanResult(null);
    try {
      const result = await aiService.ocrScanDocument({
        documentType: sampleType,
        imageBase64: base64Data ? `data:image/jpeg;base64,${base64Data}` : 'simulated_ocr_base64_data',
      });
      setScanResult(result);
    } catch (err: any) {
      Alert.alert('Lỗi AI OCR', err?.response?.data?.message || err.message || 'Không thể trích xuất dữ liệu từ hình ảnh');
    } finally {
      setLoading(false);
    }
  };

  const handleSimulatedScan = async (sampleType: 'prescription' | 'lab_report' | 'exam_book') => {
    setPreviewImage(null);
    await processOcr(null, sampleType);
  };

  const handleApply = () => {
    if (scanResult) {
      onApplyData(scanResult);
      setScanResult(null);
      setPreviewImage(null);
      onClose();
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <TouchableOpacity
        style={styles.overlay}
        activeOpacity={1}
        onPress={() => {
          setPreviewImage(null);
          setScanResult(null);
          onClose();
        }}
      >
        <TouchableWithoutFeedback>
          <View style={styles.modalContent}>
            <View style={styles.header}>
              <Text style={styles.title}>Quét tài liệu y tế bằng AI (OCR)</Text>
              <TouchableOpacity
                onPress={() => {
                  setPreviewImage(null);
                  setScanResult(null);
                  onClose();
                }}
                style={styles.closeBtn}
              >
                <AppIcon name="close" style={styles.closeText} standalone />
              </TouchableOpacity>
            </View>

          <Text style={styles.description}>
            Chụp trực tiếp bằng Camera hoặc tải ảnh từ Thư viện. AI Multimodal sẽ tự động phân tích và trích xuất dữ liệu chuẩn hóa.
          </Text>

          {!scanResult && !loading && (
            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              {/* Camera & Gallery Action Buttons */}
              <View style={styles.cameraActionRow}>
                <TouchableOpacity
                  style={[styles.primaryActionCard, { marginRight: spacing.xs }]}
                  onPress={handleCameraCapture}
                  activeOpacity={0.8}
                >
                  <AppIcon name="camera-outline" style={styles.actionCardIcon} standalone />
                  <Text style={styles.actionCardTitle}>Chụp Camera</Text>
                  <Text style={styles.actionCardSub}>Mở máy ảnh điện thoại</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.primaryActionCard, { marginLeft: spacing.xs }]}
                  onPress={handleGalleryPick}
                  activeOpacity={0.8}
                >
                  <AppIcon name="image-outline" style={styles.actionCardIcon} standalone />
                  <Text style={styles.actionCardTitle}>Từ thư viện</Text>
                  <Text style={styles.actionCardSub}>Chọn ảnh đã lưu</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.sampleSection}>
                <Text style={styles.sectionTitle}>Hoặc chọn tài liệu mẫu để thử nghiệm nhanh:</Text>
                
                <TouchableOpacity
                  style={styles.sampleBtn}
                  onPress={() => handleSimulatedScan('prescription')}
                >
                  <AppIcon name="pill" style={styles.sampleIcon} standalone />
                  <View style={styles.sampleInfo}>
                    <Text style={styles.sampleTitle}>Quét Đơn thuốc & Liều dùng</Text>
                    <Text style={styles.sampleSub}>Tự động nhận diện tên thuốc, liều lượng, cách dùng</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.sampleBtn}
                  onPress={() => handleSimulatedScan('lab_report')}
                >
                  <AppIcon name="test-tube" style={styles.sampleIcon} standalone />
                  <View style={styles.sampleInfo}>
                    <Text style={styles.sampleTitle}>Quét Phiếu xét nghiệm</Text>
                    <Text style={styles.sampleSub}>Tự động đọc chỉ số ALT, AST, Glucose, Uric Acid...</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.sampleBtn}
                  onPress={() => handleSimulatedScan('exam_book')}
                >
                  <AppIcon name="book-open-page-variant-outline" style={styles.sampleIcon} standalone />
                  <View style={styles.sampleInfo}>
                    <Text style={styles.sampleTitle}>Quét Sổ khám bệnh & Chẩn đoán</Text>
                    <Text style={styles.sampleSub}>Nhận diện bệnh viện, ngày khám, chẩn đoán sơ bộ</Text>
                  </View>
                </TouchableOpacity>
              </View>
            </ScrollView>
          )}

          {loading && (
            <View style={styles.loadingBox}>
              {previewImage ? (
                <Image source={{ uri: previewImage }} style={styles.loadingImagePreview} />
              ) : null}
              <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: spacing.sm }} />
              <Text style={styles.loadingText}>AI Multimodal đang phân tích hình ảnh...</Text>
            </View>
          )}

          {scanResult && !loading && (
            <ScrollView style={styles.resultContainer}>
              <Text style={styles.resultHeader}><AppIcon name="star-four-points-outline" /> Kết quả trích xuất AI:</Text>
              
              <View style={styles.fieldRow}>
                <Text style={styles.fieldLabel}>Bệnh viện / Cơ sở:</Text>
                <Text style={styles.fieldValue}>{scanResult.medicalFacility || 'Chưa nhận diện'}</Text>
              </View>

              <View style={styles.fieldRow}>
                <Text style={styles.fieldLabel}>Lý do khám / Chẩn đoán:</Text>
                <Text style={styles.fieldValue}>{scanResult.preliminaryDiagnosis || scanResult.reasonForVisit || 'Chưa nhận diện'}</Text>
              </View>

              <View style={styles.fieldRow}>
                <Text style={styles.fieldLabel}>Kết luận bác sĩ:</Text>
                <Text style={styles.fieldValue}>{scanResult.doctorConclusion || 'Chưa nhận diện'}</Text>
              </View>

              {scanResult.medications && scanResult.medications.length > 0 && (
                <View style={styles.medSection}>
                  <Text style={styles.medTitle}>Danh sách thuốc nhận diện được ({scanResult.medications.length}):</Text>
                  {scanResult.medications.map((m, idx) => (
                    <View key={idx} style={styles.medCard}>
                      <Text style={styles.medName}>• {m.name} ({m.dosage})</Text>
                      <Text style={styles.medDesc}>Cách dùng: {m.frequency}</Text>
                    </View>
                  ))}
                </View>
              )}

              <View style={styles.actionRow}>
                <Button
                  title="Thử quét lại"
                  variant="outline"
                  onPress={() => setScanResult(null)}
                  style={{ flex: 1, marginRight: spacing.xs }}
                />
                <Button
                  title="Nhập vào bệnh án"
                  onPress={handleApply}
                  style={{ flex: 1, marginLeft: spacing.xs }}
                />
              </View>
            </ScrollView>
          )}
        </View>
        </TouchableWithoutFeedback>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    padding: spacing.md,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  title: {
    ...typography.h3,
    color: colors.primary,
  },
  closeBtn: {
    padding: spacing.xs,
  },
  closeText: {
    fontSize: 20,
    color: colors.textSecondary,
  },
  description: {
    ...typography.caption,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  sampleSection: {
    marginVertical: spacing.sm,
  },
  sectionTitle: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  sampleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    padding: spacing.sm + 4,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sampleIcon: {
    fontSize: 24,
    marginRight: spacing.sm,
  },
  sampleInfo: {
    flex: 1,
  },
  sampleTitle: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  sampleSub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  cameraActionRow: {
    flexDirection: 'row',
    marginBottom: spacing.md,
  },
  primaryActionCard: {
    flex: 1,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    alignItems: 'center',
  },
  actionCardIcon: {
    fontSize: 32,
    marginBottom: 4,
  },
  actionCardTitle: {
    ...typography.bodyBold,
    color: colors.primaryDark,
    fontSize: 14,
  },
  actionCardSub: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  loadingBox: {
    padding: spacing.lg,
    alignItems: 'center',
  },
  loadingImagePreview: {
    width: 140,
    height: 140,
    borderRadius: borderRadius.lg,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  loadingText: {
    ...typography.body,
    color: colors.textPrimary,
    marginTop: spacing.md,
  },
  resultContainer: {
    maxHeight: 350,
  },
  resultHeader: {
    ...typography.h4,
    color: colors.secondary,
    marginBottom: spacing.sm,
  },
  fieldRow: {
    marginBottom: spacing.xs + 2,
    backgroundColor: colors.background,
    padding: spacing.xs + 4,
    borderRadius: borderRadius.md,
  },
  fieldLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  fieldValue: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  medSection: {
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  medTitle: {
    ...typography.bodyBold,
    color: colors.primary,
    marginBottom: spacing.xs,
  },
  medCard: {
    backgroundColor: colors.primaryLight,
    padding: spacing.xs + 4,
    borderRadius: borderRadius.md,
    marginBottom: 4,
  },
  medName: {
    ...typography.bodyBold,
    color: colors.primaryDark,
  },
  medDesc: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  actionRow: {
    flexDirection: 'row',
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
});
