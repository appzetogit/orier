import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
} from 'react-native';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import Clipboard from '@react-native-clipboard/clipboard';
import { DialogButton } from '@components/ConfirmModal';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { normalizeLink } from './link';

interface Props {
  visible: boolean;
  /** Current link ('' if none yet). */
  value: string;
  onSave: (link: string) => void;
  onRemove: () => void;
  onClose: () => void;
}

export const AddLinkModal: React.FC<Props> = ({
  visible,
  value,
  onSave,
  onRemove,
  onClose,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const [text, setText] = useState(value);
  const [touched, setTouched] = useState(false);

  // Reset the field every time the popup opens
  useEffect(() => {
    if (visible) {
      setText(value);
      setTouched(false);
    }
  }, [visible, value]);

  const link = normalizeLink(text);
  const showError = touched && !!text.trim() && !link;

  const paste = async () => {
    setText((await Clipboard.getString()).trim());
    setTouched(true);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView style={styles.center} behavior="padding">
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close"
        />

        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title}>
            {value ? 'Edit the room link' : 'Add a link to the room'}
          </Text>
          <Text style={styles.subtitle}>
            Everyone in the room gets a button to open it: a WhatsApp or
            Telegram group, a form, a website…
          </Text>

          <View style={[styles.field, showError && styles.fieldError]}>
            <MCIcon name="link-variant" size={18} color={colors.textMuted} />
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={setText}
              onBlur={() => setTouched(true)}
              placeholder="https://…"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="done"
              onSubmitEditing={() => (link ? onSave(link) : setTouched(true))}
              accessibilityLabel="Link"
            />
            <Pressable
              onPress={paste}
              style={styles.paste}
              hitSlop={6}
              accessibilityRole="button"
            >
              <Text style={styles.pasteText}>Paste</Text>
            </Pressable>
          </View>
          <Text style={[styles.help, showError && styles.helpError]}>
            {showError
              ? 'Enter a valid link, like https://example.com'
              : 'Paste any link, or type one like example.com'}
          </Text>

          <View style={styles.actions}>
            {!!value && (
              <DialogButton label="Remove" onPress={onRemove} tone="danger" />
            )}
            <View style={styles.flex} />
            <DialogButton label="Cancel" onPress={onClose} tone="cancel" />
            <DialogButton
              label="Save"
              disabled={!link}
              onPress={() => link && onSave(link)}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      backgroundColor: 'rgba(0, 0, 0, 0.45)',
    },
    card: {
      width: '100%',
      backgroundColor: colors.surface,
      borderRadius: 14,
      paddingHorizontal: 22,
      paddingTop: 22,
      paddingBottom: 8,
    },
    title: {
      fontSize: 18,
      fontWeight: '600',
      color: colors.text,
    },
    subtitle: {
      marginTop: 6,
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
    },
    field: {
      marginTop: 18,
      alignSelf: 'stretch',
      height: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 12,
      paddingRight: 6,
      gap: 8,
    },
    fieldError: { borderColor: colors.error },
    input: { flex: 1, height: '100%', fontSize: 14, color: colors.text },
    paste: {
      height: 32,
      paddingHorizontal: 12,
      borderRadius: 8,
      backgroundColor: colors.primaryLight,
      justifyContent: 'center',
    },
    pasteText: { fontSize: 12, fontWeight: '700', color: colors.primary },
    help: {
      alignSelf: 'stretch',
      marginTop: 6,
      fontSize: 11,
      color: colors.textMuted,
    },
    helpError: { color: colors.error },
    actions: {
      flexDirection: 'row',
      columnGap: 4,
      marginTop: 14,
      marginHorizontal: -12,
    },
    flex: { flex: 1 },
  });
