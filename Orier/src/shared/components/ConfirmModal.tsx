import React from 'react';
import { Modal, View, Text, Pressable, StyleSheet } from 'react-native';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { lightColors } from '@theme/colors';
import { useStyles } from '@theme/useStyles';

interface Props {
  visible: boolean;
  icon: string; // MaterialCommunityIcons name
  title: string;
  message: string;
  confirmLabel: string;
  /** Omit for a single-button (info) dialog. */
  cancelLabel?: string;
  /** Red confirm button + red icon (leave, end, delete). */
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** App-styled replacement for Alert.alert confirmations. */
export const ConfirmModal: React.FC<Props> = ({
  visible,
  icon,
  title,
  message,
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
          <View style={[styles.iconWrap, destructive && styles.iconWrapDanger]}>
            <MCIcon
              name={icon}
              size={28}
              color={destructive ? '#F0183C' : lightColors.primary}
            />
          </View>
          <Text style={styles.title}>{title}</Text>
          {!!message && <Text style={styles.message}>{message}</Text>}
          <View style={styles.actions}>
            {!!cancelLabel && (
              <Pressable
                style={({ pressed }) => [
                  styles.btn,
                  styles.cancel,
                  pressed && styles.pressed,
                ]}
                onPress={onCancel}
                accessibilityRole="button"
              >
                <Text style={styles.cancelText}>{cancelLabel}</Text>
              </Pressable>
            )}
            <Pressable
              style={({ pressed }) => [
                styles.btn,
                destructive ? styles.danger : styles.primary,
                pressed && styles.pressed,
              ]}
              onPress={onConfirm}
              accessibilityRole="button"
            >
              <Text style={styles.confirmText}>{confirmLabel}</Text>
            </Pressable>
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
      padding: 28,
      backgroundColor: 'rgba(15, 23, 42, 0.5)',
    },
    card: {
      width: '100%',
      maxWidth: 360,
      backgroundColor: colors.surface,
      borderRadius: 24,
      paddingHorizontal: 22,
      paddingTop: 26,
      paddingBottom: 20,
      alignItems: 'center',
    },
    iconWrap: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    iconWrapDanger: { backgroundColor: '#FDECEE' },
    title: {
      fontSize: 20,
      fontWeight: '800',
      color: colors.text,
      textAlign: 'center',
    },
    message: {
      marginTop: 8,
      fontSize: 14,
      lineHeight: 21,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    actions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 22,
      alignSelf: 'stretch',
    },
    btn: {
      flex: 1,
      height: 48,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancel: {
      borderWidth: 1.2,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    cancelText: { fontSize: 15, fontWeight: '700', color: colors.text },
    primary: { backgroundColor: colors.primary },
    danger: { backgroundColor: '#F0183C' },
    confirmText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
    pressed: { opacity: 0.75 },
  });
