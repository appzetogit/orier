import { describe, expect, test } from 'vitest';
import { admin, api, app, member } from './helpers.ts';
import { sendBroadcasts, tick } from '../src/jobs.ts';
import { C } from '../src/lib/db.ts';

describe('admin auth', () => {
  test('wrong password, missing cookie, foreign origin', async () => {
    const a = await admin();
    const bad = await app.inject({ method: 'POST', url: '/v1/admin/auth/login', payload: { email: a.email, password: 'wrong-password' } });
    expect(bad.statusCode).toBe(401);
    expect((await app.inject('/v1/admin/users')).statusCode).toBe(401);
    expect((await a.call('GET', '/admin/auth/me')).json()).toMatchObject({ email: a.email, role: 'Owner' });
    expect(a.cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict' });
    // CSRF guard: writes only from the admin panel's origin
    const csrf = await app.inject({
      method: 'PATCH',
      url: '/v1/admin/settings',
      payload: { maintenance: true },
      headers: { cookie: `orier_admin=${a.cookie.value}`, origin: 'https://evil.example' },
    });
    expect(csrf.statusCode).toBe(403);
    expect((await a.call('POST', '/admin/auth/logout')).statusCode).toBe(204);
    expect((await a.call('GET', '/admin/auth/me')).statusCode).toBe(401);
  });

  test('change password', async () => {
    const a = await admin('Support');
    expect((await a.call('POST', '/admin/auth/password', { current: 'nope', next: 'brand new password' })).statusCode).toBe(400);
    expect((await a.call('POST', '/admin/auth/password', { current: a.password, next: 'brand new password' })).statusCode).toBe(204);
    const login = (password: string) => app.inject({ method: 'POST', url: '/v1/admin/auth/login', payload: { email: a.email, password } });
    expect((await login(a.password)).statusCode).toBe(401);
    expect((await login('brand new password')).statusCode).toBe(200);
  });

  test('roles: support can read but not moderate', async () => {
    const [s, m] = await Promise.all([admin('Support'), member()]);
    expect((await s.call('GET', '/admin/users')).statusCode).toBe(200);
    expect((await s.call('POST', '/admin/users/actions', { ids: [m.id], action: 'ban' })).statusCode).toBe(403);
    expect((await s.call('PATCH', '/admin/settings', { signupsOpen: false })).statusCode).toBe(403);
    expect((await s.call('POST', '/admin/broadcasts', { kind: 'news', title: 'Hello all', body: 'Big news', audience: { kind: 'all' } })).statusCode).toBe(403);
  });
});

describe('moderation', () => {
  test('suspend signs the user out at once; reinstate; audit trail', async () => {
    const [a, m] = await Promise.all([admin('Moderator'), member('Suspended Sam')]);
    const list = (await a.call('GET', '/admin/users?q=Suspended%20Sam')).json();
    expect(list.items.map((u: { id: string }) => u.id)).toContain(m.id);

    expect((await a.call('POST', '/admin/users/actions', { ids: [m.id], action: 'suspend', days: 3, reason: 'spam' })).statusCode).toBe(200);
    expect((await api(m.token, 'GET', '/me')).statusCode).toBe(401);
    const detail = (await a.call('GET', `/admin/users/${m.id}`)).json();
    expect(detail).toMatchObject({ status: 'suspended', statusReason: 'spam' });
    expect(detail.history[0]).toMatchObject({ action: 'user.suspend', actor: expect.stringContaining('Moderator') });

    await a.call('POST', '/admin/users/actions', { ids: [m.id], action: 'reinstate' });
    expect((await a.call('GET', `/admin/users/${m.id}`)).json().status).toBe('active');
  });

  test('reports queue and room end', async () => {
    const [a, h, u] = await Promise.all([admin(), member(), member()]);
    const room = (
      await api(h.token, 'POST', '/rooms', { title: 'Admin can end this room', description: 'A room the moderators will shut down', interest: null })
    ).json().room;
    await api(u.token, 'POST', `/rooms/${room.id}/join`);
    const { id } = (await api(u.token, 'POST', `/rooms/${room.id}/reports`, { reason: 'harassment', details: 'rude host' })).json();

    const open = (await a.call('GET', '/admin/reports?status=open')).json();
    expect(open.items.find((r: { id: string }) => r.id === id)).toMatchObject({ reason: 'harassment', target: { id: h.id } });
    expect((await a.call('PATCH', '/admin/reports', { ids: [id], status: 'resolved', resolution: 'Warned' })).json()).toEqual({ updated: 1 });
    expect((await a.call('GET', `/admin/reports/${id}`)).json()).toMatchObject({ status: 'resolved', handledBy: 'Owner Admin' });

    await tick();
    const watched = (await a.call('GET', `/admin/rooms/${room.id}`)).json();
    expect(watched).toMatchObject({ status: 'live', listeners: 2 });
    expect(watched.history.at(-1).listeners).toBe(2);

    expect((await a.call('POST', `/admin/rooms/${room.id}/end`, { reason: 'Harassment' })).statusCode).toBe(200);
    expect((await api(u.token, 'GET', `/rooms/${room.id}`)).json()).toMatchObject({ status: 'ended' });
    expect((await a.call('POST', `/admin/rooms/${room.id}/end`, {})).statusCode).toBe(400);
  });
});

describe('content + settings', () => {
  test('maintenance and forced update gate the app, not admin or public pages', async () => {
    const [a, m] = await Promise.all([admin(), member()]);
    await a.call('PATCH', '/admin/settings', { maintenance: true });
    expect((await api(m.token, 'GET', '/me')).json().error.code).toBe('maintenance');
    expect((await api(null, 'GET', '/config')).statusCode).toBe(200);
    expect((await a.call('GET', '/admin/settings')).json().maintenance).toBe(true);
    await a.call('PATCH', '/admin/settings', { maintenance: false, minAppVersion: '1.2.0' });
    expect((await api(m.token, 'GET', '/me', undefined, { 'x-app-version': '1.1.9' })).statusCode).toBe(426);
    expect((await api(m.token, 'GET', '/me', undefined, { 'x-app-version': '1.10.0' })).statusCode).toBe(200);
    await a.call('PATCH', '/admin/settings', { minAppVersion: '0.0.1' });
    expect((await a.call('PATCH', '/admin/settings', { nope: 1 })).statusCode).toBe(400);
    // a min above the saved max would block every new room
    expect((await a.call('PATCH', '/admin/settings', { roomTitleMin: 90 })).statusCode).toBe(400);
    expect((await a.call('GET', '/admin/settings')).json().roomTitleMin).toBe(15);
  });

  test('broadcast reaches its audience in batches and counts opens', async () => {
    const [a, pune, mumbai] = await Promise.all([admin(), member('Pune Person', 'Pune'), member('Mumbai Person', 'Mumbai')]);
    const audience = { kind: 'location', value: 'Pune' };
    const reach = (await a.call('POST', '/admin/broadcasts/reach', { audience })).json().reach;
    expect(reach).toBeGreaterThanOrEqual(1);
    const b = (await a.call('POST', '/admin/broadcasts', { kind: 'announcement', title: 'Pune meetup', body: 'Saturday 6pm', audience })).json();
    expect(b).toMatchObject({ status: 'queued', reach });

    while ((await C.broadcasts.findOne({ _id: b.id }))!.status !== 'sent') await sendBroadcasts();
    const got = (await api(pune.token, 'GET', '/notifications')).json().items[0];
    expect(got).toMatchObject({ kind: 'broadcast', data: { broadcastId: b.id, title: 'Pune meetup' } });
    expect((await api(mumbai.token, 'GET', '/notifications')).json().items.some((n: { kind: string }) => n.kind === 'broadcast')).toBe(false);

    await api(pune.token, 'POST', '/notifications/read', { ids: [got.id] });
    expect((await C.broadcasts.findOne({ _id: b.id }))!.opened).toBe(1);
  });

  test('landing, legal and taxonomy edits go live', async () => {
    const a = await admin();
    const hero = { title: 'Meet people who build', subtitle: 'Live audio rooms for India' };
    expect((await a.call('PUT', '/admin/landing/hero', hero)).statusCode).toBe(200);
    expect((await api(null, 'GET', '/public/landing')).json().hero).toEqual(hero);

    const terms = (await a.call('GET', '/admin/legal/terms')).json();
    const published = await a.call('POST', '/admin/legal/terms/publish', {
      note: 'Clarified refunds',
      data: { title: terms.title, intro: terms.intro, effectiveDate: '1 Jan 1999', plainLanguage: ['Be kind'], sections: terms.sections },
    });
    expect(published.json()).toMatchObject({ version: terms.version + 1, plainLanguage: ['Be kind'] });
    // The server stamps the publish day, whatever the client sent
    expect(published.json().effectiveDate).toMatch(/^\d{1,2} [A-Z][a-z]{2} 20\d\d$/);
    expect((await api(null, 'GET', '/config')).json().legal.terms).toBe(terms.version + 1);

    const before = (await a.call('GET', '/admin/taxonomy')).json().interests;
    const next = [...before.map(({ id, label, emoji }: { id: string; label: string; emoji: string }) => ({ id, label, emoji })), { label: 'Climate Tech', emoji: '🌱' }];
    expect((await a.call('PUT', '/admin/taxonomy/interest', next)).statusCode).toBe(200);
    expect((await api(null, 'GET', '/config')).json().interests.at(-1)).toMatchObject({ id: 'climate-tech', label: 'Climate Tech' });
  });

  test('dashboard and audit log', async () => {
    const a = await admin();
    const d = (await a.call('GET', '/admin/dashboard')).json();
    expect(d).toMatchObject({ liveCount: expect.any(Number), openReports: expect.any(Number) });
    expect(d.daily.at(-1).signups).toBeGreaterThan(0);
    expect((await a.call('GET', '/admin/audit')).json().total).toBeGreaterThan(0);
    const csv = await a.call('GET', '/admin/users/export');
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body.split('\n')[0]).toContain('id,name,phone');
  });
});
