import { matchCardUrl } from '../summary/match-card-url';
import { preview, previewTags, type PreviewSource } from './preview';

/** Written into dist at build time so the Pages Function can read public match data. */
export type LiveConfig = { supabaseUrl: string; anonKey: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = {
  home: { name: string } | null;
  away: { name: string } | null;
  match_snapshots: { state: PreviewSource['state'] } | { state: PreviewSource['state'] }[] | null;
};

/**
 * The title and meta tags for a live link, read as an anonymous visitor so a private match
 * reveals nothing (Row Level Security returns no row). Null when there is nothing to show.
 */
export async function liveHead(
  config: LiveConfig,
  matchId: string,
  pageUrl: string,
  fetchFn: typeof fetch,
): Promise<{ title: string; tags: string } | null> {
  if (!UUID.test(matchId)) return null;
  const select =
    'home:teams!matches_home_team_id_fkey(name),away:teams!matches_away_team_id_fkey(name),match_snapshots(state)';
  // Asked side by side: the preview must come back quickly. The card is used only for a match
  // that the visitor may read and that is over.
  const card = matchCardUrl(config.supabaseUrl, matchId);
  const [response, cardResponse] = await Promise.all([
    fetchFn(
      `${config.supabaseUrl}/rest/v1/matches?id=eq.${matchId}&select=${encodeURIComponent(select)}`,
      { headers: { apikey: config.anonKey, authorization: `Bearer ${config.anonKey}` } },
    ),
    fetchFn(card, { method: 'HEAD' }).catch(() => null),
  ]);
  if (!response.ok) return null;
  const rows = (await response.json()) as Row[];
  const row = rows[0];
  if (!row?.home || !row.away) return null;
  const snapshot = Array.isArray(row.match_snapshots)
    ? row.match_snapshots[0]
    : row.match_snapshots;
  const { title, description } = preview({
    home: row.home.name,
    away: row.away.name,
    state: snapshot?.state ?? null,
  });
  // The version makes WhatsApp fetch a corrected card instead of the one it saw before.
  const headers = snapshot?.state?.result && cardResponse?.ok ? cardResponse.headers : null;
  const version = headers?.get('etag') ?? headers?.get('last-modified') ?? null;
  const image = version ? `${card}?v=${encodeURIComponent(version)}` : undefined;
  return {
    title,
    tags: previewTags({ title, description, url: pageUrl, image, wide: image !== undefined }),
  };
}
