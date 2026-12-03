# Environments

| Environment | Database                            | Web                                        | Deployed when                      | Data                      |
| ----------- | ----------------------------------- | ------------------------------------------ | ---------------------------------- | ------------------------- |
| Local (dev) | Supabase CLI in Docker              | `localhost:5173`                           | You run it                         | Seed data; reset any time |
| Preview     | — (static demo)                     | Cloudflare preview URL per PR (optional)   | Push to a PR                       | —                         |
| Staging     | Supabase project `cricoraa-staging` | `staging.cricoraa.pages.dev`               | Every merge to `main`              | Demo and test data        |
| Production  | Supabase project `cricoraa-prod`    | `cricoraa.pages.dev` (custom domain later) | Release tag, after manual approval | Real users                |

Both cloud environments fit Supabase's free plan (two active projects). Free projects pause after a week without activity: fine for staging; move production to Pro once real tournaments depend on it.

## Configuration

The web app reads build-time variables (see `apps/web/.env.example`):

| Variable                                      | Purpose                                                             |
| --------------------------------------------- | ------------------------------------------------------------------- |
| `VITE_APP_ENV`                                | `local`, `preview`, `staging` or `production`                       |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Public Supabase connection (safe in the browser; RLS protects data) |
| `VITE_SENTRY_DSN`, `VITE_POSTHOG_KEY`         | Monitoring (staging and production)                                 |

Edge functions get `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` from Supabase automatically. The service role key never leaves Supabase.

CI/CD secrets live in GitHub Environments (`staging`, `production`); the full list is in [getting-started.md](getting-started.md#7-secrets-and-variables).

## Rules

- Never point local development at production.
- Never run `seed.sql` against production.
- Reset staging freely: `supabase db reset --linked` is denied to agents by `.claude/settings.json`; run it yourself after checking you're linked to staging.
