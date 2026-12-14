import type { LiveConfig } from './live-head';

// The few Workers types this file needs (avoids a dependency on @cloudflare/workers-types).
type Element = {
  append(content: string, options?: { html: boolean }): void;
  setInnerContent(content: string): void;
};
declare class HTMLRewriter {
  on(selector: string, handler: { element(element: Element): void }): HTMLRewriter;
  transform(response: Response): Response;
}
export type PageContext<Param extends string> = {
  request: Request;
  params: Record<Param, string>;
  env: { ASSETS: { fetch(input: Request | string): Promise<Response> } };
};

/**
 * The app page with a title and link-preview tags for this address. WhatsApp and other crawlers
 * don't run JavaScript, so the tags must be in the HTML itself.
 */
export async function pageWithHead(
  { request, env }: Pick<PageContext<string>, 'request' | 'env'>,
  headFor: (config: LiveConfig) => Promise<{ title: string; tags: string } | null>,
): Promise<Response> {
  // The single-page app shell; the router shows the right page from the URL.
  const page = await env.ASSETS.fetch(new URL('/', request.url).toString());
  try {
    const configResponse = await env.ASSETS.fetch(
      new URL('/live-config.json', request.url).toString(),
    );
    if (!configResponse.ok) return page;
    const head = await headFor((await configResponse.json()) as LiveConfig);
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
