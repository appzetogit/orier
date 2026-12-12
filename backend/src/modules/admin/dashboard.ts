import type { FastifyInstance } from 'fastify';
import { C } from '../../lib/db.ts';
import { redis } from '../../lib/redis.ts';
import { requireAdmin } from '../../lib/auth.ts';
import { today } from '../../lib/util.ts';
import { liveRooms, stageOf } from '../rooms/service.ts';

/** Today's numbers straight from the Redis counters (dailyStats only has finished days + the last 5-min flush). */
export async function todayStats(date = today()) {
  const [signups, rooms, messages, dau, phones] = await Promise.all([
    redis.get(`c:${date}:signups`),
    redis.get(`c:${date}:rooms`),
    redis.get(`c:${date}:messages`),
    redis.pfcount(`hll:${date}:dau`),
    redis.pfcount(`hll:${date}:phones`),
  ]);
  return { date, signups: Number(signups), rooms: Number(rooms), messages: Number(messages), dau, phones };
}

/** [{ name, value }] counts of `field`, biggest first. */
const countBy = (field: string) => [
  { $group: { _id: `$${field}`, value: { $sum: 1 } } },
  { $sort: { value: -1 } },
  { $project: { _id: 0, name: '$_id', value: 1 } },
];

/** Slow-moving aggregates, recomputed at most once a minute across all nodes. */
async function aggregates() {
  const hit = await redis.get('dash:agg');
  if (hit) return JSON.parse(hit);
  const [daily, byReason, byCity, onboarded, verified] = await Promise.all([
    C.dailyStats
      .find({ _id: { $gte: today(Date.now() - 29 * 864e5), $lt: today() } }, { sort: { _id: 1 } })
      .map(d => ({ date: d._id, signups: d.signups, dau: d.dau, rooms: d.rooms, messages: d.messages }))
      .toArray(),
    C.reports.aggregate([{ $match: { createdAt: { $gt: new Date(Date.now() - 30 * 864e5) } } }, ...countBy('reason')]).toArray(),
    C.users.aggregate([{ $match: { onboardingStep: 'done', status: 'active', location: { $nin: ['', null] } } }, ...countBy('location'), { $limit: 6 }]).toArray(),
    C.users.countDocuments({ status: { $ne: 'deleted' }, onboardingStep: 'done' }),
    C.users.countDocuments({ status: { $ne: 'deleted' }, verified: true }),
  ]);
  const agg = { daily, byReason, byCity, onboarded, verified };
  await redis.set('dash:agg', JSON.stringify(agg), 'EX', 60);
  return agg;
}

export default async function adminDashboard(app: FastifyInstance) {
  app.get('/admin/dashboard', { onRequest: requireAdmin() }, async () => {
    const [agg, now, series, activity, rooms, liveCount, openReports] = await Promise.all([
      aggregates(),
      todayStats(),
      redis.lrange('series', 0, -1),
      redis.lrange('activity', 0, 49),
      liveRooms(undefined, 6),
      C.rooms.countDocuments({ status: 'live' }),
      C.reports.countDocuments({ status: 'open' }),
    ]);
    const stages = await Promise.all(rooms.map(r => stageOf(r.id)));
    return {
      ...agg,
      daily: [...agg.daily, now],
      series: series.map(s => JSON.parse(s)),
      activity: activity.map(a => JSON.parse(a)),
      liveRooms: rooms.map((r, i) => ({ ...r, stage: stages[i] })),
      liveCount,
      openReports,
    };
  });
}
