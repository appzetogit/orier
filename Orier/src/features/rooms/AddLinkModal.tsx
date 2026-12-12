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
import { Button } from '@components/Button';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { normalizeWhatsAppLink } from './whatsappLink';

const WHATSAPP_GREEN = '#25D366';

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

  const link = normalizeWhatsAppLink(text);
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
          <Pressable
            onPress={onClose}
            style={styles.close}
            hitSlop={10}
            accessibilityLabel="Close"
          >
            <MCIcon name="close" size={20} color={colors.textMuted} />
          </Pressable>

          <View style={styles.iconWrap}>
            <MCIcon name="whatsapp" size={30} color="#FFFFFF" />
          </View>
          <Text style={styles.title}>
            {value ? 'Edit WhatsApp group link' : 'Add WhatsApp group link'}
          </Text>
          <Text style={styles.subtitle}>
            Participants will see a “Join the WhatsApp group” button in this
            room.
          </Text>

          <View style={[styles.field, showError && styles.fieldError]}>
            <MCIcon name="link-variant" size={18} color={colors.textMuted} />
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={setText}
              onBlur={() => setTouched(true)}
              placeholder="https://chat.whatsapp.com/…"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="done"
              onSubmitEditing={() => (link ? onSave(link) : setTouched(true))}
              accessibilityLabel="WhatsApp group link"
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
              ? 'Enter a valid WhatsApp group invite link.'
              : 'WhatsApp → Group info → Invite via link → Copy link'}
          </Text>

          <View style={styles.actions}>
            <Button
              title="Cancel"
              variant="outline"
              onPress={onClose}
              style={styles.action}
            />
            <Button
              title="Save link"
              disabled={!link}
              onPress={() => link && onSave(link)}
              style={styles.action}
            />
          </View>

          {!!value && (
            <Pressable
              onPress={onRemove}
              style={styles.remove}
              accessibilityRole="button"
            >
              <MCIcon name="trash-can-outline" size={15} color={colors.error} />
              <Text style={styles.removeText}>Remove link</Text>
            </Pressable>
          )}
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
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
    },
    card: {
      width: '100%',
      backgroundColor: colors.surface,
      borderRadius: 24,
      padding: 22,
      alignItems: 'center',
    },
    close: { position: 'absolute', top: 14, right: 14 },
    iconWrap: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: WHATSAPP_GREEN,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    title: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.text,
      textAlign: 'center',
    },
    subtitle: {
      marginTop: 6,
      fontSize: 13,
      lineHeight: 19,
      color: colors.textSecondary,
      textAlign: 'center',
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
      gap: 10,
      marginTop: 20,
      alignSelf: 'stretch',
    },
    action: { flex: 1, height: 46, paddingHorizontal: 0 },
    remove: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 14,
    },
    removeText: { fontSize: 13, fontWeight: '600', color: colors.error },
  });
