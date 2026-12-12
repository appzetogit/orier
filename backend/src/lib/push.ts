import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { config } from '../config.ts';
import { C } from './db.ts';

export type Push = { title: string; body: string; data?: Record<string, string> };
/** Tests read sent pushes from here. */
export const pushOutbox: (Push & { userIds: string[] })[] = [];

const sa = config.FCM_SERVICE_ACCOUNT
  ? (JSON.parse(readFileSync(config.FCM_SERVICE_ACCOUNT, 'utf8')) as { client_email: string; private_key: string; project_id: string })
  : null;
let oauth: { token: string; exp: number } | undefined;

/** Google OAuth token for FCM v1, signed with the service account (no firebase-admin needed). */
async function accessToken(s: NonNullable<typeof sa>) {
  if (oauth && oauth.exp > Date.now() + 60_000) return oauth.token;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: s.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`;
  const assertion = `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(s.private_key, 'base64url')}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const j = (await res.json()) as { access_token: string; expires_in: number };
  oauth = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return oauth.token;
}

/** Push to every signed-in device of these users. Never throws: a missed push must not fail the request. */
export async function pushToUsers(userIds: string[], msg: Push) {
  if (!userIds.length) return;
  if (config.isTest) return void pushOutbox.push({ ...msg, userIds });
  if (!sa) return;
  try {
    const rows = await C.sessions.find({ userId: { $in: userIds }, revokedAt: null, pushToken: { $type: 'string' } }, { projection: { pushToken: 1 } }).toArray();
    const token = await accessToken(sa);
    // 100 requests in flight at a time: a 2000-user broadcast batch shouldn't open 2000 sockets
    for (let i = 0; i < rows.length; i += 100)
      await Promise.allSettled(
        rows.slice(i, i + 100).map(async ({ pushToken }) => {
          const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
            method: 'POST',
            headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
            body: JSON.stringify({ message: { token: pushToken, notification: { title: msg.title, body: msg.body }, data: msg.data } }),
            signal: AbortSignal.timeout(10_000),
          });
          // Uninstalled app / expired token: stop sending to it
          if (res.status === 404 || res.status === 400) await C.sessions.updateMany({ pushToken }, { $set: { pushToken: null } });
        }),
      );
  } catch (err) {
    console.error('[push]', err);
  }
}
