import { verify } from 'node:crypto';
import { config } from '../config.ts';
import { AppError, badRequest } from './errors.ts';

const CERTS = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const MAX_AGE = 300; // as long as an SMS code of ours lives
let certs: { keys: Record<string, string>; exp: number } = { keys: {}, exp: 0 };

async function cert(kid: string) {
  if (Date.now() > certs.exp) {
    const res = await fetch(CERTS, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!res?.ok) throw new AppError(503, 'firebase_unavailable', 'Could not check the code, try again');
    const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1] ?? 3600);
    certs = { keys: (await res.json()) as Record<string, string>, exp: Date.now() + maxAge * 1000 };
  }
  return Object.hasOwn(certs.keys, kid) ? certs.keys[kid] : undefined;
}

const decode = (part = '') => {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString()) ?? {};
  } catch {
    return {};
  }
};

/** The phone number Firebase just checked by SMS, from its ID token (no firebase-admin needed). Throws unless Google signed it for this project minutes ago. */
export async function phoneFromFirebase(idToken: string): Promise<string> {
  const [head, body, sig] = idToken.split('.');
  const key = await cert(String(decode(head).kid));
  const t = decode(body);
  const now = Date.now() / 1000;
  const ok =
    key && sig && verify('RSA-SHA256', Buffer.from(`${head}.${body}`), key, Buffer.from(sig, 'base64url')) &&
    t.aud === config.FIREBASE_PROJECT_ID &&
    t.iss === `https://securetoken.google.com/${config.FIREBASE_PROJECT_ID}` &&
    t.firebase?.sign_in_provider === 'phone' &&
    t.exp > now &&
    t.auth_time > now - MAX_AGE;
  if (!ok) throw badRequest('Code expired, ask for a new one', 'invalid_code');
  return String(t.phone_number);
}
