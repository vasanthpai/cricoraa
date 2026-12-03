export type AppEnv = 'local' | 'preview' | 'staging' | 'production';

export const env = {
  appEnv: (import.meta.env.VITE_APP_ENV ?? 'local') as AppEnv,
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL as string | undefined,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
};
