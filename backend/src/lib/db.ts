import { randomBytes } from 'node:crypto';
import { MongoClient, type Document } from 'mongodb';
import { config } from '../config.ts';

export const mongo = new MongoClient(config.MONGODB_URL, { maxPoolSize: config.DB_POOL });
const db = mongo.db();

/** Documents keep camelCase fields; `_id` is a string UUIDv7 (time-ordered, so ids double as pagination cursors). */
const col = (name: string) => db.collection<Document & { _id: string }>(name);
export const C = {
  users: col('users'),
  sessions: col('sessions'),
  connections: col('connections'), // pending = one doc (userId → otherId); accepted = a doc each way
  liveAlerts: col('liveAlerts'),
  blocks: col('blocks'),
  events: col('events'),
  eventRsvps: col('eventRsvps'),
  rooms: col('rooms'),
  participants: col('roomParticipants'),
  roomMessages: col('roomMessages'),
  roomMessageLikes: col('roomMessageLikes'),
  thumbs: col('thumbs'), // _id = room:to:from, so one thumbs up per person per room
  reports: col('reports'),
  conversations: col('conversations'),
  messages: col('messages'),
  notifications: col('notifications'),
  broadcasts: col('broadcasts'),
  taxonomy: col('taxonomy'),
  legal: col('legalVersions'),
  landing: col('landingSections'),
  settings: col('appSettings'),
  admins: col('admins'),
  audit: col('auditLog'),
  dailyStats: col('dailyStats'),
  devices: col('appDevices'), // one per app install: its latest device snapshot (_id = the app's install id)
  appIssues: col('appIssues'), // crashes, ANRs, errors and problem reports sent by the app
};
export { db };

/** RFC 9562 UUIDv7: 48-bit ms timestamp + random. Sorts by creation time as a string. */
export function uuid7() {
  const b = randomBytes(16);
  b.writeUIntBE(Date.now(), 0, 6);
  b[6] = (b[6]! & 0x0f) | 0x70;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** API shape: `_id` → `id`. */
export const out = <T extends { _id: string }>({ _id, ...rest }: T) => ({ id: _id, ...rest });

/** Escaped, case-insensitive "contains" match for user text. */
export const contains = (q: string) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

/** Runs fn in a transaction (Atlas is a replica set, so multi-document transactions work). */
export const tx = async <T>(fn: (session: import('mongodb').ClientSession) => Promise<T>) => {
  const session = mongo.startSession();
  try {
    return await session.withTransaction(fn);
  } finally {
    await session.endSession();
  }
};
