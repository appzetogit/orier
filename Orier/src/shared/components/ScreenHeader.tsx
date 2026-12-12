import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';

/** Back button + title, for plain inner screens (settings, lists). */
export const ScreenHeader: React.FC<{ title: string }> = ({ title }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const navigation = useNavigation();
  return (
    <View style={styles.header}>
      <Pressable
        onPress={navigation.goBack}
        style={styles.back}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <Icon name="arrow-back" size={20} color={colors.text} />
      </Pressable>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    back: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    title: { fontSize: 18, fontWeight: '700', color: colors.text },
  });
