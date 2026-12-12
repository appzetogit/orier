import React from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  StyleProp,
  ViewStyle,
} from 'react-native';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';

export interface PopoverItem {
  icon: string; // MaterialCommunityIcons name
  label: string;
  onPress: () => void;
  danger?: boolean;
}

interface Props {
  items: PopoverItem[];
  onClose: () => void;
  /** Absolute position of the card inside the parent (top/right/left/bottom). */
  style: StyleProp<ViewStyle>;
}

/** Floating action menu; renders a transparent full-screen catcher so tapping outside closes it. */
export const PopoverMenu: React.FC<Props> = ({ items, onClose, style }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  return (
    <>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityLabel="Close menu"
      />
      <View style={[styles.card, style]} accessibilityRole="menu">
        {items.map((item, i) => (
          <Pressable
            key={item.label}
            onPress={() => {
              onClose();
              item.onPress();
            }}
            style={({ pressed }) => [
              styles.item,
              i > 0 && styles.divider,
              pressed && styles.pressed,
            ]}
            accessibilityRole="menuitem"
          >
            <MCIcon
              name={item.icon}
              size={18}
              color={item.danger ? colors.error : colors.text}
            />
            <Text style={[styles.label, item.danger && styles.danger]}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    card: {
      position: 'absolute',
      backgroundColor: colors.surface,
      borderRadius: 14,
      paddingVertical: 4,
      paddingHorizontal: 6,
      shadowColor: '#0F172A',
      shadowOpacity: 0.12,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      elevation: 10,
    },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 10,
      paddingVertical: 11,
      borderRadius: 10,
    },
    divider: { borderTopWidth: 1, borderTopColor: colors.divider },
    pressed: { backgroundColor: colors.background },
    label: { fontSize: 13, fontWeight: '500', color: colors.text },
    danger: { color: colors.error },
  });
