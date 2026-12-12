import { useState } from 'react';
import { api, type Me, type MePatch, type OnboardingStep } from '../../shared/services/api';
import { showError } from '../../shared/components/DialogHost';
import { clearSession, refreshSession, saveSession, setSignedOutHandler } from '../../shared/services/apiClient';
import { queryClient } from '../../shared/services/queryClient';
import { connectSocket, disconnectSocket } from '../../shared/services/socket';
import { navigationRef } from '../../navigation/navigationRef';
import type { RootStackParamList } from '../../navigation/types';
import { useAuthStore } from './authStore';
import { exitRoom } from '../rooms/roomSession';
import { registerPush, unregisterPush } from '../../shared/services/push';

/** Onboarding screen to resume at (the server remembers the step, so a reinstall resumes too). */
export const routeFor = (step: OnboardingStep | null): keyof RootStackParamList =>
  ({ personal: 'PersonalDetails', work: 'WorkDetails', photo: 'PhotoUpload', terms: 'Terms', done: 'MainTabs' } as const)[
    step ?? 'personal'
  ];

export async function signIn(session: { accessToken: string; refreshToken: string; user: Me }) {
  await saveSession(session);
  useAuthStore.getState().setMe(session.user);
  connectSocket();
  registerPush();
}

/** Keep the cached profile in step with the server after any change to /me. */
export const applyMe = (me: Me) => useAuthStore.getState().setMe(me);

export async function signOut({ callServer = true } = {}) {
  if (callServer) await api.logout().catch(() => {});
  exitRoom();
  unregisterPush();
  disconnectSocket();
  await clearSession();
  queryClient.clear();
  useAuthStore.getState().reset();
  if (navigationRef.isReady()) navigationRef.reset({ index: 0, routes: [{ name: 'PhoneInput' }] });
}

// Session gone on the server (signed out elsewhere, suspended, account deleted) → back to sign-in
setSignedOutHandler(() => {
  signOut({ callServer: false });
});

/**
 * App start: is there a session in the Keychain? Returns the screen to open.
 * Offline with a cached profile still opens the app; screens show their own offline errors.
 */
export async function restoreSession(): Promise<keyof RootStackParamList> {
  const ok = await refreshSession().catch(() => null);
  const cached = useAuthStore.getState();
  if (ok === null) return cached.id ? routeFor(cached.onboardingStep) : 'PhoneInput';
  if (!ok) {
    useAuthStore.getState().reset();
    return 'PhoneInput';
  }
  connectSocket();
  registerPush();
  const me = await api.me().catch(() => null);
  if (me) applyMe(me);
  return routeFor(me?.onboardingStep ?? cached.onboardingStep);
}

/** Onboarding / edit-profile save: PATCH /me, refresh the cached profile, then continue. */
export function useSaveProfile() {
  const [saving, setSaving] = useState(false);
  const save = async (patch: MePatch, onDone?: () => void) => {
    setSaving(true);
    try {
      applyMe(await api.updateMe(patch));
      onDone?.();
      return true;
    } catch (e) {
      showError(e, 'Couldn’t save');
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { saving, save };
}
