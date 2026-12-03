# 0007. Theme the UI with design tokens only

- Status: accepted
- Date: 2026-12-03

## Context

Multiple themes, organizer branding and alternative scoreboard skins are planned. Retrofitting themes onto components with hard-coded colours is expensive.

## Decision

All colours, radii and fonts are `--cr-*` CSS variables per theme, mapped to Tailwind utilities. Components use those utilities only; ESLint rejects raw colour literals in components.

## Consequences

New themes are a token file; branding is a token override. Developers must reach for token utilities, which the lint rule enforces.
