import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { redis } from './redis.ts';
import type { Document } from 'mongodb';
import { C } from './db.ts';
import { tooMany } from './errors.ts';

const IST = 5.5 * 3600_000;
/** YYYY-MM-DD in India time; daily counters roll over at IST midnight. */
export const today = (t = Date.now()) => new Date(t + IST).toISOString().slice(0, 10);

export const IdParam = z.object({ id: z.uuid() });
export const Cursor = z.object({ cursor: z.uuid().optional(), limit: z.coerce.number().int().min(1).max(50).default(20) });
export const Paging = z.object({ page: z.coerce.number().int().min(1).max(400).default(1), perPage: z.coerce.number().int().min(1).max(100).default(25) });

/** Query with LIMIT limit+1, then: */
export const page = <T extends { id: string }>(rows: T[], limit: number) => ({
  items: rows.slice(0, limit),
  nextCursor: rows.length > limit ? rows[limit - 1]!.id : null,
});

/** Fixed-window limiter. Fails closed: if Redis is down the action is refused. */
export async function limit(key: string, max: number, windowSec: number, message = 'Too many attempts, try again later') {
  const k = `rl:${key}:${Math.floor(Date.now() / 1000 / windowSec)}`;
  const [[, n]] = (await redis.multi().incr(k).expire(k, windowSec).exec()) as [[null, number]];
  if (n > max) throw tooMany(message);
}

/** Public user shape used in cards, lists, chat authors. */
export type Card = { id: string; name: string; avatar: string | null; role: string; verified: boolean };
export const CARD = { fullName: 1, status: 1, avatarUrl: 1, position: 1, company: 1, verified: 1 } as const;
export const toCard = (u: Document): Card => ({
  id: u._id,
  name: u.status === 'deleted' ? 'Deleted user' : u.fullName,
  avatar: u.avatarUrl ?? null,
  role: u.position || u.company || '',
  verified: !!u.verified,
});
const GONE: Card = { id: '', name: 'Deleted user', avatar: null, role: '', verified: false };

/** Cards for these user ids (one query). Unknown ids get a "Deleted user" card. */
export async function cards(ids: (string | null | undefined)[]) {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  const found = want.length ? await C.users.find({ _id: { $in: want } }, { projection: CARD }).toArray() : [];
  const map = new Map(found.map(u => [u._id, toCard(u)]));
  return (id: string) => map.get(id) ?? { ...GONE, id };
}

/** Everyone who blocked me or whom I blocked: excluded from search, suggestions and DMs. */
export async function blockedWith(me: string) {
  const rows = await C.blocks.find({ $or: [{ blockerId: me }, { blockedId: me }] }, { projection: { blockerId: 1, blockedId: 1 } }).toArray();
  return rows.map(b => (b.blockerId === me ? b.blockedId : b.blockerId) as string);
}
export const isBlocked = async (a: string, b: string) =>
  !!(await C.blocks.findOne({ $or: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] }, { projection: { _id: 1 } }));

/** '' or an http(s) URL; 'linkedin.com/in/x' is accepted and stored as https://linkedin.com/in/x. */
export const HttpUrl = z.preprocess(
  v => (typeof v === 'string' && v.trim() && !/^https?:\/\//i.test(v.trim()) ? `https://${v.trim()}` : typeof v === 'string' ? v.trim() : v),
  z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(300).regex(/^\S+$/, 'Links can’t contain spaces')]),
);

/** Module plugins call this to get typed req.body/query/params from their zod schemas. */
export const typed = (app: FastifyInstance) => app.withTypeProvider<ZodTypeProvider>();
