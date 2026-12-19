import { defineConfig } from 'vitest/config';

// Tests need MongoDB + Redis. TEST_MONGODB_URL can be the Atlas cluster with a *_test database name;
// that database is dropped and re-seeded on every run. Set here (not in test.env) so globalSetup sees them too.
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URL: process.env.TEST_MONGODB_URL ?? 'mongodb://localhost:27017/orier_test',
  REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/1',
  UPLOAD_DIR: './.test-uploads',
  SMS_APP_HASHES: 'OurAppHash+',
});

export default defineConfig({
  test: {
    globalSetup: './test/setup.ts',
    fileParallelism: false, // one DB, one Redis
    testTimeout: 15_000,
  },
});
