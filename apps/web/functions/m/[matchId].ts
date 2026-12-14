// Cloudflare Pages Function: the same app page, with the live score in its link preview.
import { liveHead } from '../../src/features/live/live-head';
import { pageWithHead, type PageContext } from '../../src/features/live/page-function';

export function onRequestGet(context: PageContext<'matchId'>): Promise<Response> {
  return pageWithHead(context, (config) =>
    liveHead(config, context.params.matchId, context.request.url, fetch),
  );
}
