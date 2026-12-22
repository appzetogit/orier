import type { Document, Filter, FindOptions } from 'mongodb';
import { C, out, uuid7 } from '../../lib/db.ts';
import { AppError, badRequest, forbidden, notFound } from '../../lib/errors.ts';
import { getSettings } from '../../lib/settings.ts';
import { blockedWith, cards, CARD, toCard, today } from '../../lib/util.ts';
import { closeAudio, joinToken, livekitUrl, removeFromAudio, setCanPublish } from '../../lib/livekit.ts';
import { leaveRoomChannel, roomsChanged, toAdmins, toRoom } from '../../lib/realtime.ts';
import type { AuthUser } from '../../lib/auth.ts';
import { activity } from '../admin/log.ts';
import { notify, notifyAll } from '../notifications/service.ts';
import { redis } from '../../lib/redis.ts';

type Role = 'host' | 'speaker' | 'listener';
export const memberId = (roomId: string, userId: string) => `${roomId}:${userId}`;

/** What a participant is doing in the room, next to their card. */
export const seat = (p: Document) => ({
  role: p.role as Role, handRaised: !!p.handRaised, invited: !!p.invited, onCall: !!p.onCall, thumbs: (p.thumbs as number | undefined) ?? 0,
});

/** Participants as the room screens draw them: card + seat. */
export async function members(filter: Filter<Document & { _id: string }>, opts?: FindOptions) {
  const ps = await C.participants.find(filter, opts).toArray();
  const card = await cards(ps.map(p => p.userId));
  return ps.map(p => ({ ...card(p.userId), ...seat(p) }));
}

/** Host(s) first, then speakers in the order they came up. */
export async function stageOf(roomId: string) {
  const list = await members({ roomId, leftAt: null, role: { $ne: 'listener' } }, { sort: { joinedAt: 1 } });
  return [...list.filter(p => p.role === 'host'), ...list.filter(p => p.role !== 'host')];
}

export async function liveRooms(interest?: string, max = 50) {
  const rows = await C.rooms
    .aggregate([
      { $match: { status: 'live', ...(interest ? { interest } : {}) } },
      { $sort: { featured: -1, listeners: -1 } },
      { $limit: max },
      { $lookup: { from: 'users', localField: 'hostId', foreignField: '_id', as: 'h', pipeline: [{ $project: CARD }] } },
      // Up to 4 faces for the card: people on stage first, then listeners, only those with a photo
      {
        $lookup: {
          from: 'roomParticipants',
          let: { rid: '$_id' },
          as: 'faces',
          pipeline: [
            { $match: { $expr: { $eq: ['$roomId', '$$rid'] }, leftAt: null } },
            { $addFields: { stage: { $ne: ['$role', 'listener'] } } },
            { $sort: { stage: -1, joinedAt: 1 } },
            { $limit: 20 },
            { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u', pipeline: [{ $project: { avatarUrl: 1 } }] } },
            { $match: { 'u.avatarUrl': { $type: 'string' } } },
            { $limit: 4 },
            { $project: { _id: 0, avatar: { $first: '$u.avatarUrl' } } },
          ],
        },
      },
    ])
    .toArray();
  return rows.map(r => ({
    id: r._id, title: r.title, description: r.description, interest: r.interest, listeners: r.listeners, startedAt: r.startedAt,
    featured: r.featured, eventId: r.eventId, host: toCard(r.h[0] ?? { _id: r.hostId, status: 'deleted' }),
    avatars: (r.faces as { avatar: string }[]).map(f => f.avatar),
  }));
}

/** Current role of a user who is in the room right now, or null. */
export async function roleIn(roomId: string, userId: string) {
  const p = await C.participants.findOne({ _id: memberId(roomId, userId), leftAt: null }, { projection: { role: 1 } });
  return (p?.role as Role | undefined) ?? null;
}

export async function requireHost(roomId: string, userId: string) {
  if ((await roleIn(roomId, userId)) !== 'host') throw forbidden('Only hosts can do this');
}

/** Puts the user in the room (leaving any other) and returns their audio token. */
export async function joinRoom(roomId: string, user: AuthUser) {
  const room = await C.rooms.findOne({ _id: roomId }, { projection: { hostId: 1, ownerId: 1, eventId: 1, status: 1 } });
  if (!room || room.status !== 'live') throw notFound('This room has ended');
  const _id = memberId(roomId, user.id);
  const prev = await C.participants.findOne({ _id });
  if (prev?.kicked) throw forbidden('The host removed you from this room');
  // Whoever opened the room comes back as its host, even after hosting passed on while they were out (see handOver)
  const owner = user.id === (room.ownerId ?? room.hostId);
  // Event rooms are round tables: everyone comes in on stage, muted.
  // ponytail: so maxSpeakers doesn't apply to them, maxRoomMembers does; page the stage if events reach several hundred people
  const role: Role = owner || room.hostId === user.id ? 'host' : room.eventId ? 'speaker' : 'listener';
  const entering = !prev || !!prev.leftAt;
  if (entering) {
    // Take a seat atomically before anything else: people racing for the last seat can't overfill the room.
    // The host always gets in; lowering the limit never removes anyone already inside.
    const { maxRoomMembers } = await getSettings();
    const seat = await C.rooms.updateOne(
      { _id: roomId, status: 'live', ...(role === 'host' ? {} : { listeners: { $lt: maxRoomMembers } }) },
      { $inc: { listeners: 1 } },
    );
    if (!seat.modifiedCount) throw new AppError(409, 'room_full', 'This room is full right now. Try again in a bit.');
    await leaveAll(user.id, roomId); // not this one: a second join running alongside may already have let them in
  }

  // Atomic: only a fresh (re)join wins, so double taps can't count someone twice
  let fresh = false;
  try {
    fresh = !prev
      ? await C.participants
          .insertOne({ _id, roomId, userId: user.id, role, handRaised: false, invited: false, joinedAt: new Date(), leftAt: null, kicked: false })
          .then(() => true, (e: { code?: number }) => (e.code === 11000 ? false : Promise.reject(e)))
      : prev.leftAt
        ? (await C.participants.updateOne(
            { _id, leftAt: { $ne: null } },
            { $set: { role, leftAt: null, joinedAt: new Date(), handRaised: false, invited: false, onCall: false } },
          )).modifiedCount > 0
        : false;
  } finally {
    // Lost a double-tap race (the other request is the one inside) or the write failed: give the seat back
    if (entering && !fresh) await C.rooms.updateOne({ _id: roomId }, { $inc: { listeners: -1 } });
  }
  if (fresh) {
    const r = await C.rooms.findOneAndUpdate(
      { _id: roomId },
      [
        { $set: { totalJoins: { $add: ['$totalJoins', 1] }, emptySince: null } },
        { $set: { peakListeners: { $max: ['$peakListeners', '$listeners'] } } },
      ],
      { returnDocument: 'after', projection: { listeners: 1 } },
    );
    await emitMember(roomId, user.id);
    // Back in charge: they are the room's listed host again (whoever stood in stays a co-host)
    if (owner && room.hostId !== user.id) await listHost(roomId, room.hostId, user.id);
    toAdmins('room.updated', { id: roomId, patch: { listeners: r?.listeners ?? 0 } });
    roomsChanged();
  }
  const now = (await roleIn(roomId, user.id))!;
  return { role: now, token: await joinToken(roomId, user.id, user.fullName, now !== 'listener'), livekitUrl };
}

/**
 * Takes them out of the room; false if they weren't in it. `why`: they 'left', their audio 'dropped' for good, or the
 * whole room's audio 'closed'. A host leaving or dropping hands the room on. The last one to leave ends it; a room that
 * only dropped waits out the admin's auto-end grace, so people whose network blipped can come back to it.
 */
export async function leaveRoom(roomId: string, userId: string, why: 'left' | 'dropped' | 'closed' = 'left') {
  const p = await C.participants.findOneAndUpdate(
    { _id: memberId(roomId, userId), leftAt: null },
    { $set: { leftAt: new Date(), handRaised: false, invited: false } },
    { projection: { role: 1 } },
  );
  if (!p) return false;
  // Out of the room = out of its audio: after a kick, a ban or a delete, a modified app can't stay on and keep talking
  if (why === 'left') await removeFromAudio(roomId, userId);
  // One $set stage reads the old values: the room is empty from now if this was the last person
  const r = await C.rooms.findOneAndUpdate(
    { _id: roomId },
    [{ $set: { emptySince: { $cond: [{ $lte: ['$listeners', 1] }, '$$NOW', '$emptySince'] }, listeners: { $max: [{ $subtract: ['$listeners', 1] }, 0] } } }],
    { returnDocument: 'after', projection: { listeners: 1 } },
  );
  leaveRoomChannel(userId, roomId);
  toRoom(roomId, 'room.member', { id: userId, left: true });
  if (why === 'left' && !(await C.participants.countDocuments({ roomId, leftAt: null }, { limit: 1 }))) {
    await endRoom(roomId, 'system');
    return true;
  }
  if (p.role === 'host' && why !== 'closed') await handOver(roomId, userId);
  toAdmins('room.updated', { id: roomId, patch: { listeners: r?.listeners ?? 0 } });
  roomsChanged();
  return true;
}

/** A host left: another host still inside carries on; with none, whoever has been in the room longest takes over. */
async function handOver(roomId: string, leftId: string) {
  const host = await C.participants.findOne({ roomId, leftAt: null, role: 'host' }, { sort: { joinedAt: 1 }, projection: { userId: 1 } });
  const next =
    host ??
    (await C.participants.findOneAndUpdate(
      { roomId, leftAt: null },
      { $set: { role: 'host', invited: false, handRaised: false } },
      { sort: { joinedAt: 1 }, projection: { userId: 1 } },
    ));
  if (!next) return;
  const nextId = next.userId as string;
  if (!host) {
    await setCanPublish(roomId, nextId, true);
    await emitMember(roomId, nextId);
  }
  await listHost(roomId, leftId, nextId);
}

/** The room's listed host (home cards, room details) is whoever runs it now. */
async function listHost(roomId: string, from: string, to: string) {
  if ((await C.rooms.updateOne({ _id: roomId, hostId: from }, { $set: { hostId: to } })).modifiedCount)
    toRoom(roomId, 'room.host', { roomId, host: (await cards([to]))(to) });
}

export async function leaveAll(userId: string, except?: string) {
  const rows = await C.participants.find({ userId, leftAt: null, ...(except && { roomId: { $ne: except } }) }, { projection: { roomId: 1 } }).toArray();
  for (const r of rows) await leaveRoom(r.roomId, userId);
}

export async function endRoom(roomId: string, by: 'host' | 'admin' | 'system') {
  const r = await C.rooms.findOneAndUpdate(
    { _id: roomId, status: 'live' },
    { $set: { status: 'ended', endedAt: new Date(), endedBy: by, listeners: 0 } },
    { projection: { title: 1, eventId: 1 } },
  );
  if (!r) return false;
  await C.participants.updateMany({ roomId, leftAt: null }, { $set: { leftAt: new Date(), handRaised: false, invited: false } });
  if (r.eventId) await C.events.updateOne({ _id: r.eventId, roomId }, { $set: { roomId: null } });
  await closeAudio(roomId);
  toRoom(roomId, 'room.ended', { roomId, by });
  toAdmins('room.ended', { id: roomId, at: Date.now(), by });
  roomsChanged();
  await activity('room.end', `“${r.title}” ended${by === 'host' ? '' : ` by ${by}`}`, `/admin/rooms/${roomId}`);
  return true;
}

export async function emitMember(roomId: string, userId: string) {
  const [p] = await members({ _id: memberId(roomId, userId), leftAt: null });
  if (p) toRoom(roomId, 'room.member', p);
}

export async function roomDetail(roomId: string, meId: string) {
  const room = await C.rooms.findOne({ _id: roomId });
  if (!room) throw notFound('Room not found');
  const [card, reported, me, stage, audience, thumbed] = await Promise.all([
    cards([room.hostId]),
    C.reports.findOne({ roomId, reporterId: meId }, { projection: { _id: 1 } }),
    C.participants.findOne({ _id: memberId(roomId, meId), leftAt: null }, { projection: { _id: 0, role: 1, handRaised: 1, invited: 1 } }),
    stageOf(roomId),
    members({ roomId, leftAt: null, role: 'listener' }, { sort: { handRaised: -1, joinedAt: 1 }, limit: 100 }),
    C.thumbs.distinct('toId', { roomId, fromId: meId }), // who I gave a thumbs up here
  ]);
  return {
    id: room._id, title: room.title, description: room.description, interest: room.interest, status: room.status,
    startedAt: room.startedAt, endedAt: room.endedAt, whatsappLink: room.whatsappLink, listeners: room.listeners, eventId: room.eventId,
    host: card(room.hostId), reported: !!reported, me: me ?? null, stage, audience, thumbed,
  };
}

/** Room and event titles and descriptions follow the length limits the admin sets. */
export async function assertRoomText(title: string, description: string) {
  const s = await getSettings();
  if (title.length < s.roomTitleMin || title.length > s.roomTitleMax) throw badRequest(`Title must be ${s.roomTitleMin}–${s.roomTitleMax} characters`);
  if (description.length < s.roomDescMin || description.length > s.roomDescMax)
    throw badRequest(`Description must be ${s.roomDescMin}–${s.roomDescMax} characters`);
}

/** Used by POST /rooms and by networking events going live. */
export async function createRoom(host: Pick<AuthUser, 'id' | 'fullName'>, o: { title: string; description: string; interest: string | null; eventId?: string }) {
  // A host starting a room is in it. An event room opens empty: its host joins like anyone else (as host),
  // and if nobody shows up the empty-room job ends it, so the next occurrence can start.
  const present = !o.eventId;
  if (present) await leaveAll(host.id);
  const now = new Date();
  const doc = {
    _id: uuid7(), title: o.title, description: o.description, interest: o.interest, hostId: host.id, ownerId: host.id, eventId: o.eventId ?? null,
    status: 'live', startedAt: now, endedAt: null, endedBy: null, whatsappLink: '', featured: false,
    listeners: present ? 1 : 0, peakListeners: present ? 1 : 0, totalJoins: present ? 1 : 0, emptySince: present ? null : now,
  };
  await C.rooms.insertOne(doc);
  if (present)
    await C.participants.insertOne({
      _id: memberId(doc._id, host.id), roomId: doc._id, userId: host.id, role: 'host', handRaised: false, invited: false, joinedAt: now, leftAt: null, kicked: false,
    });
  await redis.multi().incr(`c:${today()}:rooms`).expire(`c:${today()}:rooms`, 3 * 86400).exec();
  const { id, title, description, interest, hostId, startedAt, listeners } = out(doc);
  const room = { id, title, description, interest, hostId, startedAt, listeners };
  toAdmins('room.started', room);
  roomsChanged();
  await activity('room.start', `${host.fullName} started “${o.title}”`, `/admin/rooms/${id}`);
  // Every member hears about a host's room, but at most once every 3 hours: one account can't flood everyone's phone
  // with titles it chose (5 rooms an hour). People who turned on alerts for this host hear about each one.
  // An event announces itself once its room is linked (startDueEvents)
  if (!o.eventId) {
    const note = { actorId: host.id, entityId: id, data: { title: o.title }, push: { title: `${host.fullName} is live on Orier`, body: o.title } };
    const skip = [host.id, ...(await blockedWith(host.id))];
    const everyone = (await redis.set(`roomlive:${host.id}`, '1', 'EX', 3 * 3600, 'NX')) === 'OK';
    const fans = everyone ? [] : (await C.liveAlerts.distinct('userId', { targetId: host.id })).filter(u => !skip.includes(u));
    (everyone ? notifyAll('room_live', note, skip) : notify(fans, 'room_live', note)).catch(err => console.error('[room_live]', err));
  }
  return room;
}
