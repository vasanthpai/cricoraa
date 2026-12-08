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

## Sign-in (Supabase Auth)

The app uses Google and email sign-in (PKCE). Each hosted project needs:

- **URL configuration:** the Site URL is the app's URL. The Redirect URLs include `<app URL>/**` (staging also `http://localhost:5173/**`). Google and the email link return to `/auth/callback`. The page to go back to is kept in the browser, not in the URL.
- **Custom SMTP:** Supabase's built-in email reaches only team members, and the templates can't be edited without custom SMTP. **Not set up yet: email sign-in is parked until the app is complete and the domain is bought.** Brevo with a Gmail sender was tried and rejected ("sender not valid" even after verifying it: services now refuse to send as `@gmail.com`). Until then, beta users sign in with Google and are added as test users on the OAuth consent screen (up to 100). The plan: buy the domain, send through Resend on `mail.<domain>` (`smtp.resend.com`, port 465, username `resend`, one API key per project, kept only in Supabase), and raise the email rate limit to 100 per hour. A free stopgap if needed sooner: Gmail's own SMTP (`smtp.gmail.com`, 465) with an app password from a dedicated Gmail account.
- **Email templates:** Authentication → Emails → "Magic link" and "Confirm signup" use [supabase/templates/magic-link.html](../supabase/templates/magic-link.html) and [confirmation.html](../supabase/templates/confirmation.html). They contain the link and the code (`{{ .Token }}`). The code works when the link opens in another browser or app, for example the installed app or an email app's built-in browser. Local Supabase reads them from `config.jsonc`.
- **Google provider:** enabled with the OAuth client. Until the Google app is published, only listed test users can sign in.

The session is kept in localStorage (`cricoraa.auth`) and survives an app restart. If the access token expires while the phone has no signal, the app keeps the scorer signed in with the stored user and refreshes the token when the signal returns. Signing out never deletes unsynced balls in the outbox.

## Rules

- Never point local development at production.
- Never run `seed.sql` against production.
- Reset staging freely: `supabase db reset --linked` is denied to agents by `.claude/settings.json`; run it yourself after checking you're linked to staging.
