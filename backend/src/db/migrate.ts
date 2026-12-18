import type { IndexDescription } from 'mongodb';
import { C, mongo } from '../lib/db.ts';

const INDEXES: [keyof typeof C, IndexDescription[]][] = [
  [
    'users',
    [
      { key: { phone: 1 }, unique: true },
      { key: { onboardingStep: 1, status: 1, _id: -1 } },
      { key: { location: 1 } },
      { key: { superUser: 1 }, partialFilterExpression: { superUser: true } }, // Home's event hosts
    ],
  ],
  ['sessions', [{ key: { refreshHash: 1 }, unique: true }, { key: { prevHash: 1 } }, { key: { userId: 1, revokedAt: 1 } }, { key: { pushToken: 1 } }]],
  ['connections', [{ key: { userId: 1, status: 1 } }, { key: { otherId: 1, status: 1 } }]],
  ['liveAlerts', [{ key: { targetId: 1 } }]],
  ['blocks', [{ key: { blockerId: 1 } }, { key: { blockedId: 1 } }]],
  ['eventRsvps', [{ key: { eventId: 1 } }, { key: { userId: 1 } }]],
  ['rooms', [{ key: { status: 1, listeners: -1 } }, { key: { hostId: 1, _id: -1 } }, { key: { eventId: 1 } }]],
  ['participants', [{ key: { roomId: 1, leftAt: 1, role: 1 } }, { key: { userId: 1, leftAt: 1 } }]],
  ['roomMessages', [{ key: { roomId: 1, _id: -1 } }]],
  ['roomMessageLikes', [{ key: { messageId: 1, userId: 1 } }]],
  ['thumbs', [{ key: { roomId: 1, fromId: 1 } }, { key: { toId: 1 } }]],
  ['reports', [{ key: { roomId: 1, reporterId: 1 }, unique: true }, { key: { status: 1, _id: -1 } }, { key: { targetId: 1, status: 1 } }, { key: { reporterId: 1 } }]],
  ['conversations', [{ key: { userLow: 1, userHigh: 1 }, unique: true }, { key: { userLow: 1, lastMessageAt: -1 } }, { key: { userHigh: 1, lastMessageAt: -1 } }]],
  ['messages', [{ key: { conversationId: 1, _id: -1 } }]],
  ['notifications', [{ key: { userId: 1, _id: -1 } }, { key: { userId: 1, readAt: 1 } }]],
  ['broadcasts', [{ key: { status: 1, _id: 1 } }]],
  ['taxonomy', [{ key: { kind: 1, position: 1 } }]],
  ['legal', [{ key: { doc: 1, version: -1 }, unique: true }]],
  ['admins', [{ key: { emailLower: 1 }, unique: true }]],
  ['audit', [{ key: { targetType: 1, targetId: 1, _id: -1 } }]],
  // Diagnostics expire on their own: issues after 60 days, a phone 180 days after it last checked in
  ['devices', [{ key: { lastSeenAt: 1 }, expireAfterSeconds: 180 * 86400 }, { key: { userId: 1 } }]],
  [
    'appIssues',
    [{ key: { receivedAt: 1 }, expireAfterSeconds: 60 * 86400 }, { key: { kind: 1, _id: -1 } }, { key: { installId: 1, _id: -1 } }, { key: { fingerprint: 1, _id: -1 } }],
  ],
];

/** Creates indexes. Safe to re-run. Content (taxonomy, legal, landing) comes from the admin panel; the first admin from `npm run admin:create`. */
export async function migrate() {
  for (const [name, indexes] of INDEXES) await C[name].createIndexes(indexes);
  console.log('mongo ready: indexes');
}

if (import.meta.main) {
  await migrate();
  await mongo.close();
}
