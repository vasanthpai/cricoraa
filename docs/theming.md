# Themes and design tokens

Cricoraa ships four themes (looks) built on one set of design tokens: **Broadcast** (TV score graphics, light and dark), **Floodlight** (dark), **Clubhouse** (classic scorebook, light) and **Matchday** (bold and bright, light). Every screen uses the tokens, so a theme changes the whole app: colours, fonts, corner shapes, heading case and tab style ([ADR 0014](adr/0014-three-themes-behind-flags.md)). Broadcast is the default and the only theme with both modes ([ADR 0025](adr/0025-broadcast-theme-light-and-dark.md)).

## The rule

**Components use design tokens only, never raw colour values.** ESLint rejects hex, `rgb()`, `hsl()` and `oklch()` literals in `apps/web/src/**/*.tsx`.

A team's colour is data from the database, not a design choice. It is only shown as the ring around a team's badge (`TeamBadge`), never as or behind text.

## How it fits together

1. `packages/themes/src/tokens.css` defines the `--cr-*` variables for each theme in a `[data-theme='…']` block; a theme with two modes has a `[data-theme='…'][data-mode='light']` and a `[data-mode='dark']` block. Colours are `#rrggbb`; shape and type tokens are `radius-card`, `radius-button`, `radius-tab`, `button-cut`, `button-clip`, `button-focus-offset`, `panel-pad`, `heading-mark`, `font-sans`, `font-score`, `heading-case`, `heading-tracking`.
2. `apps/web/src/styles.css` maps them to Tailwind utilities in `@theme inline`, adds `font-display` (display face and case) and `font-score` (display face with equal-width digits), gives every `h1` the display face and case and every `h2` the display face, and puts the theme's `heading-mark` (Broadcast's slanted bar) before each `h2` outside dialogs.
3. Components use utilities only: `bg-surface`, `bg-surface-muted`, `text-ink`, `text-ink-muted`, `border-line`, `bg-brand`, `text-brand-ink`, `bg-accent`, `text-accent-ink`, `text-score`, `text-boundary`, `text-six`, `text-wicket`, `text-extra`, `text-fielder`, `text-bowler`, `bg-hero`, `text-hero-ink`, `text-hero-muted`, `text-hero-score`, `bg-tab-on`, `text-tab-on-ink`, `border-tab-on-line`, `bg-panel`, `text-panel-ink`, `text-panel-muted`, `text-panel-score`, `text-panel-brand`, `text-panel-extra`, `p-panel`, `cut`, `rounded-card`, `rounded-button`, `rounded-tab`, `font-display`, `font-score`, and in charts `stroke-chart-home`, `fill-chart-away`, `bg-chart-home` and so on.
4. `applyTheme(root, theme, mode)` sets `data-theme` and `data-mode`. A one-mode theme always gets its own mode; Broadcast gets the mode the person chose, or the phone's setting.
5. Fonts are self-hosted from `@fontsource` (latin only, in `src/fonts.css`), so they work offline; a browser downloads only the active theme's files.

| Theme        | Mode  | Display / text fonts      | Feel                                                                        |
| ------------ | ----- | ------------------------- | --------------------------------------------------------------------------- |
| `broadcast`  | both  | Barlow Condensed / Barlow | TV score panels, blue and yellow, slanted buttons, underline tabs, capitals |
| `floodlight` | dark  | Saira Condensed / Saira   | Night match, lime scores, pill tabs, capitals                               |
| `clubhouse`  | light | Fraunces / Public Sans    | Scorebook paper, cricket green, underline tabs                              |
| `matchday`   | light | Oswald / Sora             | Blue header, bold black tabs, capitals                                      |

Themes are the only look setting. The layout is the same for everyone and adapts to the screen: phone, tablet and desktop ([ADR 0020](adr/0020-desktop-layout.md)).

## Broadcast's TV look

Three things give Broadcast its look; the other themes set them so nothing shows (ADR 0025):

- **Panels** (`bg-panel text-panel-ink p-panel`): the scorer's score box (score, batters on `bg-panel-row`, bowler and this over, with filled `panel-four`, `panel-six` and `panel-wicket` balls), the match score band on the match and live pages (a `panel-row` per team, the batting side marked with an accent bar, the result or chase in `panel-brand`), the tournament header band (a slanted `accent` tile with the logo or initials, a status chip, the name in capitals) the player page header (a slanted `brand` tile with the initials until players can add a photo, the role as a chip), the sign-in band (what Cricoraa does, the form card below), the invite band on join and hand-over links, the account header (a slanted `accent` tile with the person's initials) the home band (today's date, "Hi" and the first name, New match and New tournament), the "Carry on scoring" card for a match in progress on the phone, the tournament summary's champions band, and the setup band on new match and new tournament (the step chip, the step name, every step with a tick when done) sit in a navy panel with a faint stripe (`panel-stripe`, fainter in dark mode). In the other themes the panel is the page background with no padding. Text inside uses the `panel-*` colours, which are readable on the panel.
- **Slanted buttons** (`cut`): the main actions (start or continue scoring, share, new match, sign in, wicket, and every form's `PrimaryButton`) and the logo square. Use it only on a main action, never on a selected option. The focus ring is drawn inside, so the slant doesn't cut it off.
- **Setup controls:** choices are cards with a thick brand edge when picked (the radio covers the card, so a tap anywhere picks it); numbers have − and + either side of the field; on/off rules are checkboxes drawn as switches (`SWITCH`), still read as checkboxes.
- **Heading mark:** a slanted brand-coloured bar before section titles; not before a card title inside a link (blog cards), in a dialog, or on a fold button.

## Choosing the theme

- **Admin → Site** ([ADR 0026](adr/0026-site-settings-by-the-admin.md)): the theme everyone gets, saved in `site_settings`. The phone keeps the last theme it heard, so the next visit paints in it straight away.
- `VITE_DEFAULT_THEME` (GitHub variable `DEFAULT_THEME`): the theme used until the phone has heard the admin's choice, on a first visit. Unset: `broadcast`. Floodlight was the default until v0.2.
- `?theme=clubhouse` on any link previews a theme for that visit.
- `?mode=dark` (or `light`) previews a mode for that visit, for a theme that has it.
- People don't choose the theme; the theme picker and `VITE_THEME_PICKER` were removed in ADR 0026.

## Light and dark

With Broadcast, the app follows the phone's light or dark setting, and changes with it while open. A person can choose instead:

- **Account → Light or dark:** Match my phone (the default), Light or Dark.
- **The sun and moon button** in the computer's top bar (phones have no top bar).

The choice is saved on the phone (`cricoraa:mode`). Both appear only for a theme with two modes.

The look is chosen by one function, `chooseLook` in `apps/web/src/lib/early-look.ts`. A Vite plugin inlines it into `index.html` with the build's theme flags, so the theme and mode are set before the first paint and a light page never flashes dark; the app runs the same function again when it starts. The function must stay self-contained (a test runs its source on its own).

**Sunlight mode:** the scoring screen uses a light look while Sunlight mode is on, which is the default, because dark screens wash out in bright sun: Broadcast light with Broadcast, and `clubhouse` with a theme that has no light mode. The sun button in the scorer's top bar switches it off for floodlit evening matches, which shows the theme's dark mode if it has one. Leaving the scorer brings back the app's theme and mode.

## Rules a test checks

- Every theme defines every colour, shape and type token.
- Text stays readable: each text-on-background pair in `CONTRAST_PAIRS` meets WCAG AA (4.5:1, or 3:1 for large score text) in every theme and every mode.

## Adding a theme

Add a `[data-theme='<id>']` block (or one per mode) to `tokens.css` with every token, add the id and its `THEME_INFO` to `packages/themes/src/index.ts`, and run `pnpm test` (it checks completeness and contrast).

## Plan

| Release | Theme work                                                                        |
| ------- | --------------------------------------------------------------------------------- |
| v0.1    | Token system; Floodlight, Clubhouse and Matchday behind flags; Sunlight mode      |
| v0.2    | Broadcast theme with light and dark, following the phone; the default             |
| v0.3    | Organizer branding: logo and colours on tournament pages, scoreboards and posters |
| v1.0    | Premium themes and scoreboard skins (Pro), managed in a `themes` catalogue table  |
| Later   | Transparent scoreboard overlay for phone live streams                             |

## Screen skins

For screens that need different layouts (the scoreboard first), each skin is a separate component receiving the same engine state. Skins never contain scoring logic.

## Chart colours

`chart-home` and `chart-away` colour the two sides in match charts (#68): blue `#1f4fe0` and orange `#e8590c` on the light themes, `#6b93ff` and `#e76624` on the dark ones. The pairs were checked for colour-blind readers (protan, deutan and tritan) against each theme's surface, and keep 3:1 contrast with it, a test checks that. Wickets are dots in `ink` with a `surface` ring, never red, which sits too close to orange. Lines and bars never carry meaning alone: every chart has a legend, its summary in words and a table view.
