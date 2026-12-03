# Releasing

Trunk-based development with automated releases.

## Flow

1. **Pull request** — CI runs format, lint, typecheck, unit/golden/property tests, migration check and Playwright. PR title must follow Conventional Commits.
2. **Merge to `main`** (squash) — the **Deploy staging** workflow applies migrations, deploys edge functions and the web app to staging, then runs smoke tests.
3. **Test on staging** — score at least one real match on a phone.
4. **Release PR** — release-please keeps a PR open that bumps the version and updates `CHANGELOG.md` from commit messages. Use the `prepare-release` skill to check gates, then merge it.
5. **Production** — merging creates a tag (`v0.1.0`) and GitHub Release. The **Release** workflow waits for your approval on the `production` environment, then runs checks, migrations, functions, web deploy and smoke tests.
6. **Watch** Sentry and PostHog for 24 hours.

## Versioning

Semantic versioning. Before 1.0, `feat` bumps the minor version (0.1 → 0.2) and `fix` the patch.

## Migrations policy

- Backward compatible: the previous app version must keep working against the new schema.
- Add first, remove later: a column is dropped only in a release after the code stops using it.
- Never edit a merged migration; write a new one.

## Rollback

- **Web:** in Cloudflare Pages, roll back to the previous production deployment (instant).
- **Edge functions:** redeploy from the previous tag (`git checkout v0.1.0 && pnpm build:functions && supabase functions deploy`).
- **Database:** write a forward-fix migration. Restoring a backup is a last resort ([runbook](runbooks/database-restore.md)).

See [runbooks/rollback.md](runbooks/rollback.md).

## Hotfix

Branch `fix/<name>` from `main`, PR, merge, then merge the release PR straight away. There are no long-lived release branches.
