// Cloudflare Pages Function: the same app page, with the live score in its link preview.
// WhatsApp and other crawlers don't run JavaScript, so the tags must be in the HTML itself.
import { liveHead, type LiveConfig } from '../../src/features/live/live-head';

// The few Workers types this file needs (avoids a dependency on @cloudflare/workers-types).
type Element = {
  append(content: string, options?: { html: boolean }): void;
  setInnerContent(content: string): void;
};
declare class HTMLRewriter {
  on(selector: string, handler: { element(element: Element): void }): HTMLRewriter;
  transform(response: Response): Response;
}
type Context = {
  request: Request;
  params: { matchId: string };
  env: { ASSETS: { fetch(input: Request | string): Promise<Response> } };
};

export async function onRequestGet({ request, params, env }: Context): Promise<Response> {
  // The single-page app shell; the router shows the live page from the URL.
  const page = await env.ASSETS.fetch(new URL('/', request.url).toString());
  try {
    const configResponse = await env.ASSETS.fetch(
      new URL('/live-config.json', request.url).toString(),
    );
    if (!configResponse.ok) return page;
    const config = (await configResponse.json()) as LiveConfig;
    const head = await liveHead(config, params.matchId, request.url, fetch);
    if (!head) return page;
    return new HTMLRewriter()
      .on('title', { element: (el) => el.setInnerContent(`${head.title} · Cricoraa`) })
      .on('head', { element: (el) => el.append(head.tags, { html: true }) })
      .transform(page);
  } catch {
    // A preview is a nice-to-have: the page itself must always load.
    return page;
  }
}
