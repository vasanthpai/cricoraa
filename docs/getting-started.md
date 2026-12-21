# Getting started: from zip to a running product

Follow these steps once, in order. Steps 1–3 get you coding today; steps 4–8 set up staging, production and the release pipeline, which you need before friends start using v0.1.

## 1. Put the code on GitHub

```bash
cd cricoraa
git init -b main          # skip if the folder already has .git
pnpm install              # installs dependencies and git hooks
pnpm check                # should pass: format, lint, typecheck, tests
git add .
git commit -m "chore: initial project scaffold"
```

Create an empty **public** repository on GitHub named `cricoraa` (no README or license, they already exist), then:

```bash
git remote add origin git@github.com:<your-username>/cricoraa.git
git push -u origin main
```

Then replace `@your-github-username` in `.github/CODEOWNERS`, and put your name in `LICENSE` if you want it there.

## 2. Run it locally

```bash
pnpm dev                  # http://localhost:5173 and /demo
```

For the backend, install Docker Desktop and the Supabase CLI, then:

```bash
pnpm db:start             # prints the local API URL and anon key
cp apps/web/.env.example apps/web/.env.local   # paste them in
pnpm db:reset             # applies migrations and seed data
```

Local Supabase Studio runs at http://127.0.0.1:54323.

## 3. Use Claude Code in VS Code

1. Install the recommended extensions when VS Code prompts you (Claude Code, ESLint, Prettier, Tailwind, Vitest, Playwright, Deno).
2. Open the Claude Code panel. It reads `CLAUDE.md` automatically, which pulls in `AGENTS.md`, the product vision and the roadmap. That is the project's memory; it doesn't need this chat.
3. Shared settings in `.claude/settings.json` allow routine commands (tests, lint, git commits), ask before pushing or touching remote databases, and turn off automatic co-author lines.
4. Project skills in `.claude/skills/` cover the repeatable jobs: `implement-issue`, `add-rule-module`, `new-migration`, `golden-test`, `prepare-release`. Ask for them by name, e.g. "use the implement-issue skill for issue #3".
5. A good first prompt: _"Read CLAUDE.md and docs/roadmap.md. Create GitHub issues for every unchecked v0.1 item, with acceptance criteria."_

## 4. GitHub repository settings

In **Settings**:

- **General → Pull Requests:** allow squash merging only; enable "Default to pull request title"; enable "Automatically delete head branches".
- **Branches → Add rule for `main`:** require a pull request, require status checks (`Format, lint, typecheck, unit tests`, `End-to-end (Playwright)`, `Migrations apply cleanly`, `conventional-title`), block force pushes.
- **Actions → General:** workflow permissions "Read and write"; allow GitHub Actions to create pull requests (needed by release-please).
- **Environments:** create `staging` and `production`. On `production`, add yourself as a **required reviewer** — production deploys then wait for your approval.
- **Security:** enable private vulnerability reporting, Dependabot alerts and secret scanning.

## 5. Supabase: two free projects

Create two projects at supabase.com (Mumbai region is closest for India): `cricoraa-staging` and `cricoraa-prod`. For each, note the **project ref**, **URL**, **anon key** and **database password**. Create one **access token** (Account → Access Tokens).

In each project: **Authentication → URL configuration**, set the site URL to that environment's app URL. For Google sign-in, add the Google provider with an OAuth client from Google Cloud Console.

## 6. Cloudflare Pages

Create a Cloudflare account and a Pages project named `cricoraa` using **Direct Upload** (the GitHub workflows upload the build). Create an API token with the "Cloudflare Pages: Edit" permission and note your account ID. The `main` branch deployment is production; the `staging` branch gets its own URL (`staging.cricoraa.pages.dev`). Add a custom domain later.

## 7. Secrets and variables

In GitHub **Settings → Environments**, add to **both** `staging` and `production` (with that environment's values):

| Kind     | Name                           | Value                                                     |
| -------- | ------------------------------ | --------------------------------------------------------- |
| Secret   | `SUPABASE_ACCESS_TOKEN`        | Supabase access token                                     |
| Secret   | `SUPABASE_DB_PASSWORD`         | That project's database password                          |
| Secret   | `CLOUDFLARE_API_TOKEN`         | Cloudflare token                                          |
| Secret   | `CLOUDFLARE_ACCOUNT_ID`        | Cloudflare account ID                                     |
| Variable | `SUPABASE_PROJECT_REF`         | Project ref                                               |
| Variable | `SUPABASE_URL`                 | Project URL                                               |
| Variable | `SUPABASE_ANON_KEY`            | Anon (public) key                                         |
| Variable | `CLOUDFLARE_PROJECT`           | `cricoraa`                                                |
| Variable | `APP_URL`                      | e.g. `https://staging.cricoraa.pages.dev`                 |
| Variable | `SENTRY_DSN`, `POSTHOG_KEY`    | Optional, once those accounts exist                       |
| Variable | `POSTHOG_HOST`                 | PostHog region; EU if not set                             |
| Variable | `CONTACT_EMAIL`                | Public address for "Report this page"; no link if not set |
| Variable | `SENTRY_ORG`, `SENTRY_PROJECT` | For source map upload                                     |
| Secret   | `SENTRY_AUTH_TOKEN`            | Sentry auth token (source maps only)                      |

## 8. First deploy

Merge any small PR to `main`. The **Deploy staging** workflow applies migrations, deploys the edge function and the app, then runs smoke tests. Open the staging URL on your phone.

The **Release** workflow keeps a release PR open. When v0.1 is ready, merge it: a tag and GitHub Release are created, and production deploys after you approve it. Details: [releasing.md](releasing.md).

## Monitoring (optional until v0.1 ships)

- **Sentry** (errors): create a React project; set `SENTRY_DSN`, `SENTRY_ORG` and `SENTRY_PROJECT`, and an auth token with release and source map rights as the secret `SENTRY_AUTH_TOKEN`.
- **Sentry in the admin panel** (optional): the "New errors" line in System health needs its own read-only token, kept in Supabase and nowhere else.
  1. In Sentry: **Settings → Developer Settings → Custom Integrations → Create New Integration → Internal Integration**. Name it "Cricoraa admin", set **Issue & Event** to **Read**, leave everything else at "No Access", save, and create a token on its page.
  2. In Supabase, in the staging project and again in production: **Edge Functions → Secrets**. Add `SENTRY_READ_TOKEN` (the token), `SENTRY_ORG` and `SENTRY_PROJECT` (the short names in Sentry's addresses). If the Sentry organization is stored in the EU, also `SENTRY_URL` = `https://de.sentry.io`.
  3. No deploy is needed. Open **Admin → System health**.
- **PostHog** (product analytics): create a project; set `POSTHOG_KEY` and `POSTHOG_HOST`, and turn on "Discard client IP data". What each sends: [environments.md](environments.md#monitoring-sentry-and-posthog).
