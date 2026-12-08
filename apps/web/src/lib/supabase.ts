import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import { AUTH_STORAGE_KEY } from '../features/auth/stored-session';
import { env } from './env';

/**
 * Supabase client, or `null` when env vars are missing (e.g. the offline demo scorer).
 * Typed from database.types.ts: run `pnpm db:types` after a migration (CI checks it).
 *
 * PKCE for Google and magic links; the session is kept in localStorage so it survives an app
 * restart without signal (see stored-session.ts for the offline fallback).
 */
export const supabase: SupabaseClient<Database> | null =
  env.supabaseUrl && env.supabaseAnonKey
    ? createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
        auth: {
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: AUTH_STORAGE_KEY,
        },
      })
    : null;
