import type { PlayingConditions, TournamentRules } from '@cricoraa/schema';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import type { Toss, XiSelection } from '../matches/setup';
import type { FixtureRow } from './tournament-form';

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

export const tournamentKeys = {
  mine: (ownerId: string) => ['tournaments', 'mine', ownerId] as const,
  detail: (id: string) => ['tournaments', 'detail', id] as const,
  fixtures: (id: string) => ['tournaments', 'fixtures', id] as const,
};

/** The organizer's tournaments, newest first. */
export function useMyTournaments(ownerId: string) {
  return useQuery({
    queryKey: tournamentKeys.mine(ownerId),
    queryFn: async () => {
      const { data, error } = await client()
        .from('tournaments')
        .select('id, name, slug, status, starts_on, ends_on, tournament_teams(count)')
        .eq('owner_id', ownerId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data.map(({ tournament_teams, ...t }) => ({
        ...t,
        teamCount: tournament_teams[0]?.count ?? 0,
      }));
    },
  });
}

/** A tournament with its stage, teams and tournament squads. */
export async function fetchTournament(id: string) {
  const { data, error } = await client()
    .from('tournaments')
    .select(
      `id, name, slug, status, visibility, starts_on, ends_on, ground, owner_id,
       playing_conditions, rules,
       stages(id, rounds, groups(id)),
       tournament_teams(team_id, added_at, teams(id, name, short_name),
         tournament_players(player_id, added_at, players(id, name)))`,
    )
    .eq('id', id)
    .order('added_at', { referencedTable: 'tournament_teams', ascending: true })
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const stage = data.stages[0] ?? null;
  return {
    ...data,
    // Both validated by Zod when the tournament was created.
    playing_conditions: data.playing_conditions as unknown as PlayingConditions,
    rules: data.rules as unknown as TournamentRules,
    stage: stage && {
      id: stage.id,
      rounds: (stage.rounds === 2 ? 2 : 1) as 1 | 2,
      groupId: stage.groups[0]?.id ?? null,
    },
    teams: data.tournament_teams.map((entry) => ({
      ...entry.teams,
      squad: [...entry.tournament_players]
        .sort((a, b) => a.added_at.localeCompare(b.added_at))
        .map((p) => p.players),
    })),
  };
}
export type TournamentDetails = NonNullable<Awaited<ReturnType<typeof fetchTournament>>>;

export function useTournament(id: string) {
  return useQuery({ queryKey: tournamentKeys.detail(id), queryFn: () => fetchTournament(id) });
}

/** The tournament's fixtures in match order. */
export function useFixtures(tournamentId: string) {
  return useQuery({
    queryKey: tournamentKeys.fixtures(tournamentId),
    queryFn: async () => {
      const { data, error } = await client()
        .from('matches')
        .select(
          'id, status, toss, round, match_number, scheduled_at, ground, home_team_id, away_team_id',
        )
        .eq('tournament_id', tournamentId)
        .order('match_number', { ascending: true });
      if (error) throw error;
      return data;
    },
  });
}
export type Fixture = NonNullable<ReturnType<typeof useFixtures>['data']>[number];

const invalidateTournament = (queryClient: ReturnType<typeof useQueryClient>) =>
  queryClient.invalidateQueries({ queryKey: ['tournaments'] });

export type NewTournament = {
  name: string;
  slug: string;
  conditions: PlayingConditions;
  rules: TournamentRules;
  rounds: 1 | 2;
  visibility: 'public' | 'private';
  startsOn: string;
  endsOn: string;
  ground: string;
};

/** Creates the tournament with its league stage and group (create_tournament). */
export function useCreateTournament() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (t: NewTournament) => {
      const { data, error } = await client().rpc('create_tournament', {
        p_name: t.name,
        p_slug: t.slug,
        p_playing_conditions: t.conditions,
        p_rules: t.rules,
        p_visibility: t.visibility,
        p_rounds: t.rounds,
        p_starts_on: t.startsOn || undefined,
        p_ends_on: t.endsOn || undefined,
        p_ground: t.ground || undefined,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

/** Enters teams with the squad rows worked out by `squadPlan`. */
export function useAddTeams() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      tournamentId,
      teamIds,
      groupId,
      squad,
    }: {
      tournamentId: string;
      teamIds: string[];
      groupId: string | null;
      squad: { team_id: string; player_id: string }[];
    }) => {
      const db = client();
      if (teamIds.length > 0) {
        const { error } = await db
          .from('tournament_teams')
          .insert(
            teamIds.map((team_id) => ({ tournament_id: tournamentId, team_id, group_id: groupId })),
          );
        if (error) throw error;
      }
      if (squad.length > 0) {
        const { error } = await db
          .from('tournament_players')
          .insert(squad.map((row) => ({ ...row, tournament_id: tournamentId })));
        if (error) throw error;
      }
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

/** Squads of several teams at once (the teams' own squads, to register from). */
export async function fetchTeamSquads(teamIds: string[]) {
  if (teamIds.length === 0) return [];
  const { data, error } = await client()
    .from('team_players')
    .select('team_id, player_id, added_at')
    .in('team_id', teamIds)
    .order('added_at', { ascending: true });
  if (error) throw error;
  return teamIds.map((teamId) => ({
    teamId,
    playerIds: data.filter((row) => row.team_id === teamId).map((row) => row.player_id),
  }));
}

export function useRemoveTeam(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (teamId: string) => {
      const { error } = await client()
        .from('tournament_teams')
        .delete()
        .eq('tournament_id', tournamentId)
        .eq('team_id', teamId);
      if (error) throw error;
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

/** Adds or removes one player from a team's tournament squad. */
export function useSetSquadPlayer(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      teamId,
      playerId,
      inSquad,
    }: {
      teamId: string;
      playerId: string;
      inSquad: boolean;
    }) => {
      const table = client().from('tournament_players');
      const { error } = inSquad
        ? await table.insert({ tournament_id: tournamentId, team_id: teamId, player_id: playerId })
        : await table
            .delete()
            .eq('tournament_id', tournamentId)
            .eq('team_id', teamId)
            .eq('player_id', playerId);
      if (error) throw error;
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

export function useAddFixtures(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ stageId, fixtures }: { stageId: string; fixtures: FixtureRow[] }) => {
      const db = client();
      const { error } = await db.rpc('add_fixtures', {
        p_stage_id: stageId,
        p_fixtures: fixtures,
      });
      if (error) throw error;
      // The tournament is under way once it has fixtures.
      const { error: statusError } = await db
        .from('tournaments')
        .update({ status: 'live' })
        .eq('id', tournamentId)
        .eq('status', 'draft');
      if (statusError) throw statusError;
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

export function useUpdateFixture(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      scheduledAt,
      ground,
    }: {
      id: string;
      scheduledAt: string | null;
      ground: string;
    }) => {
      const { error } = await client()
        .from('matches')
        .update({ scheduled_at: scheduledAt, ground: ground.trim() || null })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: tournamentKeys.fixtures(tournamentId) }),
  });
}

export function useRemoveFixture(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await client().from('matches').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: tournamentKeys.fixtures(tournamentId) }),
  });
}

const xiJson = (xi: XiSelection) => ({
  players: xi.playerIds,
  captain: xi.captainId,
  keeper: xi.keeperId,
});

/** The toss and both XIs from the tournament squads (start_fixture). */
export function useStartFixture() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (f: {
      matchId: string;
      toss: Toss;
      homeXi: XiSelection;
      awayXi: XiSelection;
    }) => {
      const { error } = await client().rpc('start_fixture', {
        p_match_id: f.matchId,
        p_toss: f.toss,
        p_home_xi: xiJson(f.homeXi),
        p_away_xi: xiJson(f.awayXi),
      });
      if (error) throw error;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tournaments'] }),
        queryClient.invalidateQueries({ queryKey: ['matches'] }),
      ]),
  });
}

/** The server's reason when it is one of ours (the functions raise readable messages). */
export function tournamentErrorMessage(error: unknown, action = 'save'): string {
  if (!navigator.onLine) return `You’re offline. Connect to ${action}.`;
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    const code = String(error.code);
    if (code === '22023' || code === '42501' || code === '23505' || code === 'P0002') {
      const message = String(error.message);
      return /[.!?]$/.test(message) ? message : `${message}.`;
    }
  }
  return `Couldn’t ${action}. Check your connection and try again.`;
}
