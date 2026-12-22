import type { FastifyInstance } from 'fastify';
import type { Document, Filter } from 'mongodb';
import { z } from 'zod';
import { C, uuid7 } from '../../lib/db.ts';
import { redis } from '../../lib/redis.ts';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.ts';
import { requireMember } from '../../lib/auth.ts';
import { contentChanged } from '../../lib/realtime.ts';
import { ownUpload, removeUpload, UploadUrl } from '../../lib/storage.ts';
import { blockedWith, cards, IdParam, limit, today, typed } from '../../lib/util.ts';
import { assertRoomText, createRoom } from '../rooms/service.ts';
import { notifyAll } from '../notifications/service.ts';

const IST = 5.5 * 3600_000;
export type Schedule = { cadence: string; time: string; weekday: number | null; date: string | null; heldOn?: string | null };

/** First start time (epoch ms) at or after `from`. Event times are India wall-clock. Once a day: `heldOn` is the last day it ran. */
export function nextOccurrence(e: Schedule, from = Date.now()) {
  if (e.heldOn) from = Math.max(from, Date.parse(e.heldOn) - IST + 864e5);
  const [h, m] = e.time.split(':').map(Number) as [number, number];
  if (e.cadence === 'once') {
    const [y, mo, d] = e.date!.split('-').map(Number) as [number, number, number];
    const t = Date.UTC(y, mo - 1, d, h, m) - IST;
    return t >= from ? t : null;
  }
  const day = new Date(from + IST);
  let t = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), h, m) - IST;
  for (let i = 0; i < 8; i++, t += 864e5)
    if (t >= from && (e.cadence === 'daily' || new Date(t + IST).getUTCDay() === e.weekday)) return t;
  return null;
}

/** Who may run events: super users (granted by an admin) whose account is in good standing. */
export const EVENT_HOST = { superUser: true, status: 'active' };

export async function upcomingEvents(me: string) {
  // Losing the super user role (or a suspension) takes a host's events off Home, and getting it back restores them.
  // ponytail: reads every super user id per call; fine while they are a hand-picked few hundred
  const hosts = await C.users.distinct('_id', EVENT_HOST);
  const rows = await C.events.find({ active: true, hostId: { $in: hosts } }, { sort: { time: 1 } }).toArray();
  const [host, rsvpd] = await Promise.all([
    cards(rows.map(e => e.hostId)),
    C.eventRsvps.distinct('eventId', { userId: me, eventId: { $in: rows.map(e => e._id) } }),
  ]);
  return rows
    .filter(e => e.roomId || e.heldOn !== today()) // over for today: off Home until tomorrow
    .map(e => ({
      id: e._id, title: e.title, description: e.description, imageUrl: e.imageUrl, cadence: e.cadence, time: e.time, weekday: e.weekday, date: e.date,
      rsvps: e.rsvps, roomId: e.roomId, rsvpd: rsvpd.includes(e._id), host: e.hostId ? host(e.hostId) : null,
      live: !!e.roomId, nextAt: (t => (t ? new Date(t).toISOString() : null))(nextOccurrence(e as unknown as Schedule)),
    }))
    .filter(e => e.live || e.nextAt);
}

/** Deletes events with their RSVPs and cover images. Rooms they already held stay in history, unlinked. */
export async function removeEvents(filter: Filter<Document & { _id: string }>) {
  const rows = await C.events.find(filter, { projection: { title: 1, imageUrl: 1 } }).toArray();
  const ids = rows.map(e => e._id);
  if (!ids.length) return rows;
  await Promise.all([
    C.events.deleteMany({ _id: { $in: ids } }),
    C.eventRsvps.deleteMany({ eventId: { $in: ids } }),
    C.rooms.updateMany({ eventId: { $in: ids } }, { $set: { eventId: null } }),
    ...rows.map(e => removeUpload(e.imageUrl)),
  ]);
  contentChanged('home');
  return rows;
}

const LATE = 5 * 60_000; // up to 5 min late still starts

/** Opens the event's room for `day` and tells everyone; returns the room id. */
async function openEvent(e: Document & { _id: string }, hostName: string, day: string) {
  const room = await createRoom({ id: e.hostId, fullName: hostName }, { title: e.title, description: e.description, interest: null, eventId: e._id });
  await C.events.updateOne({ _id: e._id }, { $set: { roomId: room.id, heldOn: day } });
  // Every member, the host included (their room is open and waiting). Not awaited: the caller shouldn't wait for it
  notifyAll(
    'event',
    { entityId: room.id, data: { title: e.title, eventId: e._id }, push: { title: `${e.title} is live`, body: 'Just started, tap to join' } },
    await blockedWith(e.hostId),
  ).catch(err => console.error('[event]', err));
  return room.id;
}

/** Job: open the room for every event whose start time just arrived (once per occurrence, even across nodes). */
export async function startDueEvents(now = Date.now()) {
  const due = await C.events.find({ active: true, roomId: null, hostId: { $ne: null } }).toArray();
  const hosts = await C.users
    .find({ _id: { $in: due.map(e => e.hostId) }, ...EVENT_HOST, onboardingStep: 'done' }, { projection: { fullName: 1 } })
    .toArray();
  const hostName = new Map(hosts.map(h => [h._id, h.fullName as string]));
  for (const e of due) {
    const name = hostName.get(e.hostId);
    if (!name) continue;
    const t = nextOccurrence(e as unknown as Schedule, now - LATE);
    if (t === null || t > now) continue;
    if ((await redis.set(`evstart:${e._id}:${t}`, '1', 'EX', 7200, 'NX')) !== 'OK') continue;
    await openEvent(e, name, today(t));
  }
}

const NewEvent = z
  .object({
    title: z.string().trim(),
    description: z.string().trim(),
    imageUrl: z.union([z.literal(''), UploadUrl]).default(''),
    cadence: z.enum(['daily', 'weekly']),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Pick a start time'), // India time
    weekday: z.int().min(0).max(6).nullable().default(null),
  })
  .refine(e => e.cadence !== 'weekly' || e.weekday !== null, { message: 'Pick a day', path: ['weekday'] });

export default async function events(fastify: FastifyInstance) {
  const app = typed(fastify);
  app.addHook('onRequest', requireMember);

  app.get('/events', req => upcomingEvents(req.user.id));

  // Super users schedule their own events. A daily one goes live right away; after that (and for weekly ones from the
  // start) startDueEvents opens the room at each start time
  app.post('/events', { schema: { body: NewEvent } }, async req => {
    const { title, description, cadence, time } = req.body;
    const weekday = cadence === 'weekly' ? req.body.weekday : null;
    if (!(await C.users.countDocuments({ _id: req.user.id, superUser: true }, { limit: 1 }))) throw forbidden('Only super users can host events');
    if (req.body.imageUrl && !ownUpload(req.body.imageUrl, req.user.id)) throw badRequest('Upload the image first');
    await assertRoomText(title, description);
    // The reply to a create can get lost on a flaky network and the host taps Create again: don't make it twice
    if (await C.events.countDocuments({ hostId: req.user.id, title, cadence, time, weekday, deletedAt: null }, { limit: 1 }))
      throw conflict('You already have this event. If it is over for today, it opens again at its next start time');
    await limit(`event:${req.user.id}`, 10, 86400, 'You can create 10 events a day');
    const day = cadence === 'daily' ? today() : null; // this is today's session: the job leaves it alone until tomorrow
    const event = {
      _id: uuid7(), ...req.body, weekday, date: null, active: true, hostId: req.user.id, roomId: null, heldOn: day, rsvps: 0, createdAt: new Date(),
    };
    await C.events.insertOne(event);
    const roomId = day && (await openEvent(event, req.user.fullName, day));
    contentChanged('home');
    return { id: event._id, roomId };
  });

  // Hosts cancel their own events (also after losing the super user role). Gone from the app; the admin keeps it as history
  app.delete('/events/:id', { schema: { params: IdParam } }, async req => {
    const r = await C.events.updateOne(
      { _id: req.params.id, hostId: req.user.id, deletedAt: null },
      { $set: { active: false, deletedAt: new Date() } },
    );
    if (!r.modifiedCount) throw notFound('Event not found');
    await C.eventRsvps.deleteMany({ eventId: req.params.id });
    contentChanged('home');
    return { ok: true };
  });

  app.put('/events/:id/rsvp', { schema: { params: IdParam } }, async req => {
    if (!(await C.events.findOne({ _id: req.params.id, active: true }, { projection: { _id: 1 } }))) throw notFound('Event not found');
    const r = await C.eventRsvps.updateOne(
      { _id: `${req.params.id}:${req.user.id}` },
      { $setOnInsert: { eventId: req.params.id, userId: req.user.id } },
      { upsert: true },
    );
    if (r.upsertedCount) await C.events.updateOne({ _id: req.params.id }, { $inc: { rsvps: 1 } });
    return { rsvpd: true };
  });

  app.delete('/events/:id/rsvp', { schema: { params: IdParam } }, async req => {
    const r = await C.eventRsvps.deleteOne({ _id: `${req.params.id}:${req.user.id}` });
    if (r.deletedCount) await C.events.updateOne({ _id: req.params.id, rsvps: { $gt: 0 } }, { $inc: { rsvps: -1 } });
    return { rsvpd: false };
  });
}
