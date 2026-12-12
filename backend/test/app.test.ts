import { afterAll, expect, test } from 'vitest';
import { buildApp } from '../src/app.ts';

const app = await buildApp();
afterAll(() => app.close());

test('health', async () => {
  const res = await app.inject('/health');
  expect(res.statusCode).toBe(200);
  expect(res.headers['x-content-type-options']).toBe('nosniff'); // helmet on
});

test('unknown route uses the error shape', async () => {
  const res = await app.inject('/nope');
  expect(res.statusCode).toBe(404);
  expect(res.json()).toEqual({ error: { code: 'not_found', message: 'Route not found' } });
});

test('ready checks MongoDB and Redis', async () => {
  expect((await app.inject('/ready')).statusCode).toBe(200);
});
