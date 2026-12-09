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
  const response = await fetchFn(
    `${config.supabaseUrl}/rest/v1/matches?id=eq.${matchId}&select=${encodeURIComponent(select)}`,
    { headers: { apikey: config.anonKey, authorization: `Bearer ${config.anonKey}` } },
  );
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
  return { title, tags: previewTags({ title, description, url: pageUrl }) };
}
