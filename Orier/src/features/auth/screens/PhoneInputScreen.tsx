import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '@navigation/types';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useAuthStore } from '../authStore';
import { isValidPhone, toDigits } from '../phone';
import { api } from '@services/api';
import { showError } from '@components/DialogHost';
import {
  AuthScreen,
  NextButton,
  Spacer,
  useKeyboardOpen,
} from '../components/AuthScreen';


type Props = NativeStackScreenProps<RootStackParamList, 'PhoneInput'>;

export const PhoneInputScreen: React.FC<Props> = ({ navigation }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const phone = useAuthStore(s => s.phoneNumber);
  const countryCode = useAuthStore(s => s.countryCode);
  const update = useAuthStore(s => s.update);
  const [focused, setFocused] = useState(false);
  const [sending, setSending] = useState(false);
  const keyboardOpen = useKeyboardOpen();

  // Shown as "61234 45670", stored as digits only
  const formatted =
    phone.length > 5 ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone;

  return (
    <AuthScreen title="What's your number?">
      <View style={[styles.field, focused && styles.fieldFocused]}>
        <View style={styles.flagBox}>
          <Text style={styles.flag}>🇮🇳</Text>
        </View>
        <View style={styles.divider} />
        <Text style={styles.code}>{countryCode}</Text>
        <TextInput
          style={styles.input}
          value={formatted}
          onChangeText={t =>
            update({ phoneNumber: toDigits(t) })
          }
          placeholder="Enter your number"
          placeholderTextColor={colors.textMuted}
          keyboardType="number-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          returnKeyType="done"
          accessibilityLabel="Phone number"
        />
      </View>

      <Text style={styles.terms}>
        by signing up, you're agreeing to our{' '}
        <Text
          style={styles.link}
          onPress={() => navigation.navigate('Legal', { tab: 'terms' })}
        >
          Terms of Service
        </Text>{' '}
        and{' '}
        <Text
          style={styles.link}
          onPress={() => navigation.navigate('Legal', { tab: 'privacy' })}
        >
          Privacy Policy
        </Text>
        .
      </Text>

      {!keyboardOpen && <Spacer />}
      <NextButton
        style={keyboardOpen && styles.nextInline}
        disabled={!isValidPhone(phone) || sending}
        isLoading={sending}
        onPress={async () => {
          setSending(true);
          try {
            await api.sendOtp(countryCode + phone);
            navigation.navigate('OtpVerify');
          } catch (e) {
            showError(e, 'Couldn’t send the code');
          } finally {
            setSending(false);
          }
        }}
      />
    </AuthScreen>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    field: {
      marginTop: 28,
      height: 52,
      borderRadius: 14,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 12,
    },
    fieldFocused: { borderColor: colors.primary },
    flagBox: { alignItems: 'center', justifyContent: 'center' },
    flag: { fontSize: 24 },
    divider: {
      width: 1,
      height: 22,
      backgroundColor: colors.border,
      marginLeft: 10,
    },
    code: {
      marginLeft: 10,
      fontSize: 17,
      fontWeight: '500',
      color: colors.textSecondary,
    },
    input: {
      flex: 1,
      height: '100%',
      marginLeft: 8,
      paddingRight: 12,
      fontSize: 17,
      fontWeight: '600',
      color: colors === lightColors ? '#1E2B6F' : colors.text,
      letterSpacing: 0.3,
    },
    terms: {
      marginTop: 14,
      fontSize: 11,
      lineHeight: 17,
      color: colors.textSecondary,
      textAlign: 'center',
      paddingHorizontal: 12,
    },
    nextInline: { marginTop: 40 },
    link: {
      color: colors.primary,
      fontWeight: '600',
      textDecorationLine: 'underline',
    },
  });
