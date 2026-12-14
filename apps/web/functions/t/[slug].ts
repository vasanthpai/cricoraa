// Cloudflare Pages Function: the same app page, with the tournament in its link preview.
import { pageWithHead, type PageContext } from '../../src/features/live/page-function';
import { tournamentHead } from '../../src/features/tournaments/tournament-head';

export function onRequestGet(context: PageContext<'slug'>): Promise<Response> {
  return pageWithHead(context, (config) =>
    tournamentHead(config, context.params.slug, context.request.url, fetch),
  );
}
