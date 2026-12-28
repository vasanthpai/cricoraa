import type { PlayingConditions } from '@cricoraa/schema';
import type { MovePlayerRequest, MovePlayerResponse } from '@cricoraa/sync';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import type { Toss, XiSelection } from './setup';

// Loaded when an action needs it, so pages that only read (the live page) skip the outbox.
const outbox = () => import('../../lib/outbox');

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

export const matchKeys = {
  mine: (userId: string) => ['matches', 'mine', userId] as const,
  detail: (matchId: string) => ['matches', 'detail', matchId] as const,
  scoring: (matchId: string) => ['scoring', 'match', matchId] as const,
};

const TEAMS =
  'home:teams!matches_home_team_id_fkey(id, name, short_name), away:teams!matches_away_team_id_fkey(id, name, short_name)';

/** The teams with their whole squads, so a match can show who is on the bench. */
const TEAMS_WITH_SQUADS =
  'home:teams!matches_home_team_id_fkey(id, name, short_name, logo_path, colour, team_players(left_at, players(id, name))), away:teams!matches_away_team_id_fkey(id, name, short_name, logo_path, colour, team_players(left_at, players(id, name)))';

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
      `id, status, visibility, ground, toss, playing_conditions, created_at, created_by, assigned_scorer_id, tournament_id, tournaments(name, slug, owner_id, hidden_pages(reason, hidden_at)), ${TEAMS_WITH_SQUADS},
       match_players(team_id, is_captain, is_keeper, players(id, name, nickname)),
       match_changes(id, kind, before, after, changed_at, by_support),
       support_requests(note, until), support_fixes(id, reason, fixed_at), hidden_pages(reason, hidden_at)`,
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

/**
 * After a fix: the new match everywhere this phone keeps it, also the copy scoring opens with
 * when there is no signal.
 */
function useRefreshMatch(matchId: string) {
  const queryClient = useQueryClient();
  return async () => {
    const match = await fetchMatch(matchId);
    if (!match) return;
    await (await outbox()).db.matches.put({ matchId, match, savedAt: Date.now() });
    queryClient.setQueryData(matchKeys.detail(matchId), match);
    queryClient.setQueryData(matchKeys.scoring(matchId), match);
    void queryClient.invalidateQueries({ queryKey: ['tournaments', 'fixtures'] });
  };
}

export function useChangeToss(matchId: string) {
  return useMutation({
    mutationFn: async (toss: Toss) => {
      const { error } = await client().rpc('change_toss', {
        p_match_id: matchId,
        p_device_id: await (await outbox()).deviceId(),
        p_toss: toss,
      });
      if (error) throw error;
    },
    onSuccess: useRefreshMatch(matchId),
  });
}

export function useSwapPlayer(matchId: string) {
  return useMutation({
    mutationFn: async ({ outId, inId }: { outId: string; inId: string }) => {
      const { error } = await client().rpc('swap_player', {
        p_match_id: matchId,
        p_device_id: await (await outbox()).deviceId(),
        p_out: outId,
        p_in: inId,
      });
      if (error) throw error;
    },
    onSuccess: useRefreshMatch(matchId),
  });
}

/** A reason the admin can act on, already in words. */
class MoveRefused extends Error {}

/**
 * Support only: the right player comes into the XI and gets everything scored under the wrong
 * name (ADR 0022). The server replays the match, so this goes through the edge function.
 */
export function useMovePlayer(matchId: string) {
  return useMutation({
    mutationFn: async ({ outId, inId }: { outId: string; inId: string }) => {
      // They would name the wrong player, after the server has moved on.
      if ((await (await outbox()).unsyncedEvents(matchId)).length > 0) {
        throw new MoveRefused('Your last changes are still being sent. Try again in a moment.');
      }
      const body: MovePlayerRequest = {
        action: 'movePlayer',
        matchId,
        deviceId: await (await outbox()).deviceId(),
        outId,
        inId,
      };
      const { data, error } = await client().functions.invoke<MovePlayerResponse>('admin', {
        body,
      });
      // A refusal comes back as an error that holds the reply.
      const response = (error as { context?: unknown } | null)?.context;
      const reply =
        response instanceof Response
          ? ((await response.json().catch(() => null)) as MovePlayerResponse | null)
          : data;
      if (reply?.ok) return;
      throw reply?.message ? new MoveRefused(reply.message) : (error ?? new Error('No reply'));
    },
    onSuccess: useRefreshMatch(matchId),
  });
}

/** Opens the match to Cricoraa support for 24 hours (ADR 0021). */
export function useAskForHelp(matchId: string) {
  return useMutation({
    mutationFn: async (note: string) => {
      const { error } = await client().rpc('ask_for_help', { p_match_id: matchId, p_note: note });
      if (error) throw error;
    },
    onSuccess: useRefreshMatch(matchId),
  });
}

export function useStopHelp(matchId: string) {
  return useMutation({
    mutationFn: async () => {
      const { error } = await client().rpc('stop_help', { p_match_id: matchId });
      if (error) throw error;
    },
    onSuccess: useRefreshMatch(matchId),
  });
}

/**
 * The XI the team played last, with its captain and keeper; `null` before its first match. Last
 * is by when it was played: a fixture's date, or when a quick match was made. Only matches past
 * the toss count, so the one being set up doesn't.
 */
export function useLastXi(teamId: string | undefined) {
  return useQuery({
    queryKey: ['matches', 'lastXi', teamId],
    enabled: teamId !== undefined,
    queryFn: async (): Promise<XiSelection | null> => {
      const db = client();
      const started = () =>
        db
          .from('matches')
          .select('id, created_at, scheduled_at')
          .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
          .not('toss', 'is', null);
      const [fixture, quick] = await Promise.all([
        started()
          .not('scheduled_at', 'is', null)
          .order('scheduled_at', { ascending: false })
          .limit(1),
        started().is('scheduled_at', null).order('created_at', { ascending: false }).limit(1),
      ]);
      if (fixture.error) throw fixture.error;
      if (quick.error) throw quick.error;
      const when = (m: { created_at: string; scheduled_at: string | null }) =>
        Date.parse(m.scheduled_at ?? m.created_at);
      const last = [...fixture.data, ...quick.data].sort((a, b) => when(b) - when(a))[0];
      if (!last) return null;
      const { data, error } = await db
        .from('match_players')
        .select('player_id, is_captain, is_keeper')
        .eq('match_id', last.id)
        .eq('team_id', teamId!);
      if (error) throw error;
      if (data.length === 0) return null;
      return {
        playerIds: data.map((row) => row.player_id),
        captainId: data.find((row) => row.is_captain)?.player_id ?? null,
        keeperId: data.find((row) => row.is_keeper)?.player_id ?? null,
      };
    },
  });
}

/** Who may come into the XIs: the tournament squads, or the teams' squads in a quick match. */
export function useSwapChoices(match: MatchDetails) {
  return useQuery({
    queryKey: [...matchKeys.detail(match.id), 'squads'],
    queryFn: async () => {
      const teamIds = [match.home.id, match.away.id];
      const { data, error } = match.tournament_id
        ? await client()
            .from('tournament_players')
            .select('team_id, players(id, name)')
            .eq('tournament_id', match.tournament_id)
            .in('team_id', teamIds)
        : await client()
            .from('team_players')
            .select('team_id, players(id, name)')
            .in('team_id', teamIds)
            .is('left_at', null);
      if (error) throw error;
      return data
        .map((row) => ({ teamId: row.team_id, id: row.players.id, name: row.players.name }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
  });
}

/** The database's reason when it is one of ours. */
export function fixErrorMessage(error: unknown): string {
  if (!navigator.onLine) return 'You’re offline. Connect to change the match.';
  if (error instanceof MoveRefused) return error.message;
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    if (error.code === '22023' || error.code === '42501') return String(error.message) + '.';
  }
  return 'Couldn’t change the match. Check your connection and try again.';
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
