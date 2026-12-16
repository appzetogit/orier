import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '@navigation/types';
import { Button } from '@components/Button';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { AuthScreen, Spacer } from '../components/AuthScreen';
import { applyMe } from '../session';
import { api } from '@services/api';
import { ApiError } from '@services/apiClient';
import { showError } from '@components/DialogHost';

const DOC_LINES = [100, 80, 100, 60, 90] as const;

type Props = NativeStackScreenProps<RootStackParamList, 'Terms'>;

export const TermsScreen: React.FC<Props> = ({ navigation }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  // Consent must be opt-in: the box starts empty. The documents open from the links in the sentence.
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);

  // Consent is recorded on the server against the document versions that are live right now
  const onAgree = async () => {
    setBusy(true);
    try {
      const { legal } = await api.config();
      applyMe(await api.consent(legal.terms, legal.privacy));
      navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
    } catch (e) {
      // The documents changed while this screen was open: agree again to the new ones
      if (e instanceof ApiError && e.code === 'legal_outdated')
        setAgreed(false);
      showError(e, 'Couldn’t continue');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScreen
      title={'Terms and Conditions &\nPrivacy policy.'}
      onBack={navigation.goBack}
      centered
    >
      {/* Illustration: document + shield */}
      <View style={styles.illo}>
        <View style={styles.doc}>
          {DOC_LINES.map((w, i) => (
            <View key={i} style={[styles.line, { width: `${w}%` }]} />
          ))}
        </View>
        <View style={styles.shield}>
          <Icon name="shield-checkmark" size={58} color={colors.primary} />
        </View>
        <View style={[styles.spark, styles.sparkTop]} />
        <View style={[styles.spark, styles.sparkLeft]} />
      </View>

      <Spacer />

      <Pressable
        style={styles.checkRow}
        onPress={() => setAgreed(a => !a)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agreed }}
      >
        <View style={[styles.box, agreed && styles.boxOn]}>
          {agreed && <Icon name="checkmark" size={13} color="#FFFFFF" />}
        </View>
        <Text style={styles.checkText}>
          I have read and I am agreeing to your{' '}
          <Text
            style={styles.link}
            onPress={() => navigation.navigate('Legal', { tab: 'terms' })}
          >
            Terms and Conditions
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
      </Pressable>

      <Button
        title="I agree"
        disabled={!agreed || busy}
        isLoading={busy}
        onPress={onAgree}
        style={styles.agree}
      />
    </AuthScreen>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    illo: {
      marginTop: 40,
      alignSelf: 'center',
      width: 200,
      height: 200,
      borderRadius: 100,
      backgroundColor: '#EAF1FD',
      alignItems: 'center',
      justifyContent: 'center',
    },
    doc: {
      width: 112,
      height: 136,
      borderRadius: 14,
      backgroundColor: '#FFFFFF',
      padding: 18,
      gap: 10,
      shadowColor: '#2365F6',
      shadowOpacity: 0.12,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
      elevation: 4,
    },
    line: { height: 6, borderRadius: 3, backgroundColor: '#DCE3EE' },
    shield: { position: 'absolute', right: 26, bottom: 30 },
    spark: {
      position: 'absolute',
      width: 12,
      height: 3,
      borderRadius: 2,
      backgroundColor: colors.primary,
    },
    sparkTop: { right: 18, top: 70, transform: [{ rotate: '-45deg' }] },
    sparkLeft: { left: 4, bottom: 52 },
    checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    box: {
      width: 18,
      height: 18,
      borderRadius: 4,
      borderWidth: 1.5,
      borderColor: colors.textMuted,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
    checkText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    link: {
      color: colors.primary,
      fontWeight: '600',
      textDecorationLine: 'underline',
    },
    agree: { marginTop: 24, alignSelf: 'center', width: 150 },
  });
