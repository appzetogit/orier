import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { C, contains, tx } from '../../lib/db.ts';
import { redis } from '../../lib/redis.ts';
import { badRequest, notFound } from '../../lib/errors.ts';
import { requireMember } from '../../lib/auth.ts';
import { toUser } from '../../lib/realtime.ts';
import { CARD, cards, IdParam, isBlocked, limit, page, toCard, typed } from '../../lib/util.ts';
import { notify } from '../notifications/service.ts';

/** Pair documents use "a:b" ids, so the pair is unique without an extra index. */
export const pairId = (a: string, b: string) => `${a}:${b}`;
/** DM conversations are stored once per pair, lowest id first. */
export const lowHigh = (a: string, b: string) => (a < b ? { userLow: a, userHigh: b } : { userLow: b, userHigh: a });

async function requireReachable(me: string, other: string) {
  if (me === other) throw badRequest('That’s you');
  const u = await C.users.findOne({ _id: other, status: 'active', onboardingStep: 'done' }, { projection: { _id: 1 } });
  if (!u || (await isBlocked(me, other))) throw notFound('This profile isn’t available');
}

async function accept(me: string, requester: string, myName: string) {
  await tx(async session => {
    const p = await C.connections.updateOne({ _id: pairId(requester, me), status: 'pending' }, { $set: { status: 'accepted' } }, { session });
    if (!p.modifiedCount) throw badRequest('No request to accept');
    await C.connections.updateOne(
      { _id: pairId(me, requester) },
      { $set: { status: 'accepted' }, $setOnInsert: { userId: me, otherId: requester, createdAt: new Date() } },
      { upsert: true, session },
    );
    await C.users.updateMany({ _id: { $in: [me, requester] } }, { $inc: { connectionsCount: 1 } }, { session });
    // A pending DM request between them becomes a normal chat
    await C.conversations.updateOne(lowHigh(me, requester), { $set: { status: 'accepted' } }, { session });
  });
  await redis.del(`sugg:${me}`, `sugg:${requester}`);
  toUser(requester, 'connection.updated', { userId: me, connection: 'connected' });
  await notify([requester], 'connection_accepted', { actorId: me, push: { title: 'Request accepted', body: `${myName} accepted your connection request` } });
  return { connection: 'connected' };
}

/** Removes the connection/request between two people; keeps counts right. */
async function disconnect(me: string, other: string, both: boolean) {
  await tx(async session => {
    const mine = await C.connections.findOneAndDelete({ _id: pairId(me, other) }, { session });
    const theirs = await C.connections.findOneAndDelete({ _id: pairId(other, me), ...(!both && { status: 'accepted' }) }, { session });
    if (mine?.status === 'accepted' || theirs?.status === 'accepted')
      for (const id of [me, other]) await C.users.updateOne({ _id: id, connectionsCount: { $gt: 0 } }, { $inc: { connectionsCount: -1 } }, { session });
  });
  toUser(other, 'connection.updated', { userId: me, connection: 'none' });
}

const PeopleQuery = z.object({ q: z.string().trim().max(60).optional(), cursor: z.uuid().optional() });

export default async function social(fastify: FastifyInstance) {
  const app = typed(fastify);
  app.addHook('onRequest', requireMember);
  const opts = { schema: { params: IdParam } };

  app.post('/users/:id/connect', opts, async req => {
    const me = req.user.id, other = req.params.id;
    await requireReachable(me, other);
    if (await C.connections.findOne({ _id: pairId(other, me), status: 'pending' })) return accept(me, other, req.user.fullName);
    const existing = await C.connections.findOne({ _id: pairId(me, other) });
    if (existing) return { connection: existing.status === 'accepted' ? 'connected' : 'requested' };
    await limit(`conn:${me}`, 50, 86400, 'You’ve sent a lot of requests today, try tomorrow');
    await C.connections.updateOne(
      { _id: pairId(me, other) },
      { $setOnInsert: { userId: me, otherId: other, status: 'pending', createdAt: new Date() } },
      { upsert: true },
    );
    await redis.del(`sugg:${other}`);
    toUser(other, 'connection.updated', { userId: me, connection: 'incoming' });
    // Request, withdraw, request again: one notification a day per pair, however often they tap
    if (await redis.set(`connnote:${me}:${other}`, '1', 'EX', 86400, 'NX'))
      await notify([other], 'connection_request', {
        actorId: me,
        push: { title: 'New connection request', body: `${req.user.fullName} wants to connect` },
      });
    return { connection: 'requested' };
  });

  // Withdraw my request, or remove an existing connection
  app.delete('/users/:id/connect', opts, async req => {
    await disconnect(req.user.id, req.params.id, false);
    return { connection: 'none' };
  });

  app.post('/connections/:id/accept', opts, req => accept(req.user.id, req.params.id, req.user.fullName));

  app.post('/connections/:id/decline', opts, async req => {
    const r = await C.connections.deleteOne({ _id: pairId(req.params.id, req.user.id), status: 'pending' });
    if (!r.deletedCount) throw badRequest('No request to decline');
    return { connection: 'none' };
  });

  // "Turn on notifications": tell me when this person starts a room
  app.put('/users/:id/alert', opts, async req => {
    await requireReachable(req.user.id, req.params.id);
    await C.liveAlerts.updateOne(
      { _id: pairId(req.user.id, req.params.id) },
      { $setOnInsert: { userId: req.user.id, targetId: req.params.id } },
      { upsert: true },
    );
    return { alert: true };
  });
  app.delete('/users/:id/alert', opts, async req => {
    await C.liveAlerts.deleteOne({ _id: pairId(req.user.id, req.params.id) });
    return { alert: false };
  });

  app.put('/users/:id/block', opts, async req => {
    const me = req.user.id, other = req.params.id;
    if (me === other) throw badRequest('That’s you');
    await C.blocks.updateOne({ _id: pairId(me, other) }, { $setOnInsert: { blockerId: me, blockedId: other, createdAt: new Date() } }, { upsert: true });
    await disconnect(me, other, true);
    await C.liveAlerts.deleteMany({ _id: { $in: [pairId(me, other), pairId(other, me)] } });
    await redis.del(`sugg:${me}`, `sugg:${other}`);
    return { blocked: true };
  });
  app.delete('/users/:id/block', opts, async req => {
    await C.blocks.deleteOne({ _id: pairId(req.user.id, req.params.id) });
    return { blocked: false };
  });

  app.get('/me/connections', { schema: { querystring: PeopleQuery } }, async req => {
    const { q, cursor } = req.query;
    const rows = await C.connections
      .aggregate<{ otherId: string; u: { _id: string } }>([
        { $match: { userId: req.user.id, status: 'accepted', ...(cursor ? { otherId: { $lt: cursor } } : {}) } },
        { $sort: { otherId: -1 } },
        { $lookup: { from: 'users', localField: 'otherId', foreignField: '_id', as: 'u', pipeline: [{ $project: CARD }] } },
        { $unwind: '$u' },
        { $match: { 'u.status': 'active', ...(q ? { 'u.fullName': contains(q) } : {}) } },
        { $limit: 21 },
      ])
      .toArray();
    const p = page(rows.map(r => ({ ...toCard(r.u), id: r.otherId })), 20);
    return { items: p.items, nextCursor: p.nextCursor };
  });

  app.get('/me/blocks', { schema: { querystring: PeopleQuery.pick({ cursor: true }) } }, async req => {
    const { cursor } = req.query;
    const rows = await C.blocks
      .find({ blockerId: req.user.id, ...(cursor ? { blockedId: { $lt: cursor } } : {}) }, { sort: { blockedId: -1 }, limit: 21 })
      .toArray();
    const card = await cards(rows.map(b => b.blockedId));
    return page(rows.map(b => card(b.blockedId)), 20);
  });
}
