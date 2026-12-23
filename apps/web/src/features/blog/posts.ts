/** Pure helpers for blog posts (docs/plans/blog.md). */

export type Post = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  cover_path: string | null;
  status: 'draft' | 'published';
  publish_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PostState = 'draft' | 'scheduled' | 'published';

/** Scheduling needs no timer: readers can't see a post before its time. */
export function postState(post: Pick<Post, 'status' | 'publish_at'>, now: Date): PostState {
  if (post.status === 'draft' || post.publish_at === null) return 'draft';
  return new Date(post.publish_at) > now ? 'scheduled' : 'published';
}

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,78})[a-z0-9]$/;
export const TITLE_MAX = 120;
export const SUMMARY_MAX = 300;
export const BODY_MAX = 100_000;

/** The post's address from its title, as the database accepts it. */
export function slugFor(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
}

export type PostDraft = Pick<Post, 'slug' | 'title' | 'summary' | 'body'>;

/** What stops a post being saved, in the writer's words. */
export function draftProblem(draft: PostDraft): string | null {
  if (!draft.title.trim()) return 'Give the post a title.';
  if (draft.title.trim().length > TITLE_MAX) return `Keep the title to ${TITLE_MAX} characters.`;
  if (!SLUG_PATTERN.test(draft.slug)) {
    return 'The link: 3 to 80 small letters, numbers and dashes, not starting or ending with a dash.';
  }
  if (draft.summary.length > SUMMARY_MAX) return `Keep the summary to ${SUMMARY_MAX} characters.`;
  if (draft.body.length > BODY_MAX) return 'This post is too long.';
  return null;
}

/**
 * Words that suggest betting or fantasy tips, which Cricoraa never publishes (docs/product-vision.md).
 * A hit doesn't block: the admin reads the post again and confirms.
 */
const BETTING_WORDS =
  /\b(bet|bets|betting|bookie|bookies|odds|wager\w*|fantasy|dream11|my11circle|satta|jackpot|predictions?|tips?)\b/gi;

export function bettingWords(text: string): string[] {
  return [...new Set([...text.matchAll(BETTING_WORDS)].map((m) => m[0].toLowerCase()))];
}

/** `datetime-local` works in the phone's own time; the database keeps UTC. */
export function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** "4 min read": about 200 words a minute, never under one. */
export function readingMinutes(body: string): number {
  const words = body.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}
