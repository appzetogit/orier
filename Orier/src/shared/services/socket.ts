import { useEffect, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';
import { API_URL, getAccessToken, refreshSession } from './apiClient';
import { queryClient } from './queryClient';
import { api } from './api';
import { useAuthStore } from '../../features/auth/authStore';

// Server → app push only (all actions go over REST). One socket per signed-in app.
let socket: Socket | null = null;

export function connectSocket() {
  if (socket) return socket;
  socket = io(API_URL, {
    transports: ['websocket'],
    // Read the token on every (re)connect: it rotates every 15 min
    auth: cb => cb({ token: getAccessToken() }),
  });
  // Expired token → refresh once, then let socket.io retry with the new one
  socket.on('connect_error', async err => {
    if (err.message === 'unauthorized' && (await refreshSession().catch(() => null))) socket?.connect();
  });
  // An admin changed this account (verified badge, super user role)
  const refreshMe = () => api.me().then(useAuthStore.getState().setMe, () => {});
  socket.on('me.changed', refreshMe);
  // Pushes sent while we were offline / in the background are lost: refetch what's on screen
  let reconnect = false;
  socket.on('connect', () => {
    if (reconnect) {
      queryClient.invalidateQueries();
      refreshMe();
    }
    reconnect = true;
  });
  // A room opened or ended somewhere, or its headcount moved: refetch the live lists on screen (others are only marked stale)
  socket.on('rooms.changed', () => ['home', 'rooms'].forEach(k => queryClient.invalidateQueries({ queryKey: [k] })));
  // Admin published terms/privacy ('legal') or edited the FAQ ('help')
  socket.on('content.changed', (key: string) => queryClient.invalidateQueries({ queryKey: [key] }));
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

export const getSocket = () => socket;

/** Subscribe to a server event while the component is mounted; the handler may change between renders. */
export function useSocketEvent<T = any>(event: string, handler: (data: T) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const s = connectSocket();
    const fn = (data: T) => ref.current(data);
    s.on(event, fn);
    return () => {
      s.off(event, fn);
    };
  }, [event]);
}

/** Room events (chat, stage, end) only reach sockets that joined the room channel; re-joins after a reconnect. */
export function useRoomChannel(roomId: string | null) {
  useEffect(() => {
    if (!roomId) return;
    const s = connectSocket();
    const join = () => s.emit('room.subscribe', roomId);
    join();
    s.on('connect', join);
    return () => {
      s.off('connect', join);
      s.emit('room.unsubscribe', roomId);
    };
  }, [roomId]);
}
