import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Share,
  ToastAndroid,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import Clipboard from '@react-native-clipboard/clipboard';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { OrierHeader } from '@components/OrierHeader';
import { PopoverMenu } from '@components/PopoverMenu';
import { QueryState } from '@components/QueryState';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { HomeStackParamList } from '@navigation/types';
import { useAppNavigation } from '@navigation/useAppNavigation';
import { api, type Profile } from '@services/api';
import { ProfileView } from './ProfileView';
import { useConnection } from './useConnection';
import { useAuthStore } from '../auth/authStore';
import { confirmDialog, infoDialog, showError } from '@components/DialogHost';

type Props = NativeStackScreenProps<HomeStackParamList, 'UserProfile'>;
type ViewRef = React.ComponentRef<typeof View>;

const profileUrl = (id: string) => `https://orier.app/u/${id}`;

const notify = (msg: string) =>
  Platform.OS === 'android'
    ? ToastAndroid.show(msg, ToastAndroid.SHORT)
    : infoDialog({ title: msg });

export const UserProfileScreen: React.FC<Props> = ({ navigation, route }) => {
  const { person } = route.params;
  const styles = useStyles(getStyles);
  const query = useQuery({
    queryKey: ['profile', person.id],
    queryFn: () => api.profile(person.id),
  });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <OrierHeader back />
      {query.data ? (
        <Loaded profile={query.data} onBlocked={navigation.goBack} />
      ) : (
        <QueryState error={query.error} onRetry={query.refetch} />
      )}
    </SafeAreaView>
  );
};

const Loaded: React.FC<{ profile: Profile; onBlocked: () => void }> = ({
  profile,
  onBlocked,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const qc = useQueryClient();
  const { messageUser } = useAppNavigation();
  const { id, name } = profile;
  const conn = useConnection(id, profile.connection);
  const preview = useAuthStore(s => s.id) === id; // my own profile, as others see it: the buttons only show
  const [opening, setOpening] = useState(false);
  const [menuAt, setMenuAt] = useState<{ top: number; right: number } | null>(
    null,
  );

  const rootRef = useRef<ViewRef>(null);
  const moreRef = useRef<ViewRef>(null);

  const openMenu = () =>
    moreRef.current?.measureInWindow((x, y, w, h) =>
      rootRef.current?.measureInWindow((rx, ry, rw) =>
        setMenuAt({ top: y - ry + h + 6, right: rw - (x - rx) - w }),
      ),
    );

  const onConnectPress = () => {
    if (conn.state === 'none') return conn.connect();
    if (conn.state === 'incoming') return conn.accept();
    confirmDialog({
      icon: 'account-remove-outline',
      title: 'Withdraw request?',
      message: `Cancel your connection request to ${name}?`,
      confirmLabel: 'Withdraw',
      cancelLabel: 'Keep',
      destructive: true,
    }).then(ok => {
      if (ok) conn.withdraw();
    });
  };

  const message = () => {
    setOpening(true);
    messageUser(id).finally(() => setOpening(false));
  };

  const setAlert = (on: boolean) =>
    api
      .setAlert(id, on)
      .then(() => {
        qc.setQueryData<Profile>(
          ['profile', id],
          p => p && { ...p, alert: on },
        );
        notify(
          on
            ? `You’ll be notified when ${name} goes live`
            : 'Live alerts turned off',
        );
      })
      .catch(e => showError(e));

  const block = () =>
    confirmDialog({
      icon: 'account-cancel-outline',
      title: `Block ${name}?`,
      message:
        'They won’t be able to see your profile, message you or connect with you. Any connection between you is removed.',
      confirmLabel: 'Block',
      destructive: true,
    }).then(ok => {
      if (!ok) return;
      api
        .setBlocked(id, true)
        .then(() => {
          qc.invalidateQueries({ queryKey: ['people'] });
          qc.invalidateQueries({ queryKey: ['explore'] });
          notify(`${name} is blocked`);
          onBlocked();
        })
        .catch(e => showError(e));
    });

  const menuItems = [
    {
      icon: 'share-variant-outline',
      label: 'Share Profile',
      onPress: () =>
        Share.share({ message: `${name} on Orier: ${profileUrl(id)}` }),
    },
    {
      icon: 'link-variant',
      label: 'Copy Profile Link',
      onPress: () => {
        Clipboard.setString(profileUrl(id));
        notify('Profile link copied');
      },
    },
    {
      icon: profile.alert ? 'bell-off-outline' : 'bell-ring-outline',
      label: profile.alert ? 'Turn Off Live Alerts' : 'Alert Me When Live',
      onPress: () => setAlert(!profile.alert),
    },
    ...(conn.state === 'incoming'
      ? [
          {
            icon: 'account-remove-outline',
            label: 'Decline Request',
            onPress: conn.decline,
          },
        ]
      : conn.state === 'connected'
      ? [
          {
            icon: 'account-remove-outline',
            label: 'Remove Connection',
            onPress: () =>
              confirmDialog({
                icon: 'account-remove-outline',
                title: 'Remove connection?',
                message: `You and ${name} will no longer be connected.`,
                confirmLabel: 'Remove',
                destructive: true,
              }).then(ok => {
                if (ok) conn.withdraw();
              }),
          },
        ]
      : []),
    { icon: 'account-cancel-outline', label: 'Block', onPress: block },
  ];

  const primary = conn.state === 'none' || conn.state === 'incoming';

  return (
    <View ref={rootRef} style={styles.flex} collapsable={false}>
      {preview && (
        <Text style={styles.preview}>This is how others see your profile</Text>
      )}
      <ProfileView
        profile={profile}
        avatarBadge="online"
        showMutuals={!preview}
        actions={
          <>
            {conn.state !== 'connected' && (
              <Pressable
                style={[
                  styles.btn,
                  primary ? styles.primary : styles.requested,
                ]}
                onPress={onConnectPress}
                disabled={preview || conn.busy}
                accessibilityRole="button"
                accessibilityLabel={
                  conn.state === 'none'
                    ? 'Connect'
                    : conn.state === 'incoming'
                    ? 'Accept connection request'
                    : 'Requested, tap to withdraw'
                }
              >
                <MCIcon
                  name={
                    conn.state === 'requested'
                      ? 'account-check-outline'
                      : 'account-plus-outline'
                  }
                  size={18}
                  color={primary ? '#FFFFFF' : colors.textMuted}
                />
                <Text
                  style={primary ? styles.primaryText : styles.requestedText}
                >
                  {conn.state === 'none'
                    ? 'Connect'
                    : conn.state === 'incoming'
                    ? 'Accept'
                    : 'Requested'}
                </Text>
              </Pressable>
            )}
            <Pressable
              style={[
                styles.btn,
                styles.outline,
                conn.state === 'connected' && styles.grow,
              ]}
              onPress={message}
              disabled={preview || opening}
              accessibilityRole="button"
            >
              <MCIcon name="message-outline" size={18} color={colors.text} />
              <Text style={styles.outlineText}>Message</Text>
            </Pressable>
            <Pressable
              ref={moreRef}
              collapsable={false}
              onPress={openMenu}
              disabled={preview}
              style={styles.more}
              accessibilityRole="button"
              accessibilityLabel="More options"
            >
              <MCIcon name="dots-vertical" size={20} color={colors.text} />
            </Pressable>
          </>
        }
      />
      {menuAt && (
        <PopoverMenu
          items={menuItems}
          onClose={() => setMenuAt(null)}
          style={[styles.menu, { top: menuAt.top, right: menuAt.right }]}
        />
      )}
    </View>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    preview: {
      textAlign: 'center',
      marginBottom: 8,
      fontSize: 13,
      color: colors.textSecondary,
    },
    btn: {
      flex: 1,
      height: 44,
      borderRadius: 999,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    grow: { flex: 1 },
    primary: { backgroundColor: colors.primary },
    primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
    requested: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    requestedText: { color: colors.textMuted, fontSize: 15, fontWeight: '600' },
    outline: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    outlineText: { color: colors.text, fontSize: 15, fontWeight: '600' },
    more: {
      width: 40,
      height: 40,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    menu: { width: 220 },
  });
