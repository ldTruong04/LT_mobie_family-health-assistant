import React from 'react';
import { View, Text, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { WarningLevel } from '../../types';
import { colors, typography, spacing, borderRadius } from '../../theme';

interface WarningBadgeProps {
  level: WarningLevel;
  customText?: string;
  size?: 'sm' | 'md';
  style?: ViewStyle;
}

export const WarningBadge: React.FC<WarningBadgeProps> = ({
  level,
  customText,
  size = 'md',
  style,
}) => {
  const getBadgeColors = () => {
    switch (level) {
      case 'danger':
        return {
          bg: colors.statusDangerBg,
          text: colors.statusDanger,
          defaultLabel: 'Nguy hiểm',
        };
      case 'warning':
        return {
          bg: colors.statusWarningBg,
          text: colors.statusWarning,
          defaultLabel: 'Cần lưu ý',
        };
      case 'normal':
      default:
        return {
          bg: colors.statusNormalBg,
          text: colors.statusNormal,
          defaultLabel: 'An toàn',
        };
    }
  };

  const { bg, text, defaultLabel } = getBadgeColors();

  const isSmall = size === 'sm';

  const containerStyle: ViewStyle = {
    backgroundColor: bg,
    paddingHorizontal: isSmall ? spacing.xs + 2 : spacing.sm + 2,
    paddingVertical: isSmall ? 2 : spacing.xs,
    borderRadius: borderRadius.full,
    alignSelf: 'flex-start',
  };

  const textStyle: TextStyle = {
    color: text,
    fontSize: isSmall ? 11 : typography.caption.fontSize,
    fontWeight: '600',
  };

  return (
    <View style={[containerStyle, style]}>
      <Text style={textStyle}>{customText || defaultLabel}</Text>
    </View>
  );
};
