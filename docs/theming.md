# Themes and design tokens

Cricoraa ships one theme now and is built so more themes and screen skins can be added without touching components.

## The rule

**Components use design tokens only, never raw colour values.** ESLint rejects hex, `rgb()`, `hsl()` and `oklch()` literals in `apps/web/src/**/*.tsx`.

## How it fits together

1. `packages/themes/src/tokens.css` defines `--cr-*` variables per theme (`[data-theme='classic']`, `[data-theme='stadium-night']`) and per mode (`data-mode='dark'`).
2. `apps/web/src/styles.css` maps them to Tailwind utilities in `@theme inline`.
3. Components use utilities: `bg-surface`, `bg-surface-muted`, `text-ink`, `text-ink-muted`, `border-line`, `bg-brand`, `text-brand-ink`, `text-score`, `text-boundary`, `text-wicket`, `text-extra`, `rounded-card`, `rounded-button`, `font-score`.
4. `applyTheme(document.documentElement, theme, mode)` switches theme and mode.

A test checks that every theme defines every token.

## Adding a theme

Add a `[data-theme='<id>']` block to `tokens.css` with every `--cr-*` colour token, add the id to `THEMES` in `packages/themes/src/index.ts`, and run `pnpm test`.

## Plan

| Release | Theme work                                                                        |
| ------- | --------------------------------------------------------------------------------- |
| v0.1    | Token system, one theme, light and dark                                           |
| v0.3    | Organizer branding: logo and colours on tournament pages, scoreboards and posters |
| v1.0    | Premium themes and scoreboard skins (Pro), managed in a `themes` catalogue table  |
| Later   | Transparent scoreboard overlay for phone live streams                             |

## Screen skins

For screens that need different layouts (the scoreboard first), each skin is a separate component receiving the same engine state. Skins never contain scoring logic.
