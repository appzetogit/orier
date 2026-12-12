import type { FastifyInstance } from 'fastify';
import type { Document, Filter } from 'mongodb';
import { z } from 'zod';
import { C, contains, uuid7 } from '../../lib/db.ts';
import { redis } from '../../lib/redis.ts';
import { badRequest, forbidden, notFound } from '../../lib/errors.ts';
import { requireMember } from '../../lib/auth.ts';
import { onlineIds, toUser } from '../../lib/realtime.ts';
import { pushToUsers } from '../../lib/push.ts';
import { UploadUrl } from '../../lib/storage.ts';
import { cards, IdParam, isBlocked, limit, today, typed } from '../../lib/util.ts';
import { notify } from '../notifications/service.ts';
import { lowHigh, pairId } from '../social/routes.ts';

type Conv = Document & { _id: string };
const mine = (me: string) => ({ $or: [{ userLow: me }, { userHigh: me }] });
const otherOf = (c: Conv, me: string) => (c.userLow === me ? c.userHigh : c.userLow) as string;
const readField = (c: Conv, me: string) => (c.userLow === me ? 'lowReadAt' : 'highReadAt');

/** Conversations as the inbox draws them: the other person's card (+ online) and an unread flag. */
async function view(me: string, filter: Filter<Conv>, opts: { sort?: Document; limit?: number } = {}) {
  const rows = await C.conversations.find({ $and: [mine(me), filter] }, opts).toArray();
  const others = rows.map(c => otherOf(c, me));
  const [card, online] = await Promise.all([cards(others), onlineIds(others)]);
  return rows.map(c => {
    const other = otherOf(c, me);
    return {
      id: c._id, status: c.status, requestedBy: c.requestedBy, lastMessageAt: c.lastMessageAt as Date,
      lastMessagePreview: c.lastMessagePreview, lastSenderId: c.lastSenderId,
      unread: !!c.lastSenderId && c.lastSenderId !== me && c[readField(c, me)] < c.lastMessageAt,
      other: { ...card(other), online: online.has(other) },
    };
  });
}

async function conversationFor(id: string, me: string) {
  const c = await C.conversations.findOne({ _id: id, ...mine(me) });
  if (!c) throw notFound('Conversation not found');
  return Object.assign(c, { otherId: otherOf(c, me) });
}

/** DM messages with the quoted message they reply to. */
async function messagesOut(rows: Conv[]) {
  const replyIds = rows.map(m => m.replyToId).filter(Boolean);
  const replies = replyIds.length ? await C.messages.find({ _id: { $in: replyIds } }, { projection: { text: 1, senderId: 1 } }).toArray() : [];
  const card = await cards(replies.map(r => r.senderId));
  const byId = new Map(replies.map(r => [r._id, { id: r._id, text: r.text, name: card(r.senderId).name }]));
  return rows.map(m => ({
    id: m._id, senderId: m.senderId, text: m.text, imageUrl: m.imageUrl, createdAt: m.createdAt, replyTo: byId.get(m.replyToId) ?? null,
  }));
}

export default async function chat(fastify: FastifyInstance) {
  const app = typed(fastify);
  app.addHook('onRequest', requireMember);

  // inbox = chats + requests I sent; requests = message requests from people I'm not connected with
  app.get(
    '/conversations',
    {
      schema: {
        querystring: z.object({
          box: z.enum(['inbox', 'requests']).default('inbox'),
          cursor: z.iso.datetime().optional(),
          q: z.string().trim().max(60).optional(),
        }),
      },
    },
    async req => {
      const me = req.user.id;
      const { box, cursor, q } = req.query;
      const and: Filter<Conv>[] = [
        box === 'requests'
          ? { status: 'request', requestedBy: { $ne: me }, lastMessagePreview: { $ne: '' } }
          : { $or: [{ status: 'accepted' }, { requestedBy: me }] },
      ];
      if (box === 'inbox') and.push({ $or: [{ lastMessagePreview: { $ne: '' } }, { requestedBy: me }] });
      if (cursor) and.push({ lastMessageAt: { $lt: new Date(cursor) } });
      if (q) {
        await limit(`chatsearch:${me}`, 60, 60, 'Searching too fast, slow down');
        // ponytail: regex scans over my conversations' messages (no text index); add an Atlas Search index if this gets slow
        const all = await C.conversations.find(mine(me), { projection: { userLow: 1, userHigh: 1 } }).toArray();
        const named = await C.users.distinct('_id', { _id: { $in: all.map(c => otherOf(c, me)) }, fullName: contains(q) });
        const texted = await C.messages.distinct('conversationId', { conversationId: { $in: all.map(c => c._id) }, text: contains(q) });
        and.push({ $or: [{ userLow: { $in: named } }, { userHigh: { $in: named } }, { _id: { $in: texted } }] });
      }
      const items = await view(me, { $and: and }, { sort: { lastMessageAt: -1 }, limit: 31 });
      return { items: items.slice(0, 30), nextCursor: items.length > 30 ? items[29]!.lastMessageAt.toISOString() : null };
    },
  );

  app.get('/conversations/unread-count', async req => {
    const me = req.user.id;
    const unread = {
      ...mine(me),
      lastSenderId: { $nin: [me, null] },
      $expr: { $lt: [{ $cond: [{ $eq: ['$userLow', me] }, '$lowReadAt', '$highReadAt'] }, '$lastMessageAt'] },
    };
    const [count, requests] = await Promise.all([
      C.conversations.countDocuments({ ...unread, status: { $ne: 'declined' } }),
      C.conversations.countDocuments({ ...unread, status: 'request' }), // so the Requests chip can show why the tab has a badge
    ]);
    return { count, requests };
  });

  // Open (or create) the chat with someone
  app.post('/conversations', { schema: { body: z.object({ userId: z.uuid() }) } }, async req => {
    const me = req.user.id, other = req.body.userId;
    if (me === other) throw badRequest('That’s you');
    const u = await C.users.findOne({ _id: other, status: 'active', onboardingStep: 'done' }, { projection: { _id: 1 } });
    if (!u || (await isBlocked(me, other))) throw notFound('This profile isn’t available');
    const pair = lowHigh(me, other);
    if (!(await C.conversations.findOne(pair, { projection: { _id: 1 } }))) {
      const conn = await C.connections.findOne({ _id: pairId(me, other), status: 'accepted' }, { projection: { _id: 1 } });
      if (!conn) await limit(`dmreq:${me}`, 20, 86400, 'You’ve messaged a lot of new people today, try tomorrow');
      // Unique (userLow, userHigh) index: a racing second create just updates nothing
      await C.conversations.updateOne(
        pair,
        {
          $setOnInsert: {
            _id: uuid7(), status: conn ? 'accepted' : 'request', requestedBy: me, lowReadAt: new Date(0), highReadAt: new Date(0),
            lastMessageAt: new Date(), lastMessagePreview: '', lastSenderId: null,
          },
        },
        { upsert: true },
      ).catch((e: { code?: number }) => (e.code === 11000 ? null : Promise.reject(e)));
    }
    const [c] = await view(me, pair);
    return c;
  });

  app.get('/conversations/:id', { schema: { params: IdParam } }, async req => {
    const [c] = await view(req.user.id, { _id: req.params.id });
    if (!c) throw notFound('Conversation not found');
    return c;
  });

  app.get('/conversations/:id/messages', { schema: { params: IdParam, querystring: z.object({ cursor: z.uuid().optional() }) } }, async req => {
    await conversationFor(req.params.id, req.user.id);
    const { cursor } = req.query;
    const rows = await C.messages
      .find({ conversationId: req.params.id, ...(cursor ? { _id: { $lt: cursor } } : {}) }, { sort: { _id: -1 }, limit: 51 })
      .toArray();
    return { items: await messagesOut(rows.slice(0, 50)), nextCursor: rows.length > 50 ? rows[49]!._id : null };
  });

  app.post(
    '/conversations/:id/messages',
    {
      schema: {
        params: IdParam,
        body: z
          .object({ text: z.string().trim().max(2000).default(''), imageUrl: UploadUrl.optional(), replyToId: z.uuid().optional() })
          .refine(b => b.text || b.imageUrl, 'Write a message or attach a photo'),
      },
    },
    async req => {
      const me = req.user.id;
      const c = await conversationFor(req.params.id, me);
      const ok = await C.users.findOne({ _id: c.otherId, status: 'active' }, { projection: { _id: 1 } });
      if (!ok || (await isBlocked(me, c.otherId))) throw forbidden('You can’t message this person');
      await limit(`dm:${me}`, 30, 60, 'Slow down a little');
      const { text, imageUrl = null, replyToId = null } = req.body;
      if (replyToId && !(await C.messages.findOne({ _id: replyToId, conversationId: c._id }, { projection: { _id: 1 } }))) throw badRequest('Reply target not found');

      // Recipient replying to a request = accepting it (also after declining: they changed their mind)
      const status = c.requestedBy !== me ? 'accepted' : (c.status as string);
      const firstRequest = c.status === 'request' && c.requestedBy === me && !c.lastMessagePreview;
      const now = new Date();
      const doc = { _id: uuid7(), conversationId: c._id, senderId: me, text, imageUrl, replyToId, createdAt: now };
      await C.messages.insertOne(doc);
      await C.conversations.updateOne(
        { _id: c._id },
        { $set: { lastMessageAt: now, lastMessagePreview: text ? text.slice(0, 120) : '📷 Photo', lastSenderId: me, status, [readField(c, me)]: now } },
      );
      const [message] = await messagesOut([doc]);
      await redis.multi().incr(`c:${today()}:messages`).expire(`c:${today()}:messages`, 3 * 86400).incr('mtick').exec();

      const event = { conversationId: c._id, status, message };
      toUser(me, 'dm.message', event); // my other devices
      if (status !== 'declined') {
        // Declined requests: sender isn't told, recipient isn't bothered
        toUser(c.otherId, 'dm.message', event);
        const preview = text || '📷 Photo';
        if (firstRequest)
          await notify([c.otherId], 'dm_request', {
            actorId: me,
            entityId: c._id,
            push: { title: 'New message request', body: `${req.user.fullName}: ${preview}`.slice(0, 140) },
          });
        else if (status === 'accepted')
          await pushToUsers([c.otherId], { title: req.user.fullName, body: preview.slice(0, 140), data: { kind: 'dm', entityId: c._id } });
      }
      return message;
    },
  );

  for (const action of ['accept', 'decline'] as const)
    app.post(`/conversations/:id/${action}`, { schema: { params: IdParam } }, async req => {
      const c = await conversationFor(req.params.id, req.user.id);
      if (c.status !== 'request' || c.requestedBy === req.user.id) throw badRequest('No message request to answer');
      const status = action === 'accept' ? 'accepted' : 'declined';
      await C.conversations.updateOne({ _id: c._id }, { $set: { status } });
      if (status === 'accepted') toUser(c.otherId, 'dm.accepted', { conversationId: c._id });
      return { status };
    });

  app.post('/conversations/:id/read', { schema: { params: IdParam } }, async (req, reply) => {
    const c = await conversationFor(req.params.id, req.user.id);
    await C.conversations.updateOne({ _id: c._id }, { $set: { [readField(c, req.user.id)]: new Date() } });
    toUser(c.otherId, 'dm.read', { conversationId: c._id, at: new Date().toISOString() });
    return reply.code(204).send();
  });
}
