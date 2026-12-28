## What and why

<!-- One or two sentences. Link the issue: Closes #123 -->

## How it was tested

- [ ] Unit / golden tests added or updated (`pnpm test`)
- [ ] E2E checked if the scorer flow changed (`pnpm test:e2e`)
- [ ] Load test: a feature that adds traffic during matches adds itself to `packages/load-test` and runs `small` once
- [ ] Tried it on a phone-sized screen

## Checklist

- [ ] PR title follows Conventional Commits (`feat(engine): add free-hit rule module`)
- [ ] Engine changes have a test for every new rule option and edge case
- [ ] Migrations are backward compatible (add first, remove in a later release)
- [ ] New tables have Row Level Security policies
- [ ] UI uses design tokens only (no raw colours)
- [ ] Docs updated (`docs/`, ADR for any significant decision)

## Screenshots

<!-- For UI changes -->
