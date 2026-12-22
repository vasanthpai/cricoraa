import { env } from './env';
import { IMAGE_BUCKET, publicImageUrl } from './image-url';
import { supabase } from './supabase';

/**
 * Logos and banners in the public `images` bucket. Rows hold the path, never a link, so pages
 * only show pictures uploaded here (docs/adr/0018).
 */

/** A path never changes its picture: a new upload gets a new name. */
const CACHE_SECONDS = '31536000';
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

/** A cover is a blog post's picture, the size of a link preview. */
export type ImageKind = 'logo' | 'banner' | 'cover';

const LOGO_MAX_SIDE = 320;
const WIDE_WIDTH = 1200;
/** Width over height. */
const RATIO = { banner: 3, cover: 1200 / 630 };

/** A message for the organizer about the picture they chose. */
export class ImageProblem extends Error {}

export const imageUrl = (path: string): string => publicImageUrl(env.supabaseUrl ?? '', path);

export type Frame = {
  /** The part of the picture that is used. */
  source: { x: number; y: number; width: number; height: number };
  width: number;
  height: number;
};

/**
 * Logos keep their shape and all of the picture; banners are cut to 3:1 and covers to 1200×630
 * around the middle.
 */
export function frameFor(kind: ImageKind, width: number, height: number): Frame {
  if (kind === 'logo') {
    const scale = Math.min(1, LOGO_MAX_SIDE / Math.max(width, height));
    return {
      source: { x: 0, y: 0, width, height },
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    };
  }
  const ratio = RATIO[kind];
  const used = {
    width: Math.min(width, height * ratio),
    height: Math.min(height, width / ratio),
  };
  const outWidth = Math.max(1, Math.round(Math.min(WIDE_WIDTH, used.width)));
  return {
    source: { x: (width - used.width) / 2, y: (height - used.height) / 2, ...used },
    width: outWidth,
    height: Math.max(1, Math.round(outWidth / ratio)),
  };
}

/**
 * Resizes on the phone before upload. Drawing it again also drops what the camera hides in the
 * file, such as where the photo was taken.
 */
async function shrink(file: File, kind: ImageKind): Promise<Blob> {
  if (file.size > MAX_SOURCE_BYTES) throw new ImageProblem('This picture is too big (25 MB).');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new ImageProblem('Couldn’t read this picture. Choose a PNG, JPEG or WebP.');
  });
  const frame = frameFor(kind, bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = frame.width;
  canvas.height = frame.height;
  const { x, y, width, height } = frame.source;
  canvas.getContext('2d')?.drawImage(bitmap, x, y, width, height, 0, 0, frame.width, frame.height);
  bitmap.close();
  // Logos can be see-through. Browsers that can't write WebP give a PNG instead.
  const type = kind === 'logo' ? 'image/webp' : 'image/jpeg';
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
  if (!blob) throw new ImageProblem('Couldn’t resize this picture. Try another one.');
  return blob;
}

const EXTENSION: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

/** Uploads a picture to the team's, tournament's or post's folder and returns its path. */
export async function uploadImage(
  folder: `${'teams' | 'tournaments' | 'posts'}/${string}`,
  file: File,
  kind: ImageKind,
): Promise<string> {
  if (!supabase) throw new Error('Supabase is not configured');
  const blob = await shrink(file, kind);
  const path = `${folder}/${crypto.randomUUID()}.${EXTENSION[blob.type] ?? 'png'}`;
  const { error } = await supabase.storage
    .from(IMAGE_BUCKET)
    .upload(path, blob, { contentType: blob.type, cacheControl: CACHE_SECONDS });
  if (error) throw error;
  return path;
}

/** Best effort: a picture nothing points to any more does no harm. */
export async function removeImage(path: string): Promise<void> {
  await supabase?.storage
    .from(IMAGE_BUCKET)
    .remove([path])
    .catch(() => undefined);
}
