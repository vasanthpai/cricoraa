// Cloudflare Pages Function: the pages search engines may list. Blog posts for now.
import { fetchPublishedPosts, indexable, sitemapXml } from '../src/features/blog/blog-head';
import { readConfig, type PageContext } from '../src/features/live/page-function';

export async function onRequestGet(context: PageContext<never>): Promise<Response> {
  const url = new URL(context.request.url);
  if (!indexable(url.host)) return new Response('Not found', { status: 404 });
  const config = await readConfig(context);
  const posts = config
    ? await fetchPublishedPosts(config, fetch, new Date()).catch(() => null)
    : null;
  return new Response(sitemapXml(url.origin, posts ?? []), {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
}
