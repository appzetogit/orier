import FastImage from '@components/FastImage';
import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Modal, Platform } from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { darkColors, lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useAuthStore } from '../../features/auth/authStore';
import { useAppNavigation } from '@navigation/useAppNavigation';
import { confirmDialog, showError } from './DialogHost';
import { signOut as endSession } from '../../features/auth/session';
import { useUnreadNotifications } from '../../features/notifications/useUnread';
import { api } from '../services/api';

const LOGO = require('../../assets/reactanglelogo.png');

interface OrierHeaderProps {
  onNotificationsPress?: () => void;
  /** Pushed screens (someone's profile) get a back arrow; tab roots don't. */
  back?: boolean;
}

const UserAvatar: React.FC<{ size: number }> = ({ size }) => {
  const styles = useStyles(getStyles);
  const fullName = useAuthStore(s => s.fullName);
  const avatarUri = useAuthStore(s => s.avatarUri);
  const shape = { width: size, height: size, borderRadius: size / 2 };
  return avatarUri ? (
    <FastImage source={{ uri: avatarUri }} style={shape} />
  ) : (
    <View style={[shape, styles.fallback]}>
      <Text style={styles.initials}>
        {(fullName.trim()[0] ?? 'U').toUpperCase()}
      </Text>
    </View>
  );
};

export const OrierHeader: React.FC<OrierHeaderProps> = ({
  onNotificationsPress,
  back,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const navigation = useNavigation();
  const { openNotifications } = useAppNavigation();
  const [menuOpen, setMenuOpen] = useState(false);
  const unread = useUnreadNotifications();

  return (
    <View style={styles.header}>
      {/* Logo centred on the full header width, independent of the right-side icons */}
      <View style={styles.logoWrap} pointerEvents="none">
        <FastImage
          source={LOGO}
          tintColor={colors === darkColors ? colors.text : undefined}
          style={styles.logo}
          resizeMode="contain"
          accessibilityLabel="Orier"
        />
      </View>

      {back && (
        <Pressable
          onPress={navigation.goBack}
          style={styles.back}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Icon name="arrow-back" size={24} color={colors.text} />
        </Pressable>
      )}
      <View style={styles.right}>
        <Pressable
          onPress={onNotificationsPress ?? openNotifications}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
        >
          <Icon name="notifications-outline" size={24} color={colors.text} />
          {unread > 0 && <View style={styles.badge} />}
        </Pressable>

        <Pressable
          style={styles.avatarWrap}
          onPress={() => setMenuOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Account menu"
        >
          <UserAvatar size={40} />
        </Pressable>
      </View>

      <ProfileMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        onNotifications={onNotificationsPress ?? openNotifications}
      />
    </View>
  );
};

interface MenuItem {
  icon: string; // MaterialCommunityIcons name
  label: string;
  onPress: () => void;
}

const ProfileMenu: React.FC<{
  visible: boolean;
  onClose: () => void;
  onNotifications: () => void;
}> = ({ visible, onClose, onNotifications }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const fullName = useAuthStore(s => s.fullName);
  const countryCode = useAuthStore(s => s.countryCode);
  const phoneNumber = useAuthStore(s => s.phoneNumber);
  // iOS can't present the confirm dialog (another Modal) while this one is
  // still dismissing, so the tapped action runs once the menu is gone.
  const pending = useRef<(() => void) | null>(null);

  const runPending = () => {
    const action = pending.current;
    pending.current = null;
    action?.();
  };

  const select = (action: () => void) => {
    pending.current = action;
    onClose();
    if (Platform.OS !== 'ios') runPending();
  };

  const signOut = async () => {
    const ok = await confirmDialog({
      icon: 'logout',
      title: 'Sign out?',
      message: 'You will need to verify your phone number to sign in again.',
      confirmLabel: 'Sign out',
      destructive: true,
    });
    if (ok) await endSession();
  };

  const deleteAccount = async () => {
    const ok = await confirmDialog({
      icon: 'account-remove-outline',
      title: 'Delete your account?',
      message:
        'Your profile, photos, connections and notifications are erased right away. This can’t be undone.',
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

  const items: MenuItem[] = [
    {
      icon: 'check-decagram',
      label: 'Profile',
      onPress: () => navigation.navigate('MainTabs', { screen: 'Profile' }),
    },
    {
      icon: 'file-document-edit-outline',
      label: 'Terms & Conditions',
      onPress: () => navigation.navigate('Legal', { tab: 'terms' }),
    },
    {
      icon: 'shield-account-outline',
      label: 'Privacy Policy',
      onPress: () => navigation.navigate('Legal', { tab: 'privacy' }),
    },
    { icon: 'bell-outline', label: 'Notification', onPress: onNotifications },
    {
      icon: 'cog-outline',
      label: 'Settings',
      onPress: () => navigation.navigate('Settings'),
    },
  ];

  const row = (item: MenuItem, highlighted = false) => (
    <Pressable
      key={item.label}
      onPress={() => select(item.onPress)}
      style={({ pressed }) => [
        styles.item,
        (highlighted || pressed) && styles.itemActive,
      ]}
      accessibilityRole="menuitem"
    >
      <MCIcon name={item.icon} size={20} color={colors.text} />
      <Text style={styles.itemLabel}>{item.label}</Text>
    </Pressable>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
      onDismiss={runPending}
    >
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityLabel="Close menu"
      />
      <View
        style={[styles.card, { top: insets.top + 66 }]}
        accessibilityRole="menu"
      >
        <View style={styles.userBox}>
          <View style={styles.userText}>
            <View style={styles.nameRow}>
              <Text style={styles.userName} numberOfLines={1}>
                {fullName.trim() || 'You'}
              </Text>
              <MCIcon name="chevron-down" size={20} color={colors.text} />
            </View>
            {/* No email in the profile yet, so show the verified phone */}
            <Text style={styles.userSub} numberOfLines={1}>
              {countryCode} {phoneNumber}
            </Text>
          </View>
          <View style={styles.menuAvatarRing}>
            <UserAvatar size={36} />
          </View>
        </View>

        {items.map((item, i) => row(item, i === 0))}

        <View style={styles.sep} />

        {row({
          icon: 'information-outline',
          label: 'Help center',
          onPress: () => navigation.navigate('HelpCenter'),
        })}
        <Pressable
          onPress={() => select(deleteAccount)}
          style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
          accessibilityRole="menuitem"
        >
          <MCIcon name="account-remove-outline" size={20} color={colors.error} />
          <Text style={[styles.itemLabel, styles.signOutText]}>Delete account</Text>
        </Pressable>
        <Pressable
          onPress={() => select(signOut)}
          style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
          accessibilityRole="menuitem"
        >
          <MCIcon name="logout" size={20} color={colors.error} />
          <Text style={[styles.itemLabel, styles.signOutText]}>Sign out</Text>
        </Pressable>
      </View>
    </Modal>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      paddingHorizontal: 20,
      paddingVertical: 10,
      backgroundColor: colors.background,
    },
    logoWrap: {
      ...StyleSheet.absoluteFill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    logo: { width: 84, height: 36 },
    back: { marginRight: 'auto' },
    right: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    badge: {
      position: 'absolute',
      top: 1,
      right: 2,
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.primary,
      borderWidth: 1.5,
      borderColor: colors.background,
    },
    avatarWrap: {
      borderRadius: 22,
      borderWidth: 2,
      borderColor: colors.surface,
      shadowColor: '#000',
      shadowOpacity: 0.12,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 3,
    },
    fallback: {
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    initials: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },

    // Account menu
    backdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: 'rgba(15, 23, 42, 0.35)',
    },
    card: {
      position: 'absolute',
      right: 16,
      width: 250,
      backgroundColor: colors.surface,
      borderRadius: 20,
      padding: 8,
      shadowColor: '#0F172A',
      shadowOpacity: 0.18,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 8 },
      elevation: 12,
    },
    userBox: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 12,
      marginBottom: 6,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    userText: { flex: 1, marginRight: 8 },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    userName: {
      flexShrink: 1,
      fontSize: 16,
      fontWeight: '600',
      color: colors.text,
    },
    userSub: { marginTop: 2, fontSize: 12, color: colors.textSecondary },
    menuAvatarRing: {
      padding: 2,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: colors.primary,
    },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 12,
      paddingVertical: 11,
      borderRadius: 12,
    },
    itemActive: { backgroundColor: colors.chipBg },
    itemLabel: { flex: 1, fontSize: 14, fontWeight: '500', color: colors.text },
    sep: {
      height: 1,
      backgroundColor: colors.divider,
      marginVertical: 6,
      marginHorizontal: -8,
    },
    signOut: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 12,
      paddingVertical: 11,
      marginTop: 4,
      borderRadius: 12,
      backgroundColor: colors.error + '14',
    },
    pressed: { opacity: 0.7 },
    signOutText: { color: colors.error },
  });
