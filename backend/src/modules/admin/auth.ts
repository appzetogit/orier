import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../../config.ts';
import { C } from '../../lib/db.ts';
import { redis } from '../../lib/redis.ts';
import { badRequest, unauthorized } from '../../lib/errors.ts';
import { ADMIN_COOKIE, ADMIN_TTL, newToken, requireAdmin, sha } from '../../lib/auth.ts';
import { DUMMY_HASH, hashPassword, verifyPassword } from '../../lib/password.ts';
import { limit, typed } from '../../lib/util.ts';
import { audit } from './log.ts';

export default async function adminAuth(fastify: FastifyInstance) {
  const app = typed(fastify);

  app.post('/admin/auth/login', { schema: { body: z.object({ email: z.email(), password: z.string().min(1).max(200) }) } }, async (req, reply) => {
    const email = req.body.email.toLowerCase();
    await limit(`alogin:${req.ip}:${email}`, 5, 900, 'Too many attempts, try again in 15 minutes');
    // And across all IPs: guesses spread over many machines get 30 an hour per admin, not 5 per machine
    await limit(`alogin:${email}`, 30, 3600, 'Too many attempts on this account, try again in an hour');
    const a = await C.admins.findOne({ emailLower: email, disabled: { $ne: true } });
    const ok = await verifyPassword(req.body.password, a?.passwordHash ?? DUMMY_HASH);
    if (!a || !ok) throw unauthorized('Wrong email or password');
    const token = newToken();
    await redis.set(`adm:${sha(token)}`, a._id, 'EX', ADMIN_TTL);
    await C.admins.updateOne({ _id: a._id }, { $set: { lastSeenAt: new Date() } });
    reply.setCookie(ADMIN_COOKIE, token, { httpOnly: true, secure: config.isProd, sameSite: 'strict', path: '/', maxAge: ADMIN_TTL });
    req.admin = { id: a._id, name: a.name, email: a.email, role: a.role };
    await audit(req, 'admin.login', 'admin', a._id, a.email);
    return req.admin;
  });

  app.post('/admin/auth/logout', { onRequest: requireAdmin() }, async (req, reply) => {
    await redis.del(`adm:${sha(req.cookies[ADMIN_COOKIE]!)}`);
    return reply.clearCookie(ADMIN_COOKIE, { path: '/' }).code(204).send();
  });

  app.get('/admin/auth/me', { onRequest: requireAdmin() }, req => req.admin);

  app.post(
    '/admin/auth/password',
    { onRequest: requireAdmin(), schema: { body: z.object({ current: z.string().max(200), next: z.string().min(10, 'New password must be at least 10 characters').max(200) }) } },
    async (req, reply) => {
      const a = await C.admins.findOne({ _id: req.admin.id }, { projection: { passwordHash: 1 } });
      if (!(await verifyPassword(req.body.current, a!.passwordHash))) throw badRequest('Current password is wrong');
      await C.admins.updateOne({ _id: req.admin.id }, { $set: { passwordHash: await hashPassword(req.body.next) } });
      await audit(req, 'admin.password', 'admin', req.admin.id, req.admin.email);
      return reply.code(204).send();
    },
  );
}
