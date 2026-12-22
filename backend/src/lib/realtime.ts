import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { fastifyCookie } from '@fastify/cookie';
import { config } from '../config.ts';
import { redis } from './redis.ts';
import { C } from './db.ts';
import { ADMIN_COOKIE, adminFromToken, verifyAccess } from './auth.ts';

// Channels: u:<userId> (all of a user's devices), s:<sessionId>, r:<roomId> (room members + watching admins), admins.
let io: Server | undefined;

export const toUser = (userId: string, event: string, data: unknown) => io?.to(`u:${userId}`).emit(event, data);
export const toRoom = (roomId: string, event: string, data: unknown) => {
  io?.to(`r:${roomId}`).emit(event, data);
  io?.of('/admin').to(`r:${roomId}`).emit(event, data);
};
export const toAdmins = (event: string, data: unknown) => io?.of('/admin').to('admins').emit(event, data);

// The live-room list changed (opened, ended, people in/out): open Home / topic screens refetch it.
// ponytail: everyone on those screens refetches, so at most one push per 3 s per node; send the changed room instead if that load bites
let roomsTimer: NodeJS.Timeout | undefined;
let roomsDirty = false;
export function roomsChanged() {
  if (roomsTimer) {
    roomsDirty = true;
    return;
  }
  io?.emit('rooms.changed');
  roomsTimer = setTimeout(() => {
    roomsTimer = undefined;
    if (!roomsDirty) return;
    roomsDirty = false;
    roomsChanged();
  }, 3000);
  roomsTimer.unref();
}
/** Admin published legal text or edited the FAQ, or the events on Home changed: open apps refetch that query ('legal' / 'help' / 'home'). */
export const contentChanged = (key: 'legal' | 'help' | 'home') => io?.emit('content.changed', key);
export const disconnectSession = (sessionId: string) => io?.in(`s:${sessionId}`).disconnectSockets(true);
export const leaveRoomChannel = (userId: string, roomId: string) => io?.in(`u:${userId}`).socketsLeave(`r:${roomId}`);

// Presence: sorted set scored by last heartbeat, so a crashed node's users drop off by themselves.
const ONLINE_WINDOW = 90_000;
const touch = (ids: string[]) => ids.length && redis.zadd('online', ...ids.flatMap(id => [Date.now(), id])).catch(() => {});
export const onlineCount = () => redis.zcount('online', Date.now() - ONLINE_WINDOW, '+inf');
export async function onlineIds(ids: string[]) {
  if (!ids.length) return new Set<string>();
  const p = redis.pipeline();
  ids.forEach(id => p.zscore('online', id));
  const res = (await p.exec()) ?? [];
  return new Set(ids.filter((_, i) => Number(res[i]?.[1] ?? 0) > Date.now() - ONLINE_WINDOW));
}
export const pruneOnline = () => redis.zremrangebyscore('online', '-inf', Date.now() - ONLINE_WINDOW);

let pubsub: ReturnType<typeof redis.duplicate>[] = [];

export function attachRealtime(server: HttpServer) {
  // pub/sub waits out Redis blips. No REDIS_URL = single node, socket.io's default in-memory adapter.
  if (config.REDIS_URL) pubsub = [redis.duplicate({ maxRetriesPerRequest: null }), redis.duplicate({ maxRetriesPerRequest: null })];
  io = new Server(server, {
    transports: ['websocket'], // no long-polling → no sticky sessions needed behind a load balancer
    cors: { origin: config.CORS_ORIGINS, credentials: true },
    ...(pubsub.length && { adapter: createAdapter(pubsub[0], pubsub[1]) }),
  });

  io.use(async (socket, next) => {
    const s = await verifyAccess(socket.handshake.auth?.token).catch(() => null);
    if (!s) return next(new Error('unauthorized'));
    // One sign-in opening sockets by the hundred: each costs memory and a heartbeat. Per node
    if ((io!.of('/').adapter.rooms.get(`u:${s.userId}`)?.size ?? 0) >= 10) return next(new Error('too_many_connections'));
    socket.data = s;
    next();
  });

  io.on('connection', (socket: Socket) => {
    const { userId, sessionId } = socket.data as { userId: string; sessionId: string };
    socket.join([`u:${userId}`, `s:${sessionId}`]);
    touch([userId]);

    // Only people currently in the room get its live events. Whatever the client sends is untrusted: a thrown error here
    // is an unhandled rejection, which would take the whole node down. Each call is a DB read, so a loop gets refused
    let calls = 0, since = Date.now();
    socket.on('room.subscribe', async (roomId: unknown, ack: unknown) => {
      const reply = typeof ack === 'function' ? (ack as (ok: boolean) => void) : () => {};
      if (Date.now() - since > 60_000) (calls = 0), (since = Date.now());
      if (++calls > 30) return reply(false);
      const p = typeof roomId === 'string' && /^[0-9a-f-]{36}$/.test(roomId)
        ? await C.participants.findOne({ roomId, userId, leftAt: null }, { projection: { _id: 1 } }).catch(() => null)
        : null;
      if (p) socket.join(`r:${roomId}`);
      reply(!!p);
    });
    socket.on('room.unsubscribe', (roomId: unknown) => typeof roomId === 'string' && socket.leave(`r:${roomId}`));

    socket.on('disconnect', () => {
      if (!io?.of('/').adapter.rooms.get(`u:${userId}`)?.size) redis.zrem('online', userId).catch(() => {});
    });
  });

  const admin = io.of('/admin');
  admin.use(async (socket, next) => {
    const cookies = fastifyCookie.parse(socket.handshake.headers.cookie ?? '');
    const a = await adminFromToken(cookies[ADMIN_COOKIE]).catch(() => null);
    if (!a) return next(new Error('unauthorized'));
    socket.data = a;
    next();
  });
  admin.on('connection', socket => {
    socket.join('admins');
    socket.on('room.watch', (roomId: unknown) => typeof roomId === 'string' && socket.join(`r:${roomId}`));
    socket.on('room.unwatch', (roomId: unknown) => typeof roomId === 'string' && socket.leave(`r:${roomId}`));
  });

  // Heartbeat for everyone connected to this node.
  const beat = setInterval(() => touch([...new Set([...io!.of('/').sockets.values()].map(s => (s.data as { userId: string }).userId))]), 30_000);
  beat.unref();
  return io;
}

/** Drops sockets and the adapter's pub/sub clients; the HTTP server itself is closed by Fastify. */
export async function closeRealtime() {
  io?.disconnectSockets(true);
  io?.engine.close();
  pubsub.forEach(c => c.disconnect());
}
