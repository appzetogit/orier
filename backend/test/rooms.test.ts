import { describe, expect, test } from 'vitest';
import { admin, api, member } from './helpers.ts';
import { C } from '../src/lib/db.ts';
import { pushOutbox } from '../src/lib/push.ts';
import { nextOccurrence, startDueEvents } from '../src/modules/events/routes.ts';

const ROOM = { title: 'Scaling a D2C brand in Tier 2', description: 'War stories from founders who did it on a budget', interest: 'startup' };

describe('rooms', () => {
  test('host flow: create, audience joins, stage invite, chat, end', async () => {
    const [host, guest, other, outsider] = await Promise.all([member('Host Hema'), member('Guest Gopal'), member(), member()]);

    const created = await api(host.token, 'POST', '/rooms', ROOM);
    expect(created.statusCode).toBe(200);
    const { room, role } = created.json();
    expect(role).toBe('host');
    expect(room).toMatchObject({ title: ROOM.title, status: 'live', host: { id: host.id } });
    // one live room per host
    expect((await api(host.token, 'POST', '/rooms', ROOM)).statusCode).toBe(409);

    expect((await api(guest.token, 'POST', `/rooms/${room.id}/join`)).json().role).toBe('listener');
    await api(other.token, 'POST', `/rooms/${room.id}/join`);
    expect((await api(guest.token, 'GET', '/rooms/live')).json().find((r: { id: string }) => r.id === room.id).listeners).toBe(3);

    // hand → invite → accept
    expect((await api(guest.token, 'POST', `/rooms/${room.id}/hand`, { raised: true })).statusCode).toBe(204);
    expect((await api(guest.token, 'POST', `/rooms/${room.id}/stage/${other.id}/invite`)).statusCode).toBe(403); // not host
    expect((await api(host.token, 'POST', `/rooms/${room.id}/stage/${guest.id}/invite`)).statusCode).toBe(204);
    expect((await api(guest.token, 'POST', `/rooms/${room.id}/stage/respond`, { accept: true })).statusCode).toBe(204);
    const detail = (await api(other.token, 'GET', `/rooms/${room.id}`)).json();
    expect(detail.stage.map((p: { id: string; role: string }) => [p.id, p.role])).toEqual([[host.id, 'host'], [guest.id, 'speaker']]);
    expect(detail.audience.map((p: { id: string }) => p.id)).toEqual([other.id]);

    // chat + profanity mask + likes
    const msg = (await api(other.token, 'POST', `/rooms/${room.id}/messages`, { text: 'great shit' })).json();
    expect(msg.text).toBe('great ****');
    expect((await api(host.token, 'PUT', `/rooms/${room.id}/messages/${msg.id}/like`)).json()).toEqual({ likes: 1, liked: true });
    expect((await api(host.token, 'PUT', `/rooms/${room.id}/messages/${msg.id}/like`)).json().likes).toBe(1); // idempotent
    expect((await api(guest.token, 'GET', `/rooms/${room.id}/messages`)).json().items[0]).toMatchObject({ id: msg.id, likes: 1 });
    expect((await api(outsider.token, 'GET', `/rooms/${room.id}/messages`)).statusCode).toBe(403); // not in the room

    // any http(s) link, normalised; nothing else
    const wa = await api(host.token, 'PATCH', `/rooms/${room.id}`, { whatsappLink: 'chat.whatsapp.com/AbCdEfGhIjK123' });
    expect(wa.json().whatsappLink).toBe('https://chat.whatsapp.com/AbCdEfGhIjK123');
    expect((await api(host.token, 'PATCH', `/rooms/${room.id}`, { whatsappLink: 't.me/orier' })).json().whatsappLink).toBe('https://t.me/orier');
    expect((await api(host.token, 'PATCH', `/rooms/${room.id}`, { whatsappLink: 'javascript:alert(1)' })).statusCode).toBe(400);
    expect((await api(host.token, 'PATCH', `/rooms/${room.id}`, { whatsappLink: '' })).json().whatsappLink).toBe('');

    // kick: removed and can't come back
    expect((await api(host.token, 'DELETE', `/rooms/${room.id}/participants/${other.id}`)).statusCode).toBe(204);
    expect((await api(other.token, 'POST', `/rooms/${room.id}/join`)).statusCode).toBe(403);

    expect((await api(guest.token, 'POST', `/rooms/${room.id}/end`)).statusCode).toBe(403);
    expect((await api(host.token, 'POST', `/rooms/${room.id}/end`)).statusCode).toBe(204);
    expect((await api(guest.token, 'POST', `/rooms/${room.id}/join`)).statusCode).toBe(404);
  });

  test('validation: title length and topic come from settings / taxonomy', async () => {
    const m = await member();
    expect((await api(m.token, 'POST', '/rooms', { ...ROOM, title: 'short' })).statusCode).toBe(400);
    expect((await api(m.token, 'POST', '/rooms', { ...ROOM, interest: 'nope' })).statusCode).toBe(400);
  });

  test('joining a room leaves the previous one', async () => {
    const [h1, h2, u] = await Promise.all([member(), member(), member()]);
    const r1 = (await api(h1.token, 'POST', '/rooms', ROOM)).json().room;
    const r2 = (await api(h2.token, 'POST', '/rooms', ROOM)).json().room;
    await api(u.token, 'POST', `/rooms/${r1.id}/join`);
    await api(u.token, 'POST', `/rooms/${r1.id}/join`); // double tap doesn't double count
    expect((await api(u.token, 'GET', `/rooms/${r1.id}`)).json().listeners).toBe(2);
    await api(u.token, 'POST', `/rooms/${r2.id}/join`);
    expect((await api(u.token, 'GET', `/rooms/${r1.id}`)).json()).toMatchObject({ listeners: 1, me: null });
    expect((await api(u.token, 'POST', `/rooms/${r1.id}/messages`, { text: 'hi' })).statusCode).toBe(403);
  });

  test('hosting passes to whoever has been in longest, the creator is host again when back, the last one out ends the room', async () => {
    const [h, a, b] = await Promise.all([member('First Host'), member('Early Asha'), member('Later Bina')]);
    const { room } = (await api(h.token, 'POST', '/rooms', ROOM)).json();
    const join = (t: string) => api(t, 'POST', `/rooms/${room.id}/join`);
    const leave = (t: string) => api(t, 'POST', `/rooms/${room.id}/leave`);
    const host = async () => (await api(b.token, 'GET', `/rooms/${room.id}`)).json().host.id;
    await join(a.token);
    await join(b.token);

    await leave(h.token);
    expect(await host()).toBe(a.id);
    expect((await api(a.token, 'GET', `/rooms/${room.id}`)).json().me.role).toBe('host');
    expect((await api(a.token, 'PATCH', `/rooms/${room.id}`, { whatsappLink: 't.me/orier' })).statusCode).toBe(200); // a host now
    expect((await api(a.token, 'DELETE', `/rooms/${room.id}/participants/${h.id}`)).statusCode).toBe(403); // can't lock the creator out

    expect((await join(h.token)).json()).toMatchObject({ role: 'host', room: { host: { id: h.id } } }); // the room's creator is its host again
    expect((await api(a.token, 'GET', `/rooms/${room.id}`)).json().me.role).toBe('host'); // whoever stood in stays a co-host

    await leave(h.token);
    expect(await host()).toBe(a.id);
    await leave(a.token);
    expect(await host()).toBe(b.id);
    expect((await join(a.token)).json().role).toBe('listener'); // standing in once doesn't make the room theirs
    await leave(a.token);
    await leave(b.token);
    expect(await C.rooms.findOne({ _id: room.id })).toMatchObject({ status: 'ended', endedBy: 'system', listeners: 0 });
  });

  test('reports: once per room, never your own', async () => {
    const [h, u] = await Promise.all([member(), member()]);
    const r = (await api(h.token, 'POST', '/rooms', ROOM)).json().room;
    expect((await api(h.token, 'POST', `/rooms/${r.id}/reports`, { reason: 'spam' })).statusCode).toBe(400);
    expect((await api(u.token, 'POST', `/rooms/${r.id}/reports`, { reason: 'other' })).statusCode).toBe(400); // needs details
    expect((await api(u.token, 'POST', `/rooms/${r.id}/reports`, { reason: 'spam' })).statusCode).toBe(201);
    expect((await api(u.token, 'POST', `/rooms/${r.id}/reports`, { reason: 'scam' })).statusCode).toBe(409);
  });

  test('auto-suspend counts people with week-old accounts, not reports: one person, or five new sign-ups, is not enough', async () => {
    const [h, ...people] = await Promise.all([member(), member(), member(), member(), member(), member(), member()]);
    const rooms: string[] = [];
    for (let i = 0; i < 5; i++) {
      const r = (await api(h.token, 'POST', '/rooms', ROOM)).json().room;
      await api(h.token, 'POST', `/rooms/${r.id}/end`);
      rooms.push(r.id);
    }
    const old = (ids: string[]) => C.users.updateMany({ _id: { $in: ids } }, { $set: { createdAt: new Date(Date.now() - 8 * 864e5) } });
    await old([people[0]!.id]);
    for (const id of rooms) expect((await api(people[0]!.token, 'POST', `/rooms/${id}/reports`, { reason: 'spam' })).statusCode).toBe(201);
    expect((await C.users.findOne({ _id: h.id }))?.status).toBe('active');
    for (const p of people.slice(1, 5)) await api(p.token, 'POST', `/rooms/${rooms[0]}/reports`, { reason: 'spam' });
    expect((await C.users.findOne({ _id: h.id }))?.status).toBe('active'); // five people, but four of them signed up today
    await old(people.map(p => p.id));
    await api(people[5]!.token, 'POST', `/rooms/${rooms[0]}/reports`, { reason: 'spam' });
    expect((await C.users.findOne({ _id: h.id }))?.status).toBe('suspended'); // five or more week-old accounts (the default)
  });

  test('a new room notifies every member except its host and people they blocked', async () => {
    const [h, anyone, blocked] = await Promise.all([member('Alert Host'), member(), member()]);
    await api(h.token, 'PUT', `/users/${blocked.id}/block`);
    const r = (await api(h.token, 'POST', '/rooms', ROOM)).json().room;
    const told = () => C.notifications.distinct('userId', { kind: 'room_live', entityId: r.id });
    await expect.poll(told).toContain(anyone.id); // fan-out isn't awaited by the request
    expect(await told()).not.toContain(h.id);
    expect(await told()).not.toContain(blocked.id);
    await expect.poll(() => pushOutbox.find(p => p.data?.entityId === r.id)).toMatchObject({ title: 'Alert Host is live on Orier', data: { kind: 'room_live' } });
  });

  test('a host’s rooms reach every member at most once in 3 hours; people with alerts on hear about each one', async () => {
    const [h, fan, anyone] = await Promise.all([member(), member(), member()]);
    await api(fan.token, 'PUT', `/users/${h.id}/alert`);
    const told = (id: string) => C.notifications.distinct('userId', { kind: 'room_live', entityId: id });
    const first = (await api(h.token, 'POST', '/rooms', ROOM)).json().room;
    await expect.poll(() => told(first.id)).toContain(anyone.id);
    await api(h.token, 'POST', `/rooms/${first.id}/end`);
    const second = (await api(h.token, 'POST', '/rooms', ROOM)).json().room;
    await expect.poll(() => told(second.id)).toEqual([fan.id]);
  });

  test('thumbs up: one per person, shown in the room, kept on the profile', async () => {
    const [h, a, b, out] = await Promise.all([member(), member(), member(), member()]);
    const { room } = (await api(h.token, 'POST', '/rooms', ROOM)).json();
    for (const u of [a, b]) await api(u.token, 'POST', `/rooms/${room.id}/join`);
    const thumb = (t: string, on = true, to = h.id) => api(t, on ? 'PUT' : 'DELETE', `/rooms/${room.id}/thumbs/${to}`);
    const seen = async () => {
      const r = (await api(a.token, 'GET', `/rooms/${room.id}`)).json();
      return [r.stage[0].thumbs, r.thumbed, (await api(a.token, 'GET', `/users/${h.id}`)).json().thumbsCount];
    };
    expect(await seen()).toEqual([0, [], 0]);
    expect((await thumb(a.token)).statusCode).toBe(204);
    await thumb(a.token); // a second tap doesn't count twice
    await thumb(b.token);
    expect(await seen()).toEqual([2, [h.id], 2]);
    expect((await api(h.token, 'GET', '/me')).json().thumbsCount).toBe(2);
    await thumb(a.token, false);
    await thumb(a.token, false);
    expect(await seen()).toEqual([1, [], 1]);
    expect((await thumb(h.token)).statusCode).toBe(400); // not yourself
    expect((await thumb(out.token)).statusCode).toBe(400); // only people in the room…
    expect((await thumb(a.token, true, out.id)).statusCode).toBe(400); // …for people in the room
    await api(h.token, 'POST', `/rooms/${room.id}/end`);
    expect((await api(a.token, 'GET', `/users/${h.id}`)).json().thumbsCount).toBe(1); // outlives the room
  });

  test('hand and phone call show on anyone, speakers and hosts too; a comeback starts clean', async () => {
    const [h, a] = await Promise.all([member(), member()]);
    const { room } = (await api(h.token, 'POST', '/rooms', ROOM)).json();
    await api(a.token, 'POST', `/rooms/${room.id}/join`);
    expect((await api(h.token, 'POST', `/rooms/${room.id}/hand`, { raised: true })).statusCode).toBe(204);
    expect((await api(h.token, 'POST', `/rooms/${room.id}/call`, { on: true })).statusCode).toBe(204);
    const me = async () => (await api(a.token, 'GET', `/rooms/${room.id}`)).json().stage.find((p: { id: string }) => p.id === h.id);
    expect(await me()).toMatchObject({ handRaised: true, onCall: true });
    await api(h.token, 'POST', `/rooms/${room.id}/leave`);
    expect((await api(h.token, 'POST', `/rooms/${room.id}/call`, { on: false })).statusCode).toBe(204); // call over after leaving: nothing to do
    await api(h.token, 'POST', `/rooms/${room.id}/join`);
    expect(await me()).toMatchObject({ handRaised: false, onCall: false });
  });
});

test('super user events: admin grants the role, the member schedules one, its room opens empty and the host joins as host', async () => {
  const [host, fan, bystander, owner] = await Promise.all([member('Event Host'), member('Event Fan'), member(), admin()]);
  // Daily at the current India minute, so it is due right now
  const hhmm = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(11, 16);
  const EVENT = { title: 'Morning founders circle', description: 'Daily open mic for founders and builders', cadence: 'daily', time: hhmm };
  type Ev = { id: string };

  expect((await api(host.token, 'POST', '/events', EVENT)).statusCode).toBe(403); // members can't
  expect((await owner.call('POST', '/admin/users/actions', { ids: [host.id], action: 'super' })).statusCode).toBe(200);
  expect((await api(host.token, 'GET', '/me')).json().superUser).toBe(true);
  expect((await api(host.token, 'POST', '/events', { ...EVENT, cadence: 'weekly' })).statusCode).toBe(400); // weekly needs a day
  const created = await api(host.token, 'POST', '/events', EVENT);
  expect(created.statusCode).toBe(200);
  // Daily: live the moment it's created, and the job doesn't open this start time a second time
  const weekly = (await api(host.token, 'POST', '/events', { ...EVENT, cadence: 'weekly', weekday: 0, time: '00:00' })).json();
  expect(weekly.roomId).toBeNull(); // weekly waits for its day
  const { roomId } = created.json();
  expect((await C.rooms.findOne({ _id: roomId }))?.status).toBe('live');
  expect((await api(host.token, 'POST', '/events', EVENT)).statusCode).toBe(409); // a retry after a lost reply makes no twin
  const eventId: string = created.json().id;
  const onHome = async () => (await api(fan.token, 'GET', '/home')).json().events.find((e: Ev) => e.id === eventId);
  expect(await onHome()).toMatchObject({ cadence: 'daily', time: hhmm, host: { id: host.id }, live: true, roomId });
  expect((await api(fan.token, 'PUT', `/events/${eventId}/rsvp`)).statusCode).toBe(200);

  await startDueEvents();
  expect(await C.rooms.countDocuments({ eventId })).toBe(1);
  const r = await C.rooms.findOne({ _id: roomId });
  expect(r).toMatchObject({ listeners: 0 });
  expect(r!.emptySince).not.toBeNull();
  expect((await api(host.token, 'GET', `/rooms/${roomId}`)).json().me).toBeNull(); // not counted as present
  // Everyone is told once, at the start time, whether or not they tapped Remind me
  for (const id of [host.id, fan.id, bystander.id])
    await expect.poll(() => C.notifications.countDocuments({ userId: id, entityId: roomId })).toBe(1);
  expect(await C.notifications.distinct('kind', { entityId: roomId })).toEqual(['event']);

  // The host gets in even when the room is already full
  const { saveSettings } = await import('../src/lib/settings.ts');
  await saveSettings({ maxRoomMembers: 1 });
  try {
    expect((await api((await member()).token, 'POST', `/rooms/${roomId}/join`)).json().role).toBe('speaker'); // events: straight on stage
    const joined = (await api(host.token, 'POST', `/rooms/${roomId}/join`)).json();
    expect(joined.role).toBe('host');
    expect(joined.room.listeners).toBe(2);
  } finally {
    await saveSettings({ maxRoomMembers: 1000 });
  }

  // The admin sees who hosts it and how it's doing
  const row = (await owner.call('GET', '/admin/events')).json().find((e: Ev) => e.id === eventId);
  expect(row).toMatchObject({ cadence: 'daily', host: { id: host.id }, hostCanRun: true, rsvps: 1, sessions: 1, totalJoins: 2 });

  // Over for today: off Home, not opened again today, back tomorrow at its time
  expect((await api(host.token, 'POST', `/rooms/${roomId}/end`)).statusCode).toBe(204);
  expect(await onHome()).toBeUndefined();
  await startDueEvents();
  const ended = (await C.events.findOne({ _id: eventId }))!;
  expect(ended.roomId).toBeNull();
  const start = Date.parse(`${ended.heldOn}T${hhmm}:00+05:30`);
  expect(nextOccurrence(ended as never, start)).toBe(start + 864e5);
  await C.events.updateOne({ _id: eventId }, { $set: { heldOn: '2026-01-01' } }); // the next day
  expect(await onHome()).toMatchObject({ live: false });

  // Losing the role takes the event off Home; only its host can delete it, and its RSVPs go with it
  await owner.call('POST', '/admin/users/actions', { ids: [host.id], action: 'unsuper' });
  expect(await onHome()).toBeUndefined();
  expect((await api(fan.token, 'DELETE', `/events/${eventId}`)).statusCode).toBe(404);
  expect((await api(host.token, 'DELETE', `/events/${eventId}`)).statusCode).toBe(200);
  expect((await api(host.token, 'DELETE', `/events/${eventId}`)).statusCode).toBe(404);
  // Deleted by its host: the admin still has it, with its sessions
  const kept = (await owner.call('GET', '/admin/events')).json().find((e: Ev) => e.id === eventId);
  expect(kept).toMatchObject({ active: false, deletedAt: expect.any(String), sessions: 1, totalJoins: 2 });
  expect((await owner.call('PATCH', `/admin/events/${eventId}`, { active: true })).statusCode).toBe(404);
  expect(await C.eventRsvps.countDocuments({ eventId })).toBe(0);
});

test('room capacity: last seat race, full room, double tap', async () => {
  const { saveSettings } = await import('../src/lib/settings.ts');
  await saveSettings({ maxRoomMembers: 3 });
  try {
    const [host, ...people] = await Promise.all([member('Cap Host'), member(), member(), member(), member(), member()]);
    const { room } = (await api(host.token, 'POST', '/rooms', ROOM)).json();
    const join = (t: string) => api(t, 'POST', `/rooms/${room.id}/join`);
    const listeners = async () => (await C.rooms.findOne({ _id: room.id }))!.listeners;

    // 5 people race for 2 seats: exactly 2 get in, the rest see room_full
    const res = await Promise.all(people.map(p => join(p.token)));
    const codes = res.map(r => r.statusCode).sort();
    expect(codes).toEqual([200, 200, 409, 409, 409]);
    expect(res.find(r => r.statusCode === 409)!.json().error.code).toBe('room_full');
    expect(await listeners()).toBe(3);

    // already inside: joining again is fine and doesn't take another seat
    const inside = people[res.findIndex(r => r.statusCode === 200)]!;
    expect((await join(inside.token)).statusCode).toBe(200);
    expect(await listeners()).toBe(3);

    // the host leaves and someone takes the seat: the creator still gets back into their own room
    await api(host.token, 'POST', `/rooms/${room.id}/leave`);
    await join(people[res.findIndex(r => r.statusCode === 409)]!.token);
    expect(await listeners()).toBe(3);
    expect((await join(host.token)).json().role).toBe('host');
    expect(await listeners()).toBe(4);
    await api(host.token, 'POST', `/rooms/${room.id}/leave`);

    // someone leaves, a seat frees up; a double tap still counts once
    await api(inside.token, 'POST', `/rooms/${room.id}/leave`);
    await saveSettings({ maxRoomMembers: 10 }); // headroom: a double tap on the very last seat can bounce the duplicate request
    const late = people.find((_, i) => res[i]!.statusCode === 409 && i !== res.findIndex(r => r.statusCode === 409))!;
    const tap = await Promise.all([join(late.token), join(late.token)]);
    expect(tap.every(r => r.statusCode === 200)).toBe(true);
    expect(await listeners()).toBe(3);
  } finally {
    await saveSettings({ maxRoomMembers: 1000 });
  }
});
