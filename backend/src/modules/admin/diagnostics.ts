import type { FastifyInstance } from 'fastify';
import type { Document, Filter } from 'mongodb';
import { z } from 'zod';
import { C, contains, out } from '../../lib/db.ts';
import { notFound } from '../../lib/errors.ts';
import { requireAdmin } from '../../lib/auth.ts';
import { cards, IdParam, Paging, typed } from '../../lib/util.ts';
import { ISSUE_KINDS } from '../diagnostics/routes.ts';

type D = Document & { _id: string };
const phone = { $concat: [{ $ifNull: ['$device.brand', ''] }, ' ', { $ifNull: ['$device.model', '?'] }] };

/** Issue rows with the signed-in user's card (null = it happened before sign-in). */
async function issueRows(rows: D[]) {
  const card = await cards(rows.flatMap(r => r.userId ?? []));
  return rows.map(r => ({ ...out(r), user: r.userId ? card(r.userId) : null }));
}

export default async function adminDiagnostics(fastify: FastifyInstance) {
  const app = typed(fastify);
  const admin = requireAdmin();

  // ponytail: aggregates over the raw issues on every call (60-day TTL keeps them small); pre-aggregate per day if it ever gets slow
  app.get('/admin/diagnostics/summary', { onRequest: admin, schema: { querystring: z.object({ days: z.coerce.number().int().min(1).max(60).default(7) }) } }, async req => {
    const since = new Date(Date.now() - req.query.days * 864e5);
    const recent = { receivedAt: { $gte: since } };
    const top = (by: unknown) =>
      C.appIssues
        .aggregate([{ $match: recent }, { $group: { _id: by, value: { $sum: 1 } } }, { $sort: { value: -1 } }, { $limit: 8 }, { $project: { _id: 0, name: { $ifNull: ['$_id', 'Unknown'] }, value: 1 } }])
        .toArray();
    const [byKind, byPhone, byOs, byApp, issues, devices, affected, crashed] = await Promise.all([
      top('$kind'),
      top(phone),
      top('$device.os'),
      top('$device.appVersion'),
      // The same bug from many phones is one line: how often, on how many phones, the latest occurrence
      C.appIssues
        .aggregate([
          { $match: recent },
          { $sort: { _id: -1 } },
          { $group: { _id: '$fingerprint', count: { $sum: 1 }, installs: { $addToSet: '$installId' }, last: { $first: '$$ROOT' } } },
          { $sort: { count: -1 } },
          { $limit: 10 },
          {
            $project: {
              _id: 0, fingerprint: '$_id', count: 1, devices: { $size: '$installs' }, kind: '$last.kind', message: '$last.message',
              lastAt: '$last.receivedAt', appVersion: '$last.device.appVersion',
            },
          },
        ])
        .toArray(),
      C.devices.countDocuments({ lastSeenAt: { $gte: since } }),
      C.appIssues.distinct('installId', recent),
      C.appIssues.distinct('installId', { ...recent, kind: { $in: ['crash', 'anr'] } }),
    ]);
    return {
      days: req.query.days, devices, affected: affected.length, crashFree: devices ? Math.max(0, 1 - crashed.length / devices) : 1,
      byKind, byPhone, byOs, byApp, issues,
    };
  });

  app.get(
    '/admin/diagnostics/issues',
    {
      onRequest: admin,
      schema: {
        querystring: Paging.extend({
          kind: z.enum(ISSUE_KINDS).optional(),
          q: z.string().trim().max(80).optional(),
          installId: z.uuid().optional(),
          fingerprint: z.string().max(32).optional(),
        }),
      },
    },
    async req => {
      const { kind, q, installId, fingerprint, page, perPage } = req.query;
      const w: Filter<D> = {
        ...(kind && { kind }),
        ...(installId && { installId }),
        ...(fingerprint && { fingerprint }),
        ...(q && { $or: [{ message: contains(q) }, { 'device.model': contains(q) }, { 'device.brand': contains(q) }, { 'device.appVersion': q }] }),
      };
      const [rows, total] = await Promise.all([
        C.appIssues.find(w, { sort: { _id: -1 }, skip: (page - 1) * perPage, limit: perPage }).toArray(),
        C.appIssues.countDocuments(w),
      ]);
      return { items: await issueRows(rows), total };
    },
  );

  app.get('/admin/diagnostics/devices', { onRequest: admin, schema: { querystring: Paging.extend({ q: z.string().trim().max(80).optional() }) } }, async req => {
    const { q, page, perPage } = req.query;
    // A user's name or phone finds their phones too: support starts from "my app is broken" plus who said it
    const people = q ? await C.users.find({ $or: [{ fullName: contains(q) }, { phone: contains(q) }] }, { projection: { _id: 1 }, limit: 50 }).map(u => u._id).toArray() : [];
    const w: Filter<D> = q ? { $or: [{ 'info.model': contains(q) }, { 'info.brand': contains(q) }, { _id: q }, { userId: { $in: people } }] } : {};
    const [rows, total] = await Promise.all([
      C.devices.find(w, { sort: { lastSeenAt: -1 }, skip: (page - 1) * perPage, limit: perPage }).toArray(),
      C.devices.countDocuments(w),
    ]);
    const card = await cards(rows.flatMap(r => r.userId ?? []));
    return { items: rows.map(r => ({ ...out(r), user: r.userId ? card(r.userId) : null })), total };
  });

  app.get('/admin/diagnostics/devices/:id', { onRequest: admin, schema: { params: IdParam } }, async req => {
    const d = await C.devices.findOne({ _id: req.params.id });
    if (!d) throw notFound('No report from this device');
    const [issues, card] = await Promise.all([
      C.appIssues.find({ installId: d._id }, { sort: { _id: -1 }, limit: 50 }).toArray().then(issueRows),
      cards(d.userId ? [d.userId] : []),
    ]);
    return { ...out(d), user: d.userId ? card(d.userId) : null, issues };
  });
}
