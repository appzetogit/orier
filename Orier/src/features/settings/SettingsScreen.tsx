import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, Switch, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useThemeStore } from '@theme/themeStore';
import { ScreenHeader } from '@components/ScreenHeader';
import { confirmDialog, showError } from '@components/DialogHost';
import { api } from '../../shared/services/api';
import { pushOn, setPushOn } from '../../shared/services/push';
import { signOut as endSession } from '../auth/session';

type Row = { icon: string; label: string; onPress?: () => void; toggle?: { value: boolean; set: (v: boolean) => void } };

export const SettingsScreen: React.FC = () => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const navigation = useNavigation<any>();
  const theme = useThemeStore(s => s.theme);
  const setTheme = useThemeStore(s => s.setTheme);
  const [push, setPush] = useState(pushOn);

  const togglePush = async (on: boolean) => {
    setPush(on);
    try {
      await setPushOn(on);
    } catch (e) {
      setPush(!on);
      showError(e, 'Couldn’t change push notifications');
    }
  };

  const deleteAccount = async () => {
    const ok = await confirmDialog({
      icon: 'account-remove-outline',
      title: 'Delete your account?',
      message: 'Your profile, photos, connections and notifications are erased right away. This can’t be undone.',
      confirmLabel: 'Delete account',
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.deleteAccount();
      await endSession({ callServer: false });
    } catch (e) {
      showError(e, 'Couldn’t delete your account');
    }
  };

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
      rows: [{ icon: 'bell-ring-outline', label: 'Push notifications', toggle: { value: push, set: togglePush } }],
    },
    {
      title: 'Privacy',
      rows: [{ icon: 'account-cancel-outline', label: 'Blocked users', onPress: () => navigation.navigate('BlockedUsers') }],
    },
    {
      title: 'Support',
      rows: [{ icon: 'help-circle-outline', label: 'Help center', onPress: () => navigation.navigate('HelpCenter') }],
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

        <Pressable
          onPress={deleteAccount}
          style={({ pressed }) => [styles.card, styles.row, styles.danger, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <MCIcon name="account-remove-outline" size={20} color={colors.error} />
          <Text style={[styles.label, { color: colors.error }]}>Delete account</Text>
        </Pressable>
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
    danger: { marginTop: 24 },
    label: { flex: 1, fontSize: 15, fontWeight: '500', color: colors.text },
  });
