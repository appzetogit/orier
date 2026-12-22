import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { config } from '../config.ts';
import { badRequest } from './errors.ts';

const SIZES = { avatar: 800, photo: 1600, chat: 1600, event: 1200, landing: 1600, interest: 256, broadcast: 1200 };
export type UploadKind = keyof typeof SIZES;
export const APP_KINDS = ['avatar', 'photo', 'chat', 'event'] as const;
export const ADMIN_KINDS = ['landing', 'interest', 'broadcast'] as const;
export const MAX_UPLOAD = 5 * 1024 * 1024;

/** Part of the upright (EXIF-rotated) image to keep, as fractions of its width and height: "x,y,w,h". */
export const Crop = z
  .string()
  .regex(/^[\d.]+(,[\d.]+){3}$/, 'Invalid crop')
  .transform(s => s.split(',').map(Number) as [number, number, number, number])
  .refine(([x, y, w, h]) => x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1.001 && y + h <= 1.001, 'Invalid crop');

/**
 * Re-encodes every upload to WebP: strips EXIF/GPS, drops anything that isn't really an image,
 * and the random name means nobody can guess or overwrite another file. The name starts with the uploader's id (ownUpload).
 */
export async function saveImage(buf: Buffer, kind: UploadKind, owner: string, crop?: z.infer<typeof Crop>) {
  let out: Buffer;
  try {
    const img = sharp(buf, { limitInputPixels: 50_000_000 }).autoOrient();
    if (crop) {
      const { width: W, height: H } = (await img.metadata()).autoOrient;
      const [x, y, w, h] = crop;
      const left = Math.min(Math.round(x * W), W - 1);
      const top = Math.min(Math.round(y * H), H - 1);
      img.extract({ left, top, width: Math.max(1, Math.min(Math.round(w * W), W - left)), height: Math.max(1, Math.min(Math.round(h * H), H - top)) });
    }
    out = await img.resize(SIZES[kind], SIZES[kind], { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  } catch {
    throw badRequest('That file is not a supported image', 'invalid_image');
  }
  const name = `${kind}/${owner}_${randomUUID()}.webp`;
  await mkdir(join(config.UPLOAD_DIR, kind), { recursive: true });
  await writeFile(join(config.UPLOAD_DIR, name), out);
  return `${config.PUBLIC_URL}/uploads/${name}`;
}

/** Only our own upload URLs may be stored (no hot-linked or tracking images). */
export const UploadUrl = z
  .string()
  .max(300)
  .refine(u => u.startsWith(`${config.PUBLIC_URL}/uploads/`) && !u.includes('..'), 'Upload the image first');

/**
 * `userId` uploaded it. Profiles and events may only point at their owner's own files: deleting the account or event
 * deletes them, so someone else's photo there would go too. Files from before owners were in the name match nobody.
 */
export const ownUpload = (url: string, userId: string) =>
  url.startsWith(`${config.PUBLIC_URL}/uploads/`) && url.slice(url.lastIndexOf('/') + 1).startsWith(`${userId}_`);

/** Deletes one of our uploads from disk (account deletion, replaced images). Unknown URLs are ignored. */
export async function removeUpload(url: string | null | undefined) {
  const prefix = `${config.PUBLIC_URL}/uploads/`;
  if (!url?.startsWith(prefix) || url.includes('..')) return;
  await unlink(join(config.UPLOAD_DIR, url.slice(prefix.length))).catch(() => {});
}
