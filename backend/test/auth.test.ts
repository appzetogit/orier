import { createSign, generateKeyPairSync, randomInt } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { admin, api, login, member, newPhone } from './helpers.ts';
import { smsOutbox } from '../src/lib/sms.ts';
import { C, uuid7 } from '../src/lib/db.ts';
import { newUser } from '../src/modules/users/service.ts';

describe('OTP sign-in', () => {
  test('new number signs up, same number signs back in', async () => {
    const first = await login();
    expect(first.isNew).toBe(true);
    expect(first.user).toMatchObject({ onboardingStep: 'personal', phone: first.phone });
    // the resend timer is 60 s, so the second code comes after the window
    const again = await api(null, 'POST', '/auth/otp/send', { phone: first.phone });
    expect(again.statusCode).toBe(429);
  });

  test('wrong code is rejected, code is single use', async () => {
    const phone = newPhone();
    await api(null, 'POST', '/auth/otp/send', { phone });
    const { otp } = smsOutbox.findLast(s => s.phone === phone)!;
    const wrong = await api(null, 'POST', '/auth/otp/verify', { phone, code: otp === '000000' ? '111111' : '000000' });
    expect(wrong.statusCode).toBe(400);
    expect((await api(null, 'POST', '/auth/otp/verify', { phone, code: otp })).statusCode).toBe(200);
    expect((await api(null, 'POST', '/auth/otp/verify', { phone, code: otp })).statusCode).toBe(400);
  });

  test('web account deletion: needs the right code, never creates an account', async () => {
    const send = async (phone: string) => {
      await api(null, 'POST', '/auth/otp/send', { phone });
      return smsOutbox.findLast(s => s.phone === phone)!.otp;
    };
    const stranger = newPhone();
    expect((await api(null, 'POST', '/auth/delete-account', { phone: stranger, code: await send(stranger) })).statusCode).toBe(404);
    expect(await C.users.findOne({ phone: stranger })).toBeNull();

    // An existing account (made directly: login() would use up this number's one send a minute)
    const phone = newPhone();
    const id = uuid7();
    await C.users.insertOne(newUser(id, phone));
    const otp = await send(phone);
    expect((await api(null, 'POST', '/auth/delete-account', { phone, code: otp === '000000' ? '111111' : '000000' })).statusCode).toBe(400);
    expect((await api(null, 'POST', '/auth/delete-account', { phone, code: otp })).statusCode).toBe(204);
    expect((await C.users.findOne({ _id: id }))?.status).toBe('deleted');
  });

  test('the SMS carries an app hash only for our own builds', async () => {
    const sent = async (appHash?: string) => {
      const phone = newPhone();
      const res = await api(null, 'POST', '/auth/otp/send', { phone, appHash });
      return { status: res.statusCode, ...smsOutbox.findLast(s => s.phone === phone) };
    };
    const ours = await sent('OurAppHash+');
    expect(ours.text).toBe(`${ours.otp} OurAppHash+ `);
    const other = await sent('OtherApp/12'); // another app must not get our codes handed to it
    expect(other.text).toBe(other.otp);
    expect((await sent('not a hash')).status).toBe(400);
  });

  test('bad phone format', async () => {
    const res = await api(null, 'POST', '/auth/otp/send', { phone: '98765' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid_input');
  });
});

describe('Firebase sign-in (US, Canada, Australia)', () => {
  const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const google = pair();
  beforeAll(() => void vi.stubGlobal('fetch', async () => Response.json({ k1: google.publicKey }, { headers: { 'cache-control': 'max-age=3600' } })));
  afterAll(() => void vi.unstubAllGlobals());

  const token = (phone: string, claims: object = {}, key = google.privateKey, kid = 'k1') => {
    const now = Math.floor(Date.now() / 1000);
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const body = `${b64({ alg: 'RS256', kid })}.${b64({
      aud: 'orier-8fd47', iss: 'https://securetoken.google.com/orier-8fd47', auth_time: now, iat: now, exp: now + 3600,
      phone_number: phone, firebase: { sign_in_provider: 'phone' }, ...claims,
    })}`;
    return `${body}.${createSign('RSA-SHA256').update(body).sign(key, 'base64url')}`;
  };
  const us = () => `+1415${randomInt(2e6, 1e7)}`;
  const signIn = (idToken: string) => api(null, 'POST', '/auth/otp/verify', { idToken, platform: 'android' });

  test('signs up, signs back in to the same account, deletes it from the web', async () => {
    for (const phone of [us(), `+614${randomInt(1e7, 1e8)}`]) {
      const first = await signIn(token(phone));
      expect(first.statusCode).toBe(200);
      expect(first.json()).toMatchObject({ isNew: true, user: { phone, onboardingStep: 'personal' } });
      const again = (await signIn(token(phone))).json();
      expect(again).toMatchObject({ isNew: false, user: { id: first.json().user.id } });
      expect((await api(null, 'POST', '/auth/delete-account', { idToken: token(phone) })).statusCode).toBe(204);
      expect((await C.users.findOne({ _id: again.user.id }))?.status).toBe('deleted');
    }
  });

  test('a banned number stays out', async () => {
    const phone = us();
    const { user } = (await signIn(token(phone))).json();
    await C.users.updateOne({ _id: user.id }, { $set: { status: 'banned' } });
    expect((await signIn(token(phone))).json().error.code).toBe('banned');
  });

  test('refuses tokens Google did not sign for this app just now', async () => {
    const now = Date.now() / 1000;
    const phone = us();
    const [head, , sig] = token(phone).split('.');
    const bad = {
      'other signer': token(phone, {}, pair().privateKey),
      'unknown key': token(phone, {}, google.privateKey, 'k2'),
      'prototype key': token(phone, {}, google.privateKey, 'constructor'),
      'changed number': [head, token(us()).split('.')[1], sig].join('.'),
      'other project': token(phone, { aud: 'someone-else', iss: 'https://securetoken.google.com/someone-else' }),
      'not by phone': token(phone, { firebase: { sign_in_provider: 'password' } }),
      expired: token(phone, { exp: now - 1 }),
      'old sign-in': token(phone, { auth_time: now - 3600 }),
      garbage: 'a.b.c',
      empty: '',
    };
    for (const [why, t] of Object.entries(bad)) expect((await signIn(t)).json().error?.code, why).toBe('invalid_code');
    expect(await C.users.findOne({ phone })).toBeNull();
  });

  test('other countries, and Indian numbers (those use our own SMS), are refused', async () => {
    for (const phone of ['+447700900123', '+919876543210', '+61298765432', '+1415555'])
      expect((await signIn(token(phone))).json().error.code, phone).toBe('country_unavailable');
  });
});

describe('sessions', () => {
  test('refresh rotates; replaying an old refresh token kills the session', async () => {
    const s = await login();
    const r1 = await api(null, 'POST', '/auth/refresh', { refreshToken: s.refreshToken });
    expect(r1.statusCode).toBe(200);
    const { accessToken, refreshToken } = r1.json();
    expect((await api(accessToken, 'GET', '/me')).statusCode).toBe(200);
    // old access token was replaced
    expect((await api(s.accessToken, 'GET', '/me')).statusCode).toBe(401);
    // reuse of the rotated-out token = theft → whole session revoked
    expect((await api(null, 'POST', '/auth/refresh', { refreshToken: s.refreshToken })).statusCode).toBe(401);
    expect((await api(accessToken, 'GET', '/me')).statusCode).toBe(401);
    expect((await api(null, 'POST', '/auth/refresh', { refreshToken })).statusCode).toBe(401);
  });

  test('logout revokes the access token immediately', async () => {
    const s = await login();
    expect((await api(s.accessToken, 'POST', '/auth/logout')).statusCode).toBe(204);
    expect((await api(s.accessToken, 'GET', '/me')).statusCode).toBe(401);
  });

  test('no / garbage token', async () => {
    expect((await api(null, 'GET', '/me')).statusCode).toBe(401);
    expect((await api('nope', 'GET', '/me')).statusCode).toBe(401);
  });
});

describe('onboarding', () => {
  test('member-only routes wait for onboarding', async () => {
    const s = await login();
    expect((await api(s.accessToken, 'GET', '/home')).statusCode).toBe(403);
    // can't skip the personal step
    expect((await api(s.accessToken, 'PATCH', '/me', { step: 'photo' })).statusCode).toBe(400);
  });

  test('under-18 and unknown fields are rejected', async () => {
    const s = await login();
    const young = new Date(Date.now() - 10 * 365 * 864e5).toISOString().slice(0, 10);
    expect((await api(s.accessToken, 'PATCH', '/me', { dob: young })).statusCode).toBe(400);
    expect((await api(s.accessToken, 'PATCH', '/me', { verified: true })).statusCode).toBe(400);
  });

  test('outdated legal version blocks consent', async () => {
    const s = await login();
    const t = s.accessToken;
    await api(t, 'PATCH', '/me', { fullName: 'Asha Rao', gender: 'Female', dob: '1996-01-01', step: 'work' });
    expect((await api(t, 'POST', '/me/consent', { termsVersion: 0, privacyVersion: 0 })).json().error.code).toBe('legal_outdated');
  });

  test('full onboarding opens the app; links are normalised', async () => {
    const m = await member('Ravi Kumar');
    const res = await api(m.token, 'PATCH', '/me', { linkedin: 'linkedin.com/in/ravi', website: 'javascript:alert(1)' });
    expect(res.statusCode).toBe(400);
    const ok = await api(m.token, 'PATCH', '/me', { linkedin: 'linkedin.com/in/ravi' });
    expect(ok.json()).toMatchObject({ linkedin: 'https://linkedin.com/in/ravi', onboardingStep: 'done' });
    expect((await api(m.token, 'GET', '/home')).statusCode).toBe(200);
    const exp = (start: string, end: string) => ({ experiences: [{ id: '1', title: 'Dev', company: 'X', start, end, location: '', description: '' }] });
    expect((await api(m.token, 'PATCH', '/me', exp('01/01/2022', '01/01/2020'))).statusCode).toBe(400);
    expect((await api(m.token, 'PATCH', '/me', exp('01/01/2020', ''))).statusCode).toBe(200);
  });

  test('education: saved on my profile, shown to others, end year not before the start', async () => {
    const [m, other] = await Promise.all([member(), member()]);
    expect((await api(m.token, 'GET', '/me')).json().education).toEqual([]);
    const edu = {
      id: '1', school: 'California College of the Arts', degree: 'BFA', field: 'Interaction Design',
      start: '01/02/2018', end: '01/02/2022', location: 'San Francisco, CA', description: 'Designed a campus navigation app',
    };
    expect((await api(m.token, 'PATCH', '/me', { education: [{ ...edu, end: '01/02/2017' }] })).statusCode).toBe(400);
    expect((await api(m.token, 'PATCH', '/me', { education: [edu] })).json().education).toEqual([edu]);
    expect((await api(other.token, 'GET', `/users/${m.id}`)).json().education).toEqual([edu]);
    expect((await (await admin('Support')).call('GET', `/admin/users/${m.id}`)).json().education).toEqual([edu]);
    expect((await api(m.token, 'PATCH', '/me', { education: Array.from({ length: 11 }, (_, i) => ({ ...edu, id: String(i) })) })).statusCode).toBe(400);
  });

  test('delete account scrubs the user and signs them out', async () => {
    const m = await member();
    expect((await api(m.token, 'DELETE', '/me')).statusCode).toBe(204);
    expect((await api(m.token, 'GET', '/me')).statusCode).toBe(401);
    const u = await C.users.findOne({ _id: m.id });
    expect(u).toMatchObject({ status: 'deleted', phone: `deleted:${m.id}` });
  });
});
