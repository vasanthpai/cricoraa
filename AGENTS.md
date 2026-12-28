# Working agreement for coding agents

These rules apply to every agent (Claude Code or others) and every human contributor.

## Repository map

| Path                  | What lives there                                                     |
| --------------------- | -------------------------------------------------------------------- |
| `packages/engine`     | Pure TypeScript cricket engine. `state = replay(conditions, events)` |
| `packages/schema`     | Zod schemas: Playing Conditions, match events, presets               |
| `packages/sync`       | Sync protocol, `submit-events` checks, admin check and rebuild       |
| `packages/themes`     | Design tokens (`--cr-*` CSS variables) and theme helpers             |
| `packages/load-test`  | Many fake scorers and viewers against staging, started by hand       |
| `apps/web`            | React + Vite PWA: scorer, organizer and public pages                 |
| `supabase/migrations` | SQL migrations, one per change, never edited after merge             |
| `supabase/functions`  | Edge functions (Deno). They import the bundled engine                |
| `e2e`                 | Playwright end-to-end tests                                          |
| `docs`                | Product, architecture, process docs and ADRs                         |

## Commands

```bash
pnpm install          # install
pnpm dev              # web app on http://localhost:5173
pnpm test             # all unit, golden and property tests (Vitest)
pnpm test:e2e         # Playwright (builds must exist: pnpm build)
pnpm lint             # ESLint
pnpm typecheck        # tsc in every package
pnpm check            # format + lint + typecheck + test (run before every commit)
pnpm db:start         # local Supabase (Docker)
pnpm db:reset         # re-apply migrations + seed locally
pnpm build:functions  # bundle the engine for edge functions
```

## Non-negotiable rules

1. **The engine is pure.** No React, Supabase, Dexie, network, storage, `Date` or `Math.random`
   in `packages/engine`. ESLint enforces this. Time and IDs arrive inside events.
2. **Rules come from Playing Conditions.** Never hard-code a cricket rule (overs, wide value,
   retirement…). Add a field to the schema with a default, then read it in the engine.
3. **Tests first for engine changes.** Every new rule option or edge case gets a test in
   `packages/engine/test` before the implementation. A scoring bug is a release blocker, and
   every bug found in a real match becomes a permanent test.
4. **Events are never deleted.** Undo and corrections are new events.
5. **Clients never write `match_events` directly.** Only the `submit-events` edge function does,
   after replaying with the engine.
6. **Every table has Row Level Security** and policies in the same migration that creates it.
7. **Migrations are backward compatible.** Add first; remove in a later release.
8. **Design tokens only.** UI uses token utilities (`bg-surface`, `text-score`, `border-line`);
   never raw colours. ESLint enforces this. See docs/theming.md.
9. **Presets stay in sync.** `supabase/seed.sql` must match `packages/schema/src/presets.ts`
   (a test checks this).
10. **No secrets in the repo.** Only `.env.example` files are committed.

## How to make a change

1. Work on a branch: `feat/<short-name>`, `fix/<short-name>`, `docs/<short-name>`.
2. Keep changes small and focused on one issue.
3. Commit with Conventional Commits, scoped to the area:
   `feat(engine): add super over rule module`, `fix(web): keep strike after undo`.
   Commit messages describe the change only.
4. Run `pnpm check` before committing; it must pass.
5. Open a PR using the template. The PR title becomes the squash-merge commit and feeds the
   changelog, so it must also follow Conventional Commits.
6. Update docs touched by the change (rules-engine.md for rule changes, data-model.md for
   schema changes, roadmap.md checklist when an item lands). Add an ADR for significant choices.

## Code style

- TypeScript strict mode; no `any` unless justified in a comment.
- Prefer small pure functions and explicit types at module boundaries.
- Name things in cricket language: `striker`, `legalBalls`, `extras.wides`, not `p1`, `count`.
- React: function components, hooks, TanStack Query for server data (when added), no global
  state beyond the scoring session store.
- Comments explain _why_, not _what_.
