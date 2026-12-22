import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, NativeModules } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '@navigation/types';
import { lightColors } from '@theme/colors';
import { useStyles } from '@theme/useStyles';
import { useAuthStore } from '../authStore';
import { routeFor, signIn } from '../session';
import { formatPhone, pickCountry } from '../phone';
import { isIndian, onAutoVerified, sendOtp, verifyOtp } from '../otp';
import { showError } from '@components/DialogHost';
import {
  AuthScreen,
  NextButton,
  Spacer,
  useKeyboardOpen,
} from '../components/AuthScreen';

const OTP_LENGTH = 6;
// 3 min, above the server's 1-per-60s limit, so a resend at 0 never hits "wait a minute"; codes live 5 min (OTP_TTL)
const RESEND_SECONDS = 180;

type Props = NativeStackScreenProps<RootStackParamList, 'OtpVerify'>;

export const OtpVerifyScreen: React.FC<Props> = ({ navigation }) => {
  const styles = useStyles(getStyles);
  const phone = useAuthStore(s => s.phoneNumber);
  const country = pickCountry(useAuthStore(s => s.country));
  const countryCode = country.dial;
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [code, setCode] = useState('');
  const [focused, setFocused] = useState(false);
  const [seconds, setSeconds] = useState(RESEND_SECONDS);
  const [busy, setBusy] = useState(false);
  const verifying = useRef(false); // Firebase's auto sign-in and a tap on Next can land together
  const keyboardOpen = useKeyboardOpen();

  // Android: our own OTP SMS fills the boxes by itself (SmsOtpModule), then verifies. Firebase reads its own
  const listenForSms = () =>
    isIndian(countryCode) &&
    NativeModules.SmsOtp?.listen().then((msg: string | null) => {
      const otp = msg?.match(/\b\d{6}\b/)?.[0];
      if (otp) {
        setCode(otp);
        verify(otp);
      }
    });

  useEffect(() => {
    if (!isIndian(countryCode)) return onAutoVerified(verify);
    listenForSms();
    return () => NativeModules.SmsOtp?.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!seconds) return;
    const t = setTimeout(() => setSeconds(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  // Tapping boxes must re-open the keyboard even if the input is still focused
  const openKeyboard = () => {
    inputRef.current?.blur();
    inputRef.current?.focus();
  };

  const resend = () => {
    setCode('');
    setSeconds(RESEND_SECONDS);
    listenForSms();
    sendOtp(countryCode + phone).catch(e => {
      setSeconds(0);
      showError(e, 'Couldn’t send the code');
    });
  };

  const verify = async (otp = code) => {
    if (verifying.current) return;
    verifying.current = true;
    setBusy(true);
    try {
      const res = await verifyOtp(countryCode + phone, otp);
      await signIn(res);
      // Returning users go straight back to where they left off
      navigation.reset({ index: 0, routes: [{ name: routeFor(res.user.onboardingStep) }] });
    } catch (e) {
      setCode('');
      showError(e, 'Couldn’t verify the code');
    } finally {
      verifying.current = false;
      setBusy(false);
    }
  };

  return (
    <AuthScreen
      title={'Enter the code we just\ntext you'}
      subtitle={
        <>
          We have sent a verification code to phone number{'\n'}
          <Text style={styles.strong}>
            {countryCode} {formatPhone(phone, country)}
          </Text>
        </>
      }
    >
      <Pressable
        style={styles.boxes}
        onPress={openKeyboard}
        accessibilityRole="button"
        accessibilityLabel={`Verification code, ${code.length} of ${OTP_LENGTH} digits entered`}
      >
        {Array.from({ length: OTP_LENGTH }, (_, i) => (
          <View
            key={i}
            style={[
              styles.box,
              focused &&
                i === Math.min(code.length, OTP_LENGTH - 1) &&
                styles.boxActive,
            ]}
          >
            <Text style={styles.digit}>{code[i] ?? ''}</Text>
          </View>
        ))}
        {/* One real input drives the 6 boxes; invisible but focusable, supports SMS autofill */}
        <TextInput
          ref={inputRef}
          style={styles.hiddenInput}
          value={code}
          onChangeText={t => setCode(t.replace(/\D/g, '').slice(0, OTP_LENGTH))}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          maxLength={OTP_LENGTH}
          autoFocus
          caretHidden
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
      </Pressable>

      {seconds > 0 ? (
        <Text style={styles.resend}>
          Resend code in{' '}
          <Text style={styles.timer}>
            0{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </Text>
        </Text>
      ) : (
        <Text style={styles.resend}>
          Didn't receive it{' '}
          <Text style={styles.link} onPress={resend} accessibilityRole="link">
            Resend it
          </Text>
        </Text>
      )}

      {!keyboardOpen && <Spacer />}
      <NextButton
        disabled={code.length !== OTP_LENGTH || busy}
        isLoading={busy}
        onPress={() => verify()}
        style={keyboardOpen && styles.nextInline}
      />
    </AuthScreen>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    strong: { color: colors.text, fontWeight: '700' },
    boxes: {
      marginTop: 28,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    box: {
      width: 46,
      height: 50,
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    boxActive: { borderColor: '#3F3D9E', borderWidth: 1.5 },
    digit: { fontSize: 20, fontWeight: '600', color: colors === lightColors ? '#1E2B6F' : colors.text },
    hiddenInput: {
      ...StyleSheet.absoluteFill,
      opacity: 0, // ponytail: opacity 0 (not display:none) so Android still lets it take focus
      color: 'transparent',
    },
    resend: {
      marginTop: 16,
      textAlign: 'center',
      fontSize: 13,
      color: colors.text,
    },
    timer: { color: colors.primary, fontWeight: '700' },
    link: {
      color: colors.primary,
      fontWeight: '600',
      textDecorationLine: 'underline',
    },
    nextInline: { marginTop: 32 },
  });
