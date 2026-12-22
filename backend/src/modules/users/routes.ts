import type { FastifyInstance } from 'fastify';
import type { Document } from 'mongodb';
import { z } from 'zod';
import { C, contains } from '../../lib/db.ts';
import { redis } from '../../lib/redis.ts';
import { notFound } from '../../lib/errors.ts';
import { requireMember } from '../../lib/auth.ts';
import { onlineIds } from '../../lib/realtime.ts';
import { blockedWith, CARD, IdParam, isBlocked, limit, toCard, typed } from '../../lib/util.ts';
import { liveRooms } from '../rooms/service.ts';
import { upcomingEvents } from '../events/routes.ts';

export const EXPERIENCE = {
  '0-1': { $lt: 1 },
  '1-3': { $gte: 1, $lte: 2 },
  '3-5': { $gte: 3, $lte: 4 },
  '5+': { $gte: 5 },
};

/** Name + company + position contains q (one field, like the old trigram index). */
export const nameMatch = (q: string) => ({
  $expr: { $regexMatch: { input: { $concat: ['$fullName', ' ', '$company', ' ', '$position'] }, regex: contains(q) } },
});

/** For each id: 'connected' | 'requested' (I asked) | 'incoming' (they asked) | 'none'. */
export async function connectionStates(me: string, ids: string[]) {
  const rows = ids.length
    ? await C.connections.find({ $or: [{ userId: me, otherId: { $in: ids } }, { userId: { $in: ids }, otherId: me }] }).toArray()
    : [];
  return (id: string) => {
    const mine = rows.find(r => r.userId === me && r.otherId === id);
    if (mine) return mine.status === 'accepted' ? 'connected' : 'requested';
    return rows.some(r => r.userId === id && r.otherId === me) ? 'incoming' : 'none';
  };
}

/**
 * Mutual connections between me and each id: count, first 2 names, up to 3 avatars.
 * ponytail: loads my whole friend list; fine to a few thousand connections, precompute if power users appear.
 */
async function mutuals(me: string, ids: string[]) {
  const mine = await C.connections.distinct('otherId', { userId: me, status: 'accepted' });
  const rows = mine.length && ids.length
    ? await C.connections.find({ userId: { $in: ids }, otherId: { $in: mine }, status: 'accepted' }, { projection: { userId: 1, otherId: 1 } }).toArray()
    : [];
  const by = new Map<string, string[]>();
  for (const r of rows) by.set(r.userId, [...(by.get(r.userId) ?? []), r.otherId]);
  const sample = [...new Set([...by.values()].flatMap(l => l.slice(0, 3)))];
  const people = new Map(
    (sample.length ? await C.users.find({ _id: { $in: sample } }, { projection: { fullName: 1, avatarUrl: 1 } }).toArray() : []).map(u => [u._id, u]),
  );
  return (id: string) => {
    const list = by.get(id) ?? [];
    const first = list.slice(0, 3).map(x => people.get(x)).filter((u): u is Document & { _id: string } => !!u);
    return { count: list.length, names: first.slice(0, 2).map(u => u.fullName as string), avatars: first.map(u => u.avatarUrl).filter(Boolean) as string[] };
  };
}

/** Person cards with mutual count + up to 3 mutual avatars + connect state, in the order of `ids`. */
export async function peopleCards(me: string, ids: string[]) {
  if (!ids.length) return [];
  const [rows, state, mutual] = await Promise.all([
    // ids can come from the 5-min suggestion cache: someone deleted, banned or suspended since then drops out
    C.users.find({ _id: { $in: ids }, status: 'active' }, { projection: CARD }).toArray(),
    connectionStates(me, ids),
    mutuals(me, ids),
  ]);
  const byId = new Map(rows.map(u => [u._id, u]));
  return ids
    .map(id => byId.get(id))
    .filter((u): u is Document & { _id: string } => !!u)
    .map(u => {
      const m = mutual(u._id);
      return { ...toCard(u), mutual: m.count, mutualAvatars: m.avatars, connection: state(u._id) };
    });
}

/** People that can be suggested to `me`: members, not me, not already connected/requested, not blocked. */
async function candidates(me: string) {
  const [out, inc, blocked] = await Promise.all([
    C.connections.distinct('otherId', { userId: me }),
    C.connections.distinct('userId', { otherId: me }),
    blockedWith(me),
  ]);
  return { onboardingStep: 'done', status: 'active', exclude: [me, ...out, ...inc, ...blocked] as string[] };
}

async function nearbyAndNew(me: string, n: number) {
  const [{ exclude, ...base }, u] = await Promise.all([candidates(me), C.users.findOne({ _id: me }, { projection: { location: 1 } })]);
  const ids = async (extra: object, skip: string[]) =>
    (await C.users.find({ ...base, ...extra, _id: { $nin: skip } }, { projection: { _id: 1 }, sort: { _id: -1 }, limit: n }).toArray()).map(r => r._id);
  const near = u?.location ? await ids({ location: u.location }, exclude) : [];
  const fresh = await ids({}, [...exclude, ...near]);
  return { near, fresh };
}

/**
 * Pages of people (the list and search together), per hour. Far more than anyone scrolls, but a script copying the whole
 * member list with one account now crawls. ponytail: per account; several fake accounts still add up (each needs an OTP)
 */
const browseLimit = (me: string) => limit(`browse:${me}`, 300, 3600, 'You’ve looked through a lot of people, try again in a while');

export default async function users(fastify: FastifyInstance) {
  const app = typed(fastify);
  app.addHook('onRequest', requireMember);

  app.get('/home', async req => {
    const me = req.user.id;
    // Suggestions are stable for 5 min per user (cheap, and the row doesn't reshuffle on every visit)
    const cached = await redis.get(`sugg:${me}`);
    let ids: string[];
    if (cached) ids = JSON.parse(cached);
    else {
      const { near, fresh } = await nearbyAndNew(me, 10);
      ids = [...near, ...fresh].slice(0, 10);
      await redis.set(`sugg:${me}`, JSON.stringify(ids), 'EX', 300);
    }
    // `people` is for app versions up to 1.0.2; newer ones page through GET /people
    const [people, events, rooms] = await Promise.all([peopleCards(me, ids), upcomingEvents(me), liveRooms(undefined, 10)]);
    return { people, events, liveRooms: rooms };
  });

  // Everyone on Orier, newest first: people I'm not connected with, then my connections (their cursors start with "c:")
  app.get('/people', { schema: { querystring: z.object({ cursor: z.string().regex(/^(c:)?[0-9a-f-]{36}$/).optional() }) } }, async req => {
    const me = req.user.id;
    await browseLimit(me);
    const size = 20;
    const { cursor } = req.query;
    const inMine = !!cursor?.startsWith('c:');
    const after = cursor?.replace('c:', '');
    const [mine, blocked] = await Promise.all([C.connections.distinct('otherId', { userId: me, status: 'accepted' }), blockedWith(me)]);
    const skip = [me, ...blocked];
    const find = (which: object, from: string | undefined, max: number) =>
      C.users
        .find({ onboardingStep: 'done', status: 'active', _id: { ...which, ...(from && { $lt: from }) } }, { projection: { _id: 1 }, sort: { _id: -1 }, limit: max })
        .map(u => u._id)
        .toArray();
    const ids = inMine ? [] : await find({ $nin: [...skip, ...mine] }, after, size);
    let nextCursor = ids.length === size ? ids.at(-1)! : null;
    if (!nextCursor) {
      const connected = await find({ $in: mine, $nin: skip }, inMine ? after : undefined, size - ids.length);
      ids.push(...connected);
      if (ids.length === size) nextCursor = `c:${connected.at(-1)}`;
    }
    return { items: await peopleCards(me, ids), nextCursor };
  });

  app.get('/explore', async req => {
    const { near, fresh } = await nearbyAndNew(req.user.id, 12);
    const [nearby, recent] = await Promise.all([peopleCards(req.user.id, near), peopleCards(req.user.id, fresh)]);
    return [
      { id: 'nearby', title: 'People near you', people: nearby },
      { id: 'new', title: 'New on Orier', people: recent },
    ].filter(r => r.people.length);
  });

  app.get(
    '/users/search',
    {
      schema: {
        querystring: z.object({
          q: z.string().trim().max(60).optional(),
          location: z.string().trim().max(80).optional(),
          experience: z.enum(['0-1', '1-3', '3-5', '5+']).optional(),
          gender: z.enum(['Male', 'Female']).optional(),
          cursor: z.uuid().optional(),
        }),
      },
    },
    async req => {
      const { q, location, experience, gender, cursor } = req.query;
      await limit(`search:${req.user.id}`, 60, 60, 'Searching too fast, slow down');
      await browseLimit(req.user.id);
      const me = req.user.id;
      const rows = await C.users
        .find(
          {
            onboardingStep: 'done',
            status: 'active',
            _id: { $nin: [me, ...(await blockedWith(me))], ...(cursor && { $lt: cursor }) },
            ...(q && nameMatch(q)),
            ...(location && { location }),
            ...(experience && { experienceYears: EXPERIENCE[experience] }),
            ...(gender && { gender }),
          },
          { projection: { _id: 1 }, sort: { _id: -1 }, limit: 21 },
        )
        .toArray();
      const ids = rows.slice(0, 20).map(r => r._id);
      return { items: await peopleCards(me, ids), nextCursor: rows.length > 20 ? ids[19] : null };
    },
  );

  app.get('/users/:id', { schema: { params: IdParam } }, async req => {
    const me = req.user.id;
    const id = req.params.id;
    await limit(`profile:${me}`, 300, 3600, 'You’ve opened a lot of profiles, try again in a while');
    const u = await C.users.findOne({ _id: id, status: 'active', onboardingStep: 'done' });
    if (!u || (await isBlocked(me, id))) throw notFound('This profile isn’t available');
    const [state, mutual, alert, online] = await Promise.all([
      connectionStates(me, [id]),
      mutuals(me, [id]),
      C.liveAlerts.findOne({ userId: me, targetId: id }, { projection: { _id: 1 } }),
      onlineIds([id]),
    ]);
    const m = mutual(id);
    return {
      id, name: u.fullName, avatar: u.avatarUrl ?? null, verified: u.verified, position: u.position, company: u.company, location: u.location,
      linkedin: u.linkedin, instagram: u.instagram, website: u.website, extraLinks: u.extraLinks, bio: u.bio, about: u.about,
      photos: u.photos, experiences: u.experiences, education: u.education ?? [], connectionsCount: u.connectionsCount, thumbsCount: u.thumbsCount ?? 0,
      connection: state(id), alert: !!alert, mutualCount: m.count, mutualNames: m.names, mutualAvatars: m.avatars, online: online.has(id),
    };
  });
}
