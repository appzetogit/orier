import { describe, expect, test } from 'vitest';
import { api, member } from './helpers.ts';
import { C } from '../src/lib/db.ts';

describe('connections', () => {
  test('request → accept → connected both ways, with notifications', async () => {
    const [a, b] = await Promise.all([member('Anita Shah'), member('Bilal Khan')]);
    expect((await api(a.token, 'POST', `/users/${b.id}/connect`)).json()).toEqual({ connection: 'requested' });
    expect((await api(b.token, 'GET', `/users/${a.id}`)).json().connection).toBe('incoming');

    const notes = (await api(b.token, 'GET', '/notifications')).json().items;
    expect(notes[0]).toMatchObject({ kind: 'connection_request', connection: 'incoming', actor: { id: a.id, name: 'Anita Shah' } });
    expect((await api(b.token, 'GET', '/notifications/unread-count')).json().count).toBe(1);

    expect((await api(b.token, 'POST', `/connections/${a.id}/accept`)).json()).toEqual({ connection: 'connected' });
    const profile = (await api(a.token, 'GET', `/users/${b.id}`)).json();
    expect(profile).toMatchObject({ connection: 'connected', connectionsCount: 1 });
    expect((await api(a.token, 'GET', '/notifications')).json().items[0].kind).toBe('connection_accepted');

    // disconnect drops both counts
    await api(a.token, 'DELETE', `/users/${b.id}/connect`);
    expect((await api(b.token, 'GET', `/users/${a.id}`)).json()).toMatchObject({ connection: 'none', connectionsCount: 0 });
  });

  test('request, withdraw, request again: one notification a day, not one per tap', async () => {
    const [a, b] = await Promise.all([member(), member()]);
    for (let i = 0; i < 3; i++) {
      expect((await api(a.token, 'POST', `/users/${b.id}/connect`)).json()).toEqual({ connection: 'requested' });
      await api(a.token, 'DELETE', `/users/${b.id}/connect`);
    }
    expect(await C.notifications.countDocuments({ userId: b.id, kind: 'connection_request' })).toBe(1);
  });

  test('connecting back to an incoming request accepts it', async () => {
    const [a, b] = await Promise.all([member(), member()]);
    await api(a.token, 'POST', `/users/${b.id}/connect`);
    expect((await api(b.token, 'POST', `/users/${a.id}/connect`)).json()).toEqual({ connection: 'connected' });
  });

  test('block hides the profile both ways and removes the connection', async () => {
    const [a, b] = await Promise.all([member(), member()]);
    await api(a.token, 'POST', `/users/${b.id}/connect`);
    await api(b.token, 'POST', `/connections/${a.id}/accept`);
    expect((await api(a.token, 'PUT', `/users/${b.id}/block`)).statusCode).toBe(200);
    expect((await api(b.token, 'GET', `/users/${a.id}`)).statusCode).toBe(404);
    expect((await api(b.token, 'POST', `/users/${a.id}/connect`)).statusCode).toBe(404);
    expect((await api(b.token, 'POST', '/conversations', { userId: a.id })).statusCode).toBe(404);
    await api(a.token, 'DELETE', `/users/${b.id}/block`);
    expect((await api(b.token, 'GET', `/users/${a.id}`)).json().connection).toBe('none');
  });

  test('search finds people by name / company, filters by city', async () => {
    const me = await member();
    const target = await member('Zubin Mehta Quantum', 'Pune');
    const hit = (await api(me.token, 'GET', '/users/search?q=quantum')).json().items;
    expect(hit.map((u: { id: string }) => u.id)).toContain(target.id);
    const none = (await api(me.token, 'GET', '/users/search?q=quantum&location=Delhi')).json().items;
    expect(none).toHaveLength(0);
  });

  test('home suggestions drop someone who deleted their account, even from the cached list', async () => {
    const city = `Town ${Date.now()}`; // own city, so they're first in "near"
    const [me, gone] = await Promise.all([member(undefined, city), member(undefined, city)]);
    const people = () => api(me.token, 'GET', '/home').then(r => r.json().people.map((u: { id: string }) => u.id));
    expect(await people()).toContain(gone.id);
    expect((await api(gone.token, 'DELETE', '/me')).statusCode).toBe(204);
    expect(await people()).not.toContain(gone.id);
  });

  test('people: everyone once, not-connected first, my connections last, blocked left out', async () => {
    const [me, friend, pending, blocked] = await Promise.all([member(), member(), member(), member()]);
    await api(me.token, 'POST', `/users/${friend.id}/connect`);
    await api(friend.token, 'POST', `/connections/${me.id}/accept`);
    await api(me.token, 'POST', `/users/${pending.id}/connect`);
    await api(me.token, 'PUT', `/users/${blocked.id}/block`);
    const all: { id: string; connection: string }[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const p: { items: typeof all; nextCursor: string | null } = (await api(me.token, 'GET', `/people${cursor && `?cursor=${cursor}`}`)).json();
      all.push(...p.items);
      cursor = p.nextCursor;
    }
    const ids = all.map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength((await C.users.countDocuments({ onboardingStep: 'done', status: 'active' })) - 2); // not me, not blocked
    expect(ids).not.toContain(blocked.id);
    expect(all.find(p => p.id === pending.id)!.connection).toBe('requested');
    expect(all.at(-1)).toMatchObject({ id: friend.id, connection: 'connected' });
  });

  test('my connections and blocked lists', async () => {
    const [a, b, c] = await Promise.all([member('Esha Rao'), member('Farhan Ali'), member()]);
    await api(a.token, 'POST', `/users/${b.id}/connect`);
    await api(b.token, 'POST', `/connections/${a.id}/accept`);
    await api(a.token, 'POST', `/users/${c.id}/connect`); // still pending: not listed
    const ids = (url: string) => api(a.token, 'GET', url).then(r => r.json().items.map((u: { id: string }) => u.id));
    expect(await ids('/me/connections')).toEqual([b.id]);
    expect(await ids('/me/connections?q=farhan')).toEqual([b.id]);
    expect(await ids('/me/connections?q=nobody')).toEqual([]);

    await api(a.token, 'PUT', `/users/${c.id}/block`);
    expect(await ids('/me/blocks')).toEqual([c.id]);
    await api(a.token, 'DELETE', `/users/${c.id}/block`);
    expect(await ids('/me/blocks')).toEqual([]);
  });

  test('live alert toggle', async () => {
    const [a, b] = await Promise.all([member(), member()]);
    expect((await api(a.token, 'PUT', `/users/${b.id}/alert`)).json()).toEqual({ alert: true });
    expect((await api(a.token, 'GET', `/users/${b.id}`)).json().alert).toBe(true);
  });
});

describe('direct messages', () => {
  test('stranger DM is a request until the recipient replies', async () => {
    const [a, b] = await Promise.all([member('Chetan'), member('Divya')]);
    const c = (await api(a.token, 'POST', '/conversations', { userId: b.id })).json();
    expect(c.status).toBe('request');

    // nothing shows for B until A actually writes
    expect((await api(b.token, 'GET', '/conversations?box=requests')).json().items).toHaveLength(0);
    const sent = await api(a.token, 'POST', `/conversations/${c.id}/messages`, { text: 'Hi Divya, loved your talk' });
    expect(sent.statusCode).toBe(200);

    const reqs = (await api(b.token, 'GET', '/conversations?box=requests')).json().items;
    expect(reqs).toHaveLength(1);
    expect(reqs[0]).toMatchObject({ id: c.id, unread: true, other: { id: a.id } });
    expect((await api(b.token, 'GET', '/notifications')).json().items[0].kind).toBe('dm_request');
    expect((await api(b.token, 'GET', '/conversations/unread-count')).json()).toEqual({ count: 1, requests: 1 });

    // reply = accept
    await api(b.token, 'POST', `/conversations/${c.id}/messages`, { text: 'Thanks!' });
    expect((await api(a.token, 'GET', `/conversations/${c.id}`)).json().status).toBe('accepted');
    const inbox = (await api(b.token, 'GET', '/conversations')).json().items;
    expect(inbox[0]).toMatchObject({ id: c.id, unread: false, lastMessagePreview: 'Thanks!' });

    const msgs = (await api(a.token, 'GET', `/conversations/${c.id}/messages`)).json().items;
    expect(msgs.map((m: { text: string }) => m.text)).toEqual(['Thanks!', 'Hi Divya, loved your talk']);

    await api(a.token, 'POST', `/conversations/${c.id}/read`);
    expect((await api(a.token, 'GET', '/conversations/unread-count')).json().count).toBe(0);

    // search by the other person's name or by message text
    const found = (q: string) => api(a.token, 'GET', `/conversations?q=${q}`).then(r => r.json().items.length);
    expect(await found('divya')).toBe(1);
    expect(await found('loved%20your')).toBe(1);
    expect(await found('zzz')).toBe(0);
  });

  test('declined request stays silent until the decliner replies', async () => {
    const [a, b] = await Promise.all([member(), member()]);
    const c = (await api(a.token, 'POST', '/conversations', { userId: b.id })).json();
    await api(a.token, 'POST', `/conversations/${c.id}/messages`, { text: 'Hi' });
    await api(b.token, 'POST', `/conversations/${c.id}/decline`);
    await api(a.token, 'POST', `/conversations/${c.id}/messages`, { text: 'Still there?' });
    expect((await api(b.token, 'GET', '/conversations/unread-count')).json().count).toBe(0);
    await api(b.token, 'POST', `/conversations/${c.id}/messages`, { text: 'Changed my mind' });
    expect((await api(a.token, 'GET', `/conversations/${c.id}`)).json().status).toBe('accepted');
    expect((await api(a.token, 'GET', '/conversations/unread-count')).json().count).toBe(1);
  });

  test('connections chat straight away; outsiders can’t read the chat', async () => {
    const [a, b, x] = await Promise.all([member(), member(), member()]);
    await api(a.token, 'POST', `/users/${b.id}/connect`);
    await api(b.token, 'POST', `/connections/${a.id}/accept`);
    const c = (await api(a.token, 'POST', '/conversations', { userId: b.id })).json();
    expect(c.status).toBe('accepted');
    expect((await api(x.token, 'GET', `/conversations/${c.id}/messages`)).statusCode).toBe(404);
    expect((await api(x.token, 'POST', `/conversations/${c.id}/messages`, { text: 'hi' })).statusCode).toBe(404);
  });

  test('empty message and foreign image URLs are rejected', async () => {
    const [a, b] = await Promise.all([member(), member()]);
    const c = (await api(a.token, 'POST', '/conversations', { userId: b.id })).json();
    expect((await api(a.token, 'POST', `/conversations/${c.id}/messages`, { text: '  ' })).statusCode).toBe(400);
    expect((await api(a.token, 'POST', `/conversations/${c.id}/messages`, { imageUrl: 'https://evil.example/x.png' })).statusCode).toBe(400);
  });
});
