import React from 'react';
import { Modal, View, Text, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';

export interface SheetOption {
  icon?: string; // Ionicons name
  emoji?: string; // in place of the icon
  label: string;
  hint: string;
  onPress: () => void;
}

interface Props {
  visible: boolean;
  title: string;
  options: SheetOption[];
  onClose: () => void;
}

/** Bottom sheet with a short list of choices (camera or gallery, what to host, which country). */
export const OptionSheet: React.FC<Props> = ({
  visible,
  title,
  options,
  onClose,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();

  // Native pickers and other sheets can't open while this Modal is still animating out, so close first.
  // ponytail: fixed delay matches the slide animation; switch to onDismiss if it ever flickers
  const choose = (action: () => void) => {
    onClose();
    setTimeout(action, 300);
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
      {/* Full-screen dim behind the sheet so the rounded corners sit on the dark overlay */}
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityLabel="Close"
      />

      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.handle} />
        <Text style={styles.title}>{title}</Text>

        {options.map(o => (
          <Pressable
            key={o.label}
            style={({ pressed }) => [
              styles.option,
              pressed && styles.optionPressed,
            ]}
            onPress={() => choose(o.onPress)}
            accessibilityRole="button"
            accessibilityLabel={o.label}
          >
            <View style={styles.iconWrap}>
              {o.emoji ? (
                <Text style={styles.emoji}>{o.emoji}</Text>
              ) : (
                <Icon name={o.icon ?? ''} size={22} color={colors.primary} />
              )}
            </View>
            <View style={styles.optionText}>
              <Text style={styles.label}>{o.label}</Text>
              <Text style={styles.hint}>{o.hint}</Text>
            </View>
            <Icon name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        ))}

        <Pressable
          style={({ pressed }) => [
            styles.cancel,
            pressed && styles.optionPressed,
          ]}
          onPress={onClose}
          accessibilityRole="button"
        >
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </View>
    </Modal>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    backdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
    },
    sheet: {
      marginTop: 'auto',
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
    title: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.text,
      marginBottom: 12,
    },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: 12,
      borderRadius: 14,
      backgroundColor: colors.background,
      marginBottom: 10,
    },
    optionPressed: { opacity: 0.7 },
    iconWrap: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emoji: { fontSize: 22 },
    optionText: { flex: 1, marginLeft: 12 },
    label: { fontSize: 15, fontWeight: '600', color: colors.text },
    hint: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
    cancel: {
      marginTop: 6,
      height: 50,
      borderRadius: 999,
      borderWidth: 1.2,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textSecondary,
    },
  });
