import { Linking } from 'react-native';
import { navigationRef } from './navigationRef';
import { canJoin } from '../features/rooms/roomSession';

/** Shared room link → its room id. The host and path match the intent-filter in AndroidManifest.xml. */
export const roomIdFrom = (url?: string | null) =>
  url?.match(/^https:\/\/orier\.app\/room\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\/?(?:[?#].*)?$/i)?.[1];

let pending: string | undefined;
let signedIn = false;

async function open() {
  if (!pending || !signedIn) return;
  const id = pending;
  pending = undefined;
  // Same nested route as a room push (push.ts)
  if (await canJoin(id))
    (navigationRef as any).navigate('MainTabs', { screen: 'Home', params: { screen: 'Room', params: { id }, initial: false } });
}

const take = (url?: string | null) => {
  pending = roomIdFrom(url) ?? pending;
  open();
};

/** Once, at app start. A link that arrives before sign-in waits for `roomLinksReady`. */
export function listenForRoomLinks() {
  Linking.getInitialURL().then(take);
  Linking.addEventListener('url', e => take(e.url));
}

/** MainTabs is on screen (signed in, onboarded): open the waiting link. Returns the undo for sign-out. */
export function roomLinksReady() {
  signedIn = true;
  open();
  return () => {
    signedIn = false;
  };
}
