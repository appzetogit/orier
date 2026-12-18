import { useEffect, useReducer } from 'react';
import { DeviceEventEmitter, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { AudioSession } from '@livekit/react-native';
import { ConnectionState, Room, RoomEvent, Track } from 'livekit-client';
import { create } from 'zustand';
import { api, type JoinedRoom } from '@services/api';
import type { ApiError } from '@services/apiClient';
import { confirmDialog, permissionDialog } from '@components/DialogHost';
import { report } from '@services/diagnostics';
import { queryClient } from '@services/queryClient';
import { getSocket } from '@services/socket';

export type MicState = 'speaking' | 'on' | 'off';

// One live room at a time. Audio outlives the room screen, so minimizing keeps you in the room.
// Created on first use: index.js registers the WebRTC globals after all imports have run.
let room: Room | null = null;
const audio = () => {
  if (!room) {
    // The phone already levels call audio; WebRTC's gain on top (+9 dB, compressed to -3 dBFS) made voices loud and cracked
    room = new Room({ audioCaptureDefaults: { autoGainControl: false } });
    // Someone's voice starts playing: put back the call mode Android may have dropped while the room was quiet
    room.on(RoomEvent.TrackSubscribed, t => t.kind === Track.Kind.Audio && RoomAudio?.callMode());
    // Back after a long network loss: the server took us out of the room meanwhile, so go back in (changes nothing if it didn't)
    room.on(RoomEvent.Reconnected, async () => {
      const id = connectedTo;
      if (!id) return;
      try {
        const { room: detail } = await api.joinRoom(id);
        getSocket()?.emit('room.subscribe', id);
        queryClient.setQueryData(['room', id], old => old && detail);
      } catch (e) {
        if ([403, 404].includes((e as ApiError).status ?? 0)) exitRoom(); // removed, or the room ended
      }
    });
    // Audio lost while still in the room, for the admin's App diagnosis. Not: leaving (clears connectedTo first), signed in
    // elsewhere, removed, or the room ending (LiveKit DisconnectReason 1, 2, 4, 5, 10)
    room.on(RoomEvent.Disconnected, reason =>
      connectedTo && ![1, 2, 4, 5, 10].includes(reason ?? 0) &&
      report('audio', `Room audio disconnected (LiveKit reason ${reason ?? 0})`, { context: { roomId: connectedTo } }),
    );
    room.on(RoomEvent.MediaDevicesError, e => report('audio', `Microphone or speaker failed: ${e.message}`, { context: { roomId: connectedTo } }));
  }
  return room;
};
let connectedTo: string | null = null;

/**
 * Room you're in (null = none); `open` = the room screen is showing; `unread` = chat messages since you last had the chat
 * open; `onCall` = you're on a phone call.
 */
export const useActiveRoom = create<{ id: string | null; title: string; open: boolean; chatOpen: boolean; unread: number; onCall: boolean }>(() => ({
  id: null,
  title: '',
  open: false,
  chatOpen: false,
  unread: 0,
  onCall: false,
}));

/** Tells the room we're on a call (phone icon instead of the mic) or back from it. */
async function tellCall() {
  const { id, onCall } = useActiveRoom.getState();
  if (!id) return;
  // No status = never reached the server (a call can take mobile data down with it): try again
  await api.setOnCall(id, onCall).catch((e: ApiError) => e.status || setTimeout(tellCall, 5000));
}
// RoomAudio.kt has already cut the mic and the room's sound by the time this arrives
DeviceEventEmitter.addListener('roomCall', (onCall: boolean) => {
  useActiveRoom.setState({ onCall });
  tellCall();
});

// Android foreground service (RoomAudioService.kt): audio and mic keep going with the app in the background
const RoomAudio: { start: (title: string, mic: boolean) => void; stop: () => void; callMode: () => void } | undefined =
  NativeModules.RoomAudio;

export async function enterRoom({ room, token, livekitUrl }: JoinedRoom) {
  useActiveRoom.setState(s => ({ id: room.id, title: room.title, unread: s.id === room.id ? s.unread : 0 }));
  // Still connected (or reconnecting). Audio that was lost for good, like after a long call without data, connects again
  if ((connectedTo === room.id && audio().state !== ConnectionState.Disconnected) || !token || !livekitUrl) return;
  await leaveAudio();
  connectedTo = room.id;
  try {
    await AudioSession.startAudioSession();
    await audio().connect(livekitUrl, token);
    RoomAudio?.start(room.title, false);
  } catch (e) {
    report('audio', `Couldn’t connect room audio: ${(e as Error).message}`, { stack: (e as Error).stack, context: { roomId: room.id } });
    // Forget the failed attempt so re-opening the room tries again
    await leaveAudio().catch(() => {});
    throw e;
  }
}

/** Joining another room takes you out of this one (a host's room carries on without them): ask first. */
export async function canJoin(id: string) {
  const { id: current, title } = useActiveRoom.getState();
  return (
    !current ||
    current === id ||
    confirmDialog({
      icon: 'swap-horizontal',
      title: `Leave “${title}”?`,
      message: 'Joining this room takes you out of the one you’re in.',
      confirmLabel: 'Join',
    })
  );
}

export function exitRoom() {
  useActiveRoom.setState({ id: null, title: '', unread: 0 });
  return leaveAudio();
}

async function leaveAudio() {
  if (!connectedTo) return;
  connectedTo = null;
  RoomAudio?.stop();
  await audio().disconnect();
  await AudioSession.stopAudioSession();
}

/** True once LiveKit has the stage grant for us; it lands a moment after the server moves us on stage. */
function canSpeak(waitMs = 8000) {
  const r = audio();
  const ok = () => !!r.localParticipant.permissions?.canPublish;
  if (ok()) return Promise.resolve(true);
  return new Promise<boolean>(resolve => {
    const done = (v: boolean) => {
      clearTimeout(timer);
      r.off(RoomEvent.ParticipantPermissionsChanged, check);
      resolve(v);
    };
    const check = () => ok() && done(true);
    const timer = setTimeout(() => done(false), waitMs);
    r.on(RoomEvent.ParticipantPermissionsChanged, check);
  });
}

/** Speakers only: the server grants publish rights while you're on stage. */
export async function setMic(on: boolean) {
  if (audio().state !== ConnectionState.Connected) throw new Error('Audio is still connecting, try again in a moment');
  if (on && !(await canSpeak())) throw new Error('You can’t speak in this room right now');
  if (on && Platform.OS === 'android') {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    if (r !== PermissionsAndroid.RESULTS.GRANTED)
      return permissionDialog('Microphone permission needed', 'Allow microphone access to speak in rooms.', r === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN);
    // Re-declare the service as using the mic, or Android silences it in the background
    RoomAudio?.start(useActiveRoom.getState().title, true);
    RoomAudio?.callMode(); // echo cancelling needs it, see RoomAudio.callMode
  }
  await audio().localParticipant.setMicrophoneEnabled(on);
}

const EVENTS = [
  RoomEvent.ActiveSpeakersChanged,
  RoomEvent.TrackMuted,
  RoomEvent.TrackUnmuted,
  RoomEvent.TrackPublished,
  RoomEvent.TrackUnpublished,
  RoomEvent.LocalTrackPublished,
  RoomEvent.LocalTrackUnpublished,
  RoomEvent.ParticipantPermissionsChanged,
  RoomEvent.ConnectionStateChanged,
];

/** Mic state of anyone in the room (by user id), re-rendering as people talk or mute. */
export function useMicStates() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    EVENTS.forEach(e => audio().on(e, bump));
    return () => {
      EVENTS.forEach(e => audio().off(e, bump));
    };
  }, []);
  return (id: string): MicState => {
    const r = audio();
    const p = id === r.localParticipant.identity ? r.localParticipant : r.remoteParticipants.get(id);
    return !p?.isMicrophoneEnabled ? 'off' : p.isSpeaking ? 'speaking' : 'on';
  };
}
