import { QueryClient } from '@tanstack/react-query';

/**
 * Server data (teams, players, later matches). Queries pause while offline and keep showing what
 * was last loaded; scoring never goes through here, it uses the outbox.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
    mutations: { retry: 0 },
  },
});
