import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Tables } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';

export type Team = Tables<'teams'>;
export type Player = Tables<'players'>;
export type TeamWithSquad = Team & { squad: Player[] };

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

export const teamKeys = {
  mine: (ownerId: string) => ['teams', 'mine', ownerId] as const,
  detail: (teamId: string) => ['teams', 'detail', teamId] as const,
};

/** The signed-in user's teams with their squad sizes, newest first. */
export function useMyTeams(ownerId: string) {
  return useQuery({
    queryKey: teamKeys.mine(ownerId),
    queryFn: async () => {
      const { data, error } = await client()
        .from('teams')
        .select('*, team_players(count)')
        .eq('owner_id', ownerId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data.map(({ team_players, ...team }) => ({
        ...team,
        squadSize: team_players[0]?.count ?? 0,
      }));
    },
  });
}

/** One team and its squad in the order players were added. */
export function useTeam(teamId: string) {
  return useQuery({
    queryKey: teamKeys.detail(teamId),
    queryFn: async (): Promise<TeamWithSquad | null> => {
      const { data, error } = await client()
        .from('teams')
        .select('*, team_players(added_at, players(*))')
        .eq('id', teamId)
        .order('added_at', { referencedTable: 'team_players', ascending: true })
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { team_players, ...team } = data;
      return { ...team, squad: team_players.map((entry) => entry.players) };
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: teamKeys.mine(ownerId) }),
  });
}

export function useUpdateTeam(teamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (team: { name: string; short_name: string | null }) => {
      const { error } = await client().from('teams').update(team).eq('id', teamId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['teams'] }),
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
    }) => {
      const { error } = await client().from('players').update(player).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: teamKeys.detail(teamId) }),
  });
}

/** Takes the player out of this squad; the player stays in past matches. */
export function useRemoveFromSquad(teamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (playerId: string) => {
      const { error } = await client()
        .from('team_players')
        .delete()
        .eq('team_id', teamId)
        .eq('player_id', playerId);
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
