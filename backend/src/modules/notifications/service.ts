import { C, uuid7 } from '../../lib/db.ts';
import { pushToUsers, type Push } from '../../lib/push.ts';
import { toUser } from '../../lib/realtime.ts';
import { cards } from '../../lib/util.ts';

export type Kind = 'connection_request' | 'connection_accepted' | 'dm_request' | 'room_live' | 'broadcast' | 'event';

type Note = { actorId?: string; entityId?: string; data?: object; push?: Push };
const BATCH = 2000;

/** Inbox row + live socket event + phone push. */
export async function notify(userIds: string[], kind: Kind, o: Note = {}) {
  if (!userIds.length) return;
  const createdAt = new Date();
  const base = { kind, actorId: o.actorId ?? null, entityId: o.entityId ?? null, data: o.data ?? {}, readAt: null, createdAt };
  const rows = userIds.map(userId => ({ _id: uuid7(), userId, ...base }));
  await C.notifications.insertMany(rows, { ordered: false });
  const actor = o.actorId ? (await cards([o.actorId]))(o.actorId) : null;
  for (const r of rows) toUser(r.userId, 'notification', { id: r._id, kind, entityId: base.entityId, data: base.data, actor, readAt: null, createdAt });
  if (o.push) await pushToUsers(userIds, { ...o.push, data: { kind, ...(o.entityId && { entityId: o.entityId }), ...o.push.data } });
}

/**
 * The same, to every member except `skip`.
 * ponytail: runs in the calling process, so a restart mid-way drops the rest; queue it like broadcasts past ~100k members
 */
export async function notifyAll(kind: Kind, o: Note, skip: string[] = []) {
  for (let after = ''; ; ) {
    const ids = await C.users
      .find({ onboardingStep: 'done', status: 'active', _id: { $gt: after, $nin: skip } }, { projection: { _id: 1 }, sort: { _id: 1 }, limit: BATCH })
      .map(u => u._id)
      .toArray();
    await notify(ids, kind, o);
    if (ids.length < BATCH) return;
    after = ids.at(-1)!;
  }
}
