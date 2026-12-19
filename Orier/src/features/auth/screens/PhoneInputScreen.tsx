import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '@navigation/types';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useAuthStore } from '../authStore';
import { COUNTRIES, countryOf, formatPhone, toDigits } from '../phone';
import { isIndian, sendOtp } from '../otp';
import { showError } from '@components/DialogHost';
import { OptionSheet } from '@components/OptionSheet';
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
  const update = useAuthStore(s => s.update);
  const [country, setCountry] = useState(() => countryOf(useAuthStore.getState().countryCode));
  const [picking, setPicking] = useState(false);
  const [focused, setFocused] = useState(false);
  const [sending, setSending] = useState(false);
  const keyboardOpen = useKeyboardOpen();

  return (
    <AuthScreen title="What's your number?">
      <View style={[styles.field, focused && styles.fieldFocused]}>
        <Pressable
          style={styles.country}
          onPress={() => setPicking(true)}
          accessibilityRole="button"
          accessibilityLabel={`Country: ${country.name} ${country.dial}. Change`}
        >
          <Text style={styles.flag}>{country.flag}</Text>
          <Icon name="chevron-down" size={14} color={colors.textMuted} style={styles.chevron} />
          <View style={styles.divider} />
          <Text style={styles.code}>{country.dial}</Text>
        </Pressable>
        <TextInput
          style={styles.input}
          value={formatPhone(phone, country)}
          onChangeText={t => update({ phoneNumber: toDigits(t, country) })}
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
        {!isIndian(country.dial) &&
          ' Google sends your code by SMS, and keeps your number to prevent spam and abuse. Carrier rates may apply.'}
      </Text>

      {!keyboardOpen && <Spacer />}
      <NextButton
        style={keyboardOpen && styles.nextInline}
        disabled={!country.valid.test(phone) || sending}
        isLoading={sending}
        onPress={async () => {
          setSending(true);
          try {
            await sendOtp(country.dial + phone);
            navigation.navigate('OtpVerify');
          } catch (e) {
            showError(e, 'Couldn’t send the code');
          } finally {
            setSending(false);
          }
        }}
      />

      <OptionSheet
        visible={picking}
        title="Choose your country"
        options={COUNTRIES.map(c => ({
          emoji: c.flag,
          label: c.name,
          hint: c.dial,
          onPress: () => {
            setCountry(c);
            update({ countryCode: c.dial, phoneNumber: '' });
          },
        }))}
        onClose={() => setPicking(false)}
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
    country: { height: '100%', flexDirection: 'row', alignItems: 'center' },
    flag: { fontSize: 24 },
    chevron: { marginLeft: 4 },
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
