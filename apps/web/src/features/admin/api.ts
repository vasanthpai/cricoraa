import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import type { AdminOverview } from './overview';

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

/**
 * Whether to show the way into the admin panel. Only tidiness: the database checks every admin
 * function itself (ADR 0021).
 */
export function useIsAdmin(userId: string | null, enabled = true): boolean {
  const admin = useQuery({
    queryKey: ['admin', 'is', userId],
    enabled: enabled && userId !== null,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client().rpc('is_platform_admin');
      if (error) throw error;
      return data;
    },
  });
  return admin.data === true;
}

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

/** The database said no: not an admin. */
export const isRefused = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === '42501';
