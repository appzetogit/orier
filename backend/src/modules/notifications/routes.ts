import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { C } from '../../lib/db.ts';
import { requireMember } from '../../lib/auth.ts';
import { CARD, toCard, typed } from '../../lib/util.ts';
import { connectionStates } from '../users/routes.ts';

export default async function notifications(fastify: FastifyInstance) {
  const app = typed(fastify);
  app.addHook('onRequest', requireMember);

  app.get('/notifications', { schema: { querystring: z.object({ cursor: z.uuid().optional() }) } }, async req => {
    const me = req.user.id;
    const { cursor } = req.query;
    const rows = await C.notifications.find({ userId: me, ...(cursor ? { _id: { $lt: cursor } } : {}) }, { sort: { _id: -1 }, limit: 31 }).toArray();
    const page = rows.slice(0, 30);
    const actorIds = [...new Set(page.map(n => n.actorId).filter(Boolean))] as string[];
    const [actors, state] = await Promise.all([
      C.users.find({ _id: { $in: actorIds } }, { projection: CARD }).toArray(),
      connectionStates(me, actorIds),
    ]);
    const actor = new Map(actors.map(u => [u._id, toCard(u)]));
    // Connection requests carry the live state so the row can show Accept/Decline or "Connected"
    const items = page.map(n => ({
      id: n._id, kind: n.kind, entityId: n.entityId, data: n.data, readAt: n.readAt, createdAt: n.createdAt,
      actor: actor.get(n.actorId) ?? null,
      connection: n.kind === 'connection_request' && n.actorId ? state(n.actorId) : null,
    }));
    return { items, nextCursor: rows.length > 30 ? rows[29]!._id : null };
  });

  app.get('/notifications/unread-count', async req => ({ count: await C.notifications.countDocuments({ userId: req.user.id, readAt: null }) }));

  // No ids = mark everything read
  app.post('/notifications/read', { schema: { body: z.object({ ids: z.array(z.uuid()).max(100).optional() }) } }, async (req, reply) => {
    const { ids } = req.body;
    const filter = { userId: req.user.id, readAt: null, ...(ids ? { _id: { $in: ids } } : {}) };
    const opened = await C.notifications.distinct('data.broadcastId', { ...filter, 'data.broadcastId': { $type: 'string' } });
    await C.notifications.updateMany(filter, { $set: { readAt: new Date() } });
    if (opened.length) await C.broadcasts.updateMany({ _id: { $in: opened } }, { $inc: { opened: 1 } });
    return reply.code(204).send();
  });

  app.delete('/notifications', async (req, reply) => {
    await C.notifications.deleteMany({ userId: req.user.id });
    return reply.code(204).send();
  });
}
