import React from 'react';
import {
  TouchableOpacity,
  Text,
  ActivityIndicator,
  StyleSheet,
  TouchableOpacityProps,
  StyleProp,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';

interface ButtonProps extends TouchableOpacityProps {
  title: string;
  variant?: 'primary' | 'outline';
  size?: 'md' | 'sm';
  left?: React.ReactNode;
  right?: React.ReactNode;
  isLoading?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

export const Button: React.FC<ButtonProps> = ({
  title,
  variant = 'primary',
  size = 'md',
  left,
  right,
  isLoading = false,
  disabled,
  style,
  textStyle,
  ...props
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const outline = variant === 'outline';
  const isDisabled = !!(disabled || isLoading);

  return (
    <TouchableOpacity
      style={[
        styles.base,
        styles[size],
        outline ? styles.outline : styles.primary,
        isDisabled && styles.disabled,
        style,
      ]}
      disabled={isDisabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      {...props}
    >
      {isLoading ? (
        <ActivityIndicator
          size="small"
          color={outline ? colors.primary : '#FFFFFF'}
        />
      ) : (
        <>
          {left}
          <Text
            style={[
              styles.text,
              size === 'sm' && styles.textSm,
              outline && styles.outlineText,
              textStyle,
            ]}
          >
            {title}
          </Text>
          {right}
        </>
      )}
    </TouchableOpacity>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    base: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 999,
    },
    md: { height: 52, paddingHorizontal: 32, gap: 8 },
    sm: { height: 30, paddingHorizontal: 12, gap: 4 },
    primary: { backgroundColor: colors.primary },
    outline: {
      backgroundColor: 'transparent',
      borderWidth: 1.2,
      borderColor: colors.primary,
    },
    disabled: { opacity: 0.4 },
    text: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
    textSm: { fontSize: 12, fontWeight: '600' },
    outlineText: { color: colors.primary },
  });
