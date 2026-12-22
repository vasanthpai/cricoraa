import { describe, expect, it, vi } from 'vitest';
import { blogIndexHead, blogPostHead, indexable, robotsTxt, sitemapXml } from './blog-head';

const config = { supabaseUrl: 'https://db.example', anonKey: 'anon' };
const now = new Date('2026-12-22T10:00:00Z');
const post = {
  slug: 'december-round-up',
  title: 'December <round-up>',
  summary: 'Who scored "most".',
  body: [
    '## Big night',
    'Lions won. <script>alert(1)</script>',
    '',
    '```stats',
    'leaderboard: runs',
    'period: 2026-12',
    '```',
    '',
    '```stats',
    'stat: sixes',
    '```',
  ].join('\n'),
  cover_path: 'posts/p1/c1.jpg',
  publish_at: '2026-12-20T05:00:00Z',
  updated_at: '2026-12-21T05:00:00Z',
};

const json = (body: unknown, ok = true) => ({ ok, json: async () => body }) as unknown as Response;

function server(rows: unknown[], stats: (block: { what: string }) => Response) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).includes('/rpc/blog_stat')
      ? stats((JSON.parse(String(init!.body)) as { p_block: { what: string } }).p_block)
      : json(rows),
  );
}

describe('blogPostHead', () => {
  it('reads only published posts whose time has come, as an anonymous visitor', async () => {
    const fetchFn = server([], () => json({ value: 0 }));
    expect(
      await blogPostHead(config, 'december-round-up', 'https://x/blog/d', fetchFn, now),
    ).toBeNull();
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('slug=eq.december-round-up');
    expect(url).toContain('status=eq.published');
    expect(url).toContain(`publish_at=lte.${encodeURIComponent(now.toISOString())}`);
    expect(init.headers).toMatchObject({ apikey: 'anon' });
    // Nothing else is asked for a link that can't be a post.
    expect(await blogPostHead(config, 'Bad/slug', 'https://x/blog/b', fetchFn, now)).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('gives the preview, the article tags and the post as escaped HTML with its figures', async () => {
    const fetchFn = server([post], (block) =>
      block.what === 'runs'
        ? json({ rows: [{ player: 'Asha', team: 'Lions', value: 75, matches: 2 }] })
        : json({}, false),
    );
    const head = await blogPostHead(
      config,
      'december-round-up',
      'https://cricoraa.app/blog/december-round-up',
      fetchFn,
      now,
    );
    expect(head!.title).toBe('December <round-up>');
    expect(head!.tags).toContain('<meta property="og:type" content="article">');
    expect(head!.tags).toContain('content="December &lt;round-up&gt;"');
    expect(head!.tags).toContain('content="Who scored &quot;most&quot;."');
    expect(head!.tags).toContain(
      'content="https://db.example/storage/v1/object/public/images/posts/p1/c1.jpg"',
    );
    expect(head!.tags).toContain('summary_large_image');
    expect(head!.tags).toContain(
      '<link rel="canonical" href="https://cricoraa.app/blog/december-round-up">',
    );
    const ld = /<script type="application\/ld\+json">(.*)<\/script>/.exec(head!.tags)![1]!;
    expect(ld).not.toContain('<');
    expect(JSON.parse(ld)).toMatchObject({
      '@type': 'BlogPosting',
      headline: 'December <round-up>',
    });

    expect(head!.body).toContain('<h1>December &lt;round-up&gt;</h1>');
    expect(head!.body).toContain('<h2>Big night</h2>');
    expect(head!.body).not.toContain('<script>');
    expect(head!.body).toContain(
      '<h3>Most runs · December 2026</h3><ol><li>Asha: 75 runs (Lions, 2 matches)</li></ol>',
    );
    // A block that couldn't be counted is left out, not shown broken.
    expect(head!.body).not.toContain('Sixes hit');
  });
});

describe('blogIndexHead', () => {
  it('lists the posts for search engines', async () => {
    const fetchFn = server(
      [post, { ...post, slug: 'older', title: 'Older', cover_path: null }],
      () => json({}),
    );
    const head = await blogIndexHead(config, 'https://cricoraa.app/blog', fetchFn, now);
    expect(head!.title).toBe('Blog');
    expect(head!.body).toContain('<a href="/blog/december-round-up">December &lt;round-up&gt;</a>');
    expect(head!.body).toContain('<a href="/blog/older">Older</a>');
    expect(head!.tags).toContain('posts/p1/c1.jpg');
  });
});

describe('robots and sitemap', () => {
  it('index the real site only', () => {
    expect(indexable('cricoraa.pages.dev')).toBe(true);
    expect(indexable('cricoraa.app')).toBe(true);
    expect(indexable('staging.cricoraa.pages.dev')).toBe(false);
    expect(indexable('3f2a1b.cricoraa.pages.dev')).toBe(false);
    expect(robotsTxt('https://staging.cricoraa.pages.dev')).toBe('User-agent: *\nDisallow: /\n');
    const robots = robotsTxt('https://cricoraa.pages.dev');
    expect(robots).toContain('Disallow: /admin');
    expect(robots).not.toMatch(/Disallow: \/blog|Disallow: \/t\/|Disallow: \/m\//);
    expect(robots).toContain('Sitemap: https://cricoraa.pages.dev/sitemap.xml');
  });

  it('list the home page, the blog and every post', () => {
    const xml = sitemapXml('https://cricoraa.app', [
      { slug: 'new', updated_at: '2026-12-21T05:00:00Z' },
      { slug: 'old', updated_at: '2026-11-02T05:00:00Z' },
    ]);
    expect(xml).toContain('<loc>https://cricoraa.app/</loc>');
    expect(xml).toContain('<loc>https://cricoraa.app/blog</loc><lastmod>2026-12-21</lastmod>');
    expect(xml).toContain('<loc>https://cricoraa.app/blog/old</loc><lastmod>2026-11-02</lastmod>');
  });
});
