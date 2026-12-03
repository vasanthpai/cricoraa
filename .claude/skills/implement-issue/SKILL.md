---
name: implement-issue
description: Implement a GitHub issue end to end in this repo — plan, tests first, code, docs, checks and a PR-ready branch. Use when asked to work on an issue or feature.
---

# Implement an issue

1. **Understand.** Read the issue (ask for the text if not given), then the docs for its area
   (docs/rules-engine.md, docs/data-model.md, docs/architecture.md). Restate the acceptance
   criteria in your own words and list open questions. Stop and ask if any criterion is ambiguous.
2. **Plan.** Write a short plan: files to change, tests to add, docs to update, migration needed
   or not. Wait for approval if the change touches the engine's public API, the database schema
   or more than ~5 files.
3. **Branch.** `git switch -c feat/<short-name>` (or `fix/…`).
4. **Tests first.** Add failing tests that encode each acceptance criterion and edge case.
   Engine tests go in `packages/engine/test`; use the helpers in `test/helpers.ts`.
5. **Implement** the smallest change that passes. Follow AGENTS.md rules (pure engine, rules from
   Playing Conditions, design tokens, RLS on every table).
6. **Docs.** Update every doc the change affects and tick the item in docs/roadmap.md if it lands
   a checklist item. Add an ADR for significant decisions.
7. **Check.** Run `pnpm check` and, for UI changes, `pnpm build && pnpm test:e2e`. Fix everything.
8. **Commit** in small Conventional Commits. Summarize the change, the tests added and anything
   left for follow-up, ready to paste into the PR template.
