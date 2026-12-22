import { publicImageUrl } from '../../lib/image-url';
import type { LiveConfig } from '../live/live-head';
import { previewTags } from '../live/preview';
import { parseMarkdown, toHtml, type StatsQuery } from './markdown';
import { SLUG_PATTERN } from './posts';
import { rowText, statsRequest, statsTitle, type StatsAnswer } from './stats';

/**
 * Titles, link previews and the post's own HTML for `/blog` and `/blog/<slug>`, read as an
 * anonymous visitor: drafts and scheduled posts reveal nothing. Runs in the Pages Function.
 */

type PostRow = {
  slug: string;
  title: string;
  summary: string;
  body: string;
  cover_path: string | null;
  publish_at: string;
  updated_at: string;
};

/** Enough figures for search engines without making a preview slow. */
const MAX_STATS_BLOCKS = 10;

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Inside `<script>`, `<` would let the text end the script early. */
const jsonForScript = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

const headers = (config: LiveConfig) => ({
  apikey: config.anonKey,
  authorization: `Bearer ${config.anonKey}`,
});

const published = (now: Date) =>
  `status=eq.published&publish_at=lte.${encodeURIComponent(now.toISOString())}`;

export async function fetchPublishedPosts(
  config: LiveConfig,
  fetchFn: typeof fetch,
  now: Date,
  select = 'slug,title,summary,cover_path,publish_at,updated_at',
  limit = 1000,
): Promise<PostRow[] | null> {
  const response = await fetchFn(
    `${config.supabaseUrl}/rest/v1/posts?${published(now)}&select=${select}&order=publish_at.desc&limit=${limit}`,
    { headers: headers(config) },
  );
  return response.ok ? ((await response.json()) as PostRow[]) : null;
}

/** One block's figures as HTML; nothing when they can't be counted. */
export function statsBlockHtml(query: StatsQuery, answer: StatsAnswer | undefined): string {
  if (!answer) return '';
  const title = `<h3>${esc(statsTitle(query))}</h3>`;
  if ('value' in answer)
    return `<section>${title}<p>${answer.value.toLocaleString('en-IN')}</p></section>`;
  if (answer.rows.length === 0) return '';
  const rows = answer.rows
    .map((row) => {
      const text = rowText(query, row);
      return `<li>${esc(text.who)}: ${esc(text.figure)} (${esc(text.detail)})</li>`;
    })
    .join('');
  return `<section>${title}<ol>${rows}</ol></section>`;
}

export async function blogPostHead(
  config: LiveConfig,
  slug: string,
  pageUrl: string,
  fetchFn: typeof fetch,
  now = new Date(),
): Promise<{ title: string; tags: string; body: string } | null> {
  if (!SLUG_PATTERN.test(slug)) return null;
  const response = await fetchFn(
    `${config.supabaseUrl}/rest/v1/posts?slug=eq.${slug}&${published(now)}&select=slug,title,summary,body,cover_path,publish_at,updated_at`,
    { headers: headers(config) },
  );
  if (!response.ok) return null;
  const [post] = (await response.json()) as PostRow[];
  if (!post) return null;

  const blocks = parseMarkdown(post.body);
  const queries = blocks
    .flatMap((b) => (b.type === 'stats' ? [b.query] : []))
    .slice(0, MAX_STATS_BLOCKS);
  const answers = new Map<StatsQuery, StatsAnswer>();
  await Promise.all(
    queries.map(async (query) => {
      try {
        const stat = await fetchFn(`${config.supabaseUrl}/rest/v1/rpc/blog_stat`, {
          method: 'POST',
          headers: { ...headers(config), 'content-type': 'application/json' },
          body: JSON.stringify({ p_block: statsRequest(query) }),
        });
        if (stat.ok) answers.set(query, (await stat.json()) as StatsAnswer);
      } catch {
        // The post still reads well without one block's figures.
      }
    }),
  );

  const image = post.cover_path ? publicImageUrl(config.supabaseUrl, post.cover_path) : undefined;
  const description = post.summary || `${post.title}, on the Cricoraa blog.`;
  const article = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description,
    datePublished: post.publish_at,
    dateModified: post.updated_at,
    url: pageUrl,
    ...(image ? { image } : {}),
    publisher: { '@type': 'Organization', name: 'Cricoraa' },
  };
  const tags = [
    previewTags({
      title: post.title,
      description,
      url: pageUrl,
      image,
      wide: true,
      type: 'article',
    }),
    `<meta property="article:published_time" content="${esc(post.publish_at)}">`,
    `<link rel="canonical" href="${esc(pageUrl)}">`,
    `<script type="application/ld+json">${jsonForScript(article)}</script>`,
  ].join('\n');
  const body = [
    '<article>',
    `<h1>${esc(post.title)}</h1>`,
    post.summary ? `<p>${esc(post.summary)}</p>` : '',
    toHtml(blocks, (query) => statsBlockHtml(query, answers.get(query))),
    '</article>',
    '<p><a href="/blog">More from the Cricoraa blog</a></p>',
  ].join('\n');
  return { title: post.title, tags, body };
}

export async function blogIndexHead(
  config: LiveConfig,
  pageUrl: string,
  fetchFn: typeof fetch,
  now = new Date(),
): Promise<{ title: string; tags: string; body: string } | null> {
  const posts = await fetchPublishedPosts(config, fetchFn, now, undefined, 100);
  if (!posts) return null;
  const description = 'Match stories and figures from grassroots cricket, scored on Cricoraa.';
  const latestCover = posts.find((p) => p.cover_path)?.cover_path;
  const tags = [
    previewTags({
      title: 'Cricoraa blog',
      description,
      url: pageUrl,
      image: latestCover ? publicImageUrl(config.supabaseUrl, latestCover) : undefined,
      wide: Boolean(latestCover),
    }),
    `<link rel="canonical" href="${esc(pageUrl)}">`,
  ].join('\n');
  const list = posts
    .map(
      (p) =>
        `<li><a href="/blog/${esc(p.slug)}">${esc(p.title)}</a>${p.summary ? ` ${esc(p.summary)}` : ''}</li>`,
    )
    .join('');
  return {
    title: 'Blog',
    tags,
    body: `<h1>Blog</h1>\n<p>${esc(description)}</p>\n<ul>${list}</ul>`,
  };
}

/** Indexing is for the real site only: never staging or preview copies (`<hash>.….pages.dev`). */
export function indexable(host: string): boolean {
  return host === 'cricoraa.pages.dev' || !host.endsWith('.pages.dev');
}

export function robotsTxt(origin: string): string {
  const host = new URL(origin).host;
  if (!indexable(host)) return 'User-agent: *\nDisallow: /\n';
  return [
    'User-agent: *',
    // The app itself: private screens with nothing for search engines.
    ...['/admin', '/account', '/matches/', '/teams', '/tournaments', '/join/', '/auth/'].map(
      (path) => `Disallow: ${path}`,
    ),
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function sitemapXml(origin: string, posts: Pick<PostRow, 'slug' | 'updated_at'>[]): string {
  const url = (path: string, lastmod?: string) =>
    `<url><loc>${esc(origin + path)}</loc>${lastmod ? `<lastmod>${esc(lastmod.slice(0, 10))}</lastmod>` : ''}</url>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    url('/'),
    url('/blog', posts[0]?.updated_at),
    ...posts.map((p) => url(`/blog/${p.slug}`, p.updated_at)),
    '</urlset>',
    '',
  ].join('\n');
}
