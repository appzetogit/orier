import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { admin, api, member } from './helpers.ts';
import { C } from '../src/lib/db.ts';

const device = { platform: 'android', brand: 'vivo', model: 'V2334', os: 'Android 16', sdk: 36, appVersion: '1.0.0', fontScale: 1.3, edgeToEdge: true };
const crash = (n: number) => ({ kind: 'crash', message: `TypeError: Cannot read property 'title' of undefined (room ${n})`, stack: 'at RoomScreen\nat render', fatal: true, at: new Date().toISOString() });

test('the app reports its phone and issues, signed in or not, even in maintenance; admins see them grouped', async () => {
  const [m, a] = await Promise.all([member('Diag Dev'), admin('Support')]);
  const installId = randomUUID();
  const send = (body: object, token: string | null = null) => api(token, 'POST', '/diagnostics', { installId, device, ...body });

  // before sign-in: the phone checks in without a user
  expect((await send({})).statusCode).toBe(204);
  expect(await C.devices.findOne({ _id: installId })).toMatchObject({ userId: null, issues: 0, info: { model: 'V2334', fontScale: 1.3 } });

  // signed in, while the app is down for maintenance: still accepted, and the phone is now theirs
  await a.call('PATCH', '/admin/settings', { maintenance: true });
  try {
    expect((await send({ issues: [crash(12), crash(31), { kind: 'audio', message: 'Could not connect to room audio', at: new Date().toISOString() }] }, m.token)).statusCode).toBe(204);
  } finally {
    await a.call('PATCH', '/admin/settings', { maintenance: false });
  }
  expect(await C.devices.findOne({ _id: installId })).toMatchObject({ userId: m.id, issues: 3 });
  expect((await send({})).statusCode).toBe(204); // an expired session later doesn't unlink the phone
  expect((await C.devices.findOne({ _id: installId }))!.userId).toBe(m.id);

  // junk is refused
  expect((await send({ issues: [{ kind: 'nope', message: 'x', at: new Date().toISOString() }] })).statusCode).toBe(400);
  expect((await api(null, 'POST', '/diagnostics', { installId: 'not-a-uuid', device })).statusCode).toBe(400);
  const huge = Object.fromEntries(Array.from({ length: 81 }, (_, i) => [`k${i}`, i]));
  expect((await api(null, 'POST', '/diagnostics', { installId, device: huge })).statusCode).toBe(400);

  // the two crashes differ only by a number: one issue, seen twice on one phone
  const sum = (await a.call('GET', '/admin/diagnostics/summary')).json();
  expect(sum.issues.find((i: { kind: string }) => i.kind === 'crash')).toMatchObject({ count: 2, devices: 1, appVersion: '1.0.0' });
  expect(sum.byPhone).toContainEqual({ name: 'vivo V2334', value: 3 });
  expect(sum.affected).toBeGreaterThanOrEqual(1);

  const list = (await a.call('GET', `/admin/diagnostics/issues?kind=crash&installId=${installId}`)).json();
  expect(list.total).toBe(2);
  expect(list.items[0]).toMatchObject({ fatal: true, user: { id: m.id }, device: { os: 'Android 16' } });

  // support finds the phone from the user's name
  const found = (await a.call('GET', `/admin/diagnostics/devices?q=${encodeURIComponent('Diag Dev')}`)).json();
  expect(found.items.map((d: { id: string }) => d.id)).toContain(installId);
  const one = (await a.call('GET', `/admin/diagnostics/devices/${installId}`)).json();
  expect(one).toMatchObject({ id: installId, user: { id: m.id }, info: { brand: 'vivo' } });
  expect(one.issues).toHaveLength(3);
  expect((await api(m.token, 'GET', '/admin/diagnostics/summary')).statusCode).toBe(401); // app users can't read it
});
