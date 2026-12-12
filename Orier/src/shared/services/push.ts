import { PermissionsAndroid, Platform } from 'react-native';
import {
  getInitialNotification,
  getMessaging,
  getToken,
  onNotificationOpenedApp,
  onTokenRefresh,
} from '@react-native-firebase/messaging';
import { api } from './api';
import { navigationRef } from '../../navigation/navigationRef';

// ponytail: Android only until GoogleService-Info.plist is added (iOS is unlinked in react-native.config.js)
const enabled = Platform.OS === 'android';
let stop: (() => void) | undefined;

const save = (token: string) => api.setPushToken(token, 'android').catch(() => {});

/** Tapped push → the chat it's about, else the notifications list. */
const open = (msg: { data?: Record<string, unknown> } | null) => {
  if (!msg || !navigationRef.isReady()) return;
  const { kind, entityId } = msg.data ?? {};
  // Same nested routes as useAppNavigation's openChat / openNotifications
  const nav = navigationRef as any;
  if ((kind === 'dm' || kind === 'dm_request') && typeof entityId === 'string')
    nav.navigate('MainTabs', { screen: 'Chat', params: { screen: 'ChatDetail', params: { id: entityId }, initial: false } });
  else nav.navigate('MainTabs', { screen: 'Home', params: { screen: 'Notifications', initial: false } });
};

/** After sign-in / session restore: ask permission once, send this phone's FCM token to the server. */
export async function registerPush() {
  if (!enabled || stop) return;
  try {
    if (Number(Platform.Version) >= 33)
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    const m = getMessaging();
    const offs = [onTokenRefresh(m, save), onNotificationOpenedApp(m, open)];
    stop = () => offs.forEach(off => off());
    await save(await getToken(m));
  } catch (e) {
    console.warn('[push]', e);
  }
}

/** Sign-out: the server already dropped the token with the session; just stop listening. */
export function unregisterPush() {
  stop?.();
  stop = undefined;
}

/** Cold start from a push tap: open its screen once the app is on MainTabs. */
export const openInitialPush = () =>
  enabled && getInitialNotification(getMessaging()).then(open).catch(() => {});
