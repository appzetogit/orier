import { C } from '../../lib/db.ts';
import { revokeUser } from '../../lib/auth.ts';
import { removeUpload } from '../../lib/storage.ts';
import { endRoom, leaveAll } from '../rooms/service.ts';
import { removeEvents } from '../events/routes.ts';

/** Every field a user document has, at its default (the app reads them all from GET /me). */
export const newUser = (id: string, phone: string) => {
  const now = new Date();
  return {
    _id: id, phone, fullName: '', gender: null, dob: null, position: '', company: '', location: '', avatarUrl: null,
    bio: '', about: '', website: '', linkedin: '', instagram: '', extraLinks: [], photos: [], experiences: [], experienceYears: 0, education: [],
    verified: false, superUser: false, status: 'active', statusReason: null, suspendedUntil: null, onboardingStep: 'personal',
    consentAt: null, termsVersion: null, privacyVersion: null, connectionsCount: 0, thumbsCount: 0, createdAt: now, lastActiveAt: now, deletedAt: null,
  };
};

async function removeFromRooms(userId: string) {
  for (const r of await C.rooms.find({ hostId: userId, status: 'live' }, { projection: { _id: 1 } }).toArray()) await endRoom(r._id, 'system');
  await leaveAll(userId);
}

type Sanction = { status: 'active' | 'suspended' | 'banned'; statusReason: string | null; suspendedUntil: Date | null };

/** Suspend / ban / reinstate. Anything but active signs them out and pulls them out of rooms immediately. */
export async function sanction(userIds: string[], s: Sanction) {
  await C.users.updateMany({ _id: { $in: userIds }, status: { $ne: 'deleted' } }, { $set: s });
  if (s.status !== 'active')
    for (const id of userIds) {
      await revokeUser(id);
      await removeFromRooms(id);
    }
}

/**
 * Account deletion (user or admin). PII is erased right away; the document stays so their old room chat and
 * DMs still render as "Deleted user". The phone is freed, so the number can sign up again.
 */
export async function deleteAccount(userId: string) {
  await revokeUser(userId);
  await removeFromRooms(userId);
  const u = await C.users.findOne({ _id: userId }, { projection: { avatarUrl: 1, photos: 1 } });
  const friends = await C.connections.distinct('otherId', { userId, status: 'accepted' });
  await C.users.updateMany({ _id: { $in: friends } }, { $inc: { connectionsCount: -1 } });
  const going = await C.eventRsvps.distinct('eventId', { userId });
  await C.events.updateMany({ _id: { $in: going }, rsvps: { $gt: 0 } }, { $inc: { rsvps: -1 } });
  await Promise.all([
    C.connections.deleteMany({ $or: [{ userId }, { otherId: userId }] }),
    C.liveAlerts.deleteMany({ $or: [{ userId }, { targetId: userId }] }),
    C.notifications.deleteMany({ $or: [{ userId }, { actorId: userId }] }),
    C.eventRsvps.deleteMany({ userId }),
    C.thumbs.deleteMany({ toId: userId }),
    removeEvents({ hostId: userId }), // events they hosted go with them
  ]);
  const { _id, createdAt, lastActiveAt, ...blank } = newUser(userId, `deleted:${userId}`);
  await C.users.updateOne({ _id: userId }, { $set: { ...blank, status: 'deleted', deletedAt: new Date() } });
  await Promise.all([u?.avatarUrl, ...(u?.photos ?? [])].map(removeUpload));
}
