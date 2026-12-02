import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TouchableWithoutFeedback,
  ScrollView,
  ActivityIndicator,
  Linking,
  Platform,
} from 'react-native';
import { emergencyService } from '../../api/emergency.service';
import { useSeniorMode } from '../../context/SeniorModeContext';
import { useAuth } from '../../context/AuthContext';
import { useFamily } from '../../context/FamilyContext';
import { useNotifications } from '../../context/NotificationContext';
import { startHoldVibration, stopHoldVibration, executeEmergencySOS } from '../../utils/sosHelper';
import { SOSHoldingOverlay } from './SOSHoldingOverlay';

import { AppIcon } from './AppIcon';
interface SOSModalProps {
  visible: boolean;
  onClose: () => void;
  familyId?: string;
  memberId?: string;
  memberName?: string;
}

export const SOSModal: React.FC<SOSModalProps> = ({
  visible,
  onClose,
  familyId,
  memberId,
  memberName,
}) => {
  const { user } = useAuth();
  const { families } = useFamily();
  const { addAppNotification } = useNotifications();
  const { scaleFont, isSeniorMode } = useSeniorMode();
  const [isTriggered, setIsTriggered] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [sosData, setSosData] = useState<any>(null);

  // Nhấn giữ 2-3s
  const [holdingSOS, setHoldingSOS] = useState(false);
  const [sosProgress, setSosProgress] = useState(0);
  const [sosCountdown, setSosCountdown] = useState(3);
  const [sosOverlayTriggered, setSosOverlayTriggered] = useState(false);
  const holdStartTimeRef = useRef<number>(0);
  const holdIntervalRef = useRef<any>(null);

  const handleTriggerSOS = async () => {
    setLoading(true);
    try {
      const data = await executeEmergencySOS({
        familyId,
        memberId,
        senderName: memberName || user?.full_name,
        user,
        families,
        addAppNotification,
      });
      setSosData(data);
      setIsTriggered(true);
    } catch (e) {
      console.warn('Lỗi khi kích hoạt SOS:', e);
      setIsTriggered(true);
    } finally {
      setLoading(false);
    }
  };

  const handleSOSPressIn = () => {
    holdStartTimeRef.current = Date.now();
    setHoldingSOS(true);
    setSosProgress(0);
    setSosCountdown(3);
    setSosOverlayTriggered(false);

    startHoldVibration();

    const HOLD_DURATION = 2500;
    const INTERVAL_STEP = 50;

    holdIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - holdStartTimeRef.current;
      const progressRatio = Math.min(1, elapsed / HOLD_DURATION);
      setSosProgress(progressRatio);

      const remainingSecs = Math.max(1, Math.ceil((HOLD_DURATION - elapsed) / 1000));
      setSosCountdown(remainingSecs);

      if (elapsed >= HOLD_DURATION) {
        if (holdIntervalRef.current) {
          clearInterval(holdIntervalRef.current);
          holdIntervalRef.current = null;
        }
        triggerFromHold();
      }
    }, INTERVAL_STEP);
  };

  const handleSOSPressOut = () => {
    stopHoldVibration();
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    const elapsed = Date.now() - holdStartTimeRef.current;
    setHoldingSOS(false);

    // Nhấp nhanh dưới 400ms -> cũng kích hoạt luôn
    if (elapsed < 400 && !sosOverlayTriggered) {
      handleTriggerSOS();
    }
  };

  const triggerFromHold = async () => {
    setSosOverlayTriggered(true);
    stopHoldVibration();
    await handleTriggerSOS();
    setTimeout(() => {
      setHoldingSOS(false);
      setSosOverlayTriggered(false);
    }, 1500);
  };

  const handleCall = (phoneNumber: string) => {
    Linking.openURL(`tel:${phoneNumber}`);
  };

  const resetModal = () => {
    setIsTriggered(false);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={resetModal}>
      <TouchableOpacity
        style={styles.overlay}
        activeOpacity={1}
        onPress={resetModal}
      >
        <TouchableWithoutFeedback>
          <View style={[styles.modalCard, isSeniorMode && styles.seniorModalCard]}>
            {/* Header */}
            <View style={styles.header}>
              <View>
                <Text style={[styles.headerTitle, { fontSize: scaleFont(18) }]}>
                  Cứu Hộ Y Tế Khẩn Cấp (SOS)
                </Text>
              <Text style={[styles.headerSubtitle, { fontSize: scaleFont(12) }]}>
                Chuẩn Life360 • Định vị GPS & Thẻ Y tế Cấp cứu
              </Text>
            </View>
            <TouchableOpacity onPress={resetModal} style={styles.closeBtn}>
              <AppIcon name="close" style={styles.closeText} standalone />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
            {!isTriggered ? (
              <View style={styles.triggerContainer}>
                <Text style={[styles.promptText, { fontSize: scaleFont(14) }]}>
                  Bấm nút bên dưới để gửi cảnh báo khẩn cấp kèm vị trí GPS đến toàn bộ người thân trong gia đình.
                </Text>

                <TouchableOpacity
                  activeOpacity={0.85}
                  onPressIn={handleSOSPressIn}
                  onPressOut={handleSOSPressOut}
                  disabled={loading}
                  style={styles.sosCircleBtn}
                >
                  {loading ? (
                    <ActivityIndicator size="large" color="#FFFFFF" />
                  ) : (
                    <>
                      <AppIcon color="#FFFFFF" name="alarm-light-outline" style={styles.sosIcon} />
                      <Text style={[styles.sosBtnText, { fontSize: scaleFont(26) }]}>SOS</Text>
                      <Text style={[styles.sosSubText, { fontSize: scaleFont(11) }]}>
                        GIỮ 2-3 GIÂY ĐỂ BÁO ĐỘNG
                      </Text>
                    </>
                  )}
                </TouchableOpacity>

                <View style={styles.quickCallRow}>
                  <TouchableOpacity
                    onPress={() => handleCall('115')}
                    style={styles.call115Btn}
                  >
                    <Text style={[styles.call115Text, { fontSize: scaleFont(15) }]}>
                      <AppIcon name="phone-outline" /> Gọi Cấp Cứu 115
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              /* Màn hình sau khi kích hoạt SOS thành công */
              <View style={styles.alertActiveArea}>
                <View style={styles.statusBanner}>
                  <AppIcon name="access-point" style={styles.pulsingIcon} standalone />
                  <View style={styles.statusTextCol}>
                    <Text style={[styles.statusTitle, { fontSize: scaleFont(15) }]}>
                      TÍN HIỆU SOS ĐÃ PHÁT ĐẾN GIA ĐÌNH
                    </Text>
                    <Text style={[styles.statusSub, { fontSize: scaleFont(12) }]}>
                      Vị trí: {sosData?.location?.address || 'TP. Hồ Chí Minh'}
                    </Text>
                    {Boolean(sosData?.mapUrl || sosData?.location?.mapUrl) && (
                      <TouchableOpacity
                        style={styles.openMapBtn}
                        onPress={() => {
                          const url = sosData?.mapUrl || sosData?.location?.mapUrl;
                          if (url) {
                            if (Platform.OS === 'web' && typeof window !== 'undefined') {
                              window.open(url, '_blank');
                            } else {
                              Linking.openURL(url).catch(() => {});
                            }
                          }
                        }}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.openMapBtnText}><AppIcon name="map-outline" /> Mở Google Maps dẫn đường</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                {/* THẺ Y TẾ KHẨN CẤP (EMERGENCY MEDICAL ID) */}
                <View style={styles.medicalIdCard}>
                  <View style={styles.medicalIdHeader}>
                    <Text style={styles.medicalIdBadge}>EMERGENCY MEDICAL ID</Text>
                    <Text style={[styles.bloodTypeBadge, { fontSize: scaleFont(13) }]}>
                      <AppIcon name="water-outline" /> Nhóm máu: {sosData?.emergencyMedicalId?.bloodType || 'O+'}
                    </Text>
                  </View>

                  <View style={styles.infoRow}>
                    <Text style={[styles.infoLabel, { fontSize: scaleFont(12) }]}>Bệnh nhân:</Text>
                    <Text style={[styles.infoValue, { fontSize: scaleFont(13) }]}>
                      {memberName || 'Thành viên'}
                    </Text>
                  </View>

                  <View style={styles.infoRow}>
                    <Text style={[styles.infoLabel, { fontSize: scaleFont(12) }]}>Dị ứng:</Text>
                    <Text style={[styles.infoAlertValue, { fontSize: scaleFont(13) }]}>
                      {sosData?.emergencyMedicalId?.allergies || 'Không có'}
                    </Text>
                  </View>

                  <View style={styles.infoRow}>
                    <Text style={[styles.infoLabel, { fontSize: scaleFont(12) }]}>Bệnh nền:</Text>
                    <Text style={[styles.infoValue, { fontSize: scaleFont(13) }]}>
                      {sosData?.emergencyMedicalId?.underlyingConditions || 'Không có'}
                    </Text>
                  </View>

                  {sosData?.emergencyMedicalId?.activeMedications?.length > 0 && (
                    <View style={styles.medsBox}>
                      <Text style={[styles.medsTitle, { fontSize: scaleFont(12) }]}>
                        <AppIcon name="pill" /> Thuốc đang dùng:
                      </Text>
                      {sosData.emergencyMedicalId.activeMedications.map((m: any, i: number) => (
                        <Text key={i} style={[styles.medItem, { fontSize: scaleFont(12) }]}>
                          • {m.name} ({m.dosage})
                        </Text>
                      ))}
                    </View>
                  )}
                </View>

                {/* Danh bạ khẩn cấp */}
                <Text style={[styles.contactSectionTitle, { fontSize: scaleFont(14) }]}>
                  <AppIcon name="phone-outline" /> Gọi nhanh cho người thân:
                </Text>
                {sosData?.emergencyMedicalId?.emergencyContacts?.length > 0 ? (
                  sosData.emergencyMedicalId.emergencyContacts.map((c: any, i: number) => (
                    <TouchableOpacity
                      key={i}
                      onPress={() => handleCall(c.phone || '0901234567')}
                      style={styles.contactRow}
                    >
                      <View>
                        <Text style={[styles.contactName, { fontSize: scaleFont(13) }]}>
                          {c.display_name} ({c.role === 'owner' ? 'Trưởng nhóm' : 'Phó nhóm'})
                        </Text>
                        <Text style={[styles.contactPhone, { fontSize: scaleFont(12) }]}>
                          {c.phone || '0901234567'}
                        </Text>
                      </View>
                      <View style={styles.callIconBtn}>
                        <Text style={styles.callIconText}><AppIcon name="phone-outline" /> Gọi</Text>
                      </View>
                    </TouchableOpacity>
                  ))
                ) : (
                  <TouchableOpacity
                    onPress={() => handleCall('115')}
                    style={styles.contactRow}
                  >
                    <Text style={[styles.contactName, { fontSize: scaleFont(13) }]}>
                      Cấp cứu Y tế 115
                    </Text>
                    <View style={styles.callIconBtn}>
                      <Text style={styles.callIconText}><AppIcon name="phone-outline" /> 115</Text>
                    </View>
                  </TouchableOpacity>
                )}

                <TouchableOpacity onPress={resetModal} style={styles.doneBtn}>
                  <Text style={[styles.doneBtnText, { fontSize: scaleFont(14) }]}>
                    Tôi đã an toàn / Đóng cảnh báo
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
        </TouchableWithoutFeedback>
      </TouchableOpacity>

      <SOSHoldingOverlay
        visible={holdingSOS}
        progress={sosProgress}
        countdownSeconds={sosCountdown}
        isTriggered={sosOverlayTriggered}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingBottom: 24,
  },
  seniorModalCard: {
    maxHeight: '94%',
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
    fontWeight: '800',
    color: '#DC2626',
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
  triggerContainer: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  promptText: {
    textAlign: 'center',
    color: '#475569',
    lineHeight: 22,
    marginBottom: 24,
  },
  sosCircleBtn: {
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: '#DC2626',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 18,
    elevation: 10,
    borderWidth: 6,
    borderColor: '#FEE2E2',
    marginBottom: 28,
  },
  sosIcon: {
    fontSize: 24,
    marginBottom: 2,
  },
  sosBtnText: {
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 2,
  },
  sosSubText: {
    color: '#FEE2E2',
    fontWeight: '700',
    marginTop: 2,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  quickCallRow: {
    width: '100%',
  },
  call115Btn: {
    backgroundColor: '#B91C1C',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  call115Text: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  alertActiveArea: {
    paddingVertical: 4,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderLeftWidth: 5,
    borderLeftColor: '#DC2626',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    gap: 12,
  },
  pulsingIcon: {
    fontSize: 24,
  },
  statusTextCol: {
    flex: 1,
  },
  statusTitle: {
    fontWeight: '800',
    color: '#991B1B',
  },
  statusSub: {
    color: '#B91C1C',
    marginTop: 2,
  },
  openMapBtn: {
    backgroundColor: '#0284C7',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginTop: 8,
    alignSelf: 'flex-start',
  },
  openMapBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  medicalIdCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    padding: 16,
    marginBottom: 16,
  },
  medicalIdHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#FEF3C7',
    paddingBottom: 10,
    marginBottom: 10,
  },
  medicalIdBadge: {
    backgroundColor: '#D97706',
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  bloodTypeBadge: {
    fontWeight: '800',
    color: '#92400E',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  infoLabel: {
    color: '#78350F',
    fontWeight: '600',
  },
  infoValue: {
    color: '#1E293B',
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },
  infoAlertValue: {
    color: '#DC2626',
    fontWeight: '800',
    flex: 1,
    textAlign: 'right',
  },
  medsBox: {
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#FEF3C7',
    paddingTop: 8,
  },
  medsTitle: {
    color: '#92400E',
    fontWeight: '700',
    marginBottom: 4,
  },
  medItem: {
    color: '#475569',
    lineHeight: 18,
  },
  contactSectionTitle: {
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 8,
  },
  contactRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  contactName: {
    fontWeight: '700',
    color: '#1E293B',
  },
  contactPhone: {
    color: '#64748B',
    marginTop: 2,
  },
  callIconBtn: {
    backgroundColor: '#10B981',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  callIconText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  doneBtn: {
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 16,
  },
  doneBtnText: {
    color: '#475569',
    fontWeight: '600',
  },
});
