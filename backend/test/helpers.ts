import { randomInt } from 'node:crypto';
import { afterAll, expect } from 'vitest';
import { buildApp } from '../src/app.ts';
import { config } from '../src/config.ts';
import { C, uuid7 } from '../src/lib/db.ts';
import { hashPassword } from '../src/lib/password.ts';
import { smsOutbox } from '../src/lib/sms.ts';

export const app = await buildApp();
afterAll(() => app.close());

const ORIGIN = config.CORS_ORIGINS[0]!;
// Every call from its own IP, so per-IP limits (OTP 20/h) only trip in the tests that aim for them
const ip = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export function api(token: string | null, method: Method, url: string, body?: object, headers: Record<string, string> = {}) {
  return app.inject({
    method,
    url: `/v1${url}`,
    remoteAddress: ip(),
    ...(body && { payload: body }),
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...headers },
  });
}

export const newPhone = () => `+91${randomInt(6e9, 1e10)}`;

export async function login(phone = newPhone()) {
  expect((await api(null, 'POST', '/auth/otp/send', { phone })).statusCode).toBe(204);
  const { otp } = smsOutbox.findLast(s => s.phone === phone)!;
  const res = await api(null, 'POST', '/auth/otp/verify', { phone, code: otp, platform: 'android' });
  expect(res.statusCode).toBe(200);
  return { phone, ...(res.json() as { accessToken: string; refreshToken: string; isNew: boolean; user: { id: string } }) };
}

/** A signed-up user who finished onboarding. */
export async function member(name = `Member ${randomInt(1e6)}`, location = 'Mumbai') {
  const s = await login();
  const t = s.accessToken;
  const steps = [
    { fullName: name, gender: 'Male', dob: '1995-04-12', step: 'work' },
    { position: 'Product Designer', company: 'Acme', location, step: 'photo' },
    { avatarUrl: `${config.PUBLIC_URL}/uploads/avatar/${s.user.id}_test.webp`, step: 'terms' },
  ];
  for (const body of steps) expect((await api(t, 'PATCH', '/me', body)).statusCode).toBe(200);
  const { legal } = (await api(t, 'GET', '/config')).json();
  expect((await api(t, 'POST', '/me/consent', { termsVersion: legal.terms, privacyVersion: legal.privacy })).statusCode).toBe(200);
  return { token: t, refreshToken: s.refreshToken, id: s.user.id, phone: s.phone, name };
}

/** Admin session cookie (admins are created by the CLI, so straight into the DB here). */
export async function admin(role: 'Owner' | 'Moderator' | 'Support' = 'Owner') {
  const email = `${role.toLowerCase()}${randomInt(1e6)}@orier.test`;
  const password = 'correct horse battery';
  await C.admins.insertOne({ _id: uuid7(), name: `${role} Admin`, email, emailLower: email, passwordHash: await hashPassword(password), role, disabled: false });
  const res = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', payload: { email, password }, headers: { origin: ORIGIN } });
  expect(res.statusCode).toBe(200);
  const cookie = res.cookies.find(c => c.name === 'orier_admin')!;
  const call = (method: Method, url: string, body?: object) =>
    app.inject({ method, url: `/v1${url}`, ...(body && { payload: body }), headers: { cookie: `orier_admin=${cookie.value}`, origin: ORIGIN } });
  return { email, password, cookie, call };
}
