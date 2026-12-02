import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import { NotificationBellButton } from './NotificationBellButton';
import { useAuth } from '../../context/AuthContext';
import { useFamily } from '../../context/FamilyContext';
import { useSeniorMode } from '../../context/SeniorModeContext';
import { colors, typography, spacing, shadows } from '../../theme';

import { AppIcon } from './AppIcon';
interface HeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBackPress?: () => void;
  showMemberSelector?: boolean;
  onMemberSelectorPress?: () => void;
  rightAction?: React.ReactNode;
  style?: ViewStyle;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  subtitle,
  showBack = false,
  onBackPress,
  showMemberSelector = true,
  onMemberSelectorPress,
  rightAction,
  style,
}) => {
  const { user } = useAuth();
  const { families, activeMember } = useFamily();
  const { scaleFont } = useSeniorMode();

  const hasFamily = Boolean(
    activeMember?.familyId &&
    families &&
    families.length > 0 &&
    families.some((f) => Boolean(f.family_id))
  );

  return (
    <View style={[styles.container, shadows.soft, style]}>
      {/* Thanh định danh tài khoản đang đăng nhập (Active User Bar) */}
      <View style={styles.activeUserBar}>
        <View style={styles.activeUserPill}>
          <View style={styles.liveDot} />
          <Text style={[styles.activeUserText, { fontSize: scaleFont(11) }]} numberOfLines={1}>
            Tài khoản: <Text style={{ fontWeight: '700', color: colors.primary }}>{user?.fullName || user?.full_name || 'Đang đăng nhập'}</Text>
          </Text>
        </View>
      </View>

      <View style={styles.topRow}>
        {showBack ? (
          <TouchableOpacity style={styles.backButton} onPress={onBackPress}>
            <Text style={[styles.backText, { fontSize: scaleFont(28) }]}>‹</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.titleContainer}>
          <Text style={[styles.title, { fontSize: scaleFont(20) }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? <Text style={[styles.subtitle, { fontSize: scaleFont(12) }]}>{subtitle}</Text> : null}
        </View>

        <View style={styles.rightControlsRow}>
          {rightAction ? <View style={styles.rightContainer}>{rightAction}</View> : null}
          {showMemberSelector ? (
            <TouchableOpacity
              style={styles.familyBtn}
              onPress={onMemberSelectorPress}
              activeOpacity={0.75}
              accessibilityLabel="Quản lý nhóm gia đình"
            >
              <Text style={styles.familyBtnText}>{hasFamily ? <AppIcon name="home-outline" /> : <AppIcon name="account-group-outline" />}</Text>
            </TouchableOpacity>
          ) : null}
          <NotificationBellButton />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm + 4,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  activeUserBar: {
    marginBottom: spacing.xs,
    flexDirection: 'row',
  },
  activeUserPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#16A34A',
    marginRight: 6,
  },
  activeUserText: {
    fontSize: 11,
    color: '#15803D',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 36,
  },
  backButton: {
    paddingRight: spacing.sm,
    paddingVertical: spacing.xs,
  },
  backText: {
    fontSize: 28,
    lineHeight: 28,
    color: colors.primary,
    fontWeight: '300',
  },
  titleContainer: {
    flex: 1,
  },
  title: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  rightControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: spacing.xs,
  },
  rightContainer: {
    marginLeft: spacing.xs,
  },
  familyBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primaryLight,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  familyBtnText: {
    fontSize: 17,
  },
});
