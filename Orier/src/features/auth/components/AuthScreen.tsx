import React, { useEffect, useState } from 'react';
import {
  Keyboard,
  View,
  Text,
  Image,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { Button } from '@components/Button';
import { darkColors, lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';

const LOGO = require('../../../assets/reactanglelogo.png');

/** True while the system keyboard is visible (Next jumps up under the content per design). */
export const useKeyboardOpen = () => {
  // The keyboard can already be up on mount (phone → OTP keeps it open), and no keyboardDidShow follows
  const [open, setOpen] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
};

interface AuthScreenProps {
  title: string;
  subtitle?: React.ReactNode;
  onBack?: () => void;
  /** Shows "Skip" at the top right, for optional steps. */
  onSkip?: () => void;
  centered?: boolean;
  /** Rendered edge-to-edge under the content (custom keypad). */
  keypad?: React.ReactNode;
  children: React.ReactNode;
}

/** Shared onboarding shell: logo header, big title, optional subtitle. */
export const AuthScreen: React.FC<AuthScreenProps> = ({
  title,
  subtitle,
  onBack,
  onSkip,
  centered,
  keypad,
  children,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        // RN 0.87 Android is edge-to-edge, so adjustResize no longer lifts content
        behavior="padding"
      >
        <View style={styles.header}>
          {onBack && (
            <Pressable
              onPress={onBack}
              style={styles.back}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Icon name="arrow-back" size={20} color={colors.text} />
            </Pressable>
          )}
          <Image
            source={LOGO}
            tintColor={colors === darkColors ? colors.text : undefined}
            style={styles.logo}
            resizeMode="contain"
            accessibilityLabel="Orier"
          />
          {onSkip && (
            <Pressable
              onPress={onSkip}
              style={styles.skip}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Skip this step"
            >
              <Text style={styles.skipText}>Skip</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.body}>
          <Text style={[styles.title, centered && styles.center]}>{title}</Text>
          {subtitle ? (
            <Text style={[styles.subtitle, centered && styles.center]}>
              {subtitle}
            </Text>
          ) : null}
          {children}
        </View>

        {keypad}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const shared = StyleSheet.create({
  flex: { flex: 1 },
  next: { alignSelf: 'center', width: 150 },
});

export const Spacer = () => <View style={shared.flex} />;

export const NextButton: React.FC<{
  onPress: () => void;
  disabled?: boolean;
  isLoading?: boolean;
  title?: string;
  style?: StyleProp<ViewStyle>;
}> = ({ title = 'Next', style, ...props }) => (
  <Button
    title={title}
    right={<Icon name="arrow-forward" size={20} color="#FFFFFF" />}
    style={[shared.next, style]}
    {...props}
  />
);

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    header: { height: 64, alignItems: 'center', justifyContent: 'center' },
    back: {
      position: 'absolute',
      left: 16,
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOpacity: 0.06,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 2,
    },
    logo: { width: 76, height: 32 },
    skip: {
      position: 'absolute',
      right: 20,
      height: 36,
      justifyContent: 'center',
    },
    skipText: { fontSize: 15, fontWeight: '600', color: colors.primary },
    body: { flex: 1, paddingHorizontal: 20, paddingBottom: 20 },
    title: {
      fontSize: 27,
      lineHeight: 35,
      fontWeight: '800',
      color: colors.text,
      letterSpacing: -0.4,
      marginTop: 16,
    },
    subtitle: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textSecondary,
      marginTop: 8,
    },
    center: { textAlign: 'center' },
  });
