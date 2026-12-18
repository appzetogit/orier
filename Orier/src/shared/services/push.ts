import { Linking, PermissionsAndroid, Platform } from 'react-native';
import {
  getInitialNotification,
  getMessaging,
  getToken,
  onNotificationOpenedApp,
  onTokenRefresh,
} from '@react-native-firebase/messaging';
import { api } from './api';
import { appStorage } from './storage';
import { navigationRef } from '../../navigation/navigationRef';
import { canJoin } from '../../features/rooms/roomSession';

// ponytail: Android only until GoogleService-Info.plist is added (iOS is unlinked in react-native.config.js)
const enabled = Platform.OS === 'android';
let stop: (() => void) | undefined;

// Per phone, kept across sign-ins: Settings → Push notifications
const OFF = 'push.off';
export const pushOn = () => !appStorage.getBoolean(OFF);

const save = (token: string) => (pushOn() ? api.setPushToken(token, 'android').catch(() => {}) : undefined);

/** Android 13+ asks once; true if the phone lets us show notifications. */
const askPermission = async () =>
  Number(Platform.Version) < 33 ||
  (await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)) === 'granted';

/** Tapped push → the chat or live room it's about, else the notifications list. */
const open = async (msg: { data?: Record<string, unknown> } | null) => {
  if (!msg || !navigationRef.isReady()) return;
  const { kind, entityId } = msg.data ?? {};
  // Same nested routes as useAppNavigation's openChat / openRoom / openNotifications
  const nav = navigationRef as any;
  if ((kind === 'dm' || kind === 'dm_request') && typeof entityId === 'string')
    nav.navigate('MainTabs', { screen: 'Chat', params: { screen: 'ChatDetail', params: { id: entityId }, initial: false } });
  else if ((kind === 'room_live' || kind === 'event') && typeof entityId === 'string') {
    if (await canJoin(entityId)) nav.navigate('MainTabs', { screen: 'Home', params: { screen: 'Room', params: { id: entityId }, initial: false } });
  } else nav.navigate('MainTabs', { screen: 'Home', params: { screen: 'Notifications', initial: false } });
};

/** After sign-in / session restore: ask permission once, send this phone's FCM token to the server. */
export async function registerPush() {
  if (!enabled || stop) return;
  try {
    if (pushOn()) await askPermission();
    const m = getMessaging();
    const offs = [onTokenRefresh(m, save), onNotificationOpenedApp(m, open)];
    stop = () => offs.forEach(off => off());
    await save(await getToken(m));
  } catch (e) {
    console.warn('[push]', e);
  }
}

/** Settings toggle. Off: the server forgets this phone's token. On: send it again; if the phone blocks notifications, open its settings. */
export async function setPushOn(on: boolean) {
  if (!enabled) return;
  if (on) {
    if (!(await askPermission())) Linking.openSettings();
    await api.setPushToken(await getToken(getMessaging()), 'android');
  } else await api.clearPushToken();
  appStorage.set(OFF, !on); // only once the server agreed: a failed call (offline) leaves it as it was
}

/** Sign-out: the server already dropped the token with the session; just stop listening. */
export function unregisterPush() {
  stop?.();
  stop = undefined;
}

/** Cold start from a push tap: open its screen once the app is on MainTabs. */
export const openInitialPush = () =>
  enabled && getInitialNotification(getMessaging()).then(open).catch(() => {});
