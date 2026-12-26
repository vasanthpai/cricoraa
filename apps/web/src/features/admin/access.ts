import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';

// Apart from api.ts, so the menu on every page doesn't download the admin panel's code.

/** Whether this account is an admin, as the database sees it. */
export function useAdminAccess(userId: string | null, enabled = true) {
  return useQuery({
    queryKey: ['admin', 'is', userId],
    enabled: enabled && userId !== null,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured');
      const { data, error } = await supabase.rpc('is_platform_admin');
      if (error) throw error;
      return data;
    },
  });
}

/**
 * Whether to show the way into the admin panel. Only tidiness: the database checks every admin
 * function itself (ADR 0021).
 */
export function useIsAdmin(userId: string | null, enabled = true): boolean {
  return useAdminAccess(userId, enabled).data === true;
}
