import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  TouchableWithoutFeedback,
  Linking,
} from 'react-native';
import { colors } from '../../theme';
import { aiService } from '../../api/ai.service';
import { useSeniorMode } from '../../context/SeniorModeContext';

import { AppIcon, withIcons } from './AppIcon';
interface SymptomCheckerModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenChatWithIntent?: (question: string) => void;
}

const BODY_PARTS = [
  { id: 'head', name: 'Đầu & Thần kinh', icon: '🧠', symptoms: ['Đau nửa đầu', 'Chóng mặt hoa mắt', 'Mất ngủ kéo dài', 'Căng thẳng đau sau gáy'] },
  { id: 'chest', name: 'Tim & Lồng ngực', icon: '🫀', symptoms: ['Đau tức ngực', 'Hồi hộp tim đập nhanh', 'Khó thở khi gắng sức', 'Nặng ngực'] },
  { id: 'throat', name: 'Hô hấp & Họng', icon: '🫁', symptoms: ['Sốt cao', 'Ho khan kéo dài', 'Ho có đờm', 'Đau rát cổ họng', 'Nghẹt mũi chảy nước'] },
  { id: 'stomach', name: 'Bụng & Tiêu hóa', icon: '🫧', symptoms: ['Đau quặn bụng', 'Ợ chua trào ngược', 'Buồn nôn khó tiêu', 'Đi ngoài tiêu chảy'] },
  { id: 'joints', name: 'Cơ xương khớp', icon: '🦴', symptoms: ['Đau mỏi thắt lưng', 'Sưng đau khớp gối', 'Cứng khớp buổi sáng', 'Tê bì tay chân'] },
  { id: 'general', name: 'Toàn thân', icon: '🌡️', symptoms: ['Mệt mỏi suy nhược', 'Ớn lạnh gai rét', 'Sụt cân không rõ lý do', 'Vã mồ hôi đêm'] },
];

export const SymptomCheckerModal: React.FC<SymptomCheckerModalProps> = ({
  visible,
  onClose,
  onOpenChatWithIntent,
}) => {
  const { scaleFont, isSeniorMode } = useSeniorMode();
  const [selectedPart, setSelectedPart] = useState<string>('chest');
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>(['Đau tức ngực']);
  const [duration, setDuration] = useState<string>('1-2 ngày');
  const [severity, setSeverity] = useState<string>('Vừa phải');
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<any>(null);

  const toggleSymptom = (sym: string) => {
    if (selectedSymptoms.includes(sym)) {
      setSelectedSymptoms(selectedSymptoms.filter((s) => s !== sym));
    } else {
      setSelectedSymptoms([...selectedSymptoms, sym]);
    }
  };

  const handleTriage = async () => {
    if (selectedSymptoms.length === 0) return;
    setLoading(true);
    try {
      const activePartObj = BODY_PARTS.find((b) => b.id === selectedPart);
      const data = await aiService.symptomTriage({
        bodyPart: activePartObj?.name,
        symptoms: selectedSymptoms,
        duration,
        severity,
      });
      setResult(data);
    } catch (e) {
      // Fallback nếu mất kết nối
      setResult({
        riskLevel: 'see_doctor',
        urgencyTitle: '🟡 CẦN THĂM KHÁM BÁC SĨ CHUYÊN KHOA',
        primaryAssessment: 'Triệu chứng cần được đánh giá lâm sàng trực tiếp bởi bác sĩ để loại trừ các biến chứng.',
        suggestedSpecialty: 'Chuyên khoa Nội tổng quát',
        actionSteps: [
          'Đến cơ sở y tế gần nhất trong vòng 24 - 48 giờ.',
          'Nghỉ ngơi, tránh vận động gắng sức.',
          'Ghi nhận lại diễn biến nhiệt độ và huyết áp.',
        ],
        warningSigns: ['Khó thở tăng dần', 'Đau lan ra sau lưng', 'Vã mồ hôi lạnh'],
        homeCareAdvice: 'Uống nhiều nước ấm và giữ ấm cơ thể.',
      });
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setResult(null);
    setSelectedSymptoms([]);
  };

  const activePart = BODY_PARTS.find((p) => p.id === selectedPart) || BODY_PARTS[0];

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <TouchableOpacity
        style={styles.overlay}
        activeOpacity={1}
        onPress={onClose}
      >
        <TouchableWithoutFeedback>
          <View style={[styles.modalCard, isSeniorMode && styles.seniorModalCard]}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={[styles.headerTitle, { fontSize: scaleFont(17) }]}>
                Kiểm tra Triệu chứng Lâm sàng
              </Text>
              <Text style={[styles.headerSubtitle, { fontSize: scaleFont(12) }]}>
                Chuẩn Ada Health • Triage Thông minh
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <AppIcon name="close" style={styles.closeText} standalone />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
            {!result ? (
              <>
                {/* Bước 1: Chọn vùng cơ thể */}
                <Text style={[styles.sectionTitle, { fontSize: scaleFont(14) }]}>
                  1. Bạn cảm thấy khó chịu ở vùng nào?
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.partScroll}>
                  {BODY_PARTS.map((part) => (
                    <TouchableOpacity
                      key={part.id}
                      onPress={() => {
                        setSelectedPart(part.id);
                        setSelectedSymptoms([]);
                      }}
                      style={[
                        styles.partChip,
                        selectedPart === part.id && styles.partChipActive,
                      ]}
                    >
                      <AppIcon name={part.icon} style={styles.partIcon} standalone />
                      <Text
                        style={[
                          styles.partText,
                          selectedPart === part.id && styles.partTextActive,
                          { fontSize: scaleFont(12) },
                        ]}
                      >
                        {withIcons(part.name)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                {/* Bước 2: Chọn triệu chứng cụ thể */}
                <Text style={[styles.sectionTitle, { fontSize: scaleFont(14), marginTop: 16 }]}>
                  2. Chọn các biểu hiện cụ thể ({withIcons(activePart.name)}):
                </Text>
                <View style={styles.symptomsGrid}>
                  {activePart.symptoms.map((sym) => {
                    const isSelected = selectedSymptoms.includes(sym);
                    return (
                      <TouchableOpacity
                        key={sym}
                        onPress={() => toggleSymptom(sym)}
                        style={[
                          styles.symptomChip,
                          isSelected && styles.symptomChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.symptomText,
                            isSelected && styles.symptomTextActive,
                            { fontSize: scaleFont(13) },
                          ]}
                        >
                          {isSelected ? <AppIcon name="check" /> : '+ '}
                          {sym}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Bước 3: Thời gian & Mức độ */}
                <Text style={[styles.sectionTitle, { fontSize: scaleFont(14), marginTop: 16 }]}>
                  3. Thời gian triệu chứng xuất hiện:
                </Text>
                <View style={styles.rowChoices}>
                  {['Hôm nay', '1-2 ngày', '3-7 ngày', '> 1 tuần'].map((d) => (
                    <TouchableOpacity
                      key={d}
                      onPress={() => setDuration(d)}
                      style={[styles.smallChip, duration === d && styles.smallChipActive]}
                    >
                      <Text
                        style={[
                          styles.smallChipText,
                          duration === d && styles.smallChipTextActive,
                          { fontSize: scaleFont(12) },
                        ]}
                      >
                        {d}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={[styles.sectionTitle, { fontSize: scaleFont(14), marginTop: 16 }]}>
                  4. Mức độ cảm nhận:
                </Text>
                <View style={styles.rowChoices}>
                  {['Nhẹ', 'Vừa phải', 'Dữ dội / Rất đau'].map((s) => (
                    <TouchableOpacity
                      key={s}
                      onPress={() => setSeverity(s)}
                      style={[styles.smallChip, severity === s && styles.smallChipActive]}
                    >
                      <Text
                        style={[
                          styles.smallChipText,
                          severity === s && styles.smallChipTextActive,
                          { fontSize: scaleFont(12) },
                        ]}
                      >
                        {s}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Nút gửi phân tích */}
                <TouchableOpacity
                  onPress={handleTriage}
                  disabled={loading || selectedSymptoms.length === 0}
                  style={[
                    styles.submitBtn,
                    (loading || selectedSymptoms.length === 0) && styles.submitBtnDisabled,
                  ]}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={[styles.submitBtnText, { fontSize: scaleFont(15) }]}>
                      <AppIcon name="magnify" /> Phân Tích Lâm Sàng Cùng AI
                    </Text>
                  )}
                </TouchableOpacity>
              </>
            ) : (
              /* Màn hình kết quả phân loại Triage */
              <View style={styles.resultArea}>
                {/* Banner phân cấp */}
                <View
                  style={[
                    styles.resultBanner,
                    result.riskLevel === 'emergency'
                      ? styles.bannerEmergency
                      : result.riskLevel === 'see_doctor'
                      ? styles.bannerSeeDoctor
                      : styles.bannerSelfCare,
                  ]}
                >
                  <Text style={[styles.bannerTitle, { fontSize: scaleFont(15) }]}>
                    {withIcons(result.urgencyTitle)}
                  </Text>
                  <Text style={[styles.bannerAssessment, { fontSize: scaleFont(13) }]}>
                    {result.primaryAssessment}
                  </Text>
                  <View style={styles.specialtyBadge}>
                    <Text style={[styles.specialtyText, { fontSize: scaleFont(12) }]}>
                      <AppIcon name="hospital-building" /> Khuyến nghị: {result.suggestedSpecialty}
                    </Text>
                  </View>
                  {result.riskLevel === 'emergency' && (
                    <TouchableOpacity
                      style={{
                        marginTop: 12,
                        backgroundColor: '#DC2626',
                        paddingVertical: 11,
                        paddingHorizontal: 16,
                        borderRadius: 12,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                      }}
                      activeOpacity={0.85}
                      onPress={() => Linking.openURL('tel:115')}
                    >
                      <AppIcon name="phone-alert" color="#FFFFFF" style={{ fontSize: 18 }} standalone />
                      <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: scaleFont(14) }}>
                        Gọi Cấp Cứu 115 Ngay
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Các bước hành động */}
                <Text style={[styles.resultSectionTitle, { fontSize: scaleFont(14) }]}>
                  <AppIcon name="clipboard-text-outline" /> Các bước xử lý khuyến nghị:
                </Text>
                {result.actionSteps?.map((step: string, idx: number) => (
                  <View key={idx} style={styles.stepRow}>
                    <Text style={styles.stepBullet}>{idx + 1}.</Text>
                    <Text style={[styles.stepText, { fontSize: scaleFont(13) }]}>{step}</Text>
                  </View>
                ))}

                {/* Dấu hiệu cảnh báo nguy hiểm */}
                {result.warningSigns && result.warningSigns.length > 0 && (
                  <View style={styles.warningBox}>
                    <Text style={[styles.warningBoxTitle, { fontSize: scaleFont(13) }]}>
                      <AppIcon name="alert-outline" color="#D97706" /> Dấu hiệu nguy cấp cần gọi 115 ngay:
                    </Text>
                    {result.warningSigns.map((w: string, idx: number) => (
                      <Text key={idx} style={[styles.warningItem, { fontSize: scaleFont(12) }]}>
                        • {w}
                      </Text>
                    ))}
                  </View>
                )}

                {/* Hướng dẫn tự chăm sóc tại nhà */}
                {result.homeCareAdvice && (
                  <View style={styles.homeCareBox}>
                    <Text style={[styles.homeCareTitle, { fontSize: scaleFont(13) }]}>
                      <AppIcon name="tea-outline" /> Hướng dẫn chăm sóc hỗ trợ:
                    </Text>
                    <Text style={[styles.homeCareText, { fontSize: scaleFont(12) }]}>
                      {result.homeCareAdvice}
                    </Text>
                  </View>
                )}

                {/* Nút thao tác dưới kết quả */}
                <View style={styles.resultActions}>
                  <TouchableOpacity onPress={resetForm} style={styles.secondaryBtn}>
                    <Text style={[styles.secondaryBtnText, { fontSize: scaleFont(13) }]}>
                      Kiểm tra lại
                    </Text>
                  </TouchableOpacity>

                  {onOpenChatWithIntent && (
                    <TouchableOpacity
                      onPress={() => {
                        onClose();
                        onOpenChatWithIntent(
                          `Tôi đang có các triệu chứng: ${selectedSymptoms.join(
                            ', '
                          )}. AI đánh giá mức độ ${result.riskLevel}. Nhờ tư vấn chi tiết thêm.`
                        );
                      }}
                      style={styles.primaryChatBtn}
                    >
                      <Text style={[styles.primaryChatBtnText, { fontSize: scaleFont(13) }]}>
                        Hỏi Thêm Bác Sĩ AI <AppIcon name="message-text-outline" />
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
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
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '88%',
    paddingBottom: 24,
  },
  seniorModalCard: {
    maxHeight: '92%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerTitle: {
    fontWeight: '700',
    color: '#0F172A',
  },
  headerSubtitle: {
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeText: {
    color: '#64748B',
    fontWeight: '700',
  },
  body: {
    paddingHorizontal: 20,
  },
  bodyContent: {
    paddingVertical: 16,
  },
  sectionTitle: {
    fontWeight: '700',
    color: '#334155',
    marginBottom: 8,
  },
  partScroll: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  partChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    gap: 6,
  },
  partChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#3B82F6',
  },
  partIcon: {
    fontSize: 16,
  },
  partText: {
    color: '#475569',
    fontWeight: '600',
  },
  partTextActive: {
    color: '#2563EB',
    fontWeight: '700',
  },
  symptomsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  symptomChip: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  symptomChipActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  symptomText: {
    color: '#334155',
  },
  symptomTextActive: {
    color: '#059669',
    fontWeight: '700',
  },
  rowChoices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  smallChip: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  smallChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#3B82F6',
  },
  smallChipText: {
    color: '#475569',
  },
  smallChipTextActive: {
    color: '#2563EB',
    fontWeight: '700',
  },
  submitBtn: {
    backgroundColor: '#2563EB',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 24,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 4,
  },
  submitBtnDisabled: {
    backgroundColor: '#94A3B8',
    shadowOpacity: 0,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  resultArea: {
    paddingVertical: 4,
  },
  resultBanner: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
  },
  bannerEmergency: {
    backgroundColor: '#FEF2F2',
    borderLeftWidth: 6,
    borderLeftColor: '#EF4444',
  },
  bannerSeeDoctor: {
    backgroundColor: '#FFFBEB',
    borderLeftWidth: 6,
    borderLeftColor: '#F59E0B',
  },
  bannerSelfCare: {
    backgroundColor: '#F0FDF4',
    borderLeftWidth: 6,
    borderLeftColor: '#10B981',
  },
  bannerTitle: {
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 6,
  },
  bannerAssessment: {
    color: '#334155',
    lineHeight: 20,
    marginBottom: 10,
  },
  specialtyBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  specialtyText: {
    fontWeight: '700',
    color: '#1E293B',
  },
  resultSectionTitle: {
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 8,
    marginTop: 6,
  },
  stepRow: {
    flexDirection: 'row',
    marginBottom: 6,
    paddingRight: 10,
  },
  stepBullet: {
    fontWeight: '700',
    color: '#2563EB',
    width: 20,
  },
  stepText: {
    color: '#334155',
    flex: 1,
    lineHeight: 18,
  },
  warningBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
  },
  warningBoxTitle: {
    fontWeight: '700',
    color: '#991B1B',
    marginBottom: 4,
  },
  warningItem: {
    color: '#B91C1C',
    lineHeight: 18,
  },
  homeCareBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
  },
  homeCareTitle: {
    fontWeight: '700',
    color: '#334155',
    marginBottom: 4,
  },
  homeCareText: {
    color: '#475569',
    lineHeight: 18,
  },
  resultActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: '#475569',
    fontWeight: '600',
  },
  primaryChatBtn: {
    flex: 1.6,
    backgroundColor: '#10B981',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryChatBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
