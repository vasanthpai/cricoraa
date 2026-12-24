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

| Variable                                               | Purpose                                                                                                                 |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `VITE_APP_ENV`                                         | `local`, `preview`, `staging` or `production`                                                                           |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`          | Public Supabase connection (safe in the browser; RLS protects data)                                                     |
| `VITE_SENTRY_DSN`, `VITE_POSTHOG_KEY`                  | Monitoring (staging and production)                                                                                     |
| `VITE_POSTHOG_HOST`                                    | PostHog region, e.g. `https://eu.i.posthog.com` (the default)                                                           |
| `VITE_CONTACT_EMAIL` (GitHub variable `CONTACT_EMAIL`) | Where "Report this page" writes to. Everyone can read it, so don't use a personal address. Unset: the link doesn't show |

## Monitoring (Sentry and PostHog)

`src/lib/telemetry.ts` turns each on only when `VITE_APP_ENV` is `staging` or `production` **and** its key is set, so local dev, previews and e2e send nothing. Neither library is loaded until it is turned on.

- **Sentry** gets errors: screen crashes (the route error screen), scoring the engine refused, and sync that got stuck (refused, conflict, match gone from the server, bad request), tagged with `where` and `match_id`. Nothing about the person is collected (`dataCollection` turns off user info, cookies, headers, bodies and query params), and links lose their query and fragment, where sign-in tokens travel. The release is the app version, plus the commit on staging. When the build has `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT`, the deploy uploads hidden source maps and deletes them from `dist`, so readable code is never served. Sync problems are reported when the server's reply reveals them, once per change, not again when the phone re-reads a problem it already stored (such as at the next app start).
- **PostHog** gets five events and nothing else (no autocapture, page views, session recording or surveys): `match_created`, `ball_scored` (once per completed over), `match_completed` (result kind), `sync_failed` (reason) and `share_clicked` (live link, summary card or tournament link). Properties are the format by its shape ("5 overs, 6 a side") and never names or emails. No person profiles; an anonymous id in localStorage, no cookies. Do Not Track or Global Privacy Control turns PostHog off; Sentry still reports errors, which carry nothing personal. In the PostHog project settings, turn on "Discard client IP data".
- The in-app **Privacy** page (`/privacy`, linked from sign-in and Account) says the same in plain words. Change it whenever the list above changes.

- **Uptime:** [uptime.yml](../.github/workflows/uptime.yml) opens the production site, its database and `submit-events` from GitHub twice an hour and fails when one doesn't answer after four tries. GitHub emails the failure to whoever last changed the schedule; what to do: [incident.md](runbooks/incident.md). Run it by hand with `node scripts/uptime.mjs https://cricoraa.pages.dev`. It uses only what every visitor gets. Change the address there when the domain is bought. GitHub pauses scheduled workflows after 60 days without a commit.
- **New errors in the admin panel:** the `admin` edge function asks Sentry for the number of open errors, with the function secrets `SENTRY_READ_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` and optionally `SENTRY_URL` ([how to set them](getting-started.md#monitoring-optional-until-v01-ships)). Only the count reaches the browser.

Edge functions get `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` from Supabase automatically. The service role key never leaves Supabase.

CI/CD secrets live in GitHub Environments (`staging`, `production`); the full list is in [getting-started.md](getting-started.md#7-secrets-and-variables).

## Sign-in (Supabase Auth)

The app uses Google and email sign-in (PKCE). Each hosted project needs:

- **URL configuration:** the Site URL is the app's URL. The Redirect URLs include `<app URL>/**` (staging also `http://localhost:5173/**`). Google and the email link return to `/auth/callback`. The page to go back to is kept in the browser, not in the URL.
- **Custom SMTP:** Supabase's built-in email reaches only team members, and the templates can't be edited without custom SMTP. **Not set up yet: email sign-in is parked until the app is complete and the domain is bought.** Brevo with a Gmail sender was tried and rejected ("sender not valid" even after verifying it: services now refuse to send as `@gmail.com`). Until then, beta users sign in with Google and are added as test users on the OAuth consent screen (up to 100). The plan: buy the domain, send through Resend on `mail.<domain>` (`smtp.resend.com`, port 465, username `resend`, one API key per project, kept only in Supabase), and raise the email rate limit to 100 per hour. A free stopgap if needed sooner: Gmail's own SMTP (`smtp.gmail.com`, 465) with an app password from a dedicated Gmail account.
- **Email templates:** Authentication → Emails → "Magic link" and "Confirm signup" use [supabase/templates/magic-link.html](../supabase/templates/magic-link.html) and [confirmation.html](../supabase/templates/confirmation.html). They contain the link and the code (`{{ .Token }}`). The code works when the link opens in another browser or app, for example the installed app or an email app's built-in browser. Local Supabase reads them from `config.jsonc`.
- **Google provider:** enabled with the OAuth client. Until the Google app is published, only listed test users can sign in.

The session is kept in localStorage (`cricoraa.auth`) and survives an app restart. If the access token expires while the phone has no signal, the app keeps the scorer signed in with the stored user and refreshes the token when the signal returns. Signing out never deletes unsynced balls in the outbox.

## Platform admins

The admin panel (`/admin`) opens only for accounts in `platform_admins` ([ADR 0021](adr/0021-platform-admins.md)). Sign in to the app once, then run this in the Supabase SQL editor of that project (staging and production each have their own list):

```sql
insert into public.platform_admins (user_id)
select id from auth.users where email = 'you@example.com';
```

It should say one row was inserted. Reload the app: "Admin panel" is on the Account page, and "Admin" is in the top menu on a computer. To remove an admin, delete the row. Turn on 2-step verification for the Google account.

When a project moves to a paid Supabase plan, raise `DATABASE_LIMIT_MB` in `apps/web/src/features/admin/health.ts` so the size check stays right.

## Backups

The **Backup** workflow copies production every night ([ADR 0027](adr/0027-nightly-locked-backups.md), [restore runbook](runbooks/database-restore.md)). Its settings live in the GitHub environment `backup`, which has no reviewers:

- Secret `BACKUP_DB_URL`: production's **session pooler** connection string with the database password (Supabase → Connect → Session pooler). The direct address is IPv6, which GitHub's machines can't reach.
- Variable `BACKUP_AGE_RECIPIENT`: the public half of the age key (`age1…`). The private half stays in the owner's password manager.
- Variable `BACKUP_SUPABASE_URL`: production's project URL, to download the pictures.

## Rules

- Never point local development at production.
- Never run `seed.sql` against production.
- Reset staging freely: `supabase db reset --linked` is denied to agents by `.claude/settings.json`; run it yourself after checking you're linked to staging.
