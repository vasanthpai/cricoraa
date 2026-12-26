import type { MatchResult } from '@cricoraa/engine';
import type { TeamSide } from '@cricoraa/schema';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { Json } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';

/** "Load more" adds this many rows. */
export const PAGE_SIZE = 20;

export type MatchListScope = 'public' | 'mine';
export type MatchListStatus = 'scheduled' | 'live' | 'finished';

export type MatchListFilters = {
  scope: MatchListScope;
  status: MatchListStatus | null;
  overs: number | null;
  /** A team or player name; blank for none. */
  search: string;
  oldestFirst: boolean;
};

export type MatchListTeam = {
  id: string;
  name: string;
  short_name: string | null;
  logo_path: string | null;
  colour: string | null;
};

export type MatchListInnings = {
  battingSide: TeamSide;
  runs: number;
  wickets: number;
  legalBalls: number;
};

export type MatchListRow = {
  id: string;
  status: string;
  playedAt: string;
  tournament: { id: string; name: string; slug: string } | null;
  home: MatchListTeam;
  away: MatchListTeam;
  overs: number | null;
  ballsPerOver: number;
  innings: MatchListInnings[];
  result: MatchResult | null;
};

type RawRow = {
  id: string;
  status: string;
  played_at: string;
  tournament_id: string | null;
  tournament_name: string | null;
  tournament_slug: string | null;
  home: Json;
  away: Json;
  overs: number | null;
  balls_per_over: number;
  innings: Json;
  result: Json;
};

export function toRow(raw: RawRow): MatchListRow {
  return {
    id: raw.id,
    status: raw.status,
    playedAt: raw.played_at,
    tournament:
      raw.tournament_id && raw.tournament_name && raw.tournament_slug
        ? { id: raw.tournament_id, name: raw.tournament_name, slug: raw.tournament_slug }
        : null,
    // Built by list_matches with exactly these fields.
    home: raw.home as unknown as MatchListTeam,
    away: raw.away as unknown as MatchListTeam,
    overs: raw.overs,
    ballsPerOver: raw.balls_per_over,
    innings: (raw.innings ?? []) as unknown as MatchListInnings[],
    result: (raw.result ?? null) as unknown as MatchResult | null,
  };
}

/** "88/3 (9.4)" for a side's latest innings, or null if it hasn't batted. */
export function scoreText(row: MatchListRow, side: TeamSide): string | null {
  const inn = row.innings.findLast((i) => i.battingSide === side);
  if (!inn) return null;
  const overs = `${Math.floor(inn.legalBalls / row.ballsPerOver)}${
    inn.legalBalls % row.ballsPerOver ? `.${inn.legalBalls % row.ballsPerOver}` : ''
  }`;
  return `${inn.runs}/${inn.wickets} (${overs})`;
}

export const teamName = (team: MatchListTeam) => team.short_name ?? team.name;

export const matchListKeys = {
  all: ['matchList'] as const,
  list: (filters: MatchListFilters) => [...matchListKeys.all, filters] as const,
};

export async function fetchMatchList(
  filters: MatchListFilters,
  after: { at: string; id: string } | null,
  limit = PAGE_SIZE,
): Promise<MatchListRow[]> {
  if (!supabase) throw new Error('Supabase is not configured');
  const { data, error } = await supabase.rpc('list_matches', {
    p_scope: filters.scope,
    ...(filters.status ? { p_status: filters.status } : {}),
    ...(filters.overs !== null ? { p_overs: filters.overs } : {}),
    ...(filters.search.trim() ? { p_search: filters.search.trim() } : {}),
    p_oldest_first: filters.oldestFirst,
    ...(after ? { p_after_at: after.at, p_after_id: after.id } : {}),
    p_limit: limit,
  });
  if (error) throw error;
  return (data as RawRow[]).map(toRow);
}

/** Matches in pages of `PAGE_SIZE`; `fetchNextPage` is "Load more". */
export function useMatchList(filters: MatchListFilters, limit = PAGE_SIZE) {
  return useInfiniteQuery({
    queryKey: [...matchListKeys.list(filters), limit],
    initialPageParam: null as { at: string; id: string } | null,
    queryFn: ({ pageParam }) => fetchMatchList(filters, pageParam, limit),
    // Fetched again each time the list opens (the app's default waits 30 s), so what the user
    // just made is there when they come back; the rows already loaded show meanwhile.
    staleTime: 0,
    // A short page is the last one.
    getNextPageParam: (page) => {
      const last = page.at(-1);
      return page.length === limit && last ? { at: last.playedAt, id: last.id } : null;
    },
    // Live scores move: lists refresh every minute while open.
    refetchInterval: 60_000,
  });
}
