import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

const OPTS: ScryptOptions = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((ok, fail) => scrypt(password, salt, 64, OPTS, (err, key) => (err ? fail(err) : ok(key))));

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [, salt, hash] = stored.split('$');
  const key = await derive(password, Buffer.from(salt ?? '', 'base64'));
  const expected = Buffer.from(hash ?? '', 'base64');
  return expected.length === key.length && timingSafeEqual(key, expected);
}

/** Same cost as a real check, so "no such admin" and "wrong password" take equal time. */
export const DUMMY_HASH = await hashPassword('not-a-real-password');
