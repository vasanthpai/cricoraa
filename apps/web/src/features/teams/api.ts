import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { Tables } from '../../lib/database.types';
import { removeImage, uploadImage } from '../../lib/images';
import { supabase } from '../../lib/supabase';
import type { Contact, PlayerDetails } from './team-form';

export type Team = Tables<'teams'>;
export type Player = Tables<'players'>;
/** `squad` is the current players, the only ones picked; past players can be brought back. */
export type TeamWithSquad = Team & {
  squad: Player[];
  pastPlayers: (Player & { leftAt: string })[];
  captainId: string | null;
};

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

export const teamKeys = {
  mine: (ownerId: string) => ['teams', 'mine', ownerId] as const,
  detail: (teamId: string) => ['teams', 'detail', teamId] as const,
  contact: (teamId: string) => ['teams', 'contact', teamId] as const,
};

export type TeamRole = 'owner' | 'captain';

/**
 * The teams the signed-in user manages, with their squad sizes: the ones they own, newest first,
 * then the ones they captain (through the player record linked to their account).
 */
export function useMyTeams(userId: string) {
  return useQuery({
    queryKey: teamKeys.mine(userId),
    queryFn: async () => {
      const db = client();
      const [owned, captained] = await Promise.all([
        db
          .from('teams')
          .select('*, team_players(count)')
          .eq('owner_id', userId)
          .is('team_players.left_at', null)
          .order('created_at', { ascending: false }),
        db
          .from('team_players')
          .select('teams(*, team_players(count)), players!inner(profile_id)')
          .eq('is_captain', true)
          .eq('players.profile_id', userId)
          .is('teams.team_players.left_at', null),
      ]);
      if (owned.error) throw owned.error;
      if (captained.error) throw captained.error;
      const withSize = (
        { team_players, ...team }: Team & { team_players: { count: number }[] },
        role: TeamRole,
      ) => ({ ...team, role, squadSize: team_players[0]?.count ?? 0 });
      const ownedIds = new Set(owned.data.map((team) => team.id));
      return [
        ...owned.data.map((team) => withSize(team, 'owner')),
        ...captained.data
          .map((row) => row.teams)
          .filter((team) => !ownedIds.has(team.id))
          .map((team) => withSize(team, 'captain')),
      ];
    },
  });
}

/** The teams a tournament accepts from its organizer: only ones they own, not ones they captain. */
export const ownedTeams = <T extends { role: TeamRole }>(teams: readonly T[] | undefined): T[] =>
  (teams ?? []).filter((team) => team.role === 'owner');

/** True for the team's owner and the account linked to its captain (as the database decides). */
export function managesTeam(team: TeamWithSquad, userId: string | null): boolean {
  if (userId === null) return false;
  if (team.owner_id === userId) return true;
  return team.squad.some((player) => player.id === team.captainId && player.profile_id === userId);
}

/** The tournaments a team plays in (private ones are visible to its managers). */
export function useTeamTournaments(teamId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['teams', 'tournaments', teamId],
    enabled,
    queryFn: async () => {
      const { data, error } = await client()
        .from('tournament_teams')
        .select('tournaments(id, name, status, squads_final_at), tournament_players(count)')
        .eq('team_id', teamId);
      if (error) throw error;
      return data.map((row) => ({
        ...row.tournaments,
        squadSize: row.tournament_players[0]?.count ?? 0,
      }));
    },
  });
}

/** One team: its squad in the order players were added, and past players, latest to leave first. */
export function useTeam(teamId: string) {
  return useQuery({
    queryKey: teamKeys.detail(teamId),
    queryFn: async (): Promise<TeamWithSquad | null> => {
      const { data, error } = await client()
        .from('teams')
        .select('*, team_players(added_at, left_at, is_captain, players(*))')
        .eq('id', teamId)
        .order('added_at', { referencedTable: 'team_players', ascending: true })
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { team_players, ...team } = data;
      return {
        ...team,
        squad: team_players.filter((entry) => !entry.left_at).map((entry) => entry.players),
        pastPlayers: team_players
          .flatMap((entry) => (entry.left_at ? [{ ...entry.players, leftAt: entry.left_at }] : []))
          .sort((a, b) => b.leftAt.localeCompare(a.leftAt)),
        captainId: team_players.find((entry) => entry.is_captain)?.players.id ?? null,
      };
    },
  });
}

export function useCreateTeam(ownerId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (team: { name: string; short_name: string | null }) => {
      const { data, error } = await client().from('teams').insert(team).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: async () => {
      // A first load still on its way was read before this team existed, and a refresh would wait
      // for it instead of asking again.
      await queryClient.cancelQueries({ queryKey: teamKeys.mine(ownerId) });
      await queryClient.invalidateQueries({ queryKey: teamKeys.mine(ownerId) });
    },
  });
}

/** Tournament pages show team names, logos and colours too. */
const invalidateTeams = (queryClient: QueryClient) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: ['teams'] }),
    queryClient.invalidateQueries({ queryKey: ['tournaments'] }),
  ]);

/** Who to call about the team. Only its owner can read it (Row Level Security). */
export function useTeamContact(teamId: string, enabled: boolean) {
  return useQuery({
    queryKey: teamKeys.contact(teamId),
    enabled,
    queryFn: async (): Promise<Contact> => {
      const { data, error } = await client()
        .from('team_contacts')
        .select('name, phone')
        .eq('team_id', teamId)
        .maybeSingle();
      if (error) throw error;
      return data ?? { name: null, phone: null };
    },
  });
}

/** Saves the team, its captain and its contact. Saving again after a failure is safe. */
export function useUpdateTeam(teamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      team,
      captainId,
      contact,
    }: {
      team: Pick<Team, 'name' | 'short_name' | 'colour' | 'home_ground'>;
      /** Left as it is when undefined: only the owner chooses the captain. */
      captainId: string | null | undefined;
      /** Left as it is when undefined. */
      contact: Contact | undefined;
    }) => {
      const db = client();
      const { error } = await db.from('teams').update(team).eq('id', teamId);
      if (error) throw error;
      if (captainId !== undefined) {
        const { error: captainError } = await db.rpc('set_captain', {
          p_team_id: teamId,
          p_player_id: captainId ?? undefined,
        });
        if (captainError) throw captainError;
      }
      if (!contact) return;
      const contacts = db.from('team_contacts');
      // An emptied contact is deleted, not kept as a blank row.
      const { error: contactError } =
        contact.name || contact.phone
          ? await contacts.upsert({ team_id: teamId, ...contact })
          : await contacts.delete().eq('team_id', teamId);
      if (contactError) throw contactError;
    },
    onSuccess: () => invalidateTeams(queryClient),
  });
}

/** Adds, replaces or (with `null`) removes the team's logo. */
export function useSaveTeamLogo(team: Pick<Team, 'id' | 'logo_path'>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File | null) => {
      const path = file ? await uploadImage(`teams/${team.id}`, file, 'logo') : null;
      const { error } = await client().from('teams').update({ logo_path: path }).eq('id', team.id);
      if (error) throw error;
      if (team.logo_path) await removeImage(team.logo_path);
    },
    onSuccess: () => invalidateTeams(queryClient),
  });
}

/** Creates the player, then adds them to the squad. */
export function useAddPlayer(teamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (player: { name: string; nickname: string | null }) => {
      const db = client();
      const { data, error } = await db.from('players').insert(player).select().single();
      if (error) throw error;
      const { error: squadError } = await db
        .from('team_players')
        .insert({ team_id: teamId, player_id: data.id });
      if (squadError) throw squadError;
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['teams'] }),
  });
}

export function useUpdatePlayer(teamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...player
    }: {
      id: string;
      name: string;
      nickname: string | null;
    } & PlayerDetails) => {
      const { error } = await client().from('players').update(player).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: teamKeys.detail(teamId) }),
  });
}

/**
 * Moves a player to past players, or brings them back. Nobody is deleted: the team page
 * remembers them, and their matches never depended on the squad.
 */
export function useSetPastPlayer(teamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ playerId, past }: { playerId: string; past: boolean }) => {
      const { error } = await client().rpc('set_past_player', {
        p_team_id: teamId,
        p_player_id: playerId,
        p_past: past,
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['teams'] }),
  });
}

/** A message the scorer can act on, for any error from these calls. */
export function saveErrorMessage(): string {
  if (!navigator.onLine) return 'You’re offline. Connect to save.';
  return 'Couldn’t save. Check your connection and try again.';
}
