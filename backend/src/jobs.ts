import { C, uuid7 } from './lib/db.ts';
import { redis } from './lib/redis.ts';
import { every } from './lib/jobs.ts';
import { getSettings } from './lib/settings.ts';
import { onlineCount, pruneOnline, toAdmins, toUser } from './lib/realtime.ts';
import { pushToUsers } from './lib/push.ts';
import { today } from './lib/util.ts';
import { endRoom } from './modules/rooms/service.ts';
import { startDueEvents } from './modules/events/routes.ts';
import { audienceWhere, type Audience } from './modules/admin/content.ts';
import { todayStats } from './modules/admin/dashboard.ts';
import { audit } from './modules/admin/log.ts';

const BATCH = 2000;

/** Live dashboard point every 2 s: 90 points = the last 3 minutes. Per-room history feeds the room monitor chart. */
export async function tick() {
  const [online, live, messages] = await Promise.all([
    onlineCount(),
    C.rooms.find({ status: 'live' }, { projection: { listeners: 1 } }).toArray(),
    redis.getset('mtick', '0'),
  ]);
  const t = Date.now();
  const point = { t, online, listeners: live.reduce((n, r) => n + r.listeners, 0), messages: Number(messages) };
  const m = redis.multi().rpush('series', JSON.stringify(point)).ltrim('series', -90, -1);
  for (const r of live) m.rpush(`rh:${r._id}`, JSON.stringify({ t, listeners: r.listeners })).ltrim(`rh:${r._id}`, -90, -1).expire(`rh:${r._id}`, 86400);
  await m.exec();
  toAdmins('tick', point);
}

async function endEmptyRooms() {
  const { autoEndEmptyMins } = await getSettings();
  const rooms = await C.rooms
    .find({ status: 'live', listeners: 0, emptySince: { $lt: new Date(Date.now() - autoEndEmptyMins * 60_000) } }, { projection: { _id: 1 } })
    .toArray();
  for (const r of rooms) await endRoom(r._id, 'system');
}

async function expireSuspensions() {
  const due = { status: 'suspended', suspendedUntil: { $lt: new Date() } };
  const rows = await C.users.find(due, { projection: { fullName: 1 } }).toArray();
  if (!rows.length) return;
  await C.users.updateMany({ _id: { $in: rows.map(u => u._id) }, ...due }, { $set: { status: 'active', statusReason: null, suspendedUntil: null } });
  for (const u of rows) await audit(null, 'user.reinstate', 'user', u._id, u.fullName, 'Suspension ended');
}

/** Next batch of the oldest unfinished broadcast. The cursor makes a crash resume where it stopped, not re-send. */
export async function sendBroadcasts() {
  // A 60 s lease on the broadcast stands in for row locking: one node sends a batch at a time
  const now = new Date();
  const b = await C.broadcasts.findOneAndUpdate(
    { status: { $ne: 'sent' }, $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }] },
    { $set: { leaseUntil: new Date(now.getTime() + 60_000) } },
    { sort: { _id: 1 } },
  );
  if (!b) return;
  const data = { broadcastId: b._id, kind: b.kind, title: b.title, body: b.body, imageUrl: b.imageUrl, readTime: b.readTime };
  const users = await C.users
    .find({ ...audienceWhere(b.audience as Audience), ...(b.cursor ? { _id: { $gt: b.cursor } } : {}) }, { sort: { _id: 1 }, limit: BATCH, projection: { _id: 1 } })
    .map(u => u._id)
    .toArray();
  const createdAt = new Date();
  const rows = users.map(userId => ({ _id: uuid7(), userId, kind: 'broadcast', actorId: null, entityId: b._id, data, readAt: null, createdAt }));
  if (rows.length) await C.notifications.insertMany(rows, { ordered: false });
  await C.broadcasts.updateOne(
    { _id: b._id },
    { $set: { status: users.length < BATCH ? 'sent' : 'sending', cursor: users.at(-1) ?? b.cursor, leaseUntil: null } },
  );
  for (const r of rows) toUser(r.userId, 'notification', { id: r._id, kind: 'broadcast', entityId: b._id, data, actor: null, readAt: null, createdAt });
  await pushToUsers(users, { title: data.title, body: data.body, data: { kind: 'broadcast', entityId: b._id } });
}

/** Redis day counters → dailyStats. Yesterday too, so the last minutes before midnight aren't lost. */
async function flushDaily() {
  for (const date of [today(Date.now() - 864e5), today()]) {
    const { date: _, ...s } = await todayStats(date);
    await C.dailyStats.updateOne({ _id: date }, { $set: s }, { upsert: true });
    await redis.multi().expire(`hll:${date}:dau`, 3 * 86400).expire(`hll:${date}:phones`, 3 * 86400).exec();
  }
}

export function startJobs() {
  return [
    every('tick', 2000, tick),
    every('presence', 60_000, pruneOnline),
    every('empty-rooms', 60_000, endEmptyRooms),
    every('suspensions', 300_000, expireSuspensions),
    every('broadcasts', 2000, sendBroadcasts),
    every('events', 30_000, () => startDueEvents()),
    every('daily', 300_000, flushDaily),
  ];
}
