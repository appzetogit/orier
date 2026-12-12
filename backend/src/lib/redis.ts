import { Redis } from 'ioredis';
import { config } from '../config.ts';

// ponytail: no REDIS_URL = in-process Redis (dev only: data lost on restart, single node). Set REDIS_URL before going multi-node.
export const redis: Redis = config.REDIS_URL
  ? new Redis(config.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 2 })
  : (new (await import('ioredis-mock')).default() as unknown as Redis);
redis.on('error', err => console.error('[redis]', err.message));

if (!config.REDIS_URL) {
  // The mock has no HyperLogLog: a set gives the same answers (exact instead of approximate), also inside multi().
  redis.defineCommand('pfadd', { numberOfKeys: 1, lua: "return redis.call('SADD', KEYS[1], unpack(ARGV)) > 0 and 1 or 0" });
  redis.defineCommand('pfcount', { numberOfKeys: 1, lua: "return redis.call('SCARD', KEYS[1])" });
}
