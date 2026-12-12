import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { config } from '../config.ts';
import { badRequest } from './errors.ts';

const SIZES = { avatar: 800, photo: 1600, chat: 1600, event: 1200, landing: 1600, interest: 256, broadcast: 1200 };
export type UploadKind = keyof typeof SIZES;
export const APP_KINDS = ['avatar', 'photo', 'chat'] as const;
export const ADMIN_KINDS = ['event', 'landing', 'interest', 'broadcast'] as const;
export const MAX_UPLOAD = 5 * 1024 * 1024;

/**
 * Re-encodes every upload to WebP: strips EXIF/GPS, drops anything that isn't really an image,
 * and the random name means nobody can guess or overwrite another file.
 */
export async function saveImage(buf: Buffer, kind: UploadKind) {
  let out: Buffer;
  try {
    out = await sharp(buf, { limitInputPixels: 50_000_000 })
      .rotate()
      .resize(SIZES[kind], SIZES[kind], { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw badRequest('That file is not a supported image', 'invalid_image');
  }
  const name = `${kind}/${randomUUID()}.webp`;
  await mkdir(join(config.UPLOAD_DIR, kind), { recursive: true });
  await writeFile(join(config.UPLOAD_DIR, name), out);
  return `${config.PUBLIC_URL}/uploads/${name}`;
}

/** Only our own upload URLs may be stored (no hot-linked or tracking images). */
export const UploadUrl = z
  .string()
  .max(300)
  .refine(u => u.startsWith(`${config.PUBLIC_URL}/uploads/`) && !u.includes('..'), 'Upload the image first');

/** Deletes one of our uploads from disk (account deletion, replaced images). Unknown URLs are ignored. */
export async function removeUpload(url: string | null | undefined) {
  const prefix = `${config.PUBLIC_URL}/uploads/`;
  if (!url?.startsWith(prefix) || url.includes('..')) return;
  await unlink(join(config.UPLOAD_DIR, url.slice(prefix.length))).catch(() => {});
}
