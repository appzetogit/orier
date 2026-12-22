import { config } from './config.ts';
import { buildApp } from './app.ts';
import { startJobs } from './jobs.ts';
import { mongo } from './lib/db.ts';
import { redis } from './lib/redis.ts';

// A stray rejected promise (a socket handler, a fire-and-forget call) is a bug to log, not a reason to drop every user's connection
process.on('unhandledRejection', err => console.error('[unhandled rejection]', err));

const app = await buildApp();
await app.listen({ port: config.PORT, host: config.HOST });
const jobs = startJobs();

for (const sig of ['SIGINT', 'SIGTERM'])
  process.once(sig, async () => {
    jobs.forEach(clearInterval);
    await app.close(); // stops accepting, waits for in-flight requests
    await mongo.close();
    redis.disconnect();
    process.exit(0);
  });
