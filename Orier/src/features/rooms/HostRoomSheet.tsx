import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { Button } from '@components/Button';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useConfig } from '@hooks/useConfig';
import { api, type JoinedRoom } from '@services/api';
import { showError } from '@components/DialogHost';


interface Props {
  visible: boolean;
  onClose: () => void;
  /** The room is live on the server and the host has already joined it. */
  onCreate: (room: JoinedRoom) => void;
}

export const HostRoomSheet: React.FC<Props> = ({
  visible,
  onClose,
  onCreate,
}) => {
  const styles = useStyles(getStyles);
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [interest, setInterest] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  // Limits and topics are set by the admin
  const config = useConfig();
  const s = config.data?.settings;
  const TITLE = { min: s?.roomTitleMin ?? 15, max: s?.roomTitleMax ?? 60 };
  const DESCRIPTION = { min: s?.roomDescMin ?? 20, max: s?.roomDescMax ?? 120 };

  const titleLen = title.trim().length;
  const descLen = description.trim().length;
  const valid = titleLen >= TITLE.min && descLen >= DESCRIPTION.min;

  const close = () => {
    setTitle('');
    setDescription('');
    setInterest(null);
    onClose();
  };

  const create = async () => {
    setCreating(true);
    try {
      const room = await api.createRoom({ title: title.trim(), description: description.trim(), interest });
      close();
      onCreate(room);
    } catch (e) {
      showError(e, 'Couldn’t start the room');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      {/* Full-screen dim behind the sheet so the rounded corners sit on the dark overlay */}
      <Pressable
        style={styles.backdrop}
        onPress={close}
        accessibilityLabel="Close"
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        pointerEvents="box-none"
      >
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
          <View style={styles.handle} />
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.heading}>Host a Room</Text>
            <Text style={styles.sub}>
              Start a conversation, invite people and build your audience.
            </Text>
            <View style={styles.divider} />

            <Field
              label="Title"
              value={title}
              onChangeText={setTitle}
              placeholder="Title of the room"
              rule={TITLE}
              length={titleLen}
            />
            <Field
              label="Description"
              value={description}
              onChangeText={setDescription}
              placeholder="Enter the description"
              rule={DESCRIPTION}
              length={descLen}
              multiline
            />

            {!!config.data?.interests.length && (
              <View style={styles.field}>
                <Text style={styles.label}>Topic</Text>
                <View style={styles.topics}>
                  {config.data.interests.map(t => {
                    const on = t.id === interest;
                    return (
                      <Pressable
                        key={t.id}
                        onPress={() => setInterest(on ? null : t.id)}
                        style={[styles.topic, on && styles.topicOn]}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                      >
                        <Text style={[styles.topicText, on && styles.topicTextOn]}>
                          {t.emoji ? `${t.emoji} ${t.label}` : t.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            <Button
              title="Create a room"
              disabled={!valid || creating}
              isLoading={creating}
              onPress={create}
              left={<Icon name="add" size={22} color="#FFFFFF" />}
              style={styles.cta}
              textStyle={styles.ctaText}
            />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const Field: React.FC<{
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  rule: { min: number; max: number };
  length: number;
  multiline?: boolean;
}> = ({ label, value, onChangeText, placeholder, rule, length, multiline }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const [focused, setFocused] = useState(false);
  const tooShort = length < rule.min;

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[
          styles.input,
          multiline && styles.textarea,
          focused && styles.inputFocused,
        ]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        maxLength={rule.max}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityLabel={label}
        accessibilityHint={`Minimum ${rule.min} characters`}
      />
      <View style={styles.helperRow}>
        <Text
          style={[
            styles.helper,
            tooShort ? styles.helperError : styles.helperOk,
          ]}
        >
          {tooShort ? `Min ${rule.min} characters` : 'Looks good'}
        </Text>
        <Text style={styles.counter}>
          {value.length}/{rule.max}
        </Text>
      </View>
    </View>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    flex: { flex: 1, justifyContent: 'flex-end' },
    backdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
    },
    sheet: {
      maxHeight: '90%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      paddingHorizontal: 22,
      paddingTop: 12,
    },
    handle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginBottom: 20,
    },
    heading: {
      fontSize: 26,
      fontWeight: '800',
      color: colors.text,
      letterSpacing: -0.3,
    },
    sub: {
      marginTop: 8,
      fontSize: 15,
      lineHeight: 22,
      color: colors.textSecondary,
    },
    divider: {
      height: 1,
      backgroundColor: colors.divider,
      marginTop: 18,
      marginBottom: 22,
    },

    field: { marginBottom: 18 },
    label: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.text,
      marginBottom: 10,
    },
    topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    topic: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
    },
    topicOn: { backgroundColor: colors.primary, borderColor: colors.primary },
    topicText: { fontSize: 13, fontWeight: '600', color: colors.text },
    topicTextOn: { color: '#FFFFFF' },
    input: {
      height: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: 'transparent',
      backgroundColor: colors.chipBg,
      paddingHorizontal: 16,
      fontSize: 15,
      color: colors.text,
    },
    textarea: { height: 110, paddingTop: 14 },
    inputFocused: {
      borderColor: colors.primary,
      backgroundColor: colors.surface,
    },
    helperRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 6,
    },
    helper: { fontSize: 11 },
    helperError: { color: colors.error },
    helperOk: { color: colors.success },
    counter: { fontSize: 11, color: colors.textSecondary },

    cta: { marginTop: 6, height: 50 },
    ctaText: { fontSize: 15, fontWeight: '600' },
  });
