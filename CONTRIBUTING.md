# Contributing to Cricoraa

Thanks for helping. This guide covers setup, the development loop and what a good pull request looks like. Coding agents follow the same rules, written up in [AGENTS.md](AGENTS.md).

## Setup

1. Install Node 22+ (`nvm use`), pnpm 10+ (`corepack enable`), Docker and the Supabase CLI.
2. `pnpm install` — also installs git hooks (format/lint on commit, commit-message check).
3. `pnpm dev` and open http://localhost:5173.
4. For backend work: `pnpm db:start`, copy `apps/web/.env.example` to `apps/web/.env.local` with the printed local keys, then `pnpm db:reset`.

## Development loop

1. Pick or open an issue. Every change starts from an issue with acceptance criteria.
2. Branch from `main`: `feat/<name>`, `fix/<name>`, `docs/<name>`, `chore/<name>`.
3. Write tests first for engine and schema changes.
4. Run `pnpm check` before pushing.
5. Open a PR with the template; CI must be green; squash-merge.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/), with a scope:

```
feat(engine): add super over rule module
fix(web): keep the striker after undoing a wicket
docs(rules): document box-cricket wall rules
chore(deps): update vite
```

Scopes: `engine`, `schema`, `themes`, `web`, `db`, `functions`, `ci`, `docs`, `deps`, `release`.

`feat` produces a minor version bump and `fix` a patch, through release-please. Breaking changes use `feat!:` or a `BREAKING CHANGE:` footer.

## What reviewers check

- Tests cover every acceptance criterion and edge case.
- The engine stays pure and reads rules only from Playing Conditions.
- New tables have Row Level Security; migrations are backward compatible.
- UI uses design tokens only and works on a phone-sized screen.
- Docs are updated; significant decisions have an ADR.

## Architecture decision records

Add `docs/adr/NNNN-short-title.md` using [the template](docs/adr/0000-template.md) when you make a decision someone would later ask "why?" about: a new dependency, a data model change, a new service, a change to the release process.
