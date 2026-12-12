import type { AddressInfo } from 'node:net';
import { beforeAll, expect, test } from 'vitest';
import { io, type Socket } from 'socket.io-client';
import { admin, api, app, member } from './helpers.ts';

let url = '';
beforeAll(async () => {
  await app.listen({ port: 0, host: '127.0.0.1' });
  url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});

const connect = (path: string, opts: object) =>
  new Promise<Socket>((resolve, reject) => {
    const s = io(url + path, { transports: ['websocket'], reconnection: false, ...opts });
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });
const next = (s: Socket, event: string) => new Promise<any>(resolve => s.once(event, resolve));

test('sockets need a valid token', async () => {
  await expect(connect('/', { auth: { token: 'nope' } })).rejects.toThrow('unauthorized');
});

test('connection request and DM arrive live', async () => {
  const [a, b] = await Promise.all([member('Live Ankit'), member('Live Bela')]);
  const s = await connect('/', { auth: { token: b.token } });
  const note = next(s, 'notification');
  await api(a.token, 'POST', `/users/${b.id}/connect`);
  expect(await note).toMatchObject({ kind: 'connection_request', actor: { id: a.id, name: 'Live Ankit' } });

  const c = (await api(a.token, 'POST', '/conversations', { userId: b.id })).json();
  const dm = next(s, 'dm.message');
  await api(a.token, 'POST', `/conversations/${c.id}/messages`, { text: 'hello live' });
  expect(await dm).toMatchObject({ conversationId: c.id, message: { text: 'hello live' } });

  // logout drops the socket
  const gone = next(s, 'disconnect');
  await api(b.token, 'POST', '/auth/logout');
  await gone;
});

test('room events reach subscribed members only', async () => {
  const [h, u] = await Promise.all([member(), member()]);
  const room = (
    await api(h.token, 'POST', '/rooms', { title: 'Realtime room for tests', description: 'Checking that chat is pushed live', interest: null })
  ).json().room;
  const s = await connect('/', { auth: { token: u.token } });
  expect(await s.emitWithAck('room.subscribe', room.id)).toBe(false); // not in the room yet
  await api(u.token, 'POST', `/rooms/${room.id}/join`);
  expect(await s.emitWithAck('room.subscribe', room.id)).toBe(true);

  const chat = next(s, 'room.chat');
  await api(h.token, 'POST', `/rooms/${room.id}/messages`, { text: 'welcome all' });
  expect((await chat).message.text).toBe('welcome all');

  const ended = next(s, 'room.ended');
  await api(h.token, 'POST', `/rooms/${room.id}/end`);
  expect(await ended).toMatchObject({ roomId: room.id, by: 'host' });
  s.close();
});

test('admin namespace uses the session cookie', async () => {
  const a = await admin();
  await expect(connect('/admin', {})).rejects.toThrow('unauthorized');
  const s = await connect('/admin', { extraHeaders: { cookie: `orier_admin=${a.cookie.value}` } });
  const started = next(s, 'room.started');
  const h = await member();
  await api(h.token, 'POST', '/rooms', { title: 'Admin should see this', description: 'Room started event for the dashboard', interest: null });
  expect((await started).title).toBe('Admin should see this');
  s.close();
});

test('everyone hears when a room opens or ends, so Home updates live', { timeout: 10_000 }, async () => {
  const [h, bystander] = await Promise.all([member(), member()]);
  const s = await connect('/', { auth: { token: bystander.token } });
  // Pushes are throttled to one per 3 s, so each wait can take up to that
  const opened = next(s, 'rooms.changed');
  const room = (await api(h.token, 'POST', '/rooms', { title: 'Room that shows up live', description: 'Home should list it right away', interest: null })).json().room;
  await opened;
  const ended = next(s, 'rooms.changed');
  await api(h.token, 'POST', `/rooms/${room.id}/end`);
  await ended;
  s.close();
});
