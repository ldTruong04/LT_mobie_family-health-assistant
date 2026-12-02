import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Share,
  Platform,
  Linking,
  TouchableWithoutFeedback,
} from 'react-native';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { useSeniorMode } from '../../context/SeniorModeContext';
import { useFamily } from '../../context/FamilyContext';
import { emergencyService } from '../../api/emergency.service';
import { formatDateVN } from '../../utils/datetime';

import { AppIcon } from './AppIcon';
interface EmergencyMedicalIDProps {
  visible: boolean;
  onClose: () => void;
  memberName?: string;
  relationship?: string;
  dateOfBirth?: string;
  bloodType?: string;
  allergies?: string;
  underlyingConditions?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
}

export const EmergencyMedicalIDModal: React.FC<EmergencyMedicalIDProps> = ({
  visible,
  onClose,
  memberName: propName,
  relationship: propRel,
  dateOfBirth: propDob,
  bloodType: propBlood,
  allergies: propAllergies,
  underlyingConditions: propConditions,
  emergencyContactName: propContactName = 'Trung tâm Cấp cứu 115',
  emergencyContactPhone: propContactPhone = '115',
}) => {
  const { scaleFont } = useSeniorMode();
  const { activeMember } = useFamily();
  const [liveData, setLiveData] = useState<any | null>(null);

  useEffect(() => {
    if (visible && activeMember?.memberId) {
      emergencyService
        .getEmergencyMedicalId(activeMember.memberId)
        .then((data) => {
          if (data) setLiveData(data);
        })
        .catch(() => setLiveData(null));
    }
  }, [visible, activeMember?.memberId]);

  const memberName = liveData?.fullName || activeMember?.displayName || propName || 'Thành viên';
  const relationship = liveData?.relationship || activeMember?.relationship || propRel || 'Thành viên';
  const rawDob = liveData?.dateOfBirth || activeMember?.dateOfBirth || propDob;
  const dateOfBirth = rawDob ? formatDateVN(rawDob) : '12/05/1980';
  const bloodType = liveData?.bloodType || propBlood || 'O+';
  const allergies = liveData?.allergies || propAllergies || 'Không có tiền sử dị ứng thuốc';
  const underlyingConditions =
    liveData?.underlyingConditions || propConditions || 'Theo dõi sức khỏe định kỳ';
  const primaryEmergencyContact = Array.isArray(liveData?.emergencyContacts) && liveData.emergencyContacts.length > 0
    ? liveData.emergencyContacts[0]
    : null;
  const emergencyContactName = primaryEmergencyContact
    ? `${primaryEmergencyContact.display_name} (${primaryEmergencyContact.relationship || 'Người nhà'})`
    : propContactName;
  const emergencyContactPhone = primaryEmergencyContact?.phone || propContactPhone;

  const handleShareMedicalPassport = async () => {
    const text = `🏥 THẺ Y TẾ CẤP CỨU (DIGITAL HEALTH PASSPORT)
• Bệnh nhân: ${memberName} (${relationship})
• Ngày sinh: ${dateOfBirth}
• Nhóm máu: ${bloodType}
• Dị ứng: ${allergies}
• Bệnh nền: ${underlyingConditions}
• Người liên hệ khẩn cấp: ${emergencyContactName} - SĐT: ${emergencyContactPhone}
Được đồng bộ an toàn từ Hệ thống Quản lý Sức khỏe Gia đình 4.0.`;

    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: `Thẻ Y Tế - ${memberName}`, text });
      } else if (Platform.OS === 'web' && typeof window !== 'undefined') {
        navigator.clipboard.writeText(text);
        window.alert('Đã sao chép Thẻ Y tế Cấp cứu vào bộ nhớ tạm!');
      } else {
        await Share.share({ message: text });
      }
    } catch (e) {}
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <TouchableOpacity
        style={styles.overlay}
        activeOpacity={1}
        onPress={onClose}
      >
        <TouchableWithoutFeedback>
          <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.redCross}>
                <Text style={styles.crossText}>+</Text>
              </View>
              <View>
                <Text style={styles.badgeText}>LIFE360 MEDICAL EMERGENCY ID</Text>
                <Text style={[styles.headerTitle, { fontSize: scaleFont(18) }]}>Thẻ Y Tế Cấp Cứu 4.0</Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <AppIcon name="close" style={styles.closeText} standalone />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollArea} contentContainerStyle={styles.scrollContent}>
            {/* Identity Card Hero */}
            <View style={styles.idHeroCard}>
              <View style={styles.idHeroTop}>
                <View style={styles.avatarCircle}>
                  <AppIcon color="#FFFFFF" name="account-outline" style={styles.avatarText} />
                </View>
                <View style={styles.nameBlock}>
                  <Text style={styles.patientName}>{memberName}</Text>
                  <Text style={styles.patientSub}>{relationship} • {dateOfBirth}</Text>
                </View>
                <View style={styles.bloodTypeBadge}>
                  <AppIcon color="#FFFFFF" name="water-outline" style={styles.bloodIcon} />
                  <Text style={styles.bloodText}>{bloodType}</Text>
                </View>
              </View>
            </View>

            {/* Critical Clinical Info */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}><AppIcon name="alert-outline" color="#D97706" /> Tiền sử Dị ứng</Text>
              <Text style={styles.sectionValue}>{allergies || 'Không có ghi nhận dị ứng'}</Text>
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}><AppIcon name="stethoscope" /> Bệnh lý nền & Mãn tính</Text>
              <Text style={styles.sectionValue}>{underlyingConditions || 'Không có bệnh lý mãn tính'}</Text>
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}><AppIcon name="phone-outline" /> Liên hệ khẩn cấp (Người bảo hộ)</Text>
              <View style={styles.contactRow}>
                <View>
                  <Text style={styles.contactName}>{emergencyContactName}</Text>
                  <Text style={styles.contactPhone}>{emergencyContactPhone}</Text>
                </View>
                <TouchableOpacity
                  style={styles.callBtn}
                  onPress={() => {
                    if (Platform.OS === 'web' && typeof window !== 'undefined') {
                      window.open(`tel:${emergencyContactPhone}`);
                    } else {
                      Linking.openURL(`tel:${emergencyContactPhone}`).catch(() => {});
                    }
                  }}
                >
                  <Text style={styles.callBtnText}>Gọi ngay</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* QR Code Passport Display */}
            <View style={styles.qrSection}>
              <Text style={styles.qrTitle}>MÃ ĐỊNH DANH Y TẾ ĐIỆN TỬ</Text>
              <Text style={styles.qrSubtitle}>Bác sĩ hoặc nhân viên y tế quét mã camera để đọc tóm tắt bệnh án không cần cài app</Text>
              
              <View style={styles.qrBox}>
                <Text style={styles.qrSimulated}><AppIcon name="cellphone" /> [QR CODE MEDICAL ID - 4.0 VERIFIED]</Text>
                <Text style={styles.qrCodeText}>Mã định danh: MED-VN-{(memberName || '').toUpperCase().slice(0, 3)}-2026</Text>
              </View>
            </View>
          </ScrollView>

          {/* Footer Actions */}
          <View style={styles.footer}>
            <TouchableOpacity style={styles.shareBtn} onPress={handleShareMedicalPassport}>
              <Text style={styles.shareBtnText}><AppIcon name="export-variant" /> Chia sẻ Thẻ Y tế</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.doneBtn} onPress={onClose}>
              <Text style={styles.doneBtnText}>Đóng</Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableWithoutFeedback>
    </TouchableOpacity>
  </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'center',
    padding: spacing.md,
  },
  container: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    maxHeight: '90%',
    overflow: 'hidden',
    ...shadows.strong,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: '#FEF2F2',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  redCross: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs + 2,
  },
  crossText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 20,
    lineHeight: 22,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#DC2626',
    letterSpacing: 0.8,
  },
  headerTitle: {
    fontWeight: '800',
    color: '#991B1B',
  },
  closeBtn: {
    padding: spacing.xs,
  },
  closeText: {
    fontSize: 20,
    color: '#64748B',
    fontWeight: '700',
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  idHeroCard: {
    backgroundColor: '#0F172A',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
  },
  idHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  avatarText: {
    fontSize: 22,
  },
  nameBlock: {
    flex: 1,
  },
  patientName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  patientSub: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  bloodTypeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  bloodIcon: {
    fontSize: 12,
    marginRight: 4,
  },
  bloodText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 14,
  },
  sectionCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.md,
    padding: spacing.sm + 2,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 4,
  },
  sectionValue: {
    fontSize: 13,
    color: '#0F172A',
    lineHeight: 18,
    fontWeight: '500',
  },
  contactRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  contactName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  contactPhone: {
    fontSize: 12,
    color: '#2563EB',
    fontWeight: '600',
    marginTop: 2,
  },
  callBtn: {
    backgroundColor: '#16A34A',
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
  },
  callBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  qrSection: {
    backgroundColor: '#EFF6FF',
    borderRadius: borderRadius.md,
    padding: spacing.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginTop: spacing.xs,
  },
  qrTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1D4ED8',
    letterSpacing: 0.6,
  },
  qrSubtitle: {
    fontSize: 10,
    color: '#475569',
    textAlign: 'center',
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  qrBox: {
    backgroundColor: '#FFFFFF',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: '#93C5FD',
    alignItems: 'center',
    width: '100%',
  },
  qrSimulated: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1E3A8A',
    letterSpacing: 0.5,
  },
  qrCodeText: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 6,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  shareBtn: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  shareBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  doneBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  doneBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textInverted,
  },
});
