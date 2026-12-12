import { C, uuid7 } from '../../lib/db.ts';
import { pushToUsers, type Push } from '../../lib/push.ts';
import { toUser } from '../../lib/realtime.ts';
import { cards } from '../../lib/util.ts';

export type Kind = 'connection_request' | 'connection_accepted' | 'dm_request' | 'room_live' | 'broadcast' | 'event';

/** Inbox row + live socket event + phone push. */
export async function notify(userIds: string[], kind: Kind, o: { actorId?: string; entityId?: string; data?: object; push?: Push } = {}) {
  if (!userIds.length) return;
  const createdAt = new Date();
  const base = { kind, actorId: o.actorId ?? null, entityId: o.entityId ?? null, data: o.data ?? {}, readAt: null, createdAt };
  const rows = userIds.map(userId => ({ _id: uuid7(), userId, ...base }));
  await C.notifications.insertMany(rows, { ordered: false });
  const actor = o.actorId ? (await cards([o.actorId]))(o.actorId) : null;
  for (const r of rows) toUser(r.userId, 'notification', { id: r._id, kind, entityId: base.entityId, data: base.data, actor, readAt: null, createdAt });
  if (o.push) await pushToUsers(userIds, { ...o.push, data: { kind, ...(o.entityId && { entityId: o.entityId }), ...o.push.data } });
}
