import { redis } from './redis.ts';

/** Run fn every ms on exactly one API node (Redis lock), so N nodes don't do the work N times. */
export function every(name: string, ms: number, fn: () => Promise<unknown>) {
  const t = setInterval(async () => {
    const got = await redis.set(`lock:${name}`, '1', 'PX', ms - 50, 'NX').catch(() => null);
    if (got === 'OK') await fn().catch(err => console.error(`[job ${name}]`, err));
  }, ms);
  t.unref();
  return t;
}
