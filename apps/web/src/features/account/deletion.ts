import type { DeleteAccountRequest, DeleteAccountResponse } from '@cricoraa/sync';
import { useMutation, useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';

/** Deleting an account (ADR 0023). */

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

export type DeletionPreview = {
  isAdmin: boolean;
  /** Their name as it stands in scorecards; empty when they have no player record there. */
  playerNames: string[];
  deleted: { tournaments: string[]; teams: string[]; matches: number };
  /** What stays, but without them. */
  left: {
    tournaments: { id: string; name: string }[];
    teams: { id: string; name: string }[];
    matchesToScore: number;
  };
};

/** Always asked again: a hand-over or a finished match since the last look changes it. */
export function useDeletionPreview(userId: string) {
  return useQuery({
    queryKey: ['account', 'deletion', userId],
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async () => {
      const { data, error } = await client().rpc('account_deletion_preview');
      if (error) throw error;
      return data as unknown as DeletionPreview;
    },
  });
}

export function useDeleteAccount() {
  return useMutation({
    mutationFn: async (keepName: boolean) => {
      const { data, error } = await client().functions.invoke<DeleteAccountResponse>(
        'delete-account',
        { body: { confirm: 'DELETE', keepName } satisfies DeleteAccountRequest },
      );
      // A refusal comes back as an error that holds the reply.
      const response = (error as { context?: unknown } | null)?.context;
      const reply =
        response instanceof Response
          ? ((await response.json().catch(() => null)) as DeleteAccountResponse | null)
          : data;
      const problem = deletionProblem(reply);
      if (problem) throw new Error(problem);
    },
  });
}

/** What to tell the person when it didn't work; null when it did. */
export function deletionProblem(reply: DeleteAccountResponse | null): string | null {
  if (reply?.ok === true) return null;
  // The reply to an earlier try can get lost after everything was deleted.
  if (reply?.code === 'signedOut') {
    return 'This phone is signed out. If you tried before, your account may already be deleted.';
  }
  if (reply?.message) return reply.message;
  return 'Couldn’t reach the server. Check your connection and try again.';
}

/** People type it in small letters too; the point is that they typed it. */
export const isConfirmed = (typed: string) => typed.trim().toUpperCase() === 'DELETE';
