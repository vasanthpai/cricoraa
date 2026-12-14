export const IMAGE_BUCKET = 'images';

/**
 * The public link of an uploaded picture. Kept apart from images.ts because the link-preview
 * Pages Function uses it too, and has no app environment or Supabase client.
 */
export function publicImageUrl(supabaseUrl: string, path: string): string {
  return `${supabaseUrl}/storage/v1/object/public/${IMAGE_BUCKET}/${path}`;
}
