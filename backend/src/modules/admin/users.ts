import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import type { Document, Filter } from 'mongodb';
import { z } from 'zod';
import { C, contains, out } from '../../lib/db.ts';
import { redis } from '../../lib/redis.ts';
import { notFound } from '../../lib/errors.ts';
import { requireAdmin } from '../../lib/auth.ts';
import { contentChanged, onlineIds, toUser } from '../../lib/realtime.ts';
import { removeUpload } from '../../lib/storage.ts';
import { IdParam, Paging, typed } from '../../lib/util.ts';
import { deleteAccount, sanction } from '../users/service.ts';
import { notify } from '../notifications/service.ts';
import { EXPERIENCE, nameMatch } from '../users/routes.ts';
import { audit } from './log.ts';

const Filters = z.object({
  q: z.string().trim().max(60).optional(),
  status: z.enum(['all', 'active', 'suspended', 'banned', 'online']).default('all'),
  location: z.string().max(80).optional(),
  experience: z.enum(['0-1', '1-3', '3-5', '5+']).optional(),
  gender: z.enum(['Male', 'Female']).optional(),
  sort: z.enum(['joined', 'name', 'lastActive']).default('joined'),
  dir: z.enum(['asc', 'desc']).default('desc'),
});
type Filters = z.infer<typeof Filters>;
type U = Document & { _id: string };

/** The admin table's user row. */
const row = (u: U) => ({
  id: u._id, name: u.fullName, phone: u.phone, avatar: u.avatarUrl, gender: u.gender, dob: u.dob, position: u.position, company: u.company,
  location: u.location, experienceYears: u.experienceYears, verified: u.verified, superUser: !!u.superUser, status: u.status, statusReason: u.statusReason,
  suspendedUntil: u.suspendedUntil, step: u.onboardingStep, joinedAt: u.createdAt, lastActiveAt: u.lastActiveAt, connectionsCount: u.connectionsCount,
});
const SORT = { joined: '_id', name: 'fullName', lastActive: 'lastActiveAt' } as const;

async function where(f: Filters): Promise<Filter<U>> {
  const digits = f.q?.replace(/\D/g, '') ?? '';
  // ponytail: "online" lists the 5000 most recent heartbeats; enough for an admin table
  const online = f.status === 'online' ? await redis.zrevrangebyscore('online', '+inf', Date.now() - 90_000, 'LIMIT', 0, 5000) : null;
  const and: Filter<U>[] = [{ onboardingStep: 'done', status: { $ne: 'deleted' } }];
  if (f.status !== 'all' && f.status !== 'online') and.push({ status: f.status });
  if (online) and.push({ _id: { $in: online } });
  if (f.location) and.push({ location: f.location });
  if (f.experience) and.push({ experienceYears: EXPERIENCE[f.experience] });
  if (f.gender) and.push({ gender: f.gender });
  if (f.q) and.push(digits.length >= 3 ? { $or: [nameMatch(f.q), { phone: contains(digits) }] } : nameMatch(f.q));
  return { $and: and };
}

/** Spreadsheet-safe CSV cell (no formula injection). */
const cell = (v: unknown) => {
  const s = v instanceof Date ? v.toISOString() : String(v ?? '');
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`;
};

/** Reports with their room's title, newest first. */
async function reportsWhere(filter: Filter<U>) {
  const rows = await C.reports.find(filter, { sort: { _id: -1 }, limit: 20 }).toArray();
  const rooms = await C.rooms.find({ _id: { $in: rows.map(r => r.roomId) } }, { projection: { title: 1 } }).toArray();
  const title = new Map(rooms.map(r => [r._id, r.title]));
  return rows.map(x => ({ id: x._id, reason: x.reason, details: x.details, status: x.status, createdAt: x.createdAt, roomId: x.roomId, roomTitle: title.get(x.roomId) ?? '' }));
}

export default async function adminUsers(fastify: FastifyInstance) {
  const app = typed(fastify);
  const staff = requireAdmin('Owner', 'Moderator');

  app.get('/admin/users', { onRequest: requireAdmin(), schema: { querystring: Filters.extend(Paging.shape) } }, async req => {
    const { page, perPage, ...f } = req.query;
    const w = await where(f);
    const key = `acount:${JSON.stringify(f)}`;
    const dir = f.dir === 'asc' ? 1 : -1;
    // ponytail: skip/limit paging + 30 s cached total; fine for admin tables, deep pages on 1M rows get slow
    const [items, total] = await Promise.all([
      C.users.find(w, { sort: { [SORT[f.sort]]: dir, _id: -1 }, skip: (page - 1) * perPage, limit: perPage }).map(row).toArray(),
      redis.get(key).then(async c => {
        if (c) return Number(c);
        const n = await C.users.countDocuments(w);
        await redis.set(key, n, 'EX', 30);
        return n;
      }),
    ]);
    const online = await onlineIds(items.map(u => u.id));
    return { items: items.map(u => ({ ...u, online: online.has(u.id) })), total };
  });

  app.get('/admin/users/counts', { onRequest: requireAdmin() }, async () => {
    const online = await redis.zcount('online', Date.now() - 90_000, '+inf'); // live, so outside the 30 s cache
    const cached = await redis.get('acounts');
    if (cached) return { ...JSON.parse(cached), online };
    const rows = await C.users
      .aggregate<{ _id: string; n: number }>([{ $match: { onboardingStep: 'done', status: { $ne: 'deleted' } } }, { $group: { _id: '$status', n: { $sum: 1 } } }])
      .toArray();
    const by = Object.fromEntries(rows.map(r => [r._id, r.n]));
    const counts = { all: rows.reduce((n, r) => n + r.n, 0), active: by.active ?? 0, suspended: by.suspended ?? 0, banned: by.banned ?? 0 };
    await redis.set('acounts', JSON.stringify(counts), 'EX', 30);
    return { ...counts, online };
  });

  app.get('/admin/users/export', { onRequest: requireAdmin('Owner'), schema: { querystring: Filters } }, async (req, reply) => {
    const w = await where(req.query);
    await audit(req, 'user.export', 'user', null, 'CSV export', JSON.stringify(req.query));
    const head = ['id', 'name', 'phone', 'gender', 'dob', 'position', 'company', 'location', 'experience_years', 'verified', 'status', 'joined_at', 'last_active_at'];
    async function* csv() {
      yield head.join(',') + '\n';
      for await (const d of C.users.find(w, { sort: { _id: 1 }, batchSize: 1000 })) {
        const u = row(d);
        yield [u.id, u.name, u.phone, u.gender, u.dob, u.position, u.company, u.location, u.experienceYears, u.verified, u.status, u.joinedAt, u.lastActiveAt].map(cell).join(',') + '\n';
      }
    }
    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="orier-users-${new Date().toISOString().slice(0, 10)}.csv"`)
      .send(Readable.from(csv()));
  });

  app.get('/admin/users/:id', { onRequest: requireAdmin(), schema: { params: IdParam } }, async req => {
    const id = req.params.id;
    const u = await C.users.findOne({ _id: id });
    if (!u) throw notFound('User not found');
    const [hosted, against, filed, history, live] = await Promise.all([
      C.rooms
        .find({ hostId: id }, { sort: { _id: -1 }, limit: 20, projection: { title: 1, status: 1, startedAt: 1, endedAt: 1, peakListeners: 1 } })
        .map(out)
        .toArray(),
      reportsWhere({ targetId: id }),
      reportsWhere({ reporterId: id }),
      C.audit.find({ targetType: 'user', targetId: id }, { sort: { _id: -1 }, limit: 50 }).map(out).toArray(),
      C.participants.findOne({ userId: id, leftAt: null }, { projection: { roomId: 1, role: 1 } }),
    ]);
    const liveRoom = live && (await C.rooms.findOne({ _id: live.roomId }, { projection: { title: 1 } }));
    return {
      ...row(u), bio: u.bio, about: u.about, website: u.website, linkedin: u.linkedin, instagram: u.instagram, extraLinks: u.extraLinks,
      photos: u.photos, experiences: u.experiences, education: u.education ?? [], consentAt: u.consentAt, termsVersion: u.termsVersion, privacyVersion: u.privacyVersion,
      online: (await onlineIds([id])).has(id), hostedRooms: hosted, reportsAgainst: against, reportsFiled: filed, history,
      liveRoom: liveRoom ? { id: liveRoom._id, title: liveRoom.title, role: live.role } : null,
    };
  });

  app.patch(
    '/admin/users/:id',
    {
      onRequest: staff,
      schema: {
        params: IdParam,
        body: z
          .object({
            fullName: z.string().trim().min(2).max(60),
            position: z.string().trim().max(80),
            company: z.string().trim().max(80),
            location: z.string().trim().max(80),
            bio: z.string().max(3000),
            about: z.string().max(3000),
          })
          .partial()
          .strict()
          .refine(b => Object.keys(b).length, 'Nothing to change'),
      },
    },
    async req => {
      const u = await C.users.findOneAndUpdate(
        { _id: req.params.id, status: { $ne: 'deleted' } },
        { $set: req.body },
        { returnDocument: 'after', projection: { fullName: 1 } },
      );
      if (!u) throw notFound('User not found');
      await audit(req, 'user.edit', 'user', req.params.id, u.fullName, Object.keys(req.body).join(', '));
      return { ok: true };
    },
  );

  app.post(
    '/admin/users/actions',
    {
      onRequest: staff,
      schema: {
        body: z.object({
          ids: z.array(z.uuid()).min(1).max(100),
          action: z.enum(['verify', 'unverify', 'super', 'unsuper', 'suspend', 'ban', 'reinstate']),
          days: z.int().min(1).max(365).optional(),
          reason: z.string().trim().max(300).optional(),
        }),
      },
    },
    async req => {
      const { ids, action, days = 7, reason = '' } = req.body;
      const flags: Partial<Record<typeof action, object>> = { verify: { verified: true }, unverify: { verified: false }, super: { superUser: true }, unsuper: { superUser: false } };
      const flag = flags[action];
      if (flag) {
        await C.users.updateMany({ _id: { $in: ids } }, { $set: flag });
        for (const id of ids) toUser(id, 'me.changed', null); // open apps refetch /me: the badge, the event options on "+"
      } else
        await sanction(
          ids,
          action === 'reinstate'
            ? { status: 'active', statusReason: null, suspendedUntil: null }
            : action === 'suspend'
              ? { status: 'suspended', statusReason: reason || null, suspendedUntil: new Date(Date.now() + days * 864e5) }
              : { status: 'banned', statusReason: reason || null, suspendedUntil: null },
        );
      // Only super users in good standing run events: Home changes when one of theirs appears or goes
      if (await C.events.countDocuments({ hostId: { $in: ids } }, { limit: 1 })) contentChanged('home');
      const names = await C.users.find({ _id: { $in: ids } }, { projection: { fullName: 1 } }).toArray();
      for (const u of names) await audit(req, `user.${action}`, 'user', u._id, u.fullName, action === 'suspend' ? `${days}d · ${reason}` : reason || undefined);
      return { ok: true };
    },
  );

  app.delete('/admin/users/:id/avatar', { onRequest: staff, schema: { params: IdParam } }, async req => {
    const old = await C.users.findOneAndUpdate({ _id: req.params.id }, { $set: { avatarUrl: null } }, { projection: { avatarUrl: 1, fullName: 1 } });
    if (!old) throw notFound('User not found');
    await removeUpload(old.avatarUrl);
    await audit(req, 'user.remove_photo', 'user', req.params.id, old.fullName);
    return { ok: true };
  });

  app.delete('/admin/users/:id', { onRequest: staff, schema: { params: IdParam } }, async req => {
    const u = await C.users.findOne({ _id: req.params.id, status: { $ne: 'deleted' } }, { projection: { fullName: 1 } });
    if (!u) throw notFound('User not found');
    await deleteAccount(req.params.id);
    await audit(req, 'user.delete', 'user', req.params.id, u.fullName);
    return { ok: true };
  });

  app.post(
    '/admin/users/:id/push',
    { onRequest: requireAdmin(), schema: { params: IdParam, body: z.object({ title: z.string().trim().min(2).max(65), body: z.string().trim().min(2).max(240) }) } },
    async req => {
      const u = await C.users.findOne({ _id: req.params.id, status: 'active' }, { projection: { fullName: 1 } });
      if (!u) throw notFound('User not found');
      await notify([req.params.id], 'broadcast', { data: { kind: 'announcement', ...req.body }, push: req.body });
      await audit(req, 'user.push', 'user', req.params.id, u.fullName, req.body.title);
      return { ok: true };
    },
  );
}
