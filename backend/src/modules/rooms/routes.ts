import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { C, contains, out, uuid7 } from '../../lib/db.ts';
import { redis } from '../../lib/redis.ts';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.ts';
import { requireMember } from '../../lib/auth.ts';
import { CARD, cards, HttpUrl, IdParam, limit, toCard, today, typed } from '../../lib/util.ts';
import { getSettings, mask } from '../../lib/settings.ts';
import { inAudio, removeFromAudio, setCanPublish, webhook } from '../../lib/livekit.ts';
import { toAdmins, toRoom, toUser } from '../../lib/realtime.ts';
import { activity, audit } from '../admin/log.ts';
import { sanction } from '../users/service.ts';
import { assertRoomText, createRoom, emitMember, endRoom, joinRoom, leaveRoom, liveRooms, memberId, requireHost, roleIn, roomDetail, seat } from './service.ts';

const RoomUser = z.object({ id: z.uuid(), userId: z.uuid() });
const MessageParam = z.object({ id: z.uuid(), mid: z.uuid() });
const REASONS = ['spam', 'harassment', 'hate', 'sexual', 'violence', 'scam', 'ip', 'other'] as const;

// ponytail: 1 s per-node cache of the live list (it's the hottest read, and every rooms.changed push refetches it); fine until rooms need per-user ranking
const liveCache = new Map<string, { at: number; rows: unknown }>();

const stageFull = async (roomId: string) =>
  (await C.participants.countDocuments({ roomId, leftAt: null, role: { $ne: 'listener' } })) >= (await getSettings()).maxSpeakers;
/** Updates the member if they're in the room now (and match `where`); false if nothing matched. */
const setMember = async (roomId: string, userId: string, where: object, set: object) =>
  (await C.participants.updateOne({ _id: memberId(roomId, userId), leftAt: null, ...where }, { $set: set })).matchedCount > 0;

const BACK_MS = 15_000; // how long someone who dropped out of the audio has to come back

type RoomMessage = { _id: string; userId: string; text: string; likes: number; createdAt: Date };

/** Room chat messages as the app draws them. */
async function roomMessages(roomId: string, rows: RoomMessage[], meId: string) {
  const users = [...new Set(rows.map(m => m.userId))];
  const [card, hosts, liked] = await Promise.all([
    cards(users),
    C.participants.distinct('userId', { roomId, userId: { $in: users }, role: 'host' }),
    C.roomMessageLikes.distinct('messageId', { messageId: { $in: rows.map(m => m._id) }, userId: meId }),
  ]);
  return rows.map(m => ({
    id: m._id, text: m.text, likes: m.likes, createdAt: m.createdAt, user: card(m.userId), isHost: hosts.includes(m.userId), liked: liked.includes(m._id),
  }));
}

export default async function rooms(fastify: FastifyInstance) {
  const app = typed(fastify);
  app.addHook('onRequest', requireMember);

  app.get('/rooms/live', { schema: { querystring: z.object({ interest: z.string().max(40).optional() }) } }, async req => {
    const key = req.query.interest ?? '';
    const hit = liveCache.get(key);
    if (hit && Date.now() - hit.at < 1000) return hit.rows;
    const rows = await liveRooms(req.query.interest);
    liveCache.set(key, { at: Date.now(), rows });
    return rows;
  });

  app.post(
    '/rooms',
    { schema: { body: z.object({ title: z.string().trim(), description: z.string().trim(), interest: z.string().max(40).nullish() }) } },
    async req => {
      const { title, description, interest = null } = req.body;
      await assertRoomText(title, description);
      if (interest && !(await C.taxonomy.findOne({ kind: 'interest', id: interest }))) throw badRequest('Unknown topic');
      if (await C.rooms.findOne({ hostId: req.user.id, status: 'live' }, { projection: { _id: 1 } })) throw conflict('End your live room before starting another');
      await limit(`room:${req.user.id}`, 5, 3600, 'You can start 5 rooms an hour');
      const room = await createRoom(req.user, { title, description, interest });
      return { room: await roomDetail(room.id, req.user.id), ...(await joinRoom(room.id, req.user)) };
    },
  );

  app.get('/rooms/:id', { schema: { params: IdParam } }, req => roomDetail(req.params.id, req.user.id));

  app.post('/rooms/:id/join', { schema: { params: IdParam } }, async req => {
    const join = await joinRoom(req.params.id, req.user);
    return { room: await roomDetail(req.params.id, req.user.id), ...join };
  });

  app.post('/rooms/:id/leave', { schema: { params: IdParam } }, async (req, reply) => {
    await leaveRoom(req.params.id, req.user.id);
    return reply.code(204).send();
  });

  app.post('/rooms/:id/end', { schema: { params: IdParam } }, async (req, reply) => {
    await requireHost(req.params.id, req.user.id);
    await endRoom(req.params.id, 'host');
    return reply.code(204).send();
  });

  // Any http(s) link the host shares (a WhatsApp or Telegram group, a website…); the field keeps its first name
  app.patch('/rooms/:id', { schema: { params: IdParam, body: z.object({ whatsappLink: z.string().trim().max(300) }) } }, async req => {
    await requireHost(req.params.id, req.user.id);
    const link = HttpUrl.safeParse(req.body.whatsappLink);
    if (!link.success) throw badRequest('Enter a valid link, like https://example.com');
    const whatsappLink = link.data as string;
    await C.rooms.updateOne({ _id: req.params.id }, { $set: { whatsappLink } });
    toRoom(req.params.id, 'room.updated', { id: req.params.id, whatsappLink });
    return { whatsappLink };
  });

  // --- stage -----------------------------------------------------------------------------------
  app.post('/rooms/:id/hand', { schema: { params: IdParam, body: z.object({ raised: z.boolean() }) } }, async (req, reply) => {
    if (!(await setMember(req.params.id, req.user.id, {}, { handRaised: req.body.raised }))) throw badRequest('Join the room to raise a hand');
    await emitMember(req.params.id, req.user.id);
    return reply.code(204).send();
  });

  // They're on a phone call: the app has cut their mic, the room shows a phone icon in its place
  app.post('/rooms/:id/call', { schema: { params: IdParam, body: z.object({ on: z.boolean() }) } }, async (req, reply) => {
    if (await setMember(req.params.id, req.user.id, {}, { onCall: req.body.on })) await emitMember(req.params.id, req.user.id);
    return reply.code(204).send();
  });

  // Thumbs up for someone in the room: counts on their tile here and for good on their profile
  for (const method of ['PUT', 'DELETE'] as const)
    app.route({
      method,
      url: '/rooms/:id/thumbs/:userId',
      schema: { params: RoomUser },
      handler: async (req, reply) => {
        const { id, userId } = req.params as z.infer<typeof RoomUser>;
        if (userId === req.user.id) throw badRequest('You can’t give yourself a thumbs up');
        if (!(await roleIn(id, req.user.id)) || !(await roleIn(id, userId))) throw badRequest('They are not in the room');
        await limit(`thumb:${req.user.id}`, 30, 60, 'Slow down a little');
        const _id = `${id}:${userId}:${req.user.id}`;
        const changed =
          method === 'PUT'
            ? (await C.thumbs.updateOne({ _id }, { $setOnInsert: { roomId: id, toId: userId, fromId: req.user.id, createdAt: new Date() } }, { upsert: true })).upsertedCount
            : (await C.thumbs.deleteOne({ _id })).deletedCount;
        if (changed) {
          const by = method === 'PUT' ? 1 : -1;
          await Promise.all([
            C.participants.updateOne({ _id: memberId(id, userId) }, { $inc: { thumbs: by } }),
            C.users.updateOne({ _id: userId }, { $inc: { thumbsCount: by } }),
          ]);
          await emitMember(id, userId);
        }
        return reply.code(204).send();
      },
    });

  app.post('/rooms/:id/stage/:userId/invite', { schema: { params: RoomUser } }, async (req, reply) => {
    const { id, userId } = req.params;
    await requireHost(id, req.user.id);
    if (await stageFull(id)) throw conflict('The stage is full');
    if (!(await setMember(id, userId, { role: 'listener' }, { invited: true }))) throw badRequest('They are not in the audience');
    const r = await C.rooms.findOne({ _id: id }, { projection: { title: 1 } });
    toUser(userId, 'room.invite', { roomId: id, title: r?.title, by: req.user.fullName });
    await emitMember(id, userId);
    return reply.code(204).send();
  });

  app.post('/rooms/:id/stage/respond', { schema: { params: IdParam, body: z.object({ accept: z.boolean() }) } }, async (req, reply) => {
    const { id } = req.params;
    const { accept } = req.body;
    // Checked again here: the stage can fill up between the invite and the answer
    if (accept && (await stageFull(id))) throw conflict('The stage is full');
    if (!(await setMember(id, req.user.id, { invited: true }, { invited: false, handRaised: false, role: accept ? 'speaker' : 'listener' })))
      throw badRequest('No invite to answer');
    if (accept) await setCanPublish(id, req.user.id, true);
    await emitMember(id, req.user.id);
    return reply.code(204).send();
  });

  // Host moves a speaker back to the audience, or a speaker steps down
  app.delete('/rooms/:id/stage/:userId', { schema: { params: RoomUser } }, async (req, reply) => {
    const { id, userId } = req.params;
    if (userId !== req.user.id) await requireHost(id, req.user.id);
    if (!(await setMember(id, userId, { role: 'speaker' }, { role: 'listener' }))) throw badRequest('They are not a speaker');
    await setCanPublish(id, userId, false);
    await emitMember(id, userId);
    return reply.code(204).send();
  });

  app.post('/rooms/:id/hosts/:userId', { schema: { params: RoomUser } }, async (req, reply) => {
    const { id, userId } = req.params;
    await requireHost(id, req.user.id);
    if (!(await setMember(id, userId, {}, { role: 'host', invited: false, handRaised: false }))) throw badRequest('They are not in the room');
    await setCanPublish(id, userId, true);
    await emitMember(id, userId);
    return reply.code(204).send();
  });

  app.delete('/rooms/:id/participants/:userId', { schema: { params: RoomUser } }, async (req, reply) => {
    const { id, userId } = req.params;
    await requireHost(id, req.user.id);
    const r = await C.rooms.findOne({ _id: id }, { projection: { hostId: 1, ownerId: 1 } });
    if ([r?.hostId, r?.ownerId, req.user.id].includes(userId)) throw forbidden('The room creator can’t be removed');
    await C.participants.updateOne({ _id: memberId(id, userId) }, { $set: { kicked: true } });
    await leaveRoom(id, userId); // takes them off the audio too
    toUser(userId, 'room.kicked', { roomId: id });
    return reply.code(204).send();
  });

  app.get(
    '/rooms/:id/participants',
    { schema: { params: IdParam, querystring: z.object({ q: z.string().trim().max(60).optional(), cursor: z.uuid().optional() }) } },
    async req => {
      const { q, cursor } = req.query;
      const rows = await C.participants
        .aggregate([
          { $match: { roomId: req.params.id, leftAt: null, ...(cursor ? { userId: { $gt: cursor } } : {}) } },
          { $sort: { userId: 1 } },
          { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u', pipeline: [{ $project: CARD }] } },
          ...(q ? [{ $match: { 'u.fullName': contains(q) } }] : []),
          { $limit: 101 },
        ])
        .toArray();
      const items = rows.slice(0, 100).map(p => ({
        ...toCard(p.u[0] ?? { _id: p.userId, status: 'deleted' }), ...seat(p),
      }));
      return { items, nextCursor: rows.length > 100 ? (rows[99]!.userId as string) : null };
    },
  );

  // --- chat --------------------------------------------------------------------------------------
  app.get('/rooms/:id/messages', { schema: { params: IdParam, querystring: z.object({ cursor: z.uuid().optional() }) } }, async req => {
    // Like posting: only people in the room (not someone it removed, nor anyone after it ended)
    if (!(await roleIn(req.params.id, req.user.id))) throw forbidden('Join the room to see its chat');
    const { cursor } = req.query;
    const rows = (await C.roomMessages
      .find({ roomId: req.params.id, deletedAt: null, ...(cursor ? { _id: { $lt: cursor } } : {}) }, { sort: { _id: -1 }, limit: 51 })
      .toArray()) as unknown as RoomMessage[];
    const items = await roomMessages(req.params.id, rows.slice(0, 50), req.user.id);
    return { items, nextCursor: rows.length > 50 ? rows[49]!._id : null };
  });

  app.post('/rooms/:id/messages', { schema: { params: IdParam, body: z.object({ text: z.string().trim().min(1).max(500) }) } }, async req => {
    const { id } = req.params;
    if (!(await roleIn(id, req.user.id))) throw forbidden('Join the room to chat');
    await limit(`rchat:${req.user.id}`, 5, 5, 'Slow down a little');
    const text = (await getSettings()).chatProfanityFilter ? mask(req.body.text) : req.body.text;
    const doc = { _id: uuid7(), roomId: id, userId: req.user.id, text, likes: 0, createdAt: new Date(), deletedAt: null };
    await C.roomMessages.insertOne(doc);
    const [msg] = await roomMessages(id, [doc], req.user.id);
    await redis.multi().incr(`c:${today()}:messages`).expire(`c:${today()}:messages`, 3 * 86400).incr('mtick').exec();
    toRoom(id, 'room.chat', { roomId: id, message: msg });
    return msg;
  });

  for (const method of ['PUT', 'DELETE'] as const)
    app.route({
      method,
      url: '/rooms/:id/messages/:mid/like',
      schema: { params: MessageParam },
      handler: async req => {
        const { id, mid } = req.params as z.infer<typeof MessageParam>;
        if (!(await C.roomMessages.findOne({ _id: mid, roomId: id }, { projection: { _id: 1 } }))) throw notFound('Message not found');
        const _id = `${mid}:${req.user.id}`;
        const changed =
          method === 'PUT'
            ? (await C.roomMessageLikes.updateOne({ _id }, { $setOnInsert: { messageId: mid, userId: req.user.id } }, { upsert: true })).upsertedCount > 0
            : (await C.roomMessageLikes.deleteOne({ _id })).deletedCount > 0;
        const m = changed
          ? await C.roomMessages.findOneAndUpdate({ _id: mid }, { $inc: { likes: method === 'PUT' ? 1 : -1 } }, { returnDocument: 'after', projection: { likes: 1 } })
          : await C.roomMessages.findOne({ _id: mid }, { projection: { likes: 1 } });
        if (!m) throw notFound('Message not found');
        if (changed) toRoom(id, 'room.chat.like', { roomId: id, id: mid, likes: m.likes });
        return { likes: m.likes as number, liked: method === 'PUT' };
      },
    });

  // --- safety ------------------------------------------------------------------------------------
  app.post(
    '/rooms/:id/reports',
    {
      schema: {
        params: IdParam,
        body: z.object({ reason: z.enum(REASONS), details: z.string().trim().max(300).default('') }).refine(b => b.reason !== 'other' || b.details.length >= 5, {
          message: 'Tell us what’s wrong (at least 5 characters)',
          path: ['details'],
        }),
      },
    },
    async (req, reply) => {
      const room = await C.rooms.findOne({ _id: req.params.id }, { projection: { hostId: 1, title: 1 } });
      if (!room) throw notFound('Room not found');
      if (room.hostId === req.user.id) throw badRequest('You can’t report your own room');
      await limit(`report:${req.user.id}`, 20, 86400);
      const report = {
        _id: uuid7(), roomId: req.params.id, reporterId: req.user.id, targetId: room.hostId as string, reason: req.body.reason, details: req.body.details,
        status: 'open', resolution: null, handledBy: null, handledAt: null, createdAt: new Date(),
      };
      // The unique (roomId, reporterId) index turns a second report into a duplicate-key error
      const fresh = await C.reports.insertOne(report).then(() => true, (e: { code?: number }) => (e.code === 11000 ? false : Promise.reject(e)));
      if (!fresh) throw conflict('You already reported this room');
      toAdmins('report.created', { ...out(report), roomTitle: room.title });
      await activity('report', `“${room.title}” reported: ${req.body.reason}`, `/admin/reports?id=${report._id}`);

      // Auto-suspend a host reported by that many different people (0 = off). People, not reports, and only accounts a week
      // old: one person reporting five of someone's rooms, or five throwaway sign-ups, mustn't be able to suspend them.
      // Every report still reaches the admins
      const { autoSuspendReports } = await getSettings();
      if (autoSuspendReports > 0) {
        const reporters = await C.reports.distinct('reporterId', { targetId: room.hostId, status: 'open' });
        const n = await C.users.countDocuments({ _id: { $in: reporters }, status: 'active', createdAt: { $lt: new Date(Date.now() - 7 * 864e5) } });
        if (n >= autoSuspendReports) {
          const host = await C.users.findOne({ _id: room.hostId }, { projection: { fullName: 1, status: 1 } });
          if (host?.status === 'active') {
            const reason = `Automatic: ${n} open reports`;
            await sanction([room.hostId], { status: 'suspended', statusReason: reason, suspendedUntil: new Date(Date.now() + 7 * 864e5) });
            await audit(null, 'user.suspend', 'user', room.hostId, host.fullName, `7d · ${reason}`);
          }
        }
      }
      return reply.code(201).send({ id: report._id });
    },
  );
}

/** LiveKit tells us when someone drops off audio or a room empties out. Signed with our API secret. */
export async function livekitWebhook(app: FastifyInstance) {
  app.addContentTypeParser('application/webhook+json', { parseAs: 'string' }, (_req, body, done) => done(null, body));
  app.post('/livekit/webhook', { config: { rateLimit: false } }, async (req, reply) => {
    if (!webhook) return reply.code(404).send();
    const ev = await webhook.receive(req.body as string, req.headers.authorization).catch(() => null);
    if (!ev) return reply.code(401).send();
    const roomId = ev.room?.name;
    if (roomId && /^[0-9a-f-]{36}$/.test(roomId)) {
      const who = ev.participant?.identity;
      // A network blip ends with them back in seconds: only someone still gone after that has left (a host would lose the room).
      // ponytail: in-memory timer, a restart in those seconds leaves them listed until the audio room closes
      if (ev.event === 'participant_left' && who)
        setTimeout(() => {
          inAudio(roomId, who).then(back => back || leaveRoom(roomId, who, 'dropped')).catch(err => req.log.error(err));
        }, BACK_MS);
      if (ev.event === 'participant_joined' && who) {
        const role = await roleIn(roomId, who);
        // In the audio but not in the room (kicked, banned, left, or the room ended), on a token they kept. An honest
        // reconnect re-joins through the API within seconds (roomSession.ts): only someone still out after that is removed
        if (!role)
          setTimeout(() => {
            roleIn(roomId, who).then(r => r || removeFromAudio(roomId, who)).catch(err => req.log.error(err));
          }, BACK_MS);
        // The mic follows their seat, not the token: it was minted when they joined, before any move on or off the stage
        else if (!!ev.participant?.permission?.canPublish !== (role !== 'listener')) await setCanPublish(roomId, who, role !== 'listener');
      }
      if (ev.event === 'room_finished') {
        // Everyone dropped out of the audio. Empty the room instead of ending it: the auto-end job closes it after the
        // admin's "auto-end empty rooms" grace, so a host whose network blipped can still come back to their room.
        const inside = await C.participants.find({ roomId, leftAt: null }, { projection: { userId: 1 } }).toArray();
        for (const p of inside) await leaveRoom(roomId, p.userId as string, 'closed');
      }
    }
    return reply.code(204).send();
  });
}
