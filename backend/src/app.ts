import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { config } from './config.ts';
import { db } from './lib/db.ts';
import { redis } from './lib/redis.ts';
import { AppError, validationMessage } from './lib/errors.ts';
import { getSettings, olderThan } from './lib/settings.ts';
import { MAX_UPLOAD } from './lib/storage.ts';
import { attachRealtime, closeRealtime } from './lib/realtime.ts';
import content from './modules/content/routes.ts';
import auth from './modules/auth/routes.ts';
import me from './modules/me/routes.ts';
import users from './modules/users/routes.ts';
import social from './modules/social/routes.ts';
import rooms, { livekitWebhook } from './modules/rooms/routes.ts';
import chat from './modules/chat/routes.ts';
import notifications from './modules/notifications/routes.ts';
import events from './modules/events/routes.ts';
import diagnostics from './modules/diagnostics/routes.ts';
import adminAuth from './modules/admin/auth.ts';
import adminUsers from './modules/admin/users.ts';
import adminRooms from './modules/admin/rooms.ts';
import adminContent from './modules/admin/content.ts';
import adminDashboard from './modules/admin/dashboard.ts';
import adminDiagnostics from './modules/admin/diagnostics.ts';

/** Maintenance switch + forced update for the mobile app (admin panel and public pages stay up). */
async function appGate(req: FastifyRequest) {
  const s = await getSettings();
  if (s.maintenance) throw new AppError(503, 'maintenance', 'Orier is down for maintenance, back soon');
  const v = req.headers['x-app-version'];
  if (typeof v === 'string' && olderThan(v, s.minAppVersion)) throw new AppError(426, 'update_required', 'Please update Orier to continue');
}

export async function buildApp() {
  const app = Fastify({
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 100_000,
    logger: config.isTest ? false : { redact: ['req.headers.authorization', 'req.headers.cookie'] },
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorateRequest('user', null as never);
  app.decorateRequest('sessionId', null as never);
  app.decorateRequest('admin', null as never);

  // Uploaded images are shown by the admin panel and landing page from another origin
  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'cross-origin' } });
  // v11 defaults to GET,HEAD,POST only; the admin panel also writes with PUT/PATCH/DELETE
  await app.register(cors, { origin: config.CORS_ORIGINS, credentials: true, methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'] });
  await app.register(cookie);
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD, files: 1, fields: 5 } });
  // preHandler, so signed-in callers are limited per account, not per (shared, NATed) IP. Redis down → don't take the API down with it.
  await app.register(rateLimit, {
    hook: 'preHandler',
    max: 300,
    timeWindow: '1 minute',
    redis: config.REDIS_URL ? redis : undefined, // none = plugin's own in-memory store
    skipOnError: true,
    keyGenerator: req => req.user?.id ?? req.admin?.id ?? req.ip,
    // Anonymous, cached reads: thousands of users share one carrier IP (CGNAT) in India, so no per-IP cap here
    allowList: req => req.method === 'GET' && (req.url === '/v1/config' || req.url.startsWith('/uploads/') || req.url.startsWith('/v1/public/')),
    errorResponseBuilder: (_req, ctx) => ({ statusCode: 429, code: 'rate_limited', message: `Too many requests, retry in ${ctx.after}` }),
  });

  if (!config.isProd) {
    await app.register(swagger, { openapi: { info: { title: 'Orier API', version: '1' } }, transform: jsonSchemaTransform });
    await app.register(swaggerUi, { routePrefix: '/docs' });
  }

  // ponytail: uploads served from local disk; put a CDN in front (or swap storage.ts to S3/R2) once there's more than one box
  const uploads = resolve(config.UPLOAD_DIR);
  await mkdir(uploads, { recursive: true });
  await app.register(fastifyStatic, { root: uploads, prefix: '/uploads/', immutable: true, maxAge: '365d', index: false });

  app.setErrorHandler((err, req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err))
      return reply.code(400).send({ error: { code: 'invalid_input', message: validationMessage(err.validation[0]), details: err.validation } });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    // Our own AppErrors (e.g. 503 maintenance) are meant for the client; only unexpected 5xx get masked
    const hide = status >= 500 && !(err instanceof AppError);
    if (hide) req.log.error(err);
    const e = err as { code?: string; message: string };
    return reply.code(status).send({
      error: hide ? { code: 'internal', message: 'Something went wrong' } : { code: e.code ?? 'error', message: e.message },
    });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: { code: 'not_found', message: 'Route not found' } }));

  app.get('/health', () => ({ ok: true }));
  app.get('/ready', async (_req, reply) => {
    try {
      await Promise.all([db.command({ ping: 1 }), redis.ping()]);
      return { ok: true };
    } catch {
      return reply.code(503).send({ error: { code: 'not_ready', message: 'Database or cache unavailable' } });
    }
  });

  await app.register(
    async (v1: FastifyInstance) => {
      await v1.register(content);
      await v1.register(livekitWebhook);
      await v1.register(diagnostics);
      await v1.register(async gated => {
        gated.addHook('onRequest', appGate);
        for (const m of [auth, me, users, social, rooms, chat, notifications, events]) await gated.register(m);
      });
      for (const m of [adminAuth, adminUsers, adminRooms, adminContent, adminDashboard, adminDiagnostics]) await v1.register(m);
    },
    { prefix: '/v1' },
  );

  attachRealtime(app.server);
  app.addHook('preClose', closeRealtime);
  return app;
}
