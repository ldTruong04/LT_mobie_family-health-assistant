import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  ScrollView,
  Alert,
  Platform,
  TouchableWithoutFeedback,
} from 'react-native';
import { aiAutomationService, ParsedHealthLogResult } from '../../api/aiAutomation.service';
import { vitalsService } from '../../api/vitals.service';
import { useToast } from '../../context/ToastContext';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { takePhotoWithCamera, pickPhotoFromGallery } from '../../utils/cameraHelper';
import {
  useAudioRecorder,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  readAudioUriAsBase64,
} from '../../utils/audioRecorder';

import { AppIcon, withIcons } from '../common/AppIcon';
interface VoiceHealthLoggerModalProps {
  visible: boolean;
  onClose: () => void;
  memberId?: string;
  memberName?: string;
  onSuccess?: () => void;
}

const SAMPLE_PROMPTS = [
  'Huyết áp sáng nay 125/78 tim 72',
  'Đường huyết trước ăn sáng 5.6 mmol/L',
  'Nhiệt độ chiều nay sốt 38.2 độ C',
  'Huyết áp cao 145/95 tim đập nhanh 92',
  'Cân nặng 64.5 kg, chiều cao 168 cm',
  'Đã uống thuốc Amlodipine 5mg sau ăn sáng',
];

export const VoiceHealthLoggerModal: React.FC<VoiceHealthLoggerModalProps> = ({
  visible,
  onClose,
  memberId,
  memberName,
  onSuccess,
}) => {
  const { showSuccess, showError, showWarning } = useToast();
  const [inputText, setInputText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [parsedResult, setParsedResult] = useState<ParsedHealthLogResult | null>(null);
  const inputRef = useRef<any>(null);

  const handleQuickPromptSelect = (prompt: string) => {
    setInputText(prompt);
    handleParseText(prompt);
  };

  const clearRecordTimer = () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  };

  // Dừng ghi âm, gửi đoạn ghi âm cho AI vừa chép lời vừa bóc tách chỉ số
  const stopRecordingAndParse = async () => {
    clearRecordTimer();
    setIsRecording(false);
    setAnalyzing(true);
    setParsedResult(null);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
      const audio = recorder.uri ? await readAudioUriAsBase64(recorder.uri) : null;
      if (!audio) {
        showError('Không đọc được đoạn ghi âm. Vui lòng thử lại.');
        return;
      }
      const result = await aiAutomationService.parseAudioHealthLog(audio.base64, audio.mimeType, memberId);
      if (result.transcript) setInputText(result.transcript);
      setParsedResult(result);
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Không nhận diện được giọng nói. Vui lòng thử lại.');
    } finally {
      setAnalyzing(false);
      setRecordSeconds(0);
    }
  };

  // Chạm để bắt đầu ghi âm ngay trong ứng dụng, chạm lần nữa để dừng; tự dừng sau 60 giây
  const toggleVoiceInput = async () => {
    if (analyzing) return;
    if (isRecording) {
      await stopRecordingAndParse();
      return;
    }
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Cần quyền micro', 'Vui lòng cho phép ứng dụng dùng micro trong phần cài đặt để nhập chỉ số bằng giọng nói.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecordSeconds(0);
      setIsRecording(true);
      recordTimerRef.current = setInterval(() => setRecordSeconds((sec) => sec + 1), 1000);
    } catch (err) {
      console.warn('Không bắt đầu ghi âm được:', err);
      clearRecordTimer();
      setIsRecording(false);
      showError('Không mở được micro. Vui lòng kiểm tra quyền micro của thiết bị.');
    }
  };

  useEffect(() => {
    if (isRecording && recordSeconds >= 60) {
      stopRecordingAndParse();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordSeconds, isRecording]);

  useEffect(() => () => clearRecordTimer(), []);

  const handleParseText = async (textToParse?: string) => {
    const query = (textToParse ?? inputText).trim();
    if (!query) {
      showWarning('Vui lòng nhập hoặc nói câu mô tả chỉ số sức khỏe.');
      return;
    }

    setAnalyzing(true);
    setParsedResult(null);

    try {
      const result = await aiAutomationService.parseVoiceOrTextHealthLog(query, memberId);
      setParsedResult(result);
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Không thể trích xuất chỉ số từ văn bản.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCaptureMeterCamera = async () => {
    try {
      const photo = await takePhotoWithCamera();
      if (!photo || !photo.base64) return;
      await processMeterImage(photo.base64);
    } catch (e: any) {
      showError('Không thể mở Camera chụp máy đo: ' + (e?.message || 'Lỗi không xác định'));
    }
  };

  const handlePickMeterGallery = async () => {
    try {
      const photo = await pickPhotoFromGallery();
      if (!photo || !photo.base64) return;
      await processMeterImage(photo.base64);
    } catch (e: any) {
      showError('Không thể mở thư viện ảnh: ' + (e?.message || 'Lỗi không xác định'));
    }
  };

  const processMeterImage = async (base64: string) => {
    setAnalyzing(true);
    setParsedResult(null);
    try {
      const result = await aiAutomationService.parseMeterImageHealthLog(base64, memberId);
      setParsedResult(result);
      if (result.displayText) {
        setInputText(`[Ảnh máy đo]: ${result.displayText}`);
      }
      showSuccess('AI đã bóc tách xong các chỉ số từ ảnh máy đo!');
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Không thể bóc tách chỉ số từ ảnh máy đo.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveToProfile = async () => {
    if (!parsedResult) return;
    if (!memberId) {
      showWarning('Không tìm thấy ID thành viên đang chọn.');
      return;
    }

    setSaving(true);
    try {
      if (parsedResult.logType === 'vitals' && parsedResult.extractedVitals) {
        const v = parsedResult.extractedVitals;
        await vitalsService.addVitalSign({
          familyMemberId: memberId,
          systolicBp: v.systolicBp,
          diastolicBp: v.diastolicBp,
          heartRate: v.heartRate,
          spO2: (v as any).spO2 ?? (v as any).spo2,
          bloodGlucose: v.bloodGlucose,
          glucoseState: v.glucoseState,
          temperature: v.temperature,
          weight: v.weight,
          height: v.height,
          notes: `[Ghi nhận tự động bằng AI] ${parsedResult.clinicalNote || parsedResult.displayText}`,
        });

        showSuccess('Đã lưu chỉ số sinh hiệu vào hồ sơ thành viên thành công!');
      } else if (parsedResult.logType === 'medication_dose') {
        const medName = parsedResult.extractedMedication?.medicationName || 'Thuốc điều trị';
        const medDose = parsedResult.extractedMedication?.dosage || '1 liều';
        await vitalsService.addVitalSign({
          familyMemberId: memberId,
          notes: `[Đã uống thuốc qua Voice AI]: ${medName} (${medDose}) - ${parsedResult.displayText || inputText}`,
        });
        showSuccess(`Đã lưu nhật ký uống thuốc: ${medName} (${medDose})`);
      } else {
        // Unknown or general
        await vitalsService.addVitalSign({
          familyMemberId: memberId,
          notes: `[Ghi chú tự động bằng AI] ${inputText}`,
        });
        showSuccess('Đã lưu ghi chú sức khỏe vào hồ sơ!');
      }

      onSuccess?.();
      handleClose();
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Lỗi lưu thông tin vào hồ sơ.');
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    if (isRecording) {
      clearRecordTimer();
      recorder.stop().catch(() => undefined);
    }
    setInputText('');
    setParsedResult(null);
    setIsRecording(false);
    setRecordSeconds(0);
    onClose();
  };

  const getWarningBadgeStyle = (level?: string) => {
    switch (level) {
      case 'danger':
        return { bg: '#FEE2E2', text: '#DC2626', label: 'Báo động nguy cơ cao' };
      case 'warning':
        return { bg: '#FEF3C7', text: '#D97706', label: 'Cần chú ý theo dõi' };
      default:
        return { bg: '#DCFCE7', text: '#15803D', label: 'Chỉ số an toàn' };
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <TouchableOpacity
        style={styles.modalOverlay}
        activeOpacity={1}
        onPress={handleClose}
      >
        <TouchableWithoutFeedback>
          <View style={styles.modalContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <View style={styles.titleRow}>
                <AppIcon name="microphone-outline" style={styles.titleIcon} standalone />
                <Text style={styles.title}>Ghi nhận Sức khỏe Bằng AI</Text>
              </View>
              <Text style={styles.subtitle}>
                Tự động bóc tách Sinh hiệu & Uống thuốc cho: <Text style={styles.memberName}>{memberName || 'Thành viên'}</Text>
              </Text>
            </View>
            <TouchableOpacity onPress={handleClose} style={styles.closeBtn}>
              <AppIcon name="close" style={styles.closeBtnText} standalone />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollArea} keyboardShouldPersistTaps="handled">
            {/* Input & Voice Bar */}
            <View style={styles.inputWrapper}>
              <TextInput
                ref={inputRef}
                style={styles.textInput}
                placeholder="Nhập hoặc nói: 'Huyết áp 120/80 tim 75'..."
                placeholderTextColor="#9CA3AF"
                value={inputText}
                onChangeText={setInputText}
                multiline
                numberOfLines={3}
              />

              <View style={styles.voiceTipBanner}>
                <Text style={styles.voiceTipText}>
                  <AppIcon name="lightbulb-on-outline" /> <Text style={styles.voiceTipTextBold}>Mẹo nói giọng nói:</Text> Chạm nút <Text style={styles.voiceTipTextBold}>Nói giọng nói</Text>, đọc chỉ số rồi chạm lần nữa để dừng, ví dụ: "Huyết áp 120 trên 80, nhịp tim 75".
                </Text>
              </View>

              <View style={styles.inputActionRow}>
                <TouchableOpacity
                  style={[styles.micButton, isRecording && styles.micButtonActive]}
                  onPress={toggleVoiceInput}
                  disabled={analyzing}
                >
                  <Text style={styles.micIcon}>{isRecording ? <AppIcon name="stop" color="#DC2626" /> : <AppIcon name="microphone-outline" />}</Text>
                  <Text style={[styles.micText, isRecording && styles.micTextActive]}>
                    {isRecording ? `Đang ghi 0:${String(recordSeconds).padStart(2, '0')} - chạm để dừng` : 'Nói giọng nói'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.parseButton}
                  onPress={() => handleParseText()}
                  disabled={analyzing}
                >
                  {analyzing ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <AppIcon color="#FFFFFF" name="star-four-points-outline" style={styles.parseBtnIcon} />
                      <Text style={styles.parseBtnText}>AI Bóc Tách</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>

              {/* Chụp ảnh màn hình máy đo y tế điện tử */}
              <View style={styles.meterScanActionRow}>
                <TouchableOpacity
                  style={styles.meterScanBtn}
                  onPress={handleCaptureMeterCamera}
                  activeOpacity={0.8}
                  disabled={analyzing}
                >
                  <AppIcon color="#FFFFFF" name="camera-outline" style={styles.meterScanIcon} />
                  <Text style={styles.meterScanText}>Chụp màn hình máy đo</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.meterScanBtnSecondary}
                  onPress={handlePickMeterGallery}
                  activeOpacity={0.8}
                  disabled={analyzing}
                >
                  <AppIcon name="image-outline" style={styles.meterScanIcon} standalone />
                  <Text style={styles.meterScanTextSecondary}>Tải ảnh máy đo</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Quick Prompt Chips */}
            <View style={styles.chipsSection}>
              <Text style={styles.chipsTitle}>Gợi ý câu mẫu nhanh:</Text>
              <View style={styles.chipsRow}>
                {SAMPLE_PROMPTS.map((p, idx) => (
                  <TouchableOpacity
                    key={idx}
                    style={styles.chip}
                    onPress={() => handleQuickPromptSelect(p)}
                  >
                    <Text style={styles.chipText}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* AI Extracted Result Card */}
            {parsedResult && (
              <View style={styles.resultCard}>
                <View style={styles.resultHeader}>
                  <View style={styles.resultTypeBadge}>
                    <Text style={styles.resultTypeBadgeText}>
                      {parsedResult.logType === 'vitals'
                        ? <><AppIcon name="chart-bar" />{" Chỉ số sinh hiệu"}</>
                        : parsedResult.logType === 'medication_dose'
                        ? <><AppIcon name="pill" />{" Liều uống thuốc"}</>
                        : <><AppIcon name="note-edit-outline" />{" Ghi chú sức khỏe"}</>}
                    </Text>
                  </View>

                  {parsedResult.extractedVitals?.warningLevel && (
                    <View
                      style={[
                        styles.warningBadge,
                        { backgroundColor: getWarningBadgeStyle(parsedResult.extractedVitals.warningLevel).bg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.warningBadgeText,
                          { color: getWarningBadgeStyle(parsedResult.extractedVitals.warningLevel).text },
                        ]}
                      >
                        {withIcons(getWarningBadgeStyle(parsedResult.extractedVitals.warningLevel).label)}
                      </Text>
                    </View>
                  )}
                </View>

                {/* Vitals Grid */}
                {parsedResult.logType === 'vitals' && parsedResult.extractedVitals && (
                  <View style={styles.vitalsGrid}>
                    {parsedResult.extractedVitals.systolicBp != null && (
                      <View style={styles.vitalMetricBox}>
                        <Text style={styles.metricLabel}>Huyết áp</Text>
                        <Text style={styles.metricValue}>
                          {parsedResult.extractedVitals.systolicBp}/{parsedResult.extractedVitals.diastolicBp ?? '--'}
                        </Text>
                        <Text style={styles.metricUnit}>mmHg</Text>
                      </View>
                    )}

                    {parsedResult.extractedVitals.heartRate != null && (
                      <View style={styles.vitalMetricBox}>
                        <Text style={styles.metricLabel}>Nhịp tim</Text>
                        <Text style={styles.metricValue}>{parsedResult.extractedVitals.heartRate}</Text>
                        <Text style={styles.metricUnit}>bpm</Text>
                      </View>
                    )}

                    {parsedResult.extractedVitals.bloodGlucose != null && (
                      <View style={styles.vitalMetricBox}>
                        <Text style={styles.metricLabel}>Đường huyết</Text>
                        <Text style={styles.metricValue}>{parsedResult.extractedVitals.bloodGlucose}</Text>
                        <Text style={styles.metricUnit}>mmol/L</Text>
                      </View>
                    )}

                    {parsedResult.extractedVitals.temperature != null && (
                      <View style={styles.vitalMetricBox}>
                        <Text style={styles.metricLabel}>Thân nhiệt</Text>
                        <Text style={styles.metricValue}>{parsedResult.extractedVitals.temperature}</Text>
                        <Text style={styles.metricUnit}>°C</Text>
                      </View>
                    )}

                    {parsedResult.extractedVitals.weight != null && (
                      <View style={styles.vitalMetricBox}>
                        <Text style={styles.metricLabel}>Cân nặng</Text>
                        <Text style={styles.metricValue}>{parsedResult.extractedVitals.weight}</Text>
                        <Text style={styles.metricUnit}>kg</Text>
                      </View>
                    )}
                  </View>
                )}

                {/* Medication Details */}
                {parsedResult.logType === 'medication_dose' && parsedResult.extractedMedication && (
                  <View style={styles.medBox}>
                    <Text style={styles.medName}>
                      <AppIcon name="pill" /> {parsedResult.extractedMedication.medicationName || 'Thuốc điều trị'}
                    </Text>
                    <Text style={styles.medDetail}>
                      Liều lượng: {parsedResult.extractedMedication.dosage || 'Theo đơn'} • Buổi:{' '}
                      {parsedResult.extractedMedication.timeSlot || 'Trong ngày'}
                    </Text>
                  </View>
                )}

                {/* Clinical Note from AI */}
                {parsedResult.clinicalNote ? (
                  <View style={styles.clinicalNoteBox}>
                    <Text style={styles.clinicalNoteTitle}><AppIcon name="lightbulb-on-outline" /> Nhận định AI:</Text>
                    <Text style={styles.clinicalNoteText}>{parsedResult.clinicalNote}</Text>
                  </View>
                ) : null}

                {/* Confirm & Save Button */}
                <TouchableOpacity
                  style={styles.saveButton}
                  onPress={handleSaveToProfile}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <AppIcon color="#FFFFFF" name="content-save-outline" style={styles.saveBtnIcon} />
                      <Text style={styles.saveBtnText}>Lưu Trực Tiếp Vào Hồ Sơ</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </TouchableWithoutFeedback>
    </TouchableOpacity>
  </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingBottom: 24,
    ...shadows.strong,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  titleIcon: {
    fontSize: 22,
    marginRight: spacing.xs,
  },
  title: {
    ...typography.h3,
    color: '#111827',
  },
  subtitle: {
    ...typography.caption,
    color: '#6B7280',
    marginTop: 2,
  },
  memberName: {
    fontWeight: '700',
    color: colors.primary,
  },
  closeBtn: {
    padding: 6,
    backgroundColor: '#F3F4F6',
    borderRadius: 16,
  },
  closeBtnText: {
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '700',
  },
  scrollArea: {
    paddingHorizontal: spacing.md,
  },
  inputWrapper: {
    marginTop: spacing.md,
    backgroundColor: '#F9FAFB',
    borderRadius: 16,
    padding: spacing.sm,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
  },
  textInput: {
    minHeight: 64,
    fontSize: 15,
    color: '#111827',
    textAlignVertical: 'top',
  },
  inputActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  micButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  micButtonActive: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  micIcon: {
    fontSize: 16,
    marginRight: 6,
  },
  micText: {
    fontSize: 13,
    color: '#4B5563',
    fontWeight: '600',
  },
  micTextActive: {
    color: '#DC2626',
    fontWeight: '700',
  },
  parseButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
    ...shadows.soft,
  },
  parseBtnIcon: {
    fontSize: 14,
    marginRight: 6,
  },
  parseBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  chipsSection: {
    marginTop: spacing.sm,
  },
  chipsTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6B7280',
    marginBottom: 6,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  chipText: {
    fontSize: 11,
    color: '#1D4ED8',
    fontWeight: '500',
  },
  resultCard: {
    marginTop: spacing.md,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: spacing.md,
    borderWidth: 1.5,
    borderColor: '#6366F1',
    ...shadows.soft,
    marginBottom: 20,
  },
  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  resultTypeBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  resultTypeBadgeText: {
    color: '#4338CA',
    fontWeight: '700',
    fontSize: 12,
  },
  warningBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  warningBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  vitalsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.sm,
  },
  vitalMetricBox: {
    flex: 1,
    minWidth: '28%',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  metricLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  metricValue: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginVertical: 2,
  },
  metricUnit: {
    fontSize: 10,
    color: '#94A3B8',
  },
  medBox: {
    backgroundColor: '#F0FDF4',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    marginBottom: spacing.sm,
  },
  medName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#166534',
  },
  medDetail: {
    fontSize: 12,
    color: '#15803D',
    marginTop: 2,
  },
  clinicalNoteBox: {
    backgroundColor: '#FFFBEB',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: spacing.md,
  },
  clinicalNoteTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
    marginBottom: 2,
  },
  clinicalNoteText: {
    fontSize: 13,
    color: '#78350F',
    lineHeight: 18,
  },
  saveButton: {
    backgroundColor: '#10B981',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    ...shadows.soft,
  },
  saveBtnIcon: {
    fontSize: 16,
    marginRight: 6,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  voiceTipBanner: {
    backgroundColor: '#F0F9FF',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    marginTop: 8,
  },
  voiceTipText: {
    fontSize: 12,
    color: '#0369A1',
    lineHeight: 17,
  },
  voiceTipTextBold: {
    fontWeight: '700',
    color: '#0284C7',
  },
  meterScanActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  meterScanBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0D9488',
    paddingVertical: 10,
    borderRadius: 10,
    gap: 6,
  },
  meterScanBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0FDFA',
    borderWidth: 1.2,
    borderColor: '#99F6E4',
    paddingVertical: 10,
    borderRadius: 10,
    gap: 6,
  },
  meterScanIcon: {
    fontSize: 16,
  },
  meterScanText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  meterScanTextSecondary: {
    color: '#0F766E',
    fontWeight: '700',
    fontSize: 12,
  },
});
