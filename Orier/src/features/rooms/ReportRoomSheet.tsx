import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { Button } from '@components/Button';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { api } from '@services/api';
import { showError } from '@components/DialogHost';

const REASONS = [
  { key: 'spam', label: 'Spam or misleading', icon: 'alert-octagon-outline' },
  {
    key: 'harassment',
    label: 'Harassment or bullying',
    icon: 'account-alert-outline',
  },
  {
    key: 'hate',
    label: 'Hate speech or symbols',
    icon: 'emoticon-angry-outline',
  },
  { key: 'sexual', label: 'Nudity or sexual content', icon: 'eye-off-outline' },
  {
    key: 'violence',
    label: 'Violence or dangerous acts',
    icon: 'alert-outline',
  },
  { key: 'scam', label: 'Scam or fraud', icon: 'cash-remove' },
  { key: 'ip', label: 'Intellectual property violation', icon: 'copyright' },
  {
    key: 'other',
    label: 'Something else',
    icon: 'dots-horizontal-circle-outline',
  },
] as const;

type ReasonKey = (typeof REASONS)[number]['key'];

interface Props {
  visible: boolean;
  roomId: string;
  roomTitle: string;
  onClose: () => void;
  onReported: () => void;
}

export const ReportRoomSheet: React.FC<Props> = ({
  visible,
  roomId,
  roomTitle,
  onClose,
  onReported,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState<ReasonKey | null>(null);
  const [details, setDetails] = useState('');
  const [step, setStep] = useState<'pick' | 'sending' | 'done'>('pick');

  // Fresh form every time the sheet opens
  useEffect(() => {
    if (visible) {
      setReason(null);
      setDetails('');
      setStep('pick');
    }
  }, [visible]);

  const needsDetails = reason === 'other';
  const canSubmit = !!reason && (!needsDetails || details.trim().length >= 5);

  const submit = () => {
    setStep('sending');
    api.reportRoom(roomId, reason!, details.trim()).then(
      () => {
        setStep('done');
        onReported();
      },
      e => {
        setStep('pick');
        showError(e, 'Report not sent');
      },
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityLabel="Close"
      />
      <KeyboardAvoidingView
        behavior="padding"
        style={styles.bottom}
        pointerEvents="box-none"
      >
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.handle} />

          {step === 'done' ? (
            <View style={styles.done}>
              <View style={styles.doneIcon}>
                <MCIcon name="check" size={30} color="#FFFFFF" />
              </View>
              <Text style={styles.title}>Thanks for reporting</Text>
              <Text style={styles.sub}>
                Our safety team will review “{roomTitle}”. We won’t tell the
                host who reported it.
              </Text>
              <Button title="Done" onPress={onClose} style={styles.cta} />
            </View>
          ) : (
            <>
              <Text style={styles.title}>Report room</Text>
              <Text style={styles.sub}>
                Why are you reporting “{roomTitle}”?
              </Text>

              <ScrollView
                style={styles.list}
                keyboardShouldPersistTaps="handled"
              >
                {REASONS.map(r => {
                  const on = reason === r.key;
                  return (
                    <Pressable
                      key={r.key}
                      onPress={() => setReason(r.key)}
                      style={[styles.option, on && styles.optionOn]}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                    >
                      <MCIcon
                        name={r.icon}
                        size={20}
                        color={on ? colors.primary : colors.textSecondary}
                      />
                      <Text
                        style={[styles.optionText, on && styles.optionTextOn]}
                      >
                        {r.label}
                      </Text>
                      <View style={[styles.radio, on && styles.radioOn]}>
                        {on && <View style={styles.radioDot} />}
                      </View>
                    </Pressable>
                  );
                })}

                {needsDetails && (
                  <TextInput
                    style={styles.details}
                    value={details}
                    onChangeText={setDetails}
                    placeholder="Tell us what’s wrong (at least 5 characters)"
                    placeholderTextColor={colors.textMuted}
                    multiline
                    maxLength={300}
                    textAlignVertical="top"
                    autoFocus
                    accessibilityLabel="Report details"
                  />
                )}
              </ScrollView>

              <Pressable
                style={[styles.submit, !canSubmit && styles.submitDisabled]}
                disabled={!canSubmit || step === 'sending'}
                onPress={submit}
                accessibilityRole="button"
              >
                {step === 'sending' ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <MCIcon name="flag-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.submitText}>Report</Text>
                  </>
                )}
              </Pressable>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    backdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
    },
    bottom: { flex: 1, justifyContent: 'flex-end' },
    sheet: {
      maxHeight: '88%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 20,
      paddingTop: 10,
    },
    handle: {
      alignSelf: 'center',
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginBottom: 16,
    },
    title: { fontSize: 20, fontWeight: '800', color: colors.text },
    sub: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
    },
    list: { marginTop: 14 },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 13,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.borderLight,
      marginBottom: 8,
    },
    optionOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primaryLight,
    },
    optionText: {
      flex: 1,
      fontSize: 14,
      fontWeight: '500',
      color: colors.text,
    },
    optionTextOn: { color: colors.primary, fontWeight: '600' },
    radio: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 1.5,
      borderColor: colors.textMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioOn: { borderColor: colors.primary },
    radioDot: {
      width: 9,
      height: 9,
      borderRadius: 5,
      backgroundColor: colors.primary,
    },
    details: {
      height: 90,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 12,
      fontSize: 14,
      color: colors.text,
      marginBottom: 8,
    },
    submit: {
      marginTop: 10,
      height: 50,
      borderRadius: 999,
      backgroundColor: colors.error,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    submitDisabled: { opacity: 0.4 },
    submitText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },

    done: { alignItems: 'center', paddingVertical: 12 },
    doneIcon: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: colors.success,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    cta: { alignSelf: 'stretch', marginTop: 20 },
  });
