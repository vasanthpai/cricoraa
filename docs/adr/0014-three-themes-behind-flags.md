# 0014. Ship three themes behind flags, Floodlight by default

- Status: accepted; the theme picker and the choice of theme by build flag are replaced by the admin's site settings ([ADR 0026](0026-site-settings-by-the-admin.md))
- Date: 2026-12-09

## Context

The design review for #65 produced three directions for the scorecard and the app: Floodlight (dark, stadium night), Clubhouse (classic scorebook) and Matchday (bold and bright). The product owner liked all three and wants to switch between them as needs change, with Floodlight as the default. The app already had a token system with two placeholder themes (`classic`, `stadium-night`). The scorer was hard-wired to a light theme, because dark screens wash out in bright sun.

## Decision

- Replace the placeholders with three themes, `floodlight`, `clubhouse` and `matchday`, each a full set of tokens: colours (including new `fielder`, `bowler`, `hero*` and `tab-on*` roles), fonts, corner radii, heading case and tab style. Components stay theme-free; every screen follows the active theme.
- Choose the theme with build flags: `VITE_DEFAULT_THEME` (default `floodlight`) and `VITE_THEME_PICKER` (off). A `?theme=` link previews any theme. They can move to PostHog feature flags later.
- Self-host the six fonts (`@fontsource`, latin only) so they work offline.
- Keep the scorer readable outdoors: **Sunlight mode** (on by default) uses `clubhouse` on the scoring screen; the scorer can switch it off.
- A test checks every theme defines every token and that key text colours meet WCAG AA contrast.

## Consequences

- Changing the look of the whole app is a configuration change, not a code change.
- Every new colour role must be added to all three themes, and passes the contrast test.
- Three themes triple the visual checking for UI changes; screenshots of new screens should cover all three.
- The fonts add about 350 KB to the offline cache.
