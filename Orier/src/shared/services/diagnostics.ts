import { AppState, Appearance, Dimensions, NativeModules, PermissionsAndroid, PixelRatio, Platform } from 'react-native';
import { initialWindowMetrics } from 'react-native-safe-area-context';
import { apiClient, APP_VERSION } from './apiClient';
import { appStorage } from './storage';
import { navigationRef } from '../../navigation/navigationRef';
import { useAuthStore } from '../../features/auth/authStore';

/**
 * App diagnosis: what phone this is and what went wrong on it, for the admin's "App diagnosis" page.
 * Issues wait in storage until they're sent, so a crash is reported on the next launch and nothing is lost offline.
 * Nothing personal leaves the phone: a random install id, the phone's specs and settings, error messages and stacks.
 */
export type IssueKind = 'crash' | 'anr' | 'error' | 'audio' | 'report';
type Value = string | number | boolean | null;
type Issue = { kind: IssueKind; message: string; stack?: string; context?: Record<string, Value>; fatal?: boolean; at: string };

const Native: { info(): Promise<Record<string, Value>>; exits(): Promise<(Omit<Issue, 'at'> & { at: number })[]> } | undefined =
  NativeModules.Diagnostics;
const QUEUE = 'diag.queue';
const LAST = 'diag.last'; // the last check-in: which snapshot, when
// Change all the time; a change in these alone doesn't need a fresh check-in
const VOLATILE = ['freeStorageMb', 'network', 'vpn', 'batterySaver'];

/** Random id for this install: not the phone's or the person's, gone when the app is uninstalled. */
function installId() {
  let id = appStorage.getString('diag.id');
  if (!id) {
    const hex = (c: string) => {
      const r = Math.floor(Math.random() * 16);
      return (c === 'x' ? r : 8 + (r % 4)).toString(16); // y: the UUID variant digit, 8 to b
    };
    id = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, hex);
    appStorage.set('diag.id', id);
  }
  return id;
}

const queue = (): Issue[] => {
  try {
    return JSON.parse(appStorage.getString(QUEUE) ?? '[]');
  } catch {
    return [];
  }
};
const keep = (q: Issue[]) => appStorage.set(QUEUE, JSON.stringify(q.slice(-30)));

let timer: ReturnType<typeof setTimeout> | undefined;
const later = (ms = 5000) => {
  clearTimeout(timer);
  timer = setTimeout(flush, ms);
};

const recent = new Map<string, number>();
/** Records an issue (stored at once, sent soon). Never throws: reporting must not be what breaks the app. */
export function report(kind: IssueKind, message: string, extra: Omit<Issue, 'kind' | 'message' | 'at'> = {}) {
  try {
    const key = `${kind}|${message}`;
    if (Date.now() - (recent.get(key) ?? 0) < 60_000) return; // one error repeating in a loop is one report
    recent.set(key, Date.now());
    const context: Record<string, Value> = { screen: navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name ?? null : null };
    for (const [k, v] of Object.entries(extra.context ?? {})) context[k] = typeof v === 'string' ? v.slice(0, 300) : v;
    keep([
      ...queue(),
      { kind, message: message.trim().slice(0, 500) || kind, stack: extra.stack?.slice(0, 4000), context, fatal: extra.fatal, at: new Date().toISOString() },
    ]);
    if (!extra.fatal) later();
  } catch {}
}

/** The phone as the admin page shows it: Android's details plus what only the app knows (window, insets, fonts…). */
async function device(): Promise<Record<string, Value>> {
  const win = Dimensions.get('window');
  const rn = Platform.constants.reactNativeVersion;
  let locale: Value = null;
  let timeZone: Value = null;
  try {
    ({ locale, timeZone } = Intl.DateTimeFormat().resolvedOptions());
  } catch {}
  return {
    platform: Platform.OS,
    os: `${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${Platform.Version}`,
    appVersion: APP_VERSION,
    ...(await Native?.info().catch(() => null)),
    jsVersion: APP_VERSION,
    reactNative: `${rn.major}.${rn.minor}.${rn.patch}`,
    windowDp: `${Math.round(win.width)}x${Math.round(win.height)}`,
    pixelRatio: PixelRatio.get(),
    appFontScale: PixelRatio.getFontScale(),
    insetTop: initialWindowMetrics?.insets.top ?? null,
    insetBottom: initialWindowMetrics?.insets.bottom ?? null,
    darkMode: Appearance.getColorScheme() === 'dark',
    locale,
    timeZone,
    micAllowed: Platform.OS === 'android' ? await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO) : null,
  };
}

let sending = false;
/** Sends what's waiting (and checks in once a day, or when the phone or the account changed). Offline: next time. */
export async function flush() {
  if (sending) return;
  sending = true;
  try {
    // Crashes / freezes Android recorded since last time; into the queue first, so a failed send doesn't lose them
    const exits = (await Native?.exits().catch(() => [])) ?? [];
    if (exits.length) keep([...queue(), ...exits.map(e => ({ ...e, at: new Date(e.at).toISOString() }))]);
    const issues = queue().slice(0, 10);
    const dev = await device();
    const sig = JSON.stringify([useAuthStore.getState().id, Object.entries(dev).filter(([k]) => !VOLATILE.includes(k))]);
    const last = JSON.parse(appStorage.getString(LAST) ?? 'null') as { sig: string; at: number } | null;
    if (!issues.length && last?.sig === sig && Date.now() - last.at < 864e5) return;
    await apiClient.post('/diagnostics', { installId: installId(), device: dev, issues });
    keep(queue().slice(issues.length));
    appStorage.set(LAST, JSON.stringify({ sig, at: Date.now() }));
    if (queue().length) later(1000);
  } catch {
    // Offline or server busy: it all stays queued
  } finally {
    sending = false;
  }
}

/** Once, at startup: catches JS crashes and unhandled errors, and sends when the app opens or goes to the background. */
export function startDiagnostics() {
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((e, fatal) => {
    report(fatal ? 'crash' : 'error', String(e?.message ?? e), { stack: e?.stack, fatal: !!fatal });
    previous(e, fatal);
  });
  // Release builds drop unhandled promise rejections silently. API errors are left out: the server logs its own,
  // and "no internet" isn't a bug.
  if (!__DEV__)
    (globalThis as { HermesInternal?: { enablePromiseRejectionTracker?: (o: object) => void } }).HermesInternal?.enablePromiseRejectionTracker?.({
      allRejections: true,
      onUnhandled: (_id: number, e: { name?: string; message?: string; stack?: string } | undefined) =>
        e?.name !== 'ApiError' && report('error', `Unhandled promise rejection: ${e?.message ?? String(e)}`, { stack: e?.stack }),
    });
  AppState.addEventListener('change', s => (s === 'active' ? later(3000) : s === 'background' && flush()));
  later(8000);
}
