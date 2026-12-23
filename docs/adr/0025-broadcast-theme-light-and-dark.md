# 0025. Add the Broadcast theme with light and dark modes, and make it the default

- Status: accepted
- Date: 2026-12-23

## Context

The home page mockups for the growth plan ([ADR 0024](0024-growth-before-billing.md)) produced ten directions. The product owner chose a mix of two of them, "Scoreboard" and "Broadcast", and asked for it in light and dark. The same look was then tried on the app's main screens (scoring, match scorecard, tournament page, player page) on phone and desktop, and approved. The mockups are on the design canvas "Cricoraa home page directions".

Today each theme has one fixed mode ([ADR 0014](0014-three-themes-behind-flags.md)): Floodlight is dark, Clubhouse and Matchday are light. People expect an app to follow their phone's light or dark setting, and grassroots cricket is played both in daylight and under lights.

## Decision

- **Add a fourth theme, `broadcast`.** It looks like a TV score graphic: Barlow Condensed for headings and numbers, Barlow for text, deep navy score panels, slanted buttons, underlined tabs, upper-case headings and a blue bar before section titles.
- **Broadcast has two modes.** Light uses blue (`#1f4fe0`) as the brand colour and yellow (`#ffd23f`) for call-outs such as "NEED 18 OFF 9". Dark uses yellow as the brand colour on a navy background. The other three themes keep their single mode.
- **Choosing the mode:** by default, the app follows the phone's setting (`prefers-color-scheme`). A sun and moon button in the top bar and a setting in Account let a person pick light or dark instead. The choice is saved on the phone. The mode is set before the first paint, so the screen does not flash.
- **Sunlight mode stays for the scorer.** With Broadcast, Sunlight mode uses Broadcast light instead of switching to Clubhouse, so the scorer keeps the same look outdoors. The scorer's sun button still switches it off for floodlit evening matches. With a theme that has no light mode (Floodlight), Sunlight mode still uses Clubhouse.
- **New tokens:** `accent` and `accent-ink` for the yellow call-outs, and `button-cut` for the slanted corners of buttons and score tags (`0px` in the other themes, so they look as they do now). Every theme defines them.
- **Fonts:** Barlow Condensed and Barlow are self-hosted with `@fontsource` (latin only), like the other theme fonts, so they work offline.
- **Becoming the default:** Broadcast is first turned on on staging with `VITE_DEFAULT_THEME=broadcast`. Once checked on phones there, `DEFAULT_THEME` becomes `broadcast`. Floodlight, Clubhouse and Matchday stay available through the theme picker and `?theme=`.
- **The logo is a placeholder.** The mark shown in the mockups is a test logo. It lives in one component, so the final logo replaces one file.
- **The new home page** uses this theme, with the results ticker switched off for now.

## Consequences

- A theme can now have one or two modes. The token file, the theme list, `applyTheme` and the tests must handle a mode inside a theme, and the contrast test runs for each mode.
- Broadcast counts as two looks when checking screenshots of new screens.
- The two new fonts add about 100 KB to the offline cache, but only the active theme's fonts are downloaded.
- The app's first impression changes from dark lime (Floodlight) to blue and yellow. People who prefer the old look can still choose it while the theme picker is on.
