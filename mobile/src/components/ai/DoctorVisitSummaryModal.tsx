import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Share,
  Alert,
  TouchableWithoutFeedback,
} from 'react-native';
import { aiAutomationService, DoctorVisitSummaryData } from '../../api/aiAutomation.service';
import { useToast } from '../../context/ToastContext';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';

import { AppIcon, withIcons } from '../common/AppIcon';

const TIMING_VI_MAP: Record<string, string> = {
  morning: 'Sáng',
  noon: 'Trưa',
  afternoon: 'Chiều',
  evening: 'Tối',
  bedtime: 'Trước khi ngủ',
  night: 'Tối',
};

const formatTimingVi = (raw?: string): string => {
  if (!raw) return '';
  return String(raw)
    .replace(/\b(morning|noon|afternoon|evening|bedtime|night)\b/gi, (m) => TIMING_VI_MAP[m.toLowerCase()] || m);
};

interface DoctorVisitSummaryModalProps {
  visible: boolean;
  onClose: () => void;
  memberId?: string;
  memberName?: string;
}

export const DoctorVisitSummaryModal: React.FC<DoctorVisitSummaryModalProps> = ({
  visible,
  onClose,
  memberId,
  memberName,
}) => {
  const { showSuccess, showError } = useToast();
  const [loading, setLoading] = useState(false);
  const [summaryData, setSummaryData] = useState<DoctorVisitSummaryData | null>(null);

  useEffect(() => {
    if (visible && memberId) {
      loadDoctorSummary();
    }
  }, [visible, memberId]);

  const loadDoctorSummary = async () => {
    if (!memberId) return;
    setLoading(true);
    try {
      const data = await aiAutomationService.getDoctorVisitSummary(memberId);
      setSummaryData(data);
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Không thể tạo bản tóm tắt hồ sơ bác sĩ.');
    } finally {
      setLoading(false);
    }
  };

  const buildShareableText = () => {
    if (!summaryData) return '';
    const p = summaryData.patientInfo;
    const v = summaryData.vitals30DaysStats;

    let text = `📋 [BẢN TÓM TẮT HỒ SƠ Y TẾ CHO BÁC SĨ]\n`;
    text += `👤 Bệnh nhân: ${p.name} (${p.relationship || 'Gia đình'})\n`;
    text += `🎂 Tuổi: ${p.age || '--'} • Nhóm máu: ${p.bloodType || 'Chưa rõ'}\n`;
    text += `⚠️ Dị ứng: ${p.allergies || 'Không có'}\n`;
    text += `🏥 Bệnh lý nền: ${p.underlyingConditions || 'Không có'}\n\n`;

    text += `📊 THỐNG KÊ SINH HIỆU 30 NGÀY QUA (${v.totalMeasurements} lượt đo):\n`;
    text += `- Huyết áp TB: ${v.avgBp} mmHg (Biên độ: ${v.bpRange})\n`;
    text += `- Nhịp tim TB: ${v.avgHeartRate} bpm | SpO2 TB: ${v.avgSpo2}%\n\n`;

    if (summaryData.currentActiveMedications && summaryData.currentActiveMedications.length > 0) {
      text += `💊 ĐƠN THUỐC & PHÁC ĐỒ ĐANG SỬ DỤNG:\n`;
      summaryData.currentActiveMedications.forEach((m) => {
        text += `+ Phác đồ: ${m.roadmapTitle} (BS: ${m.doctor || 'BS điều trị'})\n`;
        m.medications.forEach((med) => {
          text += `  • ${med.name}: ${med.dosage} (${formatTimingVi(med.timing)})\n`;
        });
      });
      text += `\n`;
    }

    if (summaryData.clinicalHighlights && summaryData.clinicalHighlights.length > 0) {
      text += `📌 ĐIỂM LƯU Ý LÂM SÀNG (AI TỔNG HỢP):\n`;
      summaryData.clinicalHighlights.forEach((h) => {
        text += `- ${h}\n`;
      });
      text += `\n`;
    }

    text += `💡 LƯU Ý TỪ AI TRỢ LÝ Y TẾ:\n${summaryData.aiPhysicianNote}\n\n`;
    text += `(Được tạo tự động từ Trợ lý Sức Khỏe Gia Đình AI)`;

    return text;
  };

  const handleShareSummary = async () => {
    try {
      const shareContent = buildShareableText();
      await Share.share({
        message: shareContent,
        title: `Tóm tắt hồ sơ bệnh án - ${summaryData?.patientInfo.name || memberName}`,
      });
    } catch (err: any) {
      showError('Không thể mở tính năng chia sẻ.');
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <TouchableOpacity
        style={styles.modalOverlay}
        activeOpacity={1}
        onPress={onClose}
      >
        <TouchableWithoutFeedback>
          <View style={styles.modalContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <View style={styles.titleRow}>
                <AppIcon name="stethoscope" style={styles.titleIcon} standalone />
                <Text style={styles.title}>Tóm Tắt Khám Bác Sĩ</Text>
              </View>
              <Text style={styles.subtitle}>Báo cáo lâm sàng số hóa 30 ngày cho: {memberName || 'Bệnh nhân'}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <AppIcon name="close" style={styles.closeBtnText} standalone />
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loadingText}>AI đang tổng hợp dữ liệu 30 ngày gần nhất...</Text>
            </View>
          ) : !summaryData ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>Chưa có đủ dữ liệu để tạo bản tóm tắt lâm sàng.</Text>
            </View>
          ) : (
            <ScrollView style={styles.scrollArea}>
              {/* Patient Banner */}
              <View style={styles.patientBanner}>
                <View style={styles.patientBannerRow}>
                  <Text style={styles.patientName}>{withIcons(summaryData.patientInfo.name)}</Text>
                  <View style={styles.bloodBadge}>
                    <Text style={styles.bloodBadgeText}>{summaryData.patientInfo.bloodType || 'Chưa rõ nhóm máu'}</Text>
                  </View>
                </View>
                <Text style={styles.patientSub}>
                  Tuổi: {summaryData.patientInfo.age || '--'} • Quan hệ: {summaryData.patientInfo.relationship || 'Thành viên'}
                </Text>
                <View style={styles.conditionRow}>
                  <Text style={styles.conditionLabel}><AppIcon name="alert-outline" color="#D97706" /> Dị ứng: </Text>
                  <Text style={styles.conditionValue}>{summaryData.patientInfo.allergies || 'Không ghi nhận'}</Text>
                </View>
                <View style={styles.conditionRow}>
                  <Text style={styles.conditionLabel}><AppIcon name="hospital-building" /> Bệnh nền: </Text>
                  <Text style={styles.conditionValue}>
                    {summaryData.patientInfo.underlyingConditions || 'Không có'}
                  </Text>
                </View>
              </View>

              {/* 30-Day Vitals Card */}
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle}><AppIcon name="chart-bar" /> Sinh hiệu 30 ngày qua</Text>
                  <Text style={styles.countBadge}>{summaryData.vitals30DaysStats.totalMeasurements} lượt đo</Text>
                </View>
                <View style={styles.statGrid}>
                  <View style={styles.statBox}>
                    <Text style={styles.statBoxLabel}>Huyết áp trung bình</Text>
                    <Text style={styles.statBoxVal}>{summaryData.vitals30DaysStats.avgBp}</Text>
                    <Text style={styles.statBoxSub}>mmHg</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statBoxLabel}>Biên độ dao động</Text>
                    <Text style={styles.statBoxVal}>{summaryData.vitals30DaysStats.bpRange}</Text>
                    <Text style={styles.statBoxSub}>Tối đa / Tối thiểu</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statBoxLabel}>Nhịp tim TB</Text>
                    <Text style={styles.statBoxVal}>{summaryData.vitals30DaysStats.avgHeartRate}</Text>
                    <Text style={styles.statBoxSub}>bpm</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statBoxLabel}>SpO2 TB</Text>
                    <Text style={styles.statBoxVal}>{summaryData.vitals30DaysStats.avgSpo2}%</Text>
                    <Text style={styles.statBoxSub}>Độ bão hòa oxy</Text>
                  </View>
                </View>
              </View>

              {/* Clinical Highlights */}
              {summaryData.clinicalHighlights && summaryData.clinicalHighlights.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}><AppIcon name="pin-outline" /> Điểm nhấn lâm sàng (AI sàng lọc)</Text>
                  {summaryData.clinicalHighlights.map((hl, i) => (
                    <View key={i} style={styles.bulletRow}>
                      <Text style={styles.bulletDot}>•</Text>
                      <Text style={styles.bulletText}>{hl}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Active Prescriptions */}
              {summaryData.currentActiveMedications && summaryData.currentActiveMedications.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}><AppIcon name="pill" /> Đơn thuốc & Phác đồ đang dùng</Text>
                  {summaryData.currentActiveMedications.map((item, idx) => (
                    <View key={idx} style={styles.medCard}>
                      <Text style={styles.medRoadmapTitle}><AppIcon name="clipboard-text-outline" /> {item.roadmapTitle}</Text>
                      <Text style={styles.medDoctor}>
                        Bác sĩ: {item.doctor || 'BS điều trị'} • {item.hospital || 'Cơ sở y tế'}
                      </Text>
                      {item.medications.map((m, mIdx) => (
                        <View key={mIdx} style={styles.medItem}>
                          <Text style={styles.medItemName}>• {withIcons(m.name)}: <Text style={styles.medItemDosage}>{m.dosage}</Text></Text>
                          <Text style={styles.medItemTiming}>{formatTimingVi(m.timing)} - {m.instructions}</Text>
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              )}

              {/* AI Physician Note */}
              <View style={styles.aiNoteCard}>
                <View style={styles.aiNoteHeader}>
                  <Text style={styles.aiNoteTitle}><AppIcon name="robot-outline" /> Lời dặn Bác sĩ từ Trợ lý AI</Text>
                </View>
                <Text style={styles.aiNoteContent}>{summaryData.aiPhysicianNote}</Text>
              </View>

              {/* Share & Copy Actions */}
              <View style={styles.actionRow}>
                <TouchableOpacity style={styles.shareBtn} onPress={handleShareSummary}>
                  <AppIcon color="#FFFFFF" name="export-variant" style={styles.shareBtnIcon} />
                  <Text style={styles.shareBtnText}>Chia sẻ ngay cho Bác sĩ</Text>
                </TouchableOpacity>
              </View>
              <View style={{ height: 24 }} />
            </ScrollView>
          )}
        </View>
      </TouchableWithoutFeedback>
    </TouchableOpacity>
  </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#F9FAFB',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    ...shadows.strong,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    padding: spacing.md,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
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
  loadingContainer: {
    padding: 40,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    color: '#6B7280',
  },
  emptyContainer: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
  },
  scrollArea: {
    padding: spacing.md,
  },
  patientBanner: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    ...shadows.soft,
  },
  patientBannerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  patientName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#111827',
  },
  bloodBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  bloodBadgeText: {
    color: '#DC2626',
    fontWeight: '700',
    fontSize: 12,
  },
  patientSub: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
    marginBottom: 8,
  },
  conditionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  conditionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4B5563',
  },
  conditionValue: {
    fontSize: 12,
    color: '#1F2937',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    ...shadows.soft,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: spacing.xs,
  },
  countBadge: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statBox: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statBoxLabel: {
    fontSize: 11,
    color: '#64748B',
  },
  statBoxVal: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginVertical: 2,
  },
  statBoxSub: {
    fontSize: 10,
    color: '#94A3B8',
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 4,
  },
  bulletDot: {
    fontSize: 14,
    color: colors.primary,
    marginRight: 6,
    marginTop: -1,
  },
  bulletText: {
    fontSize: 13,
    color: '#374151',
    lineHeight: 18,
    flex: 1,
  },
  medCard: {
    backgroundColor: '#F0FDF4',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    marginTop: 6,
  },
  medRoadmapTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#166534',
  },
  medDoctor: {
    fontSize: 11,
    color: '#15803D',
    marginTop: 2,
    marginBottom: 6,
  },
  medItem: {
    marginTop: 4,
  },
  medItemName: {
    fontSize: 12,
    color: '#1F2937',
    fontWeight: '500',
  },
  medItemDosage: {
    fontWeight: '700',
  },
  medItemTiming: {
    fontSize: 11,
    color: '#4B5563',
    marginLeft: 10,
  },
  aiNoteCard: {
    backgroundColor: '#EEF2FF',
    borderRadius: 16,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  aiNoteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  aiNoteTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#4338CA',
  },
  aiNoteContent: {
    fontSize: 13,
    color: '#312E81',
    lineHeight: 19,
  },
  actionRow: {
    marginBottom: spacing.md,
  },
  shareBtn: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    ...shadows.soft,
  },
  shareBtnIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  shareBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
});
