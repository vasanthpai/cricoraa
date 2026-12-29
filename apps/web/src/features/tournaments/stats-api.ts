import { tournamentStats, type MatchStats, type StatsMatch } from '@cricoraa/engine';
import { parseMatchEvent, type MatchEvent, type TeamSide } from '@cricoraa/schema';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import type { Fixture, TournamentDetails } from './api';
import type { SavedAward } from './leaderboards';

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

/** The API returns at most this many rows a request (`max_rows`), so long lists come in pages. */
const PAGE = 1000;

export async function allPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

export type TournamentStats = MatchStats & {
  /** Names of everyone who played, by player id. */
  names: Map<string, string>;
};

/**
 * Tells when the stats need working out again: a ball, an undo or a result changes a fixture's
 * state, and with it this key.
 */
function statsKey(fixtures: readonly Fixture[]): string {
  return fixtures
    .filter((f) => f.state && f.state.innings.length > 0)
    .map((f) => {
      const s = f.state!;
      const innings = s.innings.map(
        (i) => `${i.runs}/${i.wickets}/${i.legalBalls}/${i.extras.wides}`,
      );
      return `${f.id}:${innings.join(';')}:${s.result ? 'done' : 'live'}`;
    })
    .join(',');
}

/**
 * Every player's figures, the records and the names, from every ball of the tournament's
 * matches (ADR 0016: computed, never stored). Fetched only while someone is looking.
 */
export function useTournamentStats(
  t: TournamentDetails,
  fixtures: readonly Fixture[],
  enabled = true,
) {
  const key = statsKey(fixtures);
  return useQuery({
    queryKey: ['tournaments', 'stats', t.id, key],
    enabled: enabled && key !== '',
    staleTime: Infinity,
    // A new ball changes the key: keep showing the last figures (and any half-typed award form
    // under them) while the new ones are worked out.
    placeholderData: keepPreviousData,
    queryFn: () => fetchTournamentStats(t, fixtures),
  });
}

/** Works out the stats of the fixtures played so far, from every ball. */
export async function fetchTournamentStats(
  t: Pick<TournamentDetails, 'id' | 'rules'>,
  fixtures: readonly Fixture[],
): Promise<TournamentStats> {
  const played = fixtures.filter((f) => f.state && f.state.innings.length > 0);
  const [events, players] = await Promise.all([
    allPages((from, to) =>
      client()
        .from('match_events')
        .select('match_id, seq, payload, matches!inner(tournament_id)')
        .eq('matches.tournament_id', t.id)
        .order('match_id')
        .order('seq')
        .range(from, to),
    ),
    allPages((from, to) =>
      client()
        .from('match_players')
        .select('match_id, team_id, is_keeper, players(id, name), matches!inner(tournament_id)')
        .eq('matches.tournament_id', t.id)
        .order('match_id')
        .order('player_id')
        .range(from, to),
    ),
  ]);
  const byMatch = new Map<string, MatchEvent[]>();
  for (const row of events) {
    const list = byMatch.get(row.match_id) ?? [];
    list.push(parseMatchEvent(row.payload));
    byMatch.set(row.match_id, list);
  }
  const names = new Map<string, string>();
  for (const row of players) if (row.players) names.set(row.players.id, row.players.name);

  const matches: StatsMatch[] = played.map((f) => {
    const keepers: Partial<Record<TeamSide, string>> = {};
    for (const row of players) {
      if (row.match_id !== f.id || !row.is_keeper || !row.players) continue;
      if (row.team_id === f.home_team_id) keepers.home = row.players.id;
      if (row.team_id === f.away_team_id) keepers.away = row.players.id;
    }
    return {
      id: f.id,
      teams: { home: f.home_team_id, away: f.away_team_id },
      // The snapshot carries the Playing Conditions the match was played under.
      conditions: f.state!.conditions,
      events: byMatch.get(f.id) ?? [],
      keepers,
    };
  });
  const r = tournamentStats(matches, t.rules.awards.impact);
  if (!r.ok) throw new Error(r.error.message);
  return { ...r.value, names };
}

const awardKeys = (tournamentId: string) => ['tournaments', 'awards', tournamentId] as const;

export function useAwards(tournamentId: string) {
  return useQuery({
    queryKey: awardKeys(tournamentId),
    queryFn: async (): Promise<SavedAward[]> => {
      const { data, error } = await client()
        .from('tournament_awards')
        .select('award, title, player_id, suggested_player_id, note, sort_order')
        .eq('tournament_id', tournamentId)
        .order('sort_order');
      if (error) throw error;
      return data;
    },
  });
}

/** Saves an award: the organizer's pick next to the app's suggestion. */
export function useSaveAward(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (award: SavedAward) => {
      const { error } = await client()
        .from('tournament_awards')
        .upsert({ tournament_id: tournamentId, ...award }, { onConflict: 'tournament_id,award' });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: awardKeys(tournamentId) }),
  });
}

export function useRemoveAward(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (award: string) => {
      const { error } = await client()
        .from('tournament_awards')
        .delete()
        .eq('tournament_id', tournamentId)
        .eq('award', award);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: awardKeys(tournamentId) }),
  });
}
