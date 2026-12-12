import { randomUUID } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { C, out, uuid7 } from '../../lib/db.ts';
import { redis } from '../../lib/redis.ts';
import { toAdmins } from '../../lib/realtime.ts';

/** Dashboard activity feed (last 50, in Redis) + live push to open admin panels. */
export async function activity(kind: 'signup' | 'onboarded' | 'room.start' | 'room.end' | 'report' | 'admin', text: string, link?: string) {
  const a = { id: randomUUID(), at: Date.now(), kind, text, link: link ?? null };
  await redis.multi().lpush('activity', JSON.stringify(a)).ltrim('activity', 0, 49).exec();
  toAdmins('activity', a);
}

/** Every admin (or automatic) moderation action, written by the server. */
export async function audit(req: FastifyRequest | null, action: string, targetType: string, targetId: string | null, label: string, detail?: string) {
  const actor = req?.admin ? `${req.admin.name} (${req.admin.role})` : 'system';
  const entry = {
    _id: uuid7(), at: new Date(), adminId: req?.admin?.id ?? null, actor, action, targetType, targetId, targetLabel: label,
    detail: detail ?? null, ip: req?.ip ?? null,
  };
  await C.audit.insertOne(entry);
  toAdmins('audit', out(entry));
  if (req?.admin) await activity('admin', `${actor}: ${action} · ${label}`);
}
