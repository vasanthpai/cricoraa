# Working with coding agents

Coding agents (Claude Code in VS Code) do much of the typing. The developer owns every decision and every merged line.

## Memory lives in the repo

Conversations don't carry over between tools or sessions. Everything an agent needs is in files it reads automatically:

- `CLAUDE.md` — project summary, links to the docs that decide things, current focus.
- `AGENTS.md` — repository map, commands and non-negotiable rules.
- `docs/` — vision, roadmap and checklist, architecture, rules, data model, process.
- `docs/adr/` — why past decisions were made.

**When a decision is made in a chat, write it into the right doc in the same PR.** Otherwise it's lost.

## Loop for each feature

1. **Issue** — user story, acceptance criteria, test cases (issue template).
2. **Plan** — ask the agent for a plan first (`implement-issue` skill). Approve or adjust before code is written for anything touching the engine API, schema or many files.
3. **Tests first** — failing tests for each acceptance criterion.
4. **Implement** on a feature branch in small Conventional Commits.
5. **Check** — `pnpm check`; e2e for UI changes.
6. **Review** — read the whole diff. Merge only what you understand and could explain in an interview.
7. **Docs** — the PR updates every affected doc and ticks the roadmap checklist.

## Project skills (`.claude/skills/`)

| Skill             | Use it to                                                      |
| ----------------- | -------------------------------------------------------------- |
| `implement-issue` | Take an issue from plan to PR-ready branch                     |
| `add-rule-module` | Add a new cricket rule with schema, tests, presets and docs    |
| `new-migration`   | Make a safe database change with RLS                           |
| `golden-test`     | Turn a scorecard, bug or Cricsheet match into a permanent test |
| `prepare-release` | Check gates and guide a release                                |

## Guardrails in `.claude/settings.json`

- Allowed without asking: install, test, lint, typecheck, build, local git commits.
- Asks first: `git push`, adding dependencies, linking or pushing to remote Supabase, deploying functions.
- Denied: reading `.env` files, force-pushing, resetting a linked (remote) database.
- Commit and PR attribution lines are turned off (`attribution`), so history reads as the project's own.

## Good prompts

- "Read docs/roadmap.md and create GitHub issues for the unchecked v0.1 items, with acceptance criteria."
- "Use the add-rule-module skill to add super overs. Ask me about local variations first."
- "Review this branch against AGENTS.md and list anything that breaks the rules."
- "Explain how replay() handles undo, then suggest edge cases we don't test yet."
