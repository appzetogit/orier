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
import { audit } from './log.ts';

const LANDING_SECTIONS = ['hero', 'topics', 'how', 'host', 'safety', 'faq', 'footer'] as const;

const Event = z
  .object({
    title: z.string().trim().min(3).max(60),
    description: z.string().trim().min(10).max(120),
    imageUrl: z.union([z.literal(''), UploadUrl]).default(''),
    cadence: z.enum(['daily', 'weekly', 'once']),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    weekday: z.int().min(0).max(6).nullable().default(null),
    date: z.iso.date().nullable().default(null),
    active: z.boolean().default(true),
    hostId: z.uuid().nullable().default(null),
  })
  .refine(e => e.cadence !== 'weekly' || e.weekday !== null, { message: 'Pick a weekday', path: ['weekday'] })
  .refine(e => e.cadence !== 'once' || e.date !== null, { message: 'Pick a date', path: ['date'] });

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

  // --- networking events ---------------------------------------------------------------------------
  app.get('/admin/events', { onRequest: any }, async () => {
    const rows = await C.events.find({}, { sort: { _id: 1 } }).toArray();
    const host = await cards(rows.map(e => e.hostId));
    return rows.map(({ createdAt, ...e }) => ({ ...out(e), host: e.hostId ? host(e.hostId) : null }));
  });

  app.post('/admin/events', { onRequest: staff, schema: { body: Event } }, async req => {
    const _id = uuid7();
    await C.events.insertOne({ _id, ...req.body, roomId: null, rsvps: 0, createdAt: new Date() });
    await audit(req, 'event.create', 'event', _id, req.body.title);
    return { id: _id };
  });
  app.put('/admin/events/:id', { onRequest: staff, schema: { params: IdParam, body: Event } }, async req => {
    const r = await C.events.updateOne({ _id: req.params.id }, { $set: req.body });
    if (!r.matchedCount) throw notFound('Event not found');
    await audit(req, 'event.update', 'event', req.params.id, req.body.title);
    return { id: req.params.id };
  });
  app.delete('/admin/events/:id', { onRequest: staff, schema: { params: IdParam } }, async req => {
    const e = await C.events.findOneAndDelete({ _id: req.params.id }, { projection: { title: 1 } });
    if (!e) throw notFound('Event not found');
    await C.eventRsvps.deleteMany({ eventId: req.params.id });
    await C.rooms.updateMany({ eventId: req.params.id }, { $set: { eventId: null } });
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
    return { url: await saveImage(await file.toBuffer(), req.query.kind) };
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
