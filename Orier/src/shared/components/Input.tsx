import React, { useState } from 'react';
import {
  View,
  TextInput,
  Text,
  StyleSheet,
  TextInputProps,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  right?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  right,
  containerStyle,
  onFocus,
  onBlur,
  ...props
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const styles = useStyles(getStyles);
  const colors = useThemeColors();

  return (
    <View style={[styles.container, containerStyle]}>
      {label && <Text style={styles.label}>{label}</Text>}
      <View
        style={[
          styles.inputContainer,
          isFocused && styles.focusedInput,
          !!error && styles.errorInput,
        ]}
      >
        <TextInput
          style={styles.textInput}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={label}
          onFocus={e => {
            setIsFocused(true);
            onFocus?.(e);
          }}
          onBlur={e => {
            setIsFocused(false);
            onBlur?.(e);
          }}
          {...props}
        />
        {right}
      </View>
      {error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    container: { marginBottom: 20, width: '100%' },
    label: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
      marginBottom: 8,
    },
    inputContainer: {
      height: 52,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: 14,
      backgroundColor: colors.surface,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
    },
    focusedInput: { borderColor: colors.primary },
    errorInput: { borderColor: colors.error },
    textInput: {
      flex: 1,
      height: '100%',
      color: colors.text,
      fontSize: 15,
    },
    errorText: { fontSize: 12, color: colors.error, marginTop: 4 },
  });
