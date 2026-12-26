import { useInfiniteQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';

/** "Load more" adds this many tournaments. */
export const TOURNAMENT_PAGE_SIZE = 20;

export type TournamentListStatus = 'upcoming' | 'live' | 'finished';

export type TournamentListFilters = {
  scope: 'public' | 'mine';
  status: TournamentListStatus | null;
  /** A tournament, ground or organizer name; blank for none. */
  search: string;
  byStart: boolean;
};

export type TournamentListRow = {
  id: string;
  name: string;
  slug: string;
  status: string;
  starts_on: string | null;
  ends_on: string | null;
  ground: string | null;
  logo_path: string | null;
  organizer_name: string | null;
  teamCount: number;
  sortAt: string;
};

export async function fetchTournamentList(
  filters: TournamentListFilters,
  after: { at: string; id: string } | null,
): Promise<TournamentListRow[]> {
  if (!supabase) throw new Error('Supabase is not configured');
  const { data, error } = await supabase.rpc('list_tournaments', {
    p_scope: filters.scope,
    ...(filters.status ? { p_status: filters.status } : {}),
    ...(filters.search.trim() ? { p_search: filters.search.trim() } : {}),
    p_by_start: filters.byStart,
    ...(after ? { p_after_at: after.at, p_after_id: after.id } : {}),
    p_limit: TOURNAMENT_PAGE_SIZE,
  });
  if (error) throw error;
  return data.map(({ team_count, sort_at, ...t }) => ({
    ...t,
    teamCount: team_count,
    sortAt: sort_at,
  }));
}

/** Tournaments in pages; `fetchNextPage` is "Load more". */
export function useTournamentList(filters: TournamentListFilters) {
  return useInfiniteQuery({
    queryKey: ['tournamentList', filters],
    initialPageParam: null as { at: string; id: string } | null,
    queryFn: ({ pageParam }) => fetchTournamentList(filters, pageParam),
    // Fetched again each time the list opens (the app's default waits 30 s), so what the user
    // just made is there when they come back; the rows already loaded show meanwhile.
    staleTime: 0,
    // A short page is the last one.
    getNextPageParam: (page) => {
      const last = page.at(-1);
      return page.length === TOURNAMENT_PAGE_SIZE && last ? { at: last.sortAt, id: last.id } : null;
    },
  });
}
