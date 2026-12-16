import { createHash, randomBytes } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { config } from '../config.ts';
import { C, uuid7 } from './db.ts';
import { redis } from './redis.ts';
import { forbidden, unauthorized } from './errors.ts';
import { today } from './util.ts';
import { disconnectSession } from './realtime.ts';

export type AuthUser = { id: string; fullName: string; avatarUrl: string | null; status: string; onboardingStep: string };
export type AdminRole = 'Owner' | 'Moderator' | 'Support';
export type AdminUser = { id: string; name: string; email: string; role: AdminRole };

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser;
    sessionId: string;
    admin: AdminUser;
  }
}

export const sha = (t: string) => createHash('sha256').update(t).digest('base64url');
export const newToken = () => randomBytes(32).toString('base64url');
const ACCESS_TTL = 15 * 60;

// Opaque access tokens in Redis (not JWTs): revoking a session takes effect on the very next request.
// at:<hash> → "userId:sessionId";  sa:<sessionId> → hash of that session's current access token.
async function issueAccess(userId: string, sessionId: string) {
  const token = newToken();
  const h = sha(token);
  const res = await redis.multi().set(`at:${h}`, `${userId}:${sessionId}`, 'EX', ACCESS_TTL).getset(`sa:${sessionId}`, h).expire(`sa:${sessionId}`, ACCESS_TTL).exec();
  const old = res?.[1]?.[1] as string | null;
  if (old) await redis.del(`at:${old}`);
  return { accessToken: token, expiresIn: ACCESS_TTL };
}

export async function createSession(userId: string, platform: string | null) {
  const refreshToken = newToken();
  const id = uuid7();
  const now = new Date();
  await C.sessions.insertOne({ _id: id, userId, refreshHash: sha(refreshToken), prevHash: null, platform, pushToken: null, createdAt: now, lastUsedAt: now, revokedAt: null });
  return { ...(await issueAccess(userId, id)), refreshToken };
}

/** Rotates the refresh token. A token that was already rotated out means it leaked: kill that session. */
export async function refreshSession(refreshToken: string) {
  const h = sha(refreshToken);
  const next = newToken();
  const s = await C.sessions.findOneAndUpdate(
    { refreshHash: h, revokedAt: null },
    { $set: { refreshHash: sha(next), prevHash: h, lastUsedAt: new Date() } },
    { projection: { userId: 1 } },
  );
  if (!s) {
    const stolen = await C.sessions.findOne({ prevHash: h, revokedAt: null }, { projection: { _id: 1 } });
    if (stolen) await revokeSession(stolen._id);
    throw unauthorized();
  }
  return { ...(await issueAccess(s.userId, s._id)), refreshToken: next };
}

export async function revokeSession(sessionId: string) {
  await C.sessions.updateOne({ _id: sessionId, revokedAt: null }, { $set: { revokedAt: new Date(), pushToken: null } });
  const h = await redis.get(`sa:${sessionId}`);
  await redis.del(`sa:${sessionId}`, ...(h ? [`at:${h}`] : []));
  disconnectSession(sessionId);
}

/** Ban, suspend, delete: sign the user out everywhere, right now. */
export async function revokeUser(userId: string) {
  const rows = await C.sessions.find({ userId, revokedAt: null }, { projection: { _id: 1 } }).toArray();
  await Promise.all(rows.map(r => revokeSession(r._id)));
}

export async function verifyAccess(token: unknown) {
  if (typeof token !== 'string' || !token) return null;
  const v = await redis.get(`at:${sha(token)}`);
  if (!v) return null;
  const [userId, sessionId] = v.split(':') as [string, string];
  return { userId, sessionId };
}

/** DAU + last-active, at most one DB write per user per 5 min. */
function trackActive(userId: string) {
  redis.pfadd(`hll:${today()}:dau`, userId).catch(() => {});
  redis
    .set(`la:${userId}`, '1', 'EX', 300, 'NX')
    .then(ok => ok && C.users.updateOne({ _id: userId }, { $set: { lastActiveAt: new Date() } }))
    .catch(() => {});
}

export async function requireUser(req: FastifyRequest) {
  const s = await verifyAccess(req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]);
  if (!s) throw unauthorized();
  const u = await C.users.findOne({ _id: s.userId }, { projection: { fullName: 1, avatarUrl: 1, status: 1, onboardingStep: 1 } });
  if (!u || u.status !== 'active') throw unauthorized();
  req.user = { id: u._id, fullName: u.fullName, avatarUrl: u.avatarUrl ?? null, status: u.status, onboardingStep: u.onboardingStep };
  req.sessionId = s.sessionId;
  trackActive(u._id);
}

/** Signed in and finished onboarding. */
export async function requireMember(req: FastifyRequest) {
  await requireUser(req);
  if (req.user.onboardingStep !== 'done') throw forbidden('Finish setting up your profile first');
}

export const ADMIN_COOKIE = 'orier_admin';
export const ADMIN_TTL = 12 * 3600;

export async function adminFromToken(token: string | undefined) {
  const id = token && (await redis.get(`adm:${sha(token)}`));
  if (!id) return null;
  const a = await C.admins.findOne({ _id: id, disabled: { $ne: true } }, { projection: { name: 1, email: 1, role: 1 } });
  if (!a) return null;
  redis.expire(`adm:${sha(token!)}`, ADMIN_TTL).catch(() => {}); // sliding session
  return { id: a._id, name: a.name, email: a.email, role: a.role } as AdminUser;
}

/** Admin cookie session + role check. Writes must come from our own web origin (CSRF guard on top of SameSite=Strict). */
export const requireAdmin =
  (...roles: AdminRole[]) =>
  async (req: FastifyRequest) => {
    const a = await adminFromToken(req.cookies[ADMIN_COOKIE]);
    if (!a) throw unauthorized();
    if (req.method !== 'GET' && !config.CORS_ORIGINS.includes(req.headers.origin ?? '')) throw forbidden('Request origin not allowed');
    if (roles.length && !roles.includes(a.role)) throw forbidden('Your admin role can’t do this');
    req.admin = a;
  };
