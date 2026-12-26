import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import type { Player } from './api';

/**
 * Squad invite links (#72). The database keeps only a hash of each token, so a link can be shown
 * once, when it is made; after that the team sees when it runs out and can make a new one.
 */

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

export const inviteKeys = {
  team: (teamId: string) => ['invites', 'team', teamId] as const,
  owner: (teamId: string) => ['invites', 'owner', teamId] as const,
  tournament: (tournamentId: string) => ['invites', 'tournament', tournamentId] as const,
  scorer: (matchId: string) => ['invites', 'scorer', matchId] as const,
  preview: (token: string) => ['invites', 'preview', token] as const,
  playsFor: (userId: string) => ['teams', 'playsFor', userId] as const,
};

/** The address a player opens to join. */
export const joinUrl = (origin: string, token: string) => `${origin}/join/${token}`;

export const inviteShareText = (teamName: string) => `Join ${teamName} on Cricoraa`;

export const scorerShareText = (home: string, away: string) =>
  `Score ${home} v ${away} on Cricoraa`;

export const handOverShareText = (teamName: string) =>
  `Take over ${teamName} on Cricoraa: you’ll be its owner`;

export const tournamentHandOverText = (tournament: string) =>
  `Take over ${tournament} on Cricoraa: you’ll be its organizer`;

/** "until Tue 22 Dec": short enough for a phone, with the weekday people plan by. */
export function untilText(iso: string): string {
  const date = new Date(iso);
  return `until ${date.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}`;
}

export type InvitePreview =
  | { status: 'unknown' }
  | {
      status: 'open' | 'expired' | 'revoked' | 'used';
      /** `squad` joins the squad; `team_owner` hands the team over; `scorer` scores one match;
       * `tournament_owner` hands the tournament over. */
      kind: 'squad' | 'team_owner' | 'scorer' | 'tournament_owner';
      isOwner: boolean;
      /** Null for a scorer or tournament link. */
      team: {
        id: string;
        name: string;
        shortName: string | null;
        logoPath: string | null;
        colour: string | null;
      } | null;
      /** A scorer link's match. */
      match: {
        id: string;
        tournamentId: string;
        tournament: string;
        home: string;
        away: string;
        started: boolean;
        isScorer: boolean;
      } | null;
      /** A tournament hand-over's tournament, and the teams that come with it. */
      tournament: {
        id: string;
        name: string;
        logoPath: string | null;
        isOwner: boolean;
        teams: string[];
      } | null;
      expiresAt: string;
      signedIn: boolean;
      alreadyIn: boolean;
      myPlayer: { id: string; name: string } | null;
      unclaimed: { id: string; name: string; nickname: string | null }[];
    };

/**
 * What someone sees about a squad row: their own, joined by someone, or typed in. Managers are
 * the team's owner and its captain.
 */
export function squadRowAccess(
  player: Pick<Player, 'owner_id' | 'profile_id'>,
  userId: string | null,
  isManager: boolean,
) {
  const isMe = userId !== null && player.profile_id === userId;
  const joined = player.profile_id !== null;
  return {
    isMe,
    joined,
    // Until a player claims their record, the team edits it; after that, only the player.
    canEdit: isMe || (!joined && (isManager || player.owner_id === userId)),
    canRemove: isManager,
    canLeave: isMe,
    // A wrong claim: the team takes the record back (the player leaves instead).
    canUnlink: isManager && joined && !isMe,
  };
}

/** The team's working link, if any (only its owner can read it). */
export function useSquadInvite(teamId: string, enabled: boolean) {
  return useQuery({
    queryKey: inviteKeys.team(teamId),
    enabled,
    queryFn: async () => {
      const { data, error } = await client()
        .from('invites')
        .select('id, expires_at')
        .eq('team_id', teamId)
        .eq('kind', 'squad')
        .is('revoked_at', null)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateSquadInvite(teamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await client()
        .rpc('create_squad_invite', { p_team_id: teamId })
        .single();
      if (error) throw error;
      return { token: data.token, expiresAt: data.expires_at };
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: inviteKeys.team(teamId) }),
  });
}

export function useRevokeSquadInvite(teamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await client().rpc('revoke_squad_invite', { p_team_id: teamId });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: inviteKeys.team(teamId) }),
  });
}

/** The team's unused hand-over link, if any (only its owner can read it). */
export function useOwnerInvite(teamId: string, enabled: boolean) {
  return useQuery({
    queryKey: inviteKeys.owner(teamId),
    enabled,
    queryFn: async () => {
      const { data, error } = await client()
        .from('invites')
        .select('id, expires_at')
        .eq('team_id', teamId)
        .eq('kind', 'team_owner')
        .is('revoked_at', null)
        .is('used_at', null)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateOwnerInvite(teamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await client()
        .rpc('create_owner_invite', { p_team_id: teamId })
        .single();
      if (error) throw error;
      return { token: data.token, expiresAt: data.expires_at };
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: inviteKeys.owner(teamId) }),
  });
}

export function useRevokeOwnerInvite(teamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await client().rpc('revoke_owner_invite', { p_team_id: teamId });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: inviteKeys.owner(teamId) }),
  });
}

export function useAcceptOwnerInvite(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (adult: boolean) => {
      const { data, error } = await client().rpc('accept_owner_invite', {
        p_token: token,
        p_adult: adult,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['teams'] }),
        queryClient.invalidateQueries({ queryKey: ['invites'] }),
      ]),
  });
}

/** The tournament's unused hand-over link, if any (only its organizer can read it). */
export function useTournamentOwnerInvite(tournamentId: string, enabled: boolean) {
  return useQuery({
    queryKey: inviteKeys.tournament(tournamentId),
    enabled,
    queryFn: async () => {
      const { data, error } = await client()
        .from('invites')
        .select('id, expires_at, include_teams')
        .eq('tournament_id', tournamentId)
        .eq('kind', 'tournament_owner')
        .is('revoked_at', null)
        .is('used_at', null)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateTournamentOwnerInvite(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (includeTeams: boolean) => {
      const { data, error } = await client()
        .rpc('create_tournament_owner_invite', {
          p_tournament_id: tournamentId,
          p_include_teams: includeTeams,
        })
        .single();
      if (error) throw error;
      return { token: data.token, expiresAt: data.expires_at };
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: inviteKeys.tournament(tournamentId) }),
  });
}

export function useRevokeTournamentOwnerInvite(tournamentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await client().rpc('revoke_tournament_owner_invite', {
        p_tournament_id: tournamentId,
      });
      if (error) throw error;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: inviteKeys.tournament(tournamentId) }),
  });
}

/** Tournament, matches and maybe teams change hands, so everything shown is fetched again. */
export function useAcceptTournamentOwnerInvite(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (adult: boolean) => {
      const { data, error } = await client().rpc('accept_tournament_owner_invite', {
        p_token: token,
        p_adult: adult,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () =>
      Promise.all(
        ['tournaments', 'matches', 'teams', 'invites'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
}

/** A fixture's unused scorer link, if any (only the organizer can read it). */
export function useScorerInvite(matchId: string, enabled: boolean) {
  return useQuery({
    queryKey: inviteKeys.scorer(matchId),
    enabled,
    queryFn: async () => {
      const { data, error } = await client()
        .from('invites')
        .select('id, expires_at')
        .eq('match_id', matchId)
        .eq('kind', 'scorer')
        .is('revoked_at', null)
        .is('used_at', null)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateScorerInvite(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await client()
        .rpc('create_scorer_invite', { p_match_id: matchId })
        .single();
      if (error) throw error;
      return { token: data.token, expiresAt: data.expires_at };
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: inviteKeys.scorer(matchId) }),
  });
}

/** Stops the link and takes scoring away from the scorer who accepted it. */
export function useRemoveScorer(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await client().rpc('remove_scorer', { p_match_id: matchId });
      if (error) throw error;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: inviteKeys.scorer(matchId) }),
        queryClient.invalidateQueries({ queryKey: ['tournaments'] }),
      ]),
  });
}

export function useAcceptScorerInvite(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (adult: boolean) => {
      const { data, error } = await client().rpc('accept_scorer_invite', {
        p_token: token,
        p_adult: adult,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['matches'] }),
        queryClient.invalidateQueries({ queryKey: ['invites'] }),
      ]),
  });
}

/** The join page: refreshed after sign-in, since signed-in users see more. */
export function useInvitePreview(token: string, userId: string | null) {
  return useQuery({
    queryKey: [...inviteKeys.preview(token), userId],
    queryFn: async () => {
      const { data, error } = await client().rpc('invite_preview', { p_token: token });
      if (error) throw error;
      return data as unknown as InvitePreview;
    },
  });
}

export function useAcceptSquadInvite(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (choice: {
      playerId?: string;
      name?: string;
      role?: string;
      adult: boolean;
    }) => {
      const { data, error } = await client().rpc('accept_squad_invite', {
        p_token: token,
        p_adult: choice.adult,
        p_player_id: choice.playerId,
        p_name: choice.name,
        p_role: choice.role,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['teams'] }),
        queryClient.invalidateQueries({ queryKey: ['invites'] }),
      ]),
  });
}

/** The player, or the team that typed the record in, unlinks the account; the record stays. */
export function useUnlinkPlayer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (playerId: string) => {
      const { error } = await client().rpc('unlink_player', { p_player_id: playerId });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['teams'] }),
  });
}

/** Teams the signed-in user plays for (through records linked to their account). */
export function useTeamsIPlayFor(userId: string) {
  return useQuery({
    queryKey: inviteKeys.playsFor(userId),
    queryFn: async () => {
      const { data, error } = await client()
        .from('team_players')
        .select('teams(id, name, short_name, logo_path, colour), players!inner(profile_id)')
        .eq('players.profile_id', userId)
        .is('left_at', null);
      if (error) throw error;
      return data.map((row) => row.teams);
    },
  });
}

/** The database's own message for an invite it refused, which is written for the player. */
export function inviteErrorMessage(error: unknown): string {
  if (!navigator.onLine) return 'You’re offline. Connect to join.';
  const message = (error as { message?: string; code?: string } | null)?.message;
  const code = (error as { code?: string } | null)?.code;
  if (code === '22023' && message) return message;
  return 'Couldn’t join. Check your connection and try again.';
}
