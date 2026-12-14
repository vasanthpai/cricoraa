import type { LiveConfig } from '../live/live-head';
import { publicImageUrl } from '../../lib/image-url';
import { previewTags } from '../live/preview';
import { SLUG_PATTERN } from './slug';

type Row = {
  name: string;
  status: string;
  logo_path?: string | null;
  banner_path?: string | null;
  tournament_teams: { count: number }[];
  matches: { status: string; home: { name: string } | null; away: { name: string } | null }[];
};

/**
 * The title and meta tags for a tournament link, read as an anonymous visitor so a private
 * tournament reveals nothing. Counts only, no table: computing one needs every match's state,
 * which is too much work for a link preview.
 */
export async function tournamentHead(
  config: LiveConfig,
  slug: string,
  pageUrl: string,
  fetchFn: typeof fetch,
): Promise<{ title: string; tags: string } | null> {
  if (!SLUG_PATTERN.test(slug)) return null;
  const select =
    'name,status,logo_path,banner_path,tournament_teams(count),matches(status,home:teams!matches_home_team_id_fkey(name),away:teams!matches_away_team_id_fkey(name))';
  const response = await fetchFn(
    `${config.supabaseUrl}/rest/v1/tournaments?slug=eq.${slug}&select=${encodeURIComponent(select)}`,
    { headers: { apikey: config.anonKey, authorization: `Bearer ${config.anonKey}` } },
  );
  if (!response.ok) return null;
  const [row] = (await response.json()) as Row[];
  if (!row) return null;
  const picture = row.banner_path ?? row.logo_path;
  return {
    title: row.name,
    tags: previewTags({
      title: row.name,
      description: progress(row),
      url: pageUrl,
      image: picture ? publicImageUrl(config.supabaseUrl, picture) : undefined,
      wide: Boolean(row.banner_path),
    }),
  };
}

function progress({ status, tournament_teams, matches }: Row): string {
  const teams = tournament_teams[0]?.count ?? 0;
  const teamsText = `${teams} ${teams === 1 ? 'team' : 'teams'}`;
  if (matches.length === 0) return `${teamsText} · fixtures coming soon`;
  const played = matches.filter((m) => m.status === 'completed').length;
  if (status === 'completed') {
    return `Finished · ${teamsText} · ${played} ${played === 1 ? 'match' : 'matches'} played`;
  }
  const live = matches.filter((m) => m.status === 'live');
  const counts = `${teamsText} · ${played} of ${matches.length} matches played`;
  if (live.length === 0) return counts;
  const [only] = live;
  return live.length === 1
    ? `Live now: ${only!.home?.name ?? 'Home'} v ${only!.away?.name ?? 'Away'} · ${counts}`
    : `${live.length} matches live now · ${counts}`;
}
