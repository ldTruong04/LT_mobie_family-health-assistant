import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Image,
  Alert,
  Share,
  Platform,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { Button } from './Button';
import { getStandardQRCodeUrl } from '../../utils/qrcode';

import { AppIcon } from './AppIcon';
interface QRCodeModalProps {
  visible: boolean;
  onClose: () => void;
  inviteCode?: string;
  familyName?: string;
  onOpenScanner?: () => void;
}

export const QRCodeModal: React.FC<QRCodeModalProps> = ({
  visible,
  onClose,
  inviteCode = '',
  familyName = 'Gia đình của tôi',
  onOpenScanner,
}) => {
  const [copied, setCopied] = useState(false);

  // Standard QR Payload conforming to international standards:
  // e.g. "FHASSIST:FAMILY:ABC12345" or plain standard invite code
  const qrPayload = inviteCode.trim();
  const qrImageUrl = getStandardQRCodeUrl(qrPayload, 320);

  const handleCopy = async () => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(inviteCode);
      } else {
        await Clipboard.setStringAsync(inviteCode);
      }
      setCopied(true);
      Alert.alert('Đã sao chép', `Đã sao chép mã mời: ${inviteCode}`);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      Alert.alert('Mã mời gia đình', `Mã mời của bạn là: ${inviteCode}`);
    }
  };

  const handleShare = async () => {
    try {
      await Share.share({
        message: `Tham gia nhóm gia đình "${familyName}" trên Family Health Assistant với mã mời: ${inviteCode}`,
        title: 'Mã mời gia đình',
      });
    } catch (e) {
      console.warn('Lỗi chia sẻ mã:', e);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <TouchableOpacity
        style={styles.overlay}
        activeOpacity={1}
        onPress={onClose}
      >
        <TouchableWithoutFeedback>
          <View style={[styles.container, shadows.soft]}>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <AppIcon name="close" style={styles.closeText} standalone />
          </TouchableOpacity>

          {/* Header matching Figma: ma-moi-thanh-vien */}
          <Text style={styles.headerTitle}>Mã mời thành viên</Text>
          <Text style={styles.headerSub}>
            Quét mã QR hoặc nhập mã dưới đây để tham gia vào không gian gia đình
          </Text>

          <View style={styles.familyBadge}>
            <Text style={styles.familyBadgeText}><AppIcon name="home-outline" /> {familyName}</Text>
          </View>

          {/* Standard International QR Code Container */}
          <View style={[styles.qrWrapper, shadows.soft]}>
            <Image
              source={{ uri: qrImageUrl }}
              style={styles.qrImage}
              resizeMode="contain"
            />
            <View style={styles.qrCornersBorder}>
              <View style={[styles.cornerBox, styles.cornerTL]} />
              <View style={[styles.cornerBox, styles.cornerTR]} />
              <View style={[styles.cornerBox, styles.cornerBL]} />
              <View style={[styles.cornerBox, styles.cornerBR]} />
            </View>
          </View>

          <Text style={styles.scanNoticeText}>
            <AppIcon name="check" /> Mã QR chuẩn quốc tế (Quét được qua Camera điện thoại, Zalo, Google Lens)
          </Text>

          {/* Code Box with Copy button */}
          <View style={styles.codeContainer}>
            <View style={styles.codeTextBox}>
              <Text style={styles.codeLabel}>Mã mời gia đình:</Text>
              <Text style={styles.codeText}>{inviteCode}</Text>
            </View>
            <TouchableOpacity style={styles.copyBtn} onPress={handleCopy} activeOpacity={0.7}>
              <Text style={styles.copyBtnText}>{copied ? <><AppIcon name="check" />{" Đã chép"}</> : 'Sao chép'}</Text>
            </TouchableOpacity>
          </View>

          {/* Action buttons */}
          <View style={styles.actionsRow}>
            <Button
              title="Chia sẻ mã mời"
              onPress={handleShare}
              style={{ flex: 1, marginRight: spacing.xs }}
            />
            {onOpenScanner ? (
              <Button
                title="Quét mã QR"
                variant="outline"
                onPress={() => {
                  onClose();
                  onOpenScanner();
                }}
                style={{ flex: 1, marginLeft: spacing.xs }}
              />
            ) : null}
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
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  container: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    alignItems: 'center',
  },
  closeBtn: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    padding: spacing.xs,
    zIndex: 10,
  },
  closeText: {
    fontSize: 20,
    color: colors.textSecondary,
  },
  headerTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  headerSub: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: spacing.sm,
    lineHeight: 18,
  },
  familyBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    marginBottom: spacing.md,
  },
  familyBadgeText: {
    ...typography.caption,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  qrWrapper: {
    width: 210,
    height: 210,
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
    position: 'relative',
    marginBottom: spacing.xs,
  },
  qrImage: {
    width: 180,
    height: 180,
  },
  qrCornersBorder: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: 4,
    bottom: 4,
    pointerEvents: 'none',
  },
  cornerBox: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderColor: colors.primary,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 4,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 4,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 4,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 4,
  },
  scanNoticeText: {
    fontSize: 10,
    color: colors.primaryDark,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  codeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceSecondary,
    width: '100%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  codeTextBox: {
    flex: 1,
  },
  codeLabel: {
    ...typography.caption,
    fontSize: 11,
    color: colors.textSecondary,
  },
  codeText: {
    ...typography.h2,
    color: colors.primaryDark,
    letterSpacing: 3,
  },
  copyBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
    borderRadius: borderRadius.md,
  },
  copyBtnText: {
    ...typography.caption,
    color: colors.textInverted,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    width: '100%',
  },
});
