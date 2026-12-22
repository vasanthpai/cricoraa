// Cloudflare Pages Function: /blog with its posts listed in the HTML for search engines.
import { blogIndexHead } from '../../src/features/blog/blog-head';
import { pageWithHead, type PageContext } from '../../src/features/live/page-function';

export function onRequestGet(context: PageContext<never>): Promise<Response> {
  return pageWithHead(context, (config) => blogIndexHead(config, context.request.url, fetch));
}
