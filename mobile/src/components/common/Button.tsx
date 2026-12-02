import React from 'react';
import {
  TouchableOpacity,
  Text,
  ActivityIndicator,
  StyleSheet,
  ViewStyle,
  TextStyle,
  TouchableOpacityProps,
} from 'react-native';
import { colors, typography, spacing, borderRadius } from '../../theme';
import { useSeniorMode } from '../../context/SeniorModeContext';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends TouchableOpacityProps {
  title: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  title,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  style,
  textStyle,
  icon,
  onPress,
  ...props
}) => {
  const { scaleFont } = useSeniorMode();

  const getContainerStyle = (): ViewStyle => {
    let bg = colors.primary;
    let border = 'transparent';

    switch (variant) {
      case 'secondary':
        bg = colors.secondary;
        break;
      case 'outline':
        bg = 'transparent';
        border = colors.primary;
        break;
      case 'danger':
        bg = colors.statusDanger;
        break;
      case 'primary':
      default:
        bg = colors.primary;
        break;
    }

    let paddingVertical = spacing.sm + 4; // 12pt
    let paddingHorizontal = spacing.md;

    if (size === 'sm') {
      paddingVertical = spacing.xs + 2;
      paddingHorizontal = spacing.sm;
    } else if (size === 'lg') {
      paddingVertical = spacing.md;
      paddingHorizontal = spacing.lg;
    }

    return {
      backgroundColor: disabled ? colors.border : bg,
      borderColor: disabled ? colors.border : border,
      borderWidth: variant === 'outline' ? 1.5 : 0,
      paddingVertical,
      paddingHorizontal,
      borderRadius: borderRadius.md,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      opacity: disabled || loading ? 0.7 : 1,
    };
  };

  const getTextStyle = (): TextStyle => {
    let color = colors.textInverted;

    if (variant === 'outline') {
      color = colors.primary;
    }

    if (disabled) {
      color = colors.textMuted;
    }

    let fontSize = 14;
    if (size === 'sm') fontSize = 12;
    if (size === 'lg') fontSize = 16;

    return {
      color,
      fontSize: scaleFont(fontSize),
      fontWeight: '600',
    };
  };

  return (
    <TouchableOpacity
      style={[getContainerStyle(), style]}
      disabled={disabled || loading}
      onPress={onPress}
      activeOpacity={0.8}
      {...props}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'outline' ? colors.primary : colors.textInverted}
        />
      ) : (
        <>
          {icon ? <Text style={styles.iconContainer}>{icon}</Text> : null}
          <Text style={[getTextStyle(), textStyle]}>{title}</Text>
        </>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  iconContainer: {
    marginRight: spacing.xs + 2,
  },
});
