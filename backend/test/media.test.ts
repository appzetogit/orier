import sharp from 'sharp';
import { expect, test } from 'vitest';
import { api, app, member } from './helpers.ts';

test('avatar crop is taken from the photo as the phone shows it (EXIF-rotated)', async () => {
  const m = await member();
  // Stored 200×100, red on top, blue below, with "rotate 90° clockwise" in EXIF: upright it is 100×200, blue left, red right
  const half = (r: number, b: number) => ({ create: { width: 200, height: 50, channels: 3 as const, background: { r, g: 0, b } } });
  const jpeg = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#000' } })
    .composite([{ input: half(255, 0), top: 0, left: 0 }, { input: half(0, 255), top: 50, left: 0 }])
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
  const upload = async (crop: string) => {
    const b = 'orier-test-boundary';
    const body = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
      jpeg,
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    return api(m.token, 'POST', `/media?kind=avatar&crop=${crop}`, body, { 'content-type': `multipart/form-data; boundary=${b}` });
  };
  const saved = async (crop: string) => {
    const res = await upload(crop);
    expect(res.statusCode).toBe(200);
    const img = sharp((await app.inject(new URL(res.json().url).pathname)).rawPayload);
    const [{ width, height }, { channels }] = await Promise.all([img.metadata(), img.stats()]);
    return { width, height, red: channels[0]!.mean, blue: channels[2]!.mean };
  };

  const right = await saved('0.5,0,0.5,0.5');
  expect([right.width, right.height]).toEqual([50, 100]);
  expect(right.red).toBeGreaterThan(200);
  expect(right.blue).toBeLessThan(50);
  expect((await saved('0,0.5,0.5,0.5')).blue).toBeGreaterThan(200);
  for (const bad of ['0.8,0,0.5,0.5', '0,0,0,1', '1,2,3', 'x']) expect((await upload(bad)).statusCode).toBe(400);
});
