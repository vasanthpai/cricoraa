// Cloudflare Pages Function: robots.txt for this address. Staging and previews are never indexed.
import { robotsTxt } from '../src/features/blog/blog-head';

export function onRequestGet({ request }: { request: Request }): Response {
  return new Response(robotsTxt(new URL(request.url).origin), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
}
