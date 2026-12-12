import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { C } from '../../lib/db.ts';
import { notFound } from '../../lib/errors.ts';
import { getSettings } from '../../lib/settings.ts';
import { typed } from '../../lib/util.ts';

export type Doc = 'terms' | 'privacy';
const DocParam = z.object({ doc: z.enum(['terms', 'privacy']) });

export async function latestLegal(doc: Doc) {
  const v = await C.legal.findOne({ doc }, { sort: { version: -1 } });
  if (!v) throw notFound('Not published yet');
  return { ...v.data, version: v.version as number, publishedAt: v.publishedAt };
}

export const taxonomy = (kind: 'interest' | 'location') =>
  C.taxonomy.find({ kind }, { sort: { position: 1 }, projection: { _id: 0, id: 1, label: 1, emoji: 1, iconUrl: 1 } }).toArray();

export const landingSections = async () => Object.fromEntries((await C.landing.find().toArray()).map(r => [r._id, r.data]));

let memo: { at: number; value: Promise<object> } | undefined;
/** Admin edits call this so this node serves the new config at once (others within 5 s). */
export const invalidateConfig = () => void (memo = undefined);

/** Read-only content for the app (no sign-in needed) and the landing page. */
export default async function content(fastify: FastifyInstance) {
  const app = typed(fastify);

  // App start-up: limits, flags, pickers, current legal versions. Every app open hits this, so 5 s per-node memo.
  const load = async () => {
    const [s, interests, locations, legal] = await Promise.all([
      getSettings(),
      taxonomy('interest'),
      taxonomy('location'),
      C.legal.aggregate<{ _id: string; version: number }>([{ $group: { _id: '$doc', version: { $max: '$version' } } }]).toArray(),
    ]);
    return { settings: s, interests, locations: locations.map(l => l.label), legal: Object.fromEntries(legal.map(l => [l._id, l.version])) };
  };
  app.get('/config', () => {
    if (!memo || Date.now() - memo.at > 5000) memo = { at: Date.now(), value: load().catch(err => ((memo = undefined), Promise.reject(err))) };
    return memo.value;
  });

  app.get('/legal/:doc', { schema: { params: DocParam } }, req => latestLegal(req.params.doc));

  // Website content: no-cache, so admin edits show on the very next request
  app.get('/public/landing', async (_req, reply) => {
    reply.header('cache-control', 'no-cache');
    return landingSections();
  });

  app.get('/public/legal/:doc', { schema: { params: DocParam } }, async (req, reply) => {
    reply.header('cache-control', 'no-cache');
    return latestLegal(req.params.doc);
  });
}
