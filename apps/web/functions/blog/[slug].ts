// Cloudflare Pages Function: the app page, with the post in its link preview and its text in
// the HTML for search engines.
import { blogPostHead } from '../../src/features/blog/blog-head';
import { pageWithHead, type PageContext } from '../../src/features/live/page-function';

export function onRequestGet(context: PageContext<'slug'>): Promise<Response> {
  return pageWithHead(context, (config) =>
    blogPostHead(config, context.params.slug, context.request.url, fetch),
  );
}
