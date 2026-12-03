---
name: prepare-release
description: Check that main is ready to release (gates, tests, docs, migrations) and guide merging the release-please PR. Use when the user wants to ship a version.
---

# Prepare a release

1. Read docs/roadmap.md: confirm every checklist item and the release gate for this version are
   met. List anything missing and stop if a gate is not met.
2. Run `pnpm check`, `pnpm build` and `pnpm test:e2e` on an up-to-date `main`.
3. Review migrations since the last tag (`git diff <last-tag> -- supabase/migrations`): each must be
   backward compatible and have RLS policies.
4. Confirm staging has been tested on a phone with at least one real match scored.
5. Review the open release-please PR: version number and changelog wording. Suggest edits to PR
   titles that produced unclear changelog lines.
6. Tell the user to merge the release PR; the Release workflow then waits for their approval on
   the `production` environment. After deploy, check Sentry and PostHog (docs/releasing.md).
