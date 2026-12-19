import {
  deleteUser,
  getAuth,
  getIdToken,
  onAuthStateChanged,
  signInWithPhoneNumber,
  signOut,
  type ConfirmationResult,
} from '@react-native-firebase/auth';
import { api } from '../../shared/services/api';
import { ApiError } from '../../shared/services/apiClient';

/**
 * Codes for Indian numbers come from our own server (SMS Hub India), for every other country from Firebase.
 * Firebase only proves the number: its ID token is swapped for a normal Orier session.
 * ponytail: Android only, iOS has no Firebase set up yet (react-native.config.js), so there only India works.
 */
export const isIndian = (phone: string) => phone.startsWith('+91');

let confirmation: ConfirmationResult | null = null;

const MESSAGES: Record<string, string> = {
  'auth/invalid-verification-code': 'That code is wrong',
  'auth/code-expired': 'Code expired, ask for a new one',
  'auth/session-expired': 'Code expired, ask for a new one',
  'auth/invalid-phone-number': 'Check the number and try again',
  'auth/too-many-requests': 'Too many attempts, try again later',
  'auth/quota-exceeded': 'We can’t send codes right now, try again later',
  'auth/network-request-failed': 'No internet connection. Please try again.',
};
const readable = (e: unknown) => {
  const code = (e as { code?: string })?.code ?? '';
  if (!code.startsWith('auth/')) return e;
  console.warn('[otp]', e);
  return new Error(MESSAGES[code] ?? 'Something went wrong. Please try again.');
};

export async function sendOtp(phone: string) {
  if (isIndian(phone)) return api.sendOtp(phone);
  const auth = getAuth();
  confirmation = null;
  if (auth.currentUser) await signOut(auth); // left over from a sign-in that never finished
  try {
    confirmation = await signInWithPhoneNumber(auth, phone);
  } catch (e) {
    // No verificationId = Google vouched for the number without an SMS: onAutoVerified takes it from here
    if (!/verificationId/.test((e as Error).message)) throw readable(e);
  }
}

export async function verifyOtp(phone: string, code: string) {
  if (isIndian(phone)) return api.verifyOtp(phone, code);
  const auth = getAuth();
  try {
    // Already signed in: Android read the SMS itself, or our server couldn't be reached last time. The code is used up
    const user = auth.currentUser ?? (await confirmation?.confirm(code))?.user;
    if (!user) throw new Error('Code expired, ask for a new one');
    const session = await api.verifyFirebase(await getIdToken(user)).catch(async e => {
      if (e instanceof ApiError && e.status && e.status < 500) await signOut(auth);
      throw e;
    });
    // The account lives on our server; nothing about this person needs to stay in Firebase
    await deleteUser(user).catch(() => signOut(auth)).catch(() => {});
    return session;
  } catch (e) {
    throw readable(e);
  }
}

/** Android can read Firebase's SMS and sign in with no typing; `cb` runs when it has. Returns the unsubscribe. */
export const onAutoVerified = (cb: () => void) => onAuthStateChanged(getAuth(), user => user && cb());
