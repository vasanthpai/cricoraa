import type { PlayingConditions } from '@cricoraa/schema';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import type { Toss, XiSelection } from './setup';

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

export const matchKeys = {
  mine: (userId: string) => ['matches', 'mine', userId] as const,
  detail: (matchId: string) => ['matches', 'detail', matchId] as const,
};

const TEAMS =
  'home:teams!matches_home_team_id_fkey(id, name, short_name), away:teams!matches_away_team_id_fkey(id, name, short_name)';

/** The teams with their whole squads, so a match can show who is on the bench. */
const TEAMS_WITH_SQUADS =
  'home:teams!matches_home_team_id_fkey(id, name, short_name, logo_path, colour, team_players(players(id, name))), away:teams!matches_away_team_id_fkey(id, name, short_name, logo_path, colour, team_players(players(id, name)))';

/** Fixtures an organizer sent this user a scorer link for, still to finish, soonest first. */
export function useMatchesToScore(userId: string) {
  return useQuery({
    queryKey: [...matchKeys.mine(userId), 'toScore'],
    queryFn: async () => {
      const { data, error } = await client()
        .from('matches')
        .select(`id, status, toss, tournament_id, scheduled_at, ${TEAMS}`)
        .eq('assigned_scorer_id', userId)
        .in('status', ['scheduled', 'live'])
        .order('scheduled_at', { ascending: true, nullsFirst: false });
      if (error) throw error;
      return data;
    },
  });
}

/** Matches the user created, newest first. */
export function useMyMatches(userId: string) {
  return useQuery({
    queryKey: matchKeys.mine(userId),
    queryFn: async () => {
      const { data, error } = await client()
        .from('matches')
        .select(`id, status, created_at, ${TEAMS}`)
        .eq('created_by', userId)
        // Tournament fixtures without a toss aren't matches yet: the tournament lists them.
        .not('toss', 'is', null)
        .order('created_at', { ascending: false })
        .limit(10);
      if (error) throw error;
      return data;
    },
  });
}

/** A match with its teams, frozen rules, toss and XIs. */
export async function fetchMatch(matchId: string) {
  const { data, error } = await client()
    .from('matches')
    .select(
      `id, status, visibility, ground, toss, playing_conditions, created_at, tournament_id, tournaments(name, slug), ${TEAMS_WITH_SQUADS},
       match_players(team_id, is_captain, is_keeper, players(id, name, nickname))`,
    )
    .eq('id', matchId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    ...data,
    // Validated when the match was created; the engine re-checks it on every replay.
    playing_conditions: data.playing_conditions as unknown as PlayingConditions,
    toss: data.toss as Toss | null,
  };
}
export type MatchDetails = NonNullable<Awaited<ReturnType<typeof fetchMatch>>>;

export function useMatch(matchId: string) {
  return useQuery({
    queryKey: matchKeys.detail(matchId),
    queryFn: () => fetchMatch(matchId),
  });
}

export type NewMatch = {
  homeTeamId: string;
  awayTeamId: string;
  conditions: PlayingConditions;
  toss: Toss;
  homeXi: XiSelection;
  awayXi: XiSelection;
  visibility: 'public' | 'private';
  ground: string;
};

const xiJson = (xi: XiSelection) => ({
  players: xi.playerIds,
  captain: xi.captainId,
  keeper: xi.keeperId,
});

/** Creates the match, its frozen rules, toss and both XIs in one transaction (create_match). */
export function useCreateMatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (match: NewMatch) => {
      const { data, error } = await client().rpc('create_match', {
        p_home_team_id: match.homeTeamId,
        p_away_team_id: match.awayTeamId,
        p_playing_conditions: match.conditions,
        p_toss: match.toss,
        p_home_xi: xiJson(match.homeXi),
        p_away_xi: xiJson(match.awayXi),
        p_visibility: match.visibility,
        p_ground: match.ground,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['matches'] }),
  });
}

/** The server's reason when it is one of ours (create_match raises readable messages). */
export function createMatchErrorMessage(error: unknown): string {
  if (!navigator.onLine) return 'You’re offline. Connect to create the match.';
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    if (error.code === '22023' || error.code === '42501') return String(error.message) + '.';
  }
  return 'Couldn’t create the match. Check your connection and try again.';
}
