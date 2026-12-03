import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';

/**
 * Supabase client, or `null` when env vars are missing (e.g. the offline demo scorer).
 * Run `pnpm db:types` after migrations to generate typed tables in database.types.ts.
 */
export const supabase: SupabaseClient | null =
  env.supabaseUrl && env.supabaseAnonKey
    ? createClient(env.supabaseUrl, env.supabaseAnonKey)
    : null;
