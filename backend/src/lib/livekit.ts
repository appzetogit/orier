import { AccessToken, RoomServiceClient, WebhookReceiver } from 'livekit-server-sdk';
import { config } from '../config.ts';

const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = config;
const on = !!(url && key && secret);
const rooms = on ? new RoomServiceClient(url!.replace(/^ws/, 'http'), key, secret) : null;
export const webhook = on ? new WebhookReceiver(key!, secret!) : null;
export const livekitUrl = url ?? null;

/** Join token; only stage members (host/speaker) may publish audio. Null when LiveKit isn't configured. */
export async function joinToken(roomId: string, userId: string, name: string, canPublish: boolean) {
  if (!on) return null;
  // Only needs to last until the app connects: LiveKit hands connected apps fresh tokens itself. A kicked or banned user's
  // copy goes stale soon (the webhook takes them off the audio anyway)
  const at = new AccessToken(key, secret, { identity: userId, name, ttl: '30m' });
  at.addGrant({ room: roomId, roomJoin: true, canPublish, canSubscribe: true, canPublishData: false });
  return at.toJwt();
}

// Participant may not be connected to audio right now; that's fine.
const quiet = (p?: Promise<unknown>) => p?.catch(() => {});

export const setCanPublish = (roomId: string, userId: string, canPublish: boolean) =>
  quiet(rooms?.updateParticipant(roomId, userId, { permission: { canPublish, canSubscribe: true, canPublishData: false } }));
/** Still connected to the room's audio? (A reconnect fires participant_left for the old connection.) */
export const inAudio = (roomId: string, userId: string) =>
  rooms ? rooms.getParticipant(roomId, userId).then(() => true, () => false) : Promise.resolve(false);
export const removeFromAudio =(roomId: string, userId: string) => quiet(rooms?.removeParticipant(roomId, userId));
export const closeAudio = (roomId: string) => quiet(rooms?.deleteRoom(roomId));
export const muteInAudio = (roomId: string, userId: string) =>
  quiet(
    rooms?.getParticipant(roomId, userId).then(p =>
      Promise.all(p.tracks.filter(t => !t.muted).map(t => rooms.mutePublishedTrack(roomId, userId, t.sid, true))),
    ),
  );
