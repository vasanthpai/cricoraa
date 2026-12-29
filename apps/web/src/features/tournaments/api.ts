import type { MatchState } from '@cricoraa/engine';
import {
  KnockoutSettingsSchema,
  LeagueSettingsSchema,
  type PlayingConditions,
  parseTournamentRules,
  type TournamentRules,
} from '@cricoraa/schema';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { removeImage, uploadImage, type ImageKind } from '../../lib/images';
import { supabase } from '../../lib/supabase';
import type { Toss, XiSelection } from '../matches/setup';
import type { PlannedDate } from './bracket';
import type { Placement, SavedStage, StageToSave } from './structure';
import { lastTournamentSquads, startingSquad, type FixtureRow } from './tournament-form';

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

export const tournamentKeys = {
  mine: (ownerId: string) => ['tournaments', 'mine', ownerId] as const,
  detail: (id: string) => ['tournaments', 'detail', id] as const,
  bySlug: (slug: string) => ['tournaments', 'slug', slug] as const,
  fixtures: (id: string) => ['tournaments', 'fixtures', id] as const,
};

/** The organizer's tournaments, newest first. */
export function useMyTournaments(ownerId: string) {
  return useQuery({
    queryKey: tournamentKeys.mine(ownerId),
    queryFn: async () => {
      const { data, error } = await client()
        .from('tournaments')
        .select('id, name, slug, status, starts_on, ends_on, logo_path, tournament_teams(count)')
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

/** A tournament with its stages, groups, teams and tournament squads, by id or public link. */
export async function fetchTournament(key: 'id' | 'slug', value: string) {
  const { data, error } = await client()
    .from('tournaments')
    .select(
      `id, name, slug, status, visibility, starts_on, ends_on, ground, owner_id, squads_final_at,
       playing_conditions, rules, draws, champion_team_id,
       logo_path, banner_path, organizer_name, ball_type, prizes, rules_notes,
       hidden_pages(reason, hidden_at),
       stages(id, kind, name, sort_order, rounds, settings, playing_conditions,
         groups(id, name, sort_order, group_teams(team_id)),
         stage_entrants(entrant, team_id),
         planned_matches(bracket_key, scheduled_at, ground)),
       tournament_teams(team_id, added_at,
         teams(id, name, short_name, logo_path, colour, home_ground, owner_id,
           team_players(player_id, is_captain, players(profile_id))),
         tournament_players(player_id, added_at, players(id, name, profile_id)))`,
    )
    .eq(key, value)
    .order('added_at', { referencedTable: 'tournament_teams', ascending: true })
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  // Teams entered in one insert share added_at; the name breaks the tie, so every list and
  // fixture plan sees the same order on every load.
  data.tournament_teams.sort(
    (a, b) => a.added_at.localeCompare(b.added_at) || a.teams.name.localeCompare(b.teams.name),
  );
  const teamIds = data.tournament_teams.map((entry) => entry.team_id);
  const conditions = data.playing_conditions as unknown as PlayingConditions;
  return {
    ...data,
    // All validated by Zod when they were saved.
    playing_conditions: conditions,
    // Parsed, not cast: rules saved before a field existed get its default.
    rules: parseTournamentRules(data.rules),
    draws: data.draws as unknown as string[][],
    stages: [...data.stages]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((stage, i) => {
        const ownConditions = stage.playing_conditions as unknown as PlayingConditions | null;
        // A first stage with one group is everyone (as in add_fixtures).
        const everyone = i === 0 && stage.groups.length === 1;
        const saved: SavedStage = {
          id: stage.id,
          name: stage.name,
          rounds: stage.rounds === 2 ? 2 : 1,
          ownConditions,
          groups: [...stage.groups]
            .sort((a, b) => a.sort_order - b.sort_order)
            .map(({ id, name, group_teams }) => ({
              id,
              name,
              teamIds: teamIds.filter(
                (teamId) => everyone || group_teams.some((row) => row.team_id === teamId),
              ),
            })),
          ...(stage.kind === 'knockout'
            ? { kind: 'knockout', settings: KnockoutSettingsSchema.parse(stage.settings) }
            : { kind: 'league', settings: LeagueSettingsSchema.parse(stage.settings) }),
        };
        return {
          ...saved,
          // As start_fixture sets them (stage_conditions).
          conditions: {
            ...(ownConditions ?? conditions),
            ...(saved.kind === 'knockout' && {
              superOverOnTie: saved.settings.ifTied === 'superOver',
              tieDecidedBy: 'rules' as const,
            }),
          },
          entrants: [...stage.stage_entrants]
            .sort((a, b) => a.entrant - b.entrant)
            .map((row) => row.team_id),
          planned: stage.planned_matches.map((p): PlannedDate => ({
            key: p.bracket_key,
            scheduledAt: p.scheduled_at,
            ground: p.ground,
          })),
        };
      }),
    teams: data.tournament_teams.map(({ teams: { team_players, ...team }, ...entry }) => ({
      ...team,
      captainId: team_players.find((row) => row.is_captain)?.player_id ?? null,
      // With the owner, the account linked to the captain manages the team (is_team_manager).
      captainAccountId: team_players.find((row) => row.is_captain)?.players.profile_id ?? null,
      squad: [...entry.tournament_players]
        .sort((a, b) => a.added_at.localeCompare(b.added_at))
        .map((p) => p.players),
    })),
  };
}
export type TournamentDetails = NonNullable<Awaited<ReturnType<typeof fetchTournament>>>;

export function useTournament(id: string) {
  return useQuery({
    queryKey: tournamentKeys.detail(id),
    queryFn: () => fetchTournament('id', id),
  });
}

/** The public page's tournament, from its link (/t/<slug>). */
export function usePublicTournament(slug: string) {
  return useQuery({
    queryKey: tournamentKeys.bySlug(slug),
    queryFn: () => fetchTournament('slug', slug),
  });
}

/** A backup for dropped Realtime connections, and for changes without a ball (toss, dates). */
const POLL_MS = 60_000;

/** The tournament's fixtures in match order, each with its match state so far. */
export async function fetchFixtures(tournamentId: string) {
  const { data, error } = await client()
    .from('matches')
    .select(
      `id, status, toss, round, match_number, scheduled_at, ground, stage_id, group_id,
       bracket_key, assigned_scorer_id,
       home_team_id, away_team_id, match_snapshots(state)`,
    )
    .eq('tournament_id', tournamentId)
    .order('match_number', { ascending: true });
  if (error) throw error;
  return data.map(({ match_snapshots, ...f }) => ({
    ...f,
    // Written by submit-events from the same engine's replay.
    state: (match_snapshots?.state ?? null) as unknown as MatchState | null,
  }));
}

export function useFixtures(tournamentId: string) {
  return useQuery({
    queryKey: tournamentKeys.fixtures(tournamentId),
    queryFn: () => fetchFixtures(tournamentId),
    refetchInterval: POLL_MS,
  });
}
export type Fixture = Awaited<ReturnType<typeof fetchFixtures>>[number];

/** Realtime filters take at most this many ids; the poll covers the rest. */
const MAX_WATCHED = 100;

/**
 * Keeps the fixtures current while matches are played. Each notice carries the new match state,
 * so a ball updates one fixture on screen without downloading the others again.
 */
export function useFixtureUpdates(tournamentId: string, fixtures: readonly Fixture[]) {
  const queryClient = useQueryClient();
  // Watching finished matches too keeps the list the same as results come in. Joining again
  // after every result would leave moments when a ball goes unnoticed.
  const watched = (
    fixtures.length <= MAX_WATCHED ? fixtures : fixtures.filter((f) => f.status !== 'completed')
  )
    .slice(0, MAX_WATCHED)
    .map((f) => f.id)
    .join(',');

  useEffect(() => {
    const db = supabase;
    if (!db || !watched) return;
    const queryKey = tournamentKeys.fixtures(tournamentId);
    const refetch = () => void queryClient.invalidateQueries({ queryKey });
    const channel = db
      .channel(`tournament:${tournamentId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'match_snapshots',
          filter: `match_id=in.(${watched})`,
        },
        ({ new: row }) => {
          const changed = row as { match_id?: string; state?: MatchState };
          // A very large state arrives without its value: fetch it instead.
          if (!changed.match_id || !changed.state) return refetch();
          const state = changed.state;
          queryClient.setQueryData<Fixture[]>(queryKey, (list) =>
            list?.map((f) =>
              f.id === changed.match_id
                ? {
                    ...f,
                    state,
                    status: state.result ? 'completed' : f.toss ? 'live' : 'scheduled',
                  }
                : f,
            ),
          );
        },
      )
      // Balls that arrived while the channel was joining sent no notice here: catch up.
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') refetch();
      });
    return () => void db.removeChannel(channel);
  }, [queryClient, tournamentId, watched]);
}

/** Finishes or reopens the tournament, or records a draw of lots or the champions. */
export function useUpdateTournament(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (changes: {
      status?: 'live' | 'completed';
      draws?: string[][];
      champion_team_id?: string | null;
    }) => {
      const { error } = await client().from('tournaments').update(changes).eq('id', tournamentId);
      if (error) throw error;
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

export type TournamentInfo = {
  name: string;
  starts_on: string | null;
  ends_on: string | null;
  ground: string | null;
  organizer_name: string | null;
  ball_type: string | null;
  prizes: string | null;
  rules_notes: string | null;
};

/** Saves the tournament's name, dates and other details. */
export function useSaveDetails(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (info: TournamentInfo) => {
      const { error } = await client().from('tournaments').update(info).eq('id', tournamentId);
      if (error) throw error;
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

/** Adds, replaces or (with `null`) removes the tournament's logo or banner. */
export function useSaveTournamentImage(
  t: Pick<TournamentDetails, 'id' | 'logo_path' | 'banner_path'>,
  kind: ImageKind,
) {
  const queryClient = useQueryClient();
  const old = kind === 'logo' ? t.logo_path : t.banner_path;
  return useMutation({
    mutationFn: async (file: File | null) => {
      const path = file ? await uploadImage(`tournaments/${t.id}`, file, kind) : null;
      const { error } = await client()
        .from('tournaments')
        .update(kind === 'logo' ? { logo_path: path } : { banner_path: path })
        .eq('id', t.id);
      if (error) throw error;
      if (old) await removeImage(old);
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

const invalidateTournament = (queryClient: ReturnType<typeof useQueryClient>) =>
  queryClient.invalidateQueries({ queryKey: ['tournaments'] });

export type NewTournament = {
  name: string;
  slug: string;
  conditions: PlayingConditions;
  rules: TournamentRules;
  stages: StageToSave[];
  visibility: 'public' | 'private';
  startsOn: string;
  endsOn: string;
  ground: string;
};

/** Creates the tournament with its stages and groups (create_tournament). */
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
        p_stages: t.stages,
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

/** Saves the stages and groups in their order (save_structure). */
export function useSaveStructure(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (stages: StageToSave[]) => {
      const { error } = await client().rpc('save_structure', {
        p_tournament_id: tournamentId,
        p_stages: stages,
      });
      if (error) throw error;
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

/** Puts the teams in a stage's groups (save_groups). Teams without a group are left out. */
export function useSaveGroups() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      stageId,
      groupIds,
      placement,
    }: {
      stageId: string;
      groupIds: string[];
      placement: Placement;
    }) => {
      const { error } = await client().rpc('save_groups', {
        p_stage_id: stageId,
        p_groups: groupIds.map((id) => ({
          id,
          teams: Object.keys(placement).filter((teamId) => placement[teamId] === id),
        })),
      });
      if (error) throw error;
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

/** Removes a stage's matches, so its teams can be changed. Returns how many were removed. */
export function useRemoveStageFixtures() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (stageId: string) => {
      // The delete policy leaves anything with a toss or an event alone.
      const { data, error } = await client()
        .from('matches')
        .delete()
        .eq('stage_id', stageId)
        .select('id');
      if (error) throw error;
      // A knockout's teams are confirmed again with its first matches.
      const { error: entrantsError } = await client()
        .from('stage_entrants')
        .delete()
        .eq('stage_id', stageId);
      if (entrantsError) throw entrantsError;
      return data.length;
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

/** Enters teams with the squad rows worked out by `squadPlan`, in a group if one is given. */
export function useAddTeams() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      tournamentId,
      teamIds,
      group,
      squad,
    }: {
      tournamentId: string;
      teamIds: string[];
      group: { stageId: string; groupId: string } | null;
      squad: { team_id: string; player_id: string }[];
    }) => {
      const db = client();
      if (teamIds.length > 0) {
        const { error } = await db
          .from('tournament_teams')
          .insert(teamIds.map((team_id) => ({ tournament_id: tournamentId, team_id })));
        if (error) throw error;
      }
      if (group && teamIds.length > 0) {
        const { error } = await db.from('group_teams').insert(
          teamIds.map((team_id) => ({
            tournament_id: tournamentId,
            stage_id: group.stageId,
            group_id: group.groupId,
            team_id,
          })),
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

/**
 * The teams' current squads to register from, and which of their players have accounts (for one
 * team per player). With `fromLastTournament`, each team that played an earlier tournament starts
 * from that squad (see `startingSquad`).
 */
export async function fetchTeamSquads(
  teamIds: string[],
  fromLastTournament = false,
  thisTournamentId: string | null = null,
) {
  if (teamIds.length === 0) return { squads: [], accounts: new Map<string, string>() };
  const db = client();
  const [current, earlier] = await Promise.all([
    db
      .from('team_players')
      .select('team_id, player_id, added_at, players(profile_id)')
      .in('team_id', teamIds)
      .is('left_at', null)
      .order('added_at', { ascending: true }),
    fromLastTournament
      ? db
          .from('tournament_players')
          .select('team_id, player_id, tournament_id, tournament_teams(tournaments(created_at))')
          .in('team_id', teamIds)
      : null,
  ]);
  if (current.error) throw current.error;
  if (earlier?.error) throw earlier.error;
  const last = lastTournamentSquads(
    (earlier?.data ?? [])
      .filter((row) => row.tournament_id !== thisTournamentId)
      .map((row) => ({
        teamId: row.team_id,
        playerId: row.player_id,
        tournamentId: row.tournament_id,
        createdAt: row.tournament_teams.tournaments.created_at,
      })),
  );
  return {
    squads: teamIds.map((teamId) => ({
      teamId,
      playerIds: startingSquad(
        current.data
          .filter((row) => row.team_id === teamId)
          .map((row) => ({ playerId: row.player_id, addedAt: row.added_at })),
        last.get(teamId) ?? null,
      ),
    })),
    accounts: new Map(
      current.data.flatMap((row) =>
        row.players.profile_id ? [[row.player_id, row.players.profile_id] as const] : [],
      ),
    ),
  };
}

/** Player record → account, for the players already in a tournament's squads. */
export function tournamentAccounts(t: TournamentDetails): Map<string, string> {
  return new Map(
    t.teams.flatMap((team) =>
      team.squad.flatMap((p) => (p.profile_id ? [[p.id, p.profile_id] as const] : [])),
    ),
  );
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
/** Who can change a team's tournament squad: the organizer, or the team's managers until final. */
export function canEditTournamentSquad(
  t: Pick<TournamentDetails, 'owner_id' | 'status' | 'squads_final_at'>,
  team: Pick<TournamentDetails['teams'][number], 'owner_id' | 'captainAccountId'>,
  userId: string | null,
): boolean {
  if (userId === null || t.status === 'completed') return false;
  if (t.owner_id === userId) return true;
  const manages = team.owner_id === userId || team.captainAccountId === userId;
  return manages && t.squads_final_at === null;
}

/** The organizer marks squads final (teams can no longer change them), or opens them again. */
export function useSetSquadsFinal(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (final: boolean) => {
      const { error } = await client()
        .from('tournaments')
        .update({ squads_final_at: final ? new Date().toISOString() : null })
        .eq('id', tournamentId);
      if (error) throw error;
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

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

export type KnockoutRow = { key: string; home: string; away: string; matchNumber: number };

/** Confirms who enters a knockout, together with its first matches (save_entrants). */
export function useSaveEntrants() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (k: { stageId: string; teams: string[]; matches: KnockoutRow[] }) => {
      const { error } = await client().rpc('save_entrants', {
        p_stage_id: k.stageId,
        p_teams: k.teams,
        p_matches: k.matches,
      });
      if (error) throw error;
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

/** Makes a later knockout match once its teams are known (add_knockout_matches). */
export function useAddKnockoutMatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ stageId, match }: { stageId: string; match: KnockoutRow }) => {
      const { error } = await client().rpc('add_knockout_matches', {
        p_stage_id: stageId,
        p_matches: [match],
      });
      if (error) throw error;
    },
    onSuccess: () => invalidateTournament(queryClient),
  });
}

/** Date and ground of a knockout match whose teams aren't known yet. */
export function useSavePlanned(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ stageId, planned }: { stageId: string; planned: PlannedDate }) => {
      const { error } = await client().from('planned_matches').upsert({
        tournament_id: tournamentId,
        stage_id: stageId,
        bracket_key: planned.key,
        scheduled_at: planned.scheduledAt,
        ground: planned.ground,
      });
      if (error) throw error;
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
