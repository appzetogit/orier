import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { C, out, tx, uuid7 } from '../../lib/db.ts';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.ts';
import { requireAdmin } from '../../lib/auth.ts';
import { getSettings, saveSettings, SettingsPatch } from '../../lib/settings.ts';
import { ADMIN_KINDS, MAX_UPLOAD, saveImage, UploadUrl } from '../../lib/storage.ts';
import { cards, IdParam, Paging, typed } from '../../lib/util.ts';
import { invalidateConfig, landingSections, latestLegal } from '../content/routes.ts';
import { contentChanged } from '../../lib/realtime.ts';
import { EVENT_HOST, nextOccurrence, removeEvents, type Schedule } from '../events/routes.ts';
import { audit } from './log.ts';

const LANDING_SECTIONS = ['hero', 'topics', 'how', 'host', 'safety', 'faq', 'footer'] as const;

export const Audience = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('all') }),
  z.object({ kind: z.literal('location'), value: z.string().min(1).max(80) }),
  z.object({ kind: z.literal('user'), value: z.uuid() }),
]);
export type Audience = z.infer<typeof Audience>;

/** Members a broadcast goes to: onboarded, active, matching the audience. */
export const audienceWhere = (a: Audience) => ({
  onboardingStep: 'done',
  status: 'active',
  ...(a.kind === 'location' ? { location: a.value } : a.kind === 'user' ? { _id: a.value } : {}),
});

const reach = (a: Audience) => C.users.countDocuments(audienceWhere(a));

export default async function adminContent(fastify: FastifyInstance) {
  const app = typed(fastify);
  const any = requireAdmin();
  const staff = requireAdmin('Owner', 'Moderator');
  const owner = requireAdmin('Owner');

  // --- networking events (super users create them in the app; admins watch and moderate) ------------
  app.get('/admin/events', { onRequest: any }, async () => {
    const rows = await C.events.find({}, { sort: { _id: -1 } }).toArray();
    const hostIds = rows.map(e => e.hostId);
    const [host, running, held] = await Promise.all([
      cards(hostIds),
      C.users.distinct('_id', { _id: { $in: hostIds }, ...EVENT_HOST }),
      C.rooms
        .aggregate<{ _id: string; sessions: number; peak: number; joins: number; last: Date }>([
          { $match: { eventId: { $in: rows.map(e => e._id) } } },
          { $group: { _id: '$eventId', sessions: { $sum: 1 }, peak: { $max: '$peakListeners' }, joins: { $sum: '$totalJoins' }, last: { $max: '$startedAt' } } },
        ])
        .toArray(),
    ]);
    const stats = new Map(held.map(s => [s._id, s]));
    return rows.map(e => {
      const s = stats.get(e._id);
      const next = nextOccurrence(e as unknown as Schedule);
      return {
        ...out(e), host: e.hostId ? host(e.hostId) : null, hostCanRun: running.includes(e.hostId), nextAt: next && new Date(next),
        sessions: s?.sessions ?? 0, peakListeners: s?.peak ?? 0, totalJoins: s?.joins ?? 0, lastSessionAt: s?.last ?? null,
      };
    });
  });

  app.patch('/admin/events/:id', { onRequest: staff, schema: { params: IdParam, body: z.object({ active: z.boolean() }) } }, async req => {
    const e = await C.events.findOneAndUpdate({ _id: req.params.id, deletedAt: null }, { $set: req.body }, { projection: { title: 1 } });
    if (!e) throw notFound('Event not found');
    contentChanged('home');
    await audit(req, req.body.active ? 'event.show' : 'event.hide', 'event', req.params.id, e.title);
    return { ok: true };
  });
  app.delete('/admin/events/:id', { onRequest: staff, schema: { params: IdParam } }, async req => {
    const [e] = await removeEvents({ _id: req.params.id });
    if (!e) throw notFound('Event not found');
    await audit(req, 'event.delete', 'event', req.params.id, e.title);
    return { ok: true };
  });

  // --- broadcasts (push + inbox) --------------------------------------------------------------------
  app.get('/admin/broadcasts', { onRequest: any, schema: { querystring: Paging } }, async req => {
    const { page, perPage } = req.query;
    const [items, total] = await Promise.all([
      C.broadcasts.find({}, { sort: { _id: -1 }, skip: (page - 1) * perPage, limit: perPage }).map(out).toArray(),
      C.broadcasts.countDocuments(),
    ]);
    return { items, total };
  });

  app.post('/admin/broadcasts/reach', { onRequest: any, schema: { body: z.object({ audience: Audience }) } }, async req => ({
    reach: await reach(req.body.audience),
  }));

  app.post(
    '/admin/broadcasts',
    {
      onRequest: any,
      schema: {
        body: z.object({
          kind: z.enum(['announcement', 'news']),
          title: z.string().trim().min(4).max(65),
          body: z.string().trim().min(4).max(240),
          imageUrl: UploadUrl.nullable().default(null),
          readTime: z.string().trim().max(20).nullable().default(null),
          audience: Audience,
        }),
      },
    },
    async req => {
      // Support may only message single users
      if (req.body.audience.kind !== 'user' && req.admin.role === 'Support') throw forbidden('Your admin role can’t message everyone');
      const n = await reach(req.body.audience);
      if (!n) throw badRequest('Nobody matches this audience');
      const b = { _id: uuid7(), ...req.body, status: 'queued', cursor: null, reach: n, opened: 0, sentBy: req.admin.name, createdAt: new Date() };
      await C.broadcasts.insertOne(b);
      await audit(req, 'broadcast.send', 'broadcast', b._id, req.body.title, `${n} recipients`);
      return out(b);
    },
  );

  // --- taxonomy ------------------------------------------------------------------------------------
  app.get('/admin/taxonomy', { onRequest: any }, async () => {
    const rows = await C.taxonomy.find({}, { sort: { kind: 1, position: 1 }, projection: { _id: 0, kind: 1, id: 1, label: 1, emoji: 1, iconUrl: 1 } }).toArray();
    return { interests: rows.filter(r => r.kind === 'interest'), locations: rows.filter(r => r.kind === 'location') };
  });

  app.put(
    '/admin/taxonomy/:kind',
    {
      onRequest: owner,
      schema: {
        params: z.object({ kind: z.enum(['interest', 'location']) }),
        body: z
          .array(
            z.object({
              id: z.string().trim().regex(/^[a-z0-9-]{1,40}$/).optional(),
              label: z.string().trim().min(1).max(40),
              emoji: z.string().max(16).nullable().default(null),
              iconUrl: UploadUrl.nullable().default(null),
            }),
          )
          .max(100),
      },
    },
    async req => {
      const { kind } = req.params;
      const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item';
      const rows = req.body.map((t, position) => ({ kind, id: t.id ?? slug(t.label), label: t.label, emoji: t.emoji, iconUrl: t.iconUrl, position }));
      if (new Set(rows.map(r => r.id)).size !== rows.length) throw badRequest('Two items have the same name');
      await tx(async session => {
        await C.taxonomy.deleteMany({ kind }, { session });
        if (rows.length) await C.taxonomy.insertMany(rows.map(r => ({ _id: `${kind}:${r.id}`, ...r })), { session });
      });
      invalidateConfig();
      await audit(req, 'taxonomy.update', 'taxonomy', kind, `${rows.length} ${kind}s`);
      return rows;
    },
  );

  // --- legal ---------------------------------------------------------------------------------------
  const Doc = z.object({ doc: z.enum(['terms', 'privacy']) });
  app.get('/admin/legal/:doc', { onRequest: any, schema: { params: Doc } }, async req => ({
    ...(await latestLegal(req.params.doc)),
    history: await C.legal
      .find({ doc: req.params.doc }, { sort: { version: -1 }, projection: { _id: 0, version: 1, note: 1, publishedBy: 1, publishedAt: 1 } })
      .toArray(),
  }));

  app.post(
    '/admin/legal/:doc/publish',
    {
      onRequest: owner,
      schema: {
        params: Doc,
        body: z.object({
          note: z.string().trim().min(3).max(200),
          data: z.looseObject({
            title: z.string().trim().min(3).max(100),
            intro: z.string().max(2000),
            plainLanguage: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
            sections: z.array(z.looseObject({ title: z.string().max(200), paragraphs: z.array(z.string().max(5000)).max(30) })).min(1).max(40),
          }),
        }),
      },
    },
    async req => {
      const { doc } = req.params;
      const last = await C.legal.findOne({ doc }, { sort: { version: -1 }, projection: { version: 1 } });
      const version = ((last?.version as number) ?? 0) + 1;
      // Effective from the day it's published (India time), e.g. "14 Dec 2026"
      const effectiveDate = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
      // `${doc}:${version}` as _id: two owners publishing at once can't both get the same version
      await C.legal
        .insertOne({ _id: `${doc}:${version}`, doc, version, data: { ...req.body.data, effectiveDate }, note: req.body.note, publishedBy: req.admin.name, publishedAt: new Date() })
        .catch((e: { code?: number }) => Promise.reject(e.code === 11000 ? conflict('Someone just published, reload and try again') : e));
      invalidateConfig();
      contentChanged('legal');
      await audit(req, 'legal.publish', 'legal', doc, `${req.body.data.title} v${version}`, req.body.note);
      return latestLegal(doc);
    },
  );

  // --- settings ------------------------------------------------------------------------------------
  app.get('/admin/settings', { onRequest: any }, () => getSettings());
  app.patch('/admin/settings', { onRequest: owner, schema: { body: SettingsPatch } }, async req => {
    const s = await saveSettings(req.body);
    invalidateConfig();
    await audit(req, 'settings.update', 'settings', null, Object.keys(req.body).join(', '));
    return s;
  });

  // --- landing page ------------------------------------------------------------------------------------
  app.get('/admin/landing', { onRequest: any }, landingSections);
  app.put(
    '/admin/landing/:section',
    { onRequest: owner, schema: { params: z.object({ section: z.enum(LANDING_SECTIONS) }), body: z.record(z.string(), z.unknown()) } },
    async req => {
      await C.landing.updateOne(
        { _id: req.params.section },
        { $set: { data: req.body, updatedBy: req.admin.name, updatedAt: new Date() } },
        { upsert: true },
      );
      if (req.params.section === 'faq') contentChanged('help');
      await audit(req, 'landing.update', 'landing', req.params.section, req.params.section);
      return { ok: true };
    },
  );

  // --- uploads + audit log ---------------------------------------------------------------------------
  app.post('/admin/media', { onRequest: staff, schema: { querystring: z.object({ kind: z.enum(ADMIN_KINDS) }) } }, async req => {
    const file = await req.file({ limits: { fileSize: MAX_UPLOAD, files: 1 } });
    if (!file) throw badRequest('Attach an image as "file"');
    return { url: await saveImage(await file.toBuffer(), req.query.kind, req.admin.id) };
  });

  app.get(
    '/admin/audit',
    { onRequest: any, schema: { querystring: Paging.extend({ targetType: z.string().max(20).optional(), targetId: z.string().max(60).optional() }) } },
    async req => {
      const { targetType, targetId, page, perPage } = req.query;
      const w = { ...(targetType ? { targetType } : {}), ...(targetId ? { targetId } : {}) };
      const [items, total] = await Promise.all([
        C.audit.find(w, { sort: { _id: -1 }, skip: (page - 1) * perPage, limit: perPage }).map(out).toArray(),
        C.audit.countDocuments(w),
      ]);
      return { items, total };
    },
  );
}
