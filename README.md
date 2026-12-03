# Cricoraa

**Other apps score your matches. Cricoraa runs your tournament.**

Cricoraa is an offline-first cricket platform for grassroots tournaments, clubs and players. It scores every ball even with no signal, handles any format and local rule (tennis-ball, box cricket, retire-at-30, last man standing…), and keeps points tables and net run rate exactly right.

> Status: **v0.1 in development** — see [the roadmap](docs/roadmap.md).
>
> Live demo: _coming with v0.1_ · Staging: _set after first deploy_

## Why it's interesting

- **A pure cricket engine.** `state = replay(conditions, events)`. The same TypeScript package runs on the scorer's phone offline and on the server to validate every ball.
- **Every rule is data.** Formats, extras values, retirement rules and tie-breakers live in versioned Playing Conditions, so organizers configure them without code changes.
- **Event-sourced scoring.** Every ball is an immutable event; undo and corrections are new events, so the full history is always auditable.
- **Tested against real cricket.** Unit tests per Law, property tests over thousands of random matches, and golden replays of real scorecards.

## Tech stack

React · TypeScript · Vite (PWA) · Tailwind CSS · Supabase (Postgres, Auth, Realtime, Edge Functions) · Cloudflare Pages · Vitest · Playwright · GitHub Actions

## Repository layout

```
apps/web            React PWA: scorer, organizer and public pages
packages/engine     Pure cricket scoring engine (no UI, no I/O)
packages/schema     Zod schemas: Playing Conditions, events, presets
packages/themes     Design tokens and themes
supabase/           Migrations, RLS policies, seed data, edge functions
e2e/                Playwright end-to-end tests
docs/               Product, architecture, process docs and ADRs
```

## Quick start

Requirements: Node 22+, pnpm 10+, Docker (for local Supabase), the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started).

```bash
pnpm install
pnpm dev                 # http://localhost:5173 — try /demo, no backend needed
pnpm check               # format, lint, typecheck, tests
```

With the local backend:

```bash
pnpm db:start            # starts Postgres, Auth, Realtime locally; prints keys
cp apps/web/.env.example apps/web/.env.local   # paste the local URL and anon key
pnpm db:reset            # applies migrations + seed
```

Full setup, including staging and production: [docs/getting-started.md](docs/getting-started.md).

## Documentation

| Topic                                 | Doc                                              |
| ------------------------------------- | ------------------------------------------------ |
| Product vision and positioning        | [docs/product-vision.md](docs/product-vision.md) |
| Releases and current checklist        | [docs/roadmap.md](docs/roadmap.md)               |
| Architecture                          | [docs/architecture.md](docs/architecture.md)     |
| Rules engine: formats, rules, results | [docs/rules-engine.md](docs/rules-engine.md)     |
| Data model and security               | [docs/data-model.md](docs/data-model.md)         |
| Testing                               | [docs/testing.md](docs/testing.md)               |
| Environments and secrets              | [docs/environments.md](docs/environments.md)     |
| Release process                       | [docs/releasing.md](docs/releasing.md)           |
| Working with coding agents            | [docs/ai-workflow.md](docs/ai-workflow.md)       |
| Themes and design tokens              | [docs/theming.md](docs/theming.md)               |
| Architecture decisions                | [docs/adr/](docs/adr/)                           |
| Runbooks                              | [docs/runbooks/](docs/runbooks/)                 |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Commits follow [Conventional Commits](https://www.conventionalcommits.org/).

## Credits

Test data from [Cricsheet](https://cricsheet.org/) is used under the Open Data Commons Attribution License, where included.

## License

[MIT](LICENSE)
