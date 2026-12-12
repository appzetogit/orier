import React from 'react';
import { View, Text, Pressable, ScrollView, Switch, StyleSheet, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useThemeStore } from '@theme/themeStore';
import { ScreenHeader } from '@components/ScreenHeader';

type Row = { icon: string; label: string; onPress?: () => void; toggle?: { value: boolean; set: (v: boolean) => void } };

export const SettingsScreen: React.FC = () => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const navigation = useNavigation<any>();
  const theme = useThemeStore(s => s.theme);
  const setTheme = useThemeStore(s => s.setTheme);

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: 'Appearance',
      rows: [
        {
          icon: 'theme-light-dark',
          label: 'Dark mode',
          toggle: { value: theme === 'dark', set: on => setTheme(on ? 'dark' : 'light') },
        },
      ],
    },
    {
      title: 'Notifications',
      // Push on/off lives in the phone's settings, where Android/iOS keep it
      rows: [{ icon: 'bell-ring-outline', label: 'Push notifications', onPress: () => Linking.openSettings() }],
    },
    {
      title: 'Privacy',
      rows: [{ icon: 'account-cancel-outline', label: 'Blocked users', onPress: () => navigation.navigate('BlockedUsers') }],
    },
    {
      title: 'Support',
      rows: [
        { icon: 'help-circle-outline', label: 'Help center', onPress: () => navigation.navigate('HelpCenter') },
        { icon: 'file-document-outline', label: 'Terms & Conditions', onPress: () => navigation.navigate('Legal', { tab: 'terms' }) },
        { icon: 'shield-account-outline', label: 'Privacy Policy', onPress: () => navigation.navigate('Legal', { tab: 'privacy' }) },
      ],
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Settings" />
      <ScrollView contentContainerStyle={styles.content}>
        {groups.map(g => (
          <View key={g.title}>
            <Text style={styles.groupTitle}>{g.title}</Text>
            <View style={styles.card}>
              {g.rows.map((r, i) => (
                <Pressable
                  key={r.label}
                  onPress={r.toggle ? () => r.toggle!.set(!r.toggle!.value) : r.onPress}
                  style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && styles.pressed]}
                  accessibilityRole={r.toggle ? 'switch' : 'button'}
                  accessibilityState={r.toggle && { checked: r.toggle.value }}
                >
                  <MCIcon name={r.icon} size={20} color={colors.text} />
                  <Text style={styles.label}>{r.label}</Text>
                  {r.toggle ? (
                    <Switch
                      value={r.toggle.value}
                      onValueChange={r.toggle.set}
                      trackColor={{ true: colors.primary }}
                      importantForAccessibility="no"
                    />
                  ) : (
                    <Icon name="chevron-forward" size={18} color={colors.textMuted} />
                  )}
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, paddingBottom: 32 },
    groupTitle: {
      marginTop: 12,
      marginBottom: 8,
      marginLeft: 4,
      fontSize: 13,
      fontWeight: '700',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 52 },
    divider: { borderTopWidth: 1, borderTopColor: colors.divider },
    pressed: { backgroundColor: colors.chipBg },
    label: { flex: 1, fontSize: 15, fontWeight: '500', color: colors.text },
  });
