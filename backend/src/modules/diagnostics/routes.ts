import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { C, uuid7 } from '../../lib/db.ts';
import { verifyAccess } from '../../lib/auth.ts';
import { limit, typed } from '../../lib/util.ts';

export const ISSUE_KINDS = ['crash', 'anr', 'error', 'audio', 'report'] as const;

/** Flat key → value maps: the app can add device fields without a server change, and the admin page lists whatever arrives. */
const Flat = (max: number) =>
  z
    .record(z.string().regex(/^\w{1,40}$/), z.union([z.string().max(max), z.number(), z.boolean(), z.null()]))
    .refine(o => Object.keys(o).length <= 80, 'Too many fields');

const Report = z.object({
  installId: z.uuid(),
  device: Flat(200),
  issues: z
    .array(
      z.object({
        kind: z.enum(ISSUE_KINDS),
        message: z.string().trim().min(1).max(500),
        stack: z.string().max(4000).default(''),
        context: Flat(300).default({}),
        fatal: z.boolean().default(false),
        at: z.coerce.date(),
      }),
    )
    .max(10)
    .default([]),
});

/** The same bug gets the same fingerprint: numbers and ids are masked, so "room 12 failed" and "room 31 failed" group together. */
export const fingerprint = (kind: string, message: string, stack: string) =>
  createHash('sha1')
    .update(`${kind}|${message}|${stack.split('\n').slice(0, 3).join('\n')}`.replace(/[0-9a-f]{6,}|\d+/gi, '#'))
    .digest('base64url')
    .slice(0, 16);

export default async function diagnostics(fastify: FastifyInstance) {
  const app = typed(fastify);

  // Outside the app gate on purpose: any app version, signed in or not, even in maintenance. The phones you most need to hear from are the broken ones.
  app.post('/diagnostics', { schema: { body: Report } }, async (req, reply) => {
    const { installId, device, issues } = req.body;
    await limit(`diag:${installId}`, 30, 3600, 'Too many reports from this device');
    // installId is the caller's own pick: without a per-IP cap too, one machine could fill the database with fake reports
    await limit(`diagip:${req.ip}`, 300, 3600, 'Too many reports');
    const userId = (await verifyAccess(req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]))?.userId;
    const now = new Date();
    await C.devices.updateOne(
      { _id: installId },
      {
        $set: { info: device, lastSeenAt: now, ...(userId && { userId }) },
        $setOnInsert: { firstSeenAt: now, ...(!userId && { userId: null }) },
        $inc: { issues: issues.length },
      },
      { upsert: true },
    );
    if (issues.length)
      await C.appIssues.insertMany(
        issues.map(i => ({
          _id: uuid7(), installId, userId: userId ?? null, ...i, at: i.at > now ? now : i.at,
          fingerprint: fingerprint(i.kind, i.message, i.stack), device, receivedAt: now,
        })),
      );
    return reply.code(204).send();
  });
}
