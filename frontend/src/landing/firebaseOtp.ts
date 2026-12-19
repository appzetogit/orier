import { initializeApp } from 'firebase/app';
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber, type ConfirmationResult } from 'firebase/auth';

/** Public client config (Firebase console → Orier Web); what it may do is limited there, not by hiding it. */
const auth = getAuth(initializeApp({
  apiKey: 'AIzaSyBCOSRGv4HIseT6MhPqwW-uS-dRpY5C1fc',
  authDomain: 'orier-8fd47.firebaseapp.com',
  projectId: 'orier-8fd47',
  appId: '1:136287746991:web:43a87119873c93ad0c0d5a',
}));

const MESSAGES: Record<string, string> = {
  'auth/invalid-verification-code': 'That code is wrong',
  'auth/code-expired': 'Code expired, ask for a new one',
  'auth/invalid-phone-number': 'Check the number and try again',
  'auth/too-many-requests': 'Too many attempts, try again later',
  'auth/network-request-failed': 'No internet connection. Please try again.',
};
const readable = (e: unknown) => {
  const code = (e as { code?: string }).code ?? '';
  if (!code.startsWith('auth/')) return e;
  console.warn('[otp]', e);
  return new Error(MESSAGES[code] ?? 'Something went wrong. Please try again.');
};

let recaptcha: RecaptchaVerifier | undefined;
let confirmation: ConfirmationResult | undefined;

/** Texts a code to a number outside India. `captchaId`: an empty element for Google's invisible reCAPTCHA. */
export async function sendCode(phone: string, captchaId: string) {
  recaptcha?.clear(); // one check per SMS
  recaptcha = new RecaptchaVerifier(auth, captchaId, { size: 'invisible' });
  confirmation = await signInWithPhoneNumber(auth, phone, recaptcha).catch(e => {
    throw readable(e);
  });
}

/** Checks the code, hands `use` the ID token that proves it, and leaves nothing behind in Firebase. */
export async function withToken(code: string, use: (idToken: string) => Promise<void>) {
  try {
    const { user } = await confirmation!.confirm(code);
    try {
      await use(await user.getIdToken());
    } finally {
      await user.delete().catch(() => auth.signOut());
    }
  } catch (e) {
    throw readable(e);
  }
}
