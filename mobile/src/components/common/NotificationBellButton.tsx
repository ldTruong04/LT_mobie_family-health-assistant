import React from 'react';
import { TouchableOpacity, View, Text, StyleSheet } from 'react-native';
import { useNotifications } from '../../context/NotificationContext';
import { colors } from '../../theme';

import { AppIcon } from './AppIcon';
export const NotificationBellButton: React.FC = () => {
  const { unreadCount, openModal } = useNotifications();

  return (
    <TouchableOpacity style={styles.bellBtn} onPress={openModal} activeOpacity={0.7}>
      <AppIcon name="bell-outline" style={styles.bellIcon} standalone />
      {unreadCount > 0 ? (
        <View style={styles.badgeContainer}>
          <Text style={styles.badgeText}>
            {unreadCount > 99 ? '99+' : unreadCount}
          </Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  bellBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceSecondary,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginLeft: 8,
  },
  bellIcon: {
    fontSize: 18,
  },
  badgeContainer: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: colors.statusDanger,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  badgeText: {
    color: colors.textInverted,
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
  },
});
