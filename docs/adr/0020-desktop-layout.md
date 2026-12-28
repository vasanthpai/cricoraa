# 0020. One responsive layout with a top menu on desktop; the theme stays the only look setting

- Status: accepted
- Date: 2026-12-17

## Context

Every screen was built for a phone: content is capped at 448px (`max-w-md`) and the app shell has a bottom navigation, so on a laptop the app is a narrow column in the middle of the screen. Organizers plan tournaments on laptops, fans follow matches on big screens, and the admin panel (#75) will be used on a computer. Three desktop directions were mocked up (sidebar, top bar, compact rail) on a design canvas, and a combination was approved on 2026-12-17.

## Decision

- **One app that adapts to the screen**, not a separate desktop version. Same components, same design tokens, Tailwind breakpoints:
  - **Phone, under 768px:** today's design, bottom navigation.
  - **Tablet, 768–1023px:** wider content, two columns where it helps; bottom navigation stays.
  - **Desktop, 1024px and up:** a **top menu** (Home, Tournaments, Teams; New match and Account on the right) instead of the bottom navigation, content up to about 1360px wide, two columns.
- **Tournament page on desktop:** a row of **stats cards** (matches played, the live match, scorers still to set, squads), then fixtures on the left with the **points table and leaders beside them**. The table no longer needs its own tab on desktop.
- **Public pages** (live match, tournament) get a slim top bar and use the width: on the live page, the score on top and the scorecard and commentary side by side.
- **The scoring screen stays phone-first**: on bigger screens it is centred at phone width, so the buttons stay where the scorer's thumb expects them.
- **The theme is the only look setting.** The three themes (Floodlight, Clubhouse, Matchday, [ADR 0014](0014-three-themes-behind-flags.md)) work with the new layout unchanged. Layouts are not a setting: each screen is built and tested once.
- When the menu needs more than about five items (admin panel, auction, ClubOS), each area keeps its own pages in tabs, and the top menu gains a "More" menu.

## Consequences

- Organizers get a real working screen on a laptop; fans get a scoreboard that fills a big screen.
- Every screen has to be checked at three widths. The Playwright projects keep a phone and a desktop size, so both are tested on every PR.
- Built in small PRs: the shell and top menu, then the tournament page, then the public pages, then home and the remaining screens.
- Turning on the theme picker for everyone (`THEME_PICKER`) is a separate decision, for when the desktop layout ships.

## Update, December 2026

With the Broadcast theme ([ADR 0025](0025-broadcast-theme-light-and-dark.md)), signed-in phones and tablets also get a slim top bar with the logo spot and the light/dark switch. The sections stay in the bottom bar, now with an icon above each label. Pages opened from a link (live match, tournament, player) still have no top bar on a phone, so their score band starts at the top of the screen.

## Later change

- 2026-12-28: the commentary moved from beside the scorecard into its own tab, the first one, where the match and live pages open. On a long match the side column ran far below the card. The feed shows 30 lines at a time and loads older ones while scrolling.
- 2026-12-28: no tab stretches one column across a wide screen. On the match and live pages the tabs stay one readable column (the scorecard as on a phone) and a side column beside them shows the live box (who is in, the bowler, this over), the latest balls, the top performers and the match details. Squads sit side by side. Chosen from a mockup of three directions. Phones are unchanged.
