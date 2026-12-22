import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../../config.ts';
import { C, uuid7 } from '../../lib/db.ts';
import { redis } from '../../lib/redis.ts';
import { AppError, badRequest, forbidden, notFound, tooMany } from '../../lib/errors.ts';
import { limit, today, typed } from '../../lib/util.ts';
import { sendOtp } from '../../lib/sms.ts';
import { phoneFromFirebase } from '../../lib/firebase.ts';
import { getSettings } from '../../lib/settings.ts';
import { createSession, refreshSession, requireUser, revokeSession } from '../../lib/auth.ts';
import { activity } from '../admin/log.ts';
import { meById } from '../me/routes.ts';
import { deleteAccount, newUser } from '../users/service.ts';

// Our own SMS reach India only; the other countries get theirs from Firebase and bring its ID token
const Phone = z.string().regex(/^\+91[6-9]\d{9}$/, 'Enter a valid Indian mobile number');
const OTP_TTL = 300;
const hmac = (phone: string, code: string) => createHmac('sha256', config.OTP_SECRET).update(`${phone}:${code}`).digest();

/** Uses up the phone's code; wrong codes count toward the caps (5 per code, 10 an hour). */
async function checkCode(phone: string, code: string) {
  if (Number(await redis.get(`otp:f:${phone}`)) >= 10) throw tooMany('Too many wrong codes, try again in an hour');
  const stored = await redis.get(`otp:${phone}`);
  const ok = !!stored && timingSafeEqual(Buffer.from(stored, 'base64'), hmac(phone, code));
  if (!ok) {
    const [, , [, tries]] = (await redis.multi().incr(`otp:f:${phone}`).expire(`otp:f:${phone}`, 3600).incr(`otp:t:${phone}`).exec()) as [unknown, unknown, [null, number]];
    if (tries >= 5) await redis.del(`otp:${phone}`); // 5 tries per code, then a new code is needed
    throw badRequest(stored ? 'That code is wrong' : 'Code expired, ask for a new one', 'invalid_code');
  }
  await redis.del(`otp:${phone}`, `otp:t:${phone}`);
}

// US and Canada (+1), Australian mobiles. Which countries get an SMS at all is Firebase's "SMS region policy"
const ABROAD = /^\+(1[2-9]\d{2}[2-9]\d{6}|614\d{8})$/;
const platform = z.enum(['android', 'ios']).optional();
/** Proof that the caller holds a number: our SMS code (India) or a Firebase ID token (abroad). */
const Proof = z.union([
  z.object({ phone: Phone, code: z.string().regex(/^\d{6}$/), platform }),
  z.object({ idToken: z.string().max(4096), platform }),
]);
async function provenPhone(proof: z.infer<typeof Proof>) {
  if ('code' in proof) {
    await checkCode(proof.phone, proof.code);
    return proof.phone;
  }
  const phone = await phoneFromFirebase(proof.idToken);
  if (!ABROAD.test(phone)) throw badRequest('Orier is not available in this country yet', 'country_unavailable');
  await redis.pfadd(`hll:${today()}:phones`, phone);
  return phone;
}

export default async function auth(fastify: FastifyInstance) {
  const app = typed(fastify);

  const SendOtp = z.object({ phone: Phone, appHash: z.string().regex(/^[A-Za-z0-9+/]{11}$/).optional() });
  app.post('/auth/otp/send', { schema: { body: SendOtp } }, async (req, reply) => {
    const { phone, appHash } = req.body;
    const [fixedPhone, fixedCode] = config.FIXED_OTP?.split(':') ?? [];
    // Send caps stop SMS-pumping fraud, so the fixed number (no SMS) skips them; wrong-code caps in verify still apply
    if (phone !== fixedPhone) {
      await limit(`otp:m:${phone}`, 1, 60, 'Wait a minute before asking for another code');
      await limit(`otp:h:${phone}`, 5, 3600);
      await limit(`otp:d:${phone}`, 10, 86400);
      await limit(`otp:ip:${req.ip}`, 100, 3600); // per-IP stays loose: Indian carriers put thousands of phones behind one IP
    }
    // ponytail: no SMS_URL = fixed code 123456 so anyone can sign in as any number; set SMS_URL before launch
    const code = phone === fixedPhone ? fixedCode : config.SMS_URL || config.isTest ? String(randomInt(0, 1_000_000)).padStart(6, '0') : '123456';
    await redis.multi().set(`otp:${phone}`, hmac(phone, code).toString('base64'), 'EX', OTP_TTL).del(`otp:t:${phone}`).pfadd(`hll:${today()}:phones`, phone).exec();
    if (phone !== fixedPhone) await sendOtp(phone, code, appHash);
    return reply.code(204).send();
  });

  app.post(
    '/auth/otp/verify',
    { schema: { body: Proof } },
    async req => {
      const { platform } = req.body;
      const phone = await provenPhone(req.body);

      const fields = { projection: { status: 1, suspendedUntil: 1 } };
      let user = await C.users.findOne({ phone }, fields);
      const isNew = !user;
      if (!user) {
        if (!(await getSettings()).signupsOpen) throw forbidden('New sign-ups are paused right now');
        // Upsert on the unique phone: two verifies racing still make one account
        user = await C.users.findOneAndUpdate({ phone }, { $setOnInsert: newUser(uuid7(), phone) }, { upsert: true, returnDocument: 'after', ...fields });
        await redis.multi().incr(`c:${today()}:signups`).expire(`c:${today()}:signups`, 3 * 86400).exec();
        await activity('signup', `New signup ${phone.slice(0, 3)}••••${phone.slice(-2)}`, `/admin/users/${user!._id}`);
      }
      if (user!.status === 'banned') throw new AppError(403, 'banned', 'This account has been banned');
      if (user!.status === 'suspended') {
        if (new Date(user!.suspendedUntil) > new Date())
          throw new AppError(403, 'suspended', `This account is suspended until ${new Date(user!.suspendedUntil).toDateString()}`);
        await C.users.updateOne({ _id: user!._id }, { $set: { status: 'active', statusReason: null, suspendedUntil: null } });
      }
      return { ...(await createSession(user!._id, platform ?? null)), isNew, user: await meById(user!._id) };
    },
  );

  // Web account deletion (orier.app/delete-account, the link Play asks for): same as Settings > Delete account, without the app
  app.post('/auth/delete-account', { schema: { body: Proof } }, async (req, reply) => {
    const phone = await provenPhone(req.body);
    const user = await C.users.findOne({ phone }, { projection: { status: 1 } });
    if (!user) throw notFound('There is no Orier account with this number');
    if (user.status === 'banned') throw new AppError(403, 'banned', 'This account has been banned. Write to support to have it deleted');
    await deleteAccount(user._id);
    return reply.code(204).send();
  });

  // No per-IP cap of its own: a refresh token can't be guessed, and phones sharing a carrier or office IP refresh every
  // 15 min each, so a small cap here failed them all (the global per-IP limit still applies)
  app.post('/auth/refresh', { schema: { body: z.object({ refreshToken: z.string().min(20).max(100) }) } }, async req =>
    refreshSession(req.body.refreshToken),
  );

  app.post('/auth/logout', { onRequest: requireUser }, async (req, reply) => {
    await revokeSession(req.sessionId);
    return reply.code(204).send();
  });
}
