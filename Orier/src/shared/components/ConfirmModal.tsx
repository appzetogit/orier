import React from 'react';
import { Modal, View, Text, Pressable, StyleSheet } from 'react-native';
import { lightColors } from '@theme/colors';
import { useStyles } from '@theme/useStyles';
import FastImage from './FastImage';

interface Props {
  visible: boolean;
  title: string;
  message: string;
  /** Face next to the title when the dialog is about a person. */
  photo?: string | null;
  confirmLabel: string;
  /** Omit for a single-button (info) dialog. */
  cancelLabel?: string;
  /** Red confirm button (leave, end, delete). */
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Plain text button, as in the phone's own dialogs. */
export const DialogButton: React.FC<{
  label: string;
  onPress: () => void;
  tone?: 'cancel' | 'primary' | 'danger';
  disabled?: boolean;
}> = ({ label, onPress, tone = 'primary', disabled }) => {
  const styles = useStyles(getStyles);
  return (
    <Pressable
      style={({ pressed }) => [
        styles.btn,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
    >
      <Text style={[styles.btnText, styles[tone]]}>{label}</Text>
    </Pressable>
  );
};

/** App-styled replacement for Alert.alert confirmations. */
export const ConfirmModal: React.FC<Props> = ({
  visible,
  title,
  message,
  photo,
  confirmLabel,
  cancelLabel,
  destructive,
  onConfirm,
  onCancel,
}) => {
  const styles = useStyles(getStyles);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}
    >
      <View style={styles.center}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
          accessibilityLabel={cancelLabel ?? confirmLabel}
        />
        <View
          style={styles.card}
          accessibilityViewIsModal
          accessibilityRole="alert"
        >
          <View style={styles.head}>
            {!!photo && <FastImage source={{ uri: photo }} style={styles.photo} />}
            <Text style={styles.title}>{title}</Text>
          </View>
          {!!message && <Text style={styles.message}>{message}</Text>}
          <View style={styles.actions}>
            {!!cancelLabel && (
              <DialogButton label={cancelLabel} onPress={onCancel} tone="cancel" />
            )}
            <DialogButton
              label={confirmLabel}
              onPress={onConfirm}
              tone={destructive ? 'danger' : 'primary'}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      backgroundColor: 'rgba(0, 0, 0, 0.45)',
    },
    card: {
      width: '100%',
      maxWidth: 360,
      backgroundColor: colors.surface,
      borderRadius: 14,
      paddingHorizontal: 22,
      paddingTop: 22,
      paddingBottom: 8,
    },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    photo: { width: 44, height: 44, borderRadius: 22 },
    title: {
      flex: 1,
      fontSize: 18,
      lineHeight: 24,
      fontWeight: '600',
      color: colors.text,
    },
    message: {
      marginTop: 10,
      fontSize: 15,
      lineHeight: 21,
      color: colors.textSecondary,
    },
    // Wraps under each other when the labels are long or the phone's text size is large
    actions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
      columnGap: 4,
      marginTop: 14,
      marginRight: -12,
    },
    btn: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 12,
      borderRadius: 8,
    },
    btnText: { fontSize: 15, fontWeight: '600' },
    cancel: { color: colors.textSecondary },
    primary: { color: colors.primary },
    danger: { color: '#F0183C' },
    pressed: { backgroundColor: colors.chipBg },
    disabled: { opacity: 0.4 },
  });
