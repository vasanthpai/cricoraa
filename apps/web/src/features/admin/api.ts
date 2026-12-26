import type { AdminRequest, AdminResponse, ErrorsRequest, ErrorsResponse } from '@cricoraa/sync';
import type { ThemeId } from '@cricoraa/themes';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { forgetMatch } from '../../lib/outbox';
import { siteSettingsKey, type HomeLayout } from '../../lib/site-settings';
import { env } from '../../lib/env';
import { supabase } from '../../lib/supabase';
import { sync } from '../../lib/sync-client';
import { matchKeys } from '../matches/api';
import type { AdminHealth, AdminMatch } from './health';
import type { AdminOverview } from './overview';
import type { AdminHighlights } from './promotion';
import type {
  AdminList,
  AdminMatchRow,
  AdminTournamentRow,
  MatchListFilters,
  TournamentListFilters,
} from './lists';
import type { AdminPageInfo, HiddenPageRow, PageKey } from './pages';

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

export { useAdminAccess, useIsAdmin } from './access';

export function useAdminOverview(days: number) {
  return useQuery({
    queryKey: ['admin', 'overview', days],
    // Keeps the old figures on screen while another period loads.
    placeholderData: (previous: AdminOverview | undefined) => previous,
    retry: (count, error) => !isRefused(error) && count < 2,
    queryFn: async () => {
      const { data, error } = await client().rpc('admin_overview', { p_days: days });
      if (error) throw error;
      return data as unknown as AdminOverview;
    },
  });
}

export function useAdminHealth() {
  return useQuery({
    queryKey: ['admin', 'health'],
    refetchInterval: 60_000,
    retry: (count, error) => !isRefused(error) && count < 2,
    queryFn: async () => {
      const { data, error } = await client().rpc('admin_health');
      if (error) throw error;
      return data as unknown as AdminHealth;
    },
  });
}

/** Open errors in Sentry, asked by our server. Apart from the other checks: Sentry can be slow. */
export function useNewErrors() {
  return useQuery({
    queryKey: ['admin', 'errors'],
    refetchInterval: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client().functions.invoke<ErrorsResponse>('admin', {
        body: { action: 'errors', environment: env.appEnv } satisfies ErrorsRequest,
      });
      if (error) throw error;
      if (!data?.ok) throw new Error('No answer');
      return data.errors;
    },
  });
}

export function useAdminHighlights(thisMonth: boolean) {
  return useQuery({
    queryKey: ['admin', 'highlights', thisMonth],
    retry: (count, error) => !isRefused(error) && count < 2,
    queryFn: async () => {
      const { data, error } = await client().rpc('admin_highlights', { p_this_month: thisMonth });
      if (error) throw error;
      return data as unknown as AdminHighlights;
    },
  });
}

export function useAdminPage({ kind, key }: PageKey) {
  return useQuery({
    queryKey: ['admin', 'pages', kind, key],
    retry: (count, error) => !isRefused(error) && count < 2,
    queryFn: async () => {
      const { data, error } = await client().rpc('admin_page', { p_kind: kind, p_key: key });
      if (error) throw error;
      return data as unknown as AdminPageInfo | null;
    },
  });
}

export function useHiddenPages() {
  return useQuery({
    queryKey: ['admin', 'pages', 'hidden'],
    retry: (count, error) => !isRefused(error) && count < 2,
    queryFn: async () => {
      const { data, error } = await client().rpc('admin_hidden_pages');
      if (error) throw error;
      return data as unknown as HiddenPageRow[];
    },
  });
}

/** Takes a public match or tournament down, or puts it back. Its own people still see it. */
export function useHidePage() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async ({ page, reason }: { page: AdminPageInfo; reason: string }) => {
      const { error } = await client().rpc('admin_hide_page', {
        p_kind: page.kind,
        p_id: page.id,
        p_reason: reason,
      });
      if (error) throw error;
    },
    onSuccess: () => queries.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useShowPage() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async (page: AdminPageInfo) => {
      const { error } = await client().rpc('admin_show_page', {
        p_kind: page.kind,
        p_id: page.id,
      });
      if (error) throw error;
    },
    onSuccess: () => queries.invalidateQueries({ queryKey: ['admin'] }),
  });
}

export function useAdminMatch(matchId: string) {
  return useQuery({
    queryKey: ['admin', 'match', matchId],
    retry: (count, error) => !isRefused(error) && count < 2,
    queryFn: async () => {
      const { data, error } = await client().rpc('admin_match', { p_match_id: matchId });
      if (error) throw error;
      return data as unknown as AdminMatch | null;
    },
  });
}

/** One page of every match, for the Matches tab. */
export function useAdminMatchList(filters: MatchListFilters) {
  return useQuery({
    queryKey: ['admin', 'matchList', filters],
    // The old page stays on screen while the next one loads.
    placeholderData: (previous: AdminList<AdminMatchRow> | undefined) => previous,
    retry: (count, error) => !isRefused(error) && count < 2,
    queryFn: async () => {
      const { data, error } = await client().rpc('admin_list_matches', {
        p_status: filters.status ?? undefined,
        p_problem: filters.problem ?? undefined,
        p_search: filters.search || undefined,
        p_page: filters.page,
      });
      if (error) throw error;
      return data as unknown as AdminList<AdminMatchRow>;
    },
  });
}

/** One page of every tournament, for the Tournaments tab. */
export function useAdminTournamentList(filters: TournamentListFilters) {
  return useQuery({
    queryKey: ['admin', 'tournamentList', filters],
    placeholderData: (previous: AdminList<AdminTournamentRow> | undefined) => previous,
    retry: (count, error) => !isRefused(error) && count < 2,
    queryFn: async () => {
      const { data, error } = await client().rpc('admin_list_tournaments', {
        p_status: filters.status ?? undefined,
        p_search: filters.search || undefined,
        p_page: filters.page,
      });
      if (error) throw error;
      return data as unknown as AdminList<AdminTournamentRow>;
    },
  });
}

/** Compares the stored score with the balls; `rebuild` also writes it again when it is wrong. */
export function useScoreCheck(matchId: string) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async (action: AdminRequest['action']) => {
      const { data, error } = await client().functions.invoke<AdminResponse>('admin', {
        body: { action, matchId } satisfies AdminRequest,
      });
      // A refusal comes back as an error that holds the reply.
      const response = (error as { context?: unknown } | null)?.context;
      const reply =
        response instanceof Response
          ? ((await response.json().catch(() => null)) as AdminResponse | null)
          : data;
      if (typeof reply?.ok !== 'boolean') {
        throw new Error('Couldn’t reach the server. Check your connection.');
      }
      if (!reply.ok) throw new Error(reply.message);
      return reply;
    },
    onSuccess: async (reply) => {
      if (!reply.rebuilt) return;
      await queries.invalidateQueries({ queryKey: ['admin', 'match', matchId] });
      await queries.invalidateQueries({ queryKey: ['admin', 'health'] });
    },
  });
}

/** The admin's reason opens the match to them; everyone sees it once they change something. */
export function useStartFix(matchId: string) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async (reason: string) => {
      const { error } = await client().rpc('admin_start_fix', {
        p_match_id: matchId,
        p_reason: reason,
      });
      if (error) throw error;
    },
    onSuccess: () => queries.invalidateQueries({ queryKey: ['admin', 'match', matchId] }),
  });
}

/** Gives the match back to its scorer and removes it from this computer. */
export function useFinishFix(matchId: string) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const state = await sync.sync(matchId);
      // Taken back by the scorer: what wasn't sent never will be.
      if (state.kind !== 'synced' && state.kind !== 'lockHeld') {
        throw new Error('A change hasn’t reached the server yet. Open scoring to see why.');
      }
      const { error } = await client().rpc('admin_finish_fix', { p_match_id: matchId });
      if (error) throw new Error('Couldn’t finish. Check your connection and try again.');
      await forgetMatch(matchId);
      sync.reset(matchId);
    },
    onSuccess: async () => {
      queries.removeQueries({ queryKey: matchKeys.detail(matchId) });
      queries.removeQueries({ queryKey: matchKeys.scoring(matchId) });
      await queries.invalidateQueries({ queryKey: ['admin', 'match', matchId] });
      await queries.invalidateQueries({ queryKey: ['admin', 'health'] });
    },
  });
}

export function useFreeLock(matchId: string) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await client().rpc('admin_free_lock', { p_match_id: matchId });
      if (error) throw error;
    },
    onSuccess: () => queries.invalidateQueries({ queryKey: ['admin', 'match', matchId] }),
  });
}

/** The database said no: not an admin. */
export const isRefused = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === '42501';

/** The admin's theme and home page for everyone (ADR 0026). */
export function useSaveSiteSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ theme, homeLayout }: { theme: ThemeId; homeLayout: HomeLayout }) => {
      const { error } = await client().rpc('admin_set_site_settings', {
        p_theme: theme,
        p_home_layout: homeLayout,
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: siteSettingsKey }),
  });
}
