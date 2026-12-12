import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import * as Keychain from 'react-native-keychain';

// Dev: localhost works on the iOS sim, and on Android (emulator or USB phone) via `adb reverse tcp:4000 tcp:4000` (done by `npm run android`)
export const API_URL = __DEV__ ? 'http://localhost:4000' : 'https://api.orier.app';
/** Sent on every request; the server answers 426 below the admin's "minimum app version". Keep in step with versionName. */
export const APP_VERSION = '1.0.0';

export const apiClient = axios.create({
  baseURL: `${API_URL}/v1`,
  timeout: 15000,
  headers: { Accept: 'application/json', 'X-App-Version': APP_VERSION },
});

/** Server error: `code` is machine-readable (`invalid_code`, `maintenance`, `update_required`…), `message` is shown to people. */
export class ApiError extends Error {
  constructor(message: string, public status?: number, public code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

// --- session tokens --------------------------------------------------------------------------------
// Refresh token in the Keychain / Keystore; the 15-min access token only in memory.
const SERVICE = 'orier.session';
let accessToken: string | null = null;
export const getAccessToken = () => accessToken;

export async function saveSession(s: { accessToken: string; refreshToken: string }) {
  accessToken = s.accessToken;
  await Keychain.setGenericPassword('orier', s.refreshToken, {
    service: SERVICE,
    accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}

export async function clearSession() {
  accessToken = null;
  await Keychain.resetGenericPassword({ service: SERVICE });
}

let refreshing: Promise<boolean> | null = null;
/** One refresh at a time, however many requests hit 401 together. Resolves false when the session is gone. */
export function refreshSession() {
  refreshing ??= (async () => {
    const saved = await Keychain.getGenericPassword({ service: SERVICE });
    if (!saved) return false;
    try {
      const { data } = await axios.post(`${API_URL}/v1/auth/refresh`, { refreshToken: saved.password }, { timeout: 15000 });
      await saveSession(data);
      return true;
    } catch (e) {
      // Only a real "no" from the server ends the session; offline keeps it for later
      if ((e as AxiosError).response?.status === 401) await clearSession();
      else throw e;
      return false;
    }
  })().finally(() => (refreshing = null));
  return refreshing;
}

/** Called when the session can't be refreshed (signed out elsewhere, banned, deleted). Set by the auth layer. */
let onSignedOut = () => {};
export const setSignedOutHandler = (fn: () => void) => (onSignedOut = fn);

apiClient.interceptors.request.use(config => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

apiClient.interceptors.response.use(
  res => res,
  async (error: AxiosError<{ error?: { code?: string; message?: string } }>) => {
    const req = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    if (error.response?.status === 401 && req && !req._retried && !req.url?.startsWith('/auth/')) {
      req._retried = true;
      const ok = await refreshSession().catch(() => null); // null = offline, keep the session
      if (ok) return apiClient(req);
      if (ok === false) onSignedOut();
    }
    const body = error.response?.data?.error;
    const message = body?.message ?? (error.response ? 'Something went wrong. Please try again.' : 'No internet connection. Please try again.');
    return Promise.reject(new ApiError(message, error.response?.status, body?.code));
  },
);
