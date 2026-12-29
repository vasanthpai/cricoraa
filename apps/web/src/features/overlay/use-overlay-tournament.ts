import { useQuery } from '@tanstack/react-query';
import { fetchFixtures, fetchTournament, tournamentKeys } from '../tournaments/api';
import { fetchTournamentStats } from '../tournaments/stats-api';

/** The match's tournament, when it has one: its name, rules and stages for the table. */
export function useOverlayTournament(tournamentId: string | null) {
  return useQuery({
    queryKey: tournamentKeys.detail(tournamentId ?? ''),
    queryFn: () => fetchTournament('id', tournamentId!),
    enabled: tournamentId !== null,
    staleTime: Infinity,
  });
}

/**
 * Every player's figures in the tournament before this match, worked out once when the overlay
 * opens. Doing it again every ball would download the whole tournament's balls each time; today's
 * figures come from the match itself.
 */
export function useTournamentFigures(tournamentId: string | null, matchId: string) {
  const tournament = useOverlayTournament(tournamentId);
  const t = tournament.data ?? null;
  return useQuery({
    queryKey: ['overlay', 'tournament-figures', tournamentId, matchId],
    enabled: t !== null,
    staleTime: Infinity,
    queryFn: async () => {
      const fixtures = await fetchFixtures(t!.id);
      return fetchTournamentStats(
        t!,
        fixtures.filter((f) => f.id !== matchId),
      );
    },
  });
}
