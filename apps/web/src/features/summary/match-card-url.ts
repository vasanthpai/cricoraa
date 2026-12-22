import { publicImageUrl } from '../../lib/image-url';

/**
 * Where a public match's card lives. Its own file: the link-preview Pages Function uses it, and
 * must not load the app's database or Supabase client.
 */
export const matchCardPath = (matchId: string) => `matches/${matchId}.jpg`;
export const matchCardUrl = (supabaseUrl: string, matchId: string) =>
  publicImageUrl(supabaseUrl, matchCardPath(matchId));
