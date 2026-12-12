import { z } from 'zod';
import { C } from './db.ts';
import { badRequest } from './errors.ts';

export const DEFAULT_SETTINGS = {
  maintenance: false,
  signupsOpen: true,
  minAppVersion: '0.0.1',
  roomTitleMin: 15,
  roomTitleMax: 60,
  roomDescMin: 20,
  roomDescMax: 120,
  maxSpeakers: 20,
  maxRoomMembers: 1000, // everyone in a room, host included
  autoEndEmptyMins: 10,
  autoSuspendReports: 5,
  chatProfanityFilter: true,
};
export type Settings = typeof DEFAULT_SETTINGS;

export const SettingsPatch = z
  .object({
    maintenance: z.boolean(),
    signupsOpen: z.boolean(),
    minAppVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
    roomTitleMin: z.int().min(1).max(100),
    roomTitleMax: z.int().min(10).max(200),
    roomDescMin: z.int().min(0).max(200),
    roomDescMax: z.int().min(20).max(1000),
    maxSpeakers: z.int().min(2).max(50),
    maxRoomMembers: z.int().min(2).max(100_000),
    autoEndEmptyMins: z.int().min(1).max(120),
    autoSuspendReports: z.int().min(0).max(50),
    chatProfanityFilter: z.boolean(),
  })
  .partial()
  .strict();

// ponytail: per-node 10 s cache; other nodes see a change within 10 s
let cache: { at: number; value: Settings } | undefined;

export async function getSettings(): Promise<Settings> {
  if (cache && Date.now() - cache.at < 10_000) return cache.value;
  const row = await C.settings.findOne({ _id: 'app' });
  cache = { at: Date.now(), value: { ...DEFAULT_SETTINGS, ...row?.data } };
  return cache.value;
}

export async function saveSettings(patch: Partial<Settings>) {
  // Checked against the saved values too: a lone min above the stored max would block every new room
  cache = undefined;
  const next = { ...(await getSettings()), ...patch };
  if (next.roomTitleMin > next.roomTitleMax || next.roomDescMin > next.roomDescMax) throw badRequest('A minimum length can’t be more than the maximum');
  await C.settings.updateOne({ _id: 'app' }, { $set: Object.fromEntries(Object.entries(patch).map(([k, v]) => [`data.${k}`, v])) }, { upsert: true });
  cache = undefined;
  return getSettings();
}

/** "1.2.10" < "1.10.0" numerically. */
export const olderThan = (v: string, min: string) => {
  const a = v.split('.').map(Number), b = min.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
};

// ponytail: tiny list; swap for a proper wordlist when moderation asks
const BAD = /\b(fuck\w*|shit\w*|bitch\w*|bastard|asshole|madarchod|bhenchod|chutiya)\b/gi;
export const mask = (text: string) => text.replace(BAD, w => '*'.repeat(w.length));
