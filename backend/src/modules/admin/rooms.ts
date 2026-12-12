import type { FastifyInstance } from 'fastify';
import type { Document, Filter } from 'mongodb';
import { z } from 'zod';
import { C, contains, out } from '../../lib/db.ts';
import { redis } from '../../lib/redis.ts';
import { badRequest, notFound } from '../../lib/errors.ts';
import { requireAdmin } from '../../lib/auth.ts';
import { muteInAudio, removeFromAudio, setCanPublish } from '../../lib/livekit.ts';
import { roomsChanged, toAdmins, toRoom, toUser } from '../../lib/realtime.ts';
import { cards, IdParam, Paging, typed } from '../../lib/util.ts';
import { emitMember, endRoom, leaveRoom, memberId, stageOf } from '../rooms/service.ts';
import { audit } from './log.ts';

type D = Document & { _id: string };
const ENDED_SORT = { startedAt: '_id', peak: 'peakListeners', duration: 'duration' } as const;
const REPORT_STATUS = ['open', 'reviewing', 'resolved', 'dismissed'] as const;

/** Admin room rows: host card + open report count. */
async function roomRows(rooms: D[]) {
  const ids = rooms.map(r => r._id);
  const [host, open] = await Promise.all([
    cards(rooms.map(r => r.hostId)),
    C.reports.aggregate<{ _id: string; n: number }>([{ $match: { roomId: { $in: ids }, status: 'open' } }, { $group: { _id: '$roomId', n: { $sum: 1 } } }]).toArray(),
  ]);
  return rooms.map(r => ({
    id: r._id, title: r.title, description: r.description, interest: r.interest, status: r.status, startedAt: r.startedAt, endedAt: r.endedAt,
    endedBy: r.endedBy, listeners: r.listeners, peakListeners: r.peakListeners, totalJoins: r.totalJoins, featured: r.featured,
    whatsappLink: r.whatsappLink, eventId: r.eventId, host: host(r.hostId), openReports: open.find(o => o._id === r._id)?.n ?? 0,
  }));
}

/** Reports with their room summary and both people's cards. */
async function reportRows(rows: D[]) {
  const [rooms, card] = await Promise.all([
    C.rooms.find({ _id: { $in: rows.map(x => x.roomId) } }, { projection: { title: 1, status: 1, listeners: 1, startedAt: 1, endedAt: 1 } }).toArray(),
    cards(rows.flatMap(x => [x.reporterId, x.targetId])),
  ]);
  const room = new Map(rooms.map(r => [r._id, r]));
  return rows.map(x => {
    const r = room.get(x.roomId);
    return {
      ...out(x), room: { id: x.roomId, title: r?.title ?? '', status: r?.status ?? 'ended' }, reporter: card(x.reporterId), target: card(x.targetId),
      listeners: r?.listeners ?? 0, roomStartedAt: r?.startedAt ?? null, roomEndedAt: r?.endedAt ?? null,
    };
  });
}

export default async function adminRooms(fastify: FastifyInstance) {
  const app = typed(fastify);
  const staff = requireAdmin('Owner', 'Moderator');

  app.get(
    '/admin/rooms',
    {
      onRequest: requireAdmin(),
      schema: {
        querystring: Paging.extend({
          status: z.enum(['live', 'ended']).default('live'),
          q: z.string().trim().max(60).optional(),
          sort: z.enum(['startedAt', 'peak', 'duration']).default('startedAt'),
          dir: z.enum(['asc', 'desc']).default('desc'),
        }),
      },
    },
    async req => {
      const { status, q, sort, dir, page, perPage } = req.query;
      const w: Filter<D> = { status, ...(q ? { title: contains(q) } : {}) };
      if (status === 'live') {
        const items = await roomRows(await C.rooms.find(w, { sort: { listeners: -1 }, limit: 200 }).toArray());
        const stages = await Promise.all(items.map(r => stageOf(r.id)));
        return { items: items.map((r, i) => ({ ...r, stage: stages[i] })), total: items.length };
      }
      const [rows, total] = await Promise.all([
        C.rooms
          .aggregate<D>([
            { $match: w },
            { $addFields: { duration: { $subtract: ['$endedAt', '$startedAt'] } } },
            { $sort: { [ENDED_SORT[sort]]: dir === 'asc' ? 1 : -1, _id: -1 } },
            { $skip: (page - 1) * perPage },
            { $limit: perPage },
          ])
          .toArray(),
        C.rooms.countDocuments(w),
      ]);
      return { items: await roomRows(rows), total };
    },
  );

  app.get('/admin/rooms/:id', { onRequest: requireAdmin(), schema: { params: IdParam } }, async req => {
    const id = req.params.id;
    const doc = await C.rooms.findOne({ _id: id });
    if (!doc) throw notFound('Room not found');
    const [[room], stage, msgs, reports, history] = await Promise.all([
      roomRows([doc]),
      stageOf(id),
      C.roomMessages.find({ roomId: id, deletedAt: null }, { sort: { _id: -1 }, limit: 100 }).toArray(),
      C.reports.find({ roomId: id }, { sort: { _id: -1 } }).toArray(),
      redis.lrange(`rh:${id}`, 0, -1),
    ]);
    const card = await cards([...msgs.map(m => m.userId), ...reports.map(x => x.reporterId)]);
    const chat = msgs.reverse().map(m => ({ id: m._id, text: m.text, createdAt: m.createdAt, user: card(m.userId) }));
    return { ...room, stage, chat, reports: reports.map(x => ({ ...out(x), reporter: card(x.reporterId) })), history: history.map(h => JSON.parse(h)) };
  });

  app.post('/admin/rooms/:id/end', { onRequest: staff, schema: { params: IdParam, body: z.object({ reason: z.string().trim().max(300).default('') }) } }, async req => {
    const r = await C.rooms.findOne({ _id: req.params.id }, { projection: { title: 1 } });
    if (!r) throw notFound('Room not found');
    if (!(await endRoom(req.params.id, 'admin'))) throw badRequest('Room already ended');
    await audit(req, 'room.end', 'room', req.params.id, r.title, req.body.reason || undefined);
    return { ok: true };
  });

  app.patch(
    '/admin/rooms/:id',
    { onRequest: staff, schema: { params: IdParam, body: z.object({ featured: z.boolean(), whatsappLink: z.literal('') }).partial().strict().refine(b => Object.keys(b).length, 'Nothing to change') } },
    async req => {
      const r = await C.rooms.findOneAndUpdate({ _id: req.params.id }, { $set: req.body }, { projection: { title: 1 } });
      if (!r) throw notFound('Room not found');
      toRoom(req.params.id, 'room.updated', { id: req.params.id, ...req.body });
      toAdmins('room.updated', { id: req.params.id, patch: req.body });
      if ('featured' in req.body) roomsChanged();
      const action = 'featured' in req.body ? (req.body.featured ? 'room.feature' : 'room.unfeature') : 'room.remove_whatsapp';
      await audit(req, action, 'room', req.params.id, r.title);
      return { ok: true };
    },
  );

  app.post(
    '/admin/rooms/:id/speakers/:userId/:action',
    { onRequest: staff, schema: { params: z.object({ id: z.uuid(), userId: z.uuid(), action: z.enum(['mute', 'remove', 'make-host']) }) } },
    async req => {
      const { id, userId, action } = req.params;
      const _id = memberId(id, userId);
      const [p, r, u] = await Promise.all([
        C.participants.findOne({ _id, leftAt: null }, { projection: { _id: 1 } }),
        C.rooms.findOne({ _id: id }, { projection: { title: 1 } }),
        C.users.findOne({ _id: userId }, { projection: { fullName: 1 } }),
      ]);
      if (!p) throw notFound('They are not in this room');
      if (action === 'mute') await muteInAudio(id, userId);
      if (action === 'remove') {
        await C.participants.updateOne({ _id }, { $set: { kicked: true } });
        await leaveRoom(id, userId);
        await removeFromAudio(id, userId);
        toUser(userId, 'room.kicked', { roomId: id });
      }
      if (action === 'make-host') {
        await C.participants.updateOne({ _id }, { $set: { role: 'host', invited: false, handRaised: false } });
        await setCanPublish(id, userId, true);
        await emitMember(id, userId);
      }
      await audit(req, `room.${action.replace('-', '_')}`, 'room', id, `${u?.fullName} in ${r?.title}`);
      return { ok: true };
    },
  );

  app.delete('/admin/rooms/:id/messages/:mid', { onRequest: staff, schema: { params: z.object({ id: z.uuid(), mid: z.uuid() }) } }, async req => {
    const { id, mid } = req.params;
    const m = await C.roomMessages.findOneAndUpdate({ _id: mid, roomId: id, deletedAt: null }, { $set: { deletedAt: new Date() } }, { projection: { text: 1 } });
    if (!m) throw notFound('Message not found');
    const r = await C.rooms.findOne({ _id: id }, { projection: { title: 1 } });
    toRoom(id, 'room.chat.deleted', { roomId: id, id: mid });
    await audit(req, 'room.delete_message', 'room', id, r?.title ?? '', m.text);
    return { ok: true };
  });

  // --- reports -----------------------------------------------------------------------------------
  app.get(
    '/admin/reports',
    {
      onRequest: requireAdmin(),
      schema: { querystring: Paging.extend({ status: z.enum(REPORT_STATUS).default('open'), reason: z.string().max(20).optional() }) },
    },
    async req => {
      const { status, reason, page, perPage } = req.query;
      const w = { status, ...(reason ? { reason } : {}) };
      const [rows, total] = await Promise.all([
        C.reports.find(w, { sort: { _id: -1 }, skip: (page - 1) * perPage, limit: perPage }).toArray(),
        C.reports.countDocuments(w),
      ]);
      return { items: await reportRows(rows), total };
    },
  );

  app.get('/admin/reports/counts', { onRequest: requireAdmin() }, async () => {
    const rows = await C.reports.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$status', n: { $sum: 1 } } }]).toArray();
    return Object.fromEntries(REPORT_STATUS.map(s => [s, rows.find(r => r._id === s)?.n ?? 0]));
  });

  app.get('/admin/reports/:id', { onRequest: requireAdmin(), schema: { params: IdParam } }, async req => {
    const doc = await C.reports.findOne({ _id: req.params.id });
    if (!doc) throw notFound('Report not found');
    const [[report], prior, byReporter] = await Promise.all([
      reportRows([doc]),
      C.reports.find({ targetId: doc.targetId, _id: { $ne: doc._id } }, { sort: { _id: -1 }, limit: 20 }).toArray(),
      C.reports.countDocuments({ reporterId: doc.reporterId }),
    ]);
    const titles = new Map((await C.rooms.find({ _id: { $in: prior.map(x => x.roomId) } }, { projection: { title: 1 } }).toArray()).map(r => [r._id, r.title]));
    const priorOnTarget = prior.map(x => ({ id: x._id, reason: x.reason, status: x.status, createdAt: x.createdAt, roomTitle: titles.get(x.roomId) ?? '' }));
    return { ...report, priorOnTarget, byReporter };
  });

  app.patch(
    '/admin/reports',
    {
      onRequest: staff,
      schema: { body: z.object({ ids: z.array(z.uuid()).min(1).max(100), status: z.enum(REPORT_STATUS), resolution: z.string().trim().max(300).optional() }) },
    },
    async req => {
      const { ids, status, resolution = null } = req.body;
      const patch = { status, resolution, handledBy: req.admin.name, handledAt: new Date() };
      const { modifiedCount } = await C.reports.updateMany({ _id: { $in: ids } }, { $set: patch });
      const found = await C.reports.distinct('_id', { _id: { $in: ids } });
      for (const id of found) toAdmins('report.updated', { id, patch: { id, ...patch } });
      await audit(req, `report.${status}`, 'report', ids.length === 1 ? ids[0]! : null, ids.length === 1 ? ids[0]! : `${ids.length} reports`, resolution ?? undefined);
      return { updated: Math.max(modifiedCount, found.length) };
    },
  );
}
