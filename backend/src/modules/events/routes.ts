import type { FastifyInstance } from 'fastify';
import { C } from '../../lib/db.ts';
import { redis } from '../../lib/redis.ts';
import { notFound } from '../../lib/errors.ts';
import { requireMember } from '../../lib/auth.ts';
import { cards, IdParam, typed } from '../../lib/util.ts';
import { createRoom } from '../rooms/service.ts';
import { notify } from '../notifications/service.ts';

const IST = 5.5 * 3600_000;
type Schedule = { cadence: string; time: string; weekday: number | null; date: string | null };

/** First start time (epoch ms) at or after `from`. Event times are India wall-clock. */
export function nextOccurrence(e: Schedule, from = Date.now()) {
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

export async function upcomingEvents(me: string) {
  const rows = await C.events.find({ active: true }, { sort: { time: 1 } }).toArray();
  const [host, rsvpd] = await Promise.all([
    cards(rows.map(e => e.hostId)),
    C.eventRsvps.distinct('eventId', { userId: me, eventId: { $in: rows.map(e => e._id) } }),
  ]);
  return rows
    .map(e => ({
      id: e._id, title: e.title, description: e.description, imageUrl: e.imageUrl, cadence: e.cadence, time: e.time, weekday: e.weekday, date: e.date,
      rsvps: e.rsvps, roomId: e.roomId, rsvpd: rsvpd.includes(e._id), host: e.hostId ? host(e.hostId) : null,
      live: !!e.roomId, nextAt: (t => (t ? new Date(t).toISOString() : null))(nextOccurrence(e as unknown as Schedule)),
    }))
    .filter(e => e.live || e.nextAt);
}

/** Job: open the room for every event whose start time just arrived (once per occurrence, even across nodes). */
export async function startDueEvents(now = Date.now()) {
  const due = await C.events.find({ active: true, roomId: null, hostId: { $ne: null } }).toArray();
  const hosts = await C.users
    .find({ _id: { $in: due.map(e => e.hostId) }, status: 'active', onboardingStep: 'done' }, { projection: { fullName: 1 } })
    .toArray();
  const hostName = new Map(hosts.map(h => [h._id, h.fullName as string]));
  for (const e of due) {
    const name = hostName.get(e.hostId);
    if (!name) continue;
    const t = nextOccurrence(e as unknown as Schedule, now - 5 * 60_000); // up to 5 min late still starts
    if (t === null || t > now) continue;
    if ((await redis.set(`evstart:${e._id}:${t}`, '1', 'EX', 7200, 'NX')) !== 'OK') continue;
    const room = await createRoom({ id: e.hostId, fullName: name }, { title: e.title, description: e.description, interest: null, eventId: e._id });
    await C.events.updateOne({ _id: e._id }, { $set: { roomId: room.id } });
    const going = await C.eventRsvps.distinct('userId', { eventId: e._id });
    await notify(going, 'event', {
      entityId: room.id,
      data: { title: e.title, eventId: e._id },
      push: { title: `${e.title} is live`, body: 'Your event just started, tap to join' },
    });
  }
}

export default async function events(fastify: FastifyInstance) {
  const app = typed(fastify);
  app.addHook('onRequest', requireMember);

  app.get('/events', req => upcomingEvents(req.user.id));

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
