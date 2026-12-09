# 0013. Polish v0.1 before release and move the auction up to v0.3

- Status: accepted
- Date: 2026-12-09

## Context

Weeks 1–5 of v0.1 are built. Before friends score their first real matches, the product owner reviewed what would make people come back, and asked for: distinctive fonts and a redesigned scorecard, automatic commentary with milestone celebrations, charts, player of the match, Kannada and Hindi, player profiles, an admin panel, push notifications, squad invites, a one-team-per-player tournament rule and a player auction. Local leagues are running player auctions now, and the auction is one of our paid wedges.

## Decision

- **v0.1** gains a design mockup (2–3 directions, one chosen), the fonts and scorecard redesign, and automatic commentary with milestone celebrations, before Sentry/PostHog and the release. All are screen work worked out from the events; no engine changes.
- **v0.1.x** adds charts, player of the match (suggested by an impact score; the scorer accepts or picks, saved as a match event) and the translation setup.
- **v0.2** adds team roles (owner, captain), invite links to join a squad with confirmation and record claiming, the tournament rule "a player plays for one team only" (a Playing Conditions-style setting, on by default, enforced by the database for players with accounts), player pages with career stats, admin panel v1, and a blog with match stories and stats articles that embed live data from our matches (written in the admin panel).
- **The auction moves from v0.5 to v0.3**, with the roles it needs and player profile claiming and photos. It needs tournaments, squads and player pages from v0.2. Purses are virtual points; no money moves through the app.
- **Organizer becomes v0.4** and gains push notifications; **CricketIQ becomes v0.5** and gains AI commentary. Wagon wheel and a public stats page go to v1.x.
- Live professional match data from outside APIs is not planned: free plans forbid commercial use and allow few requests, and pro scores don't serve our grassroots users. Cricsheet's open data stays for engine tests.
- The admin panel, blog, auction, roles and player sign-in, push notifications and the player of the match event each get a planning document or ADR before code.

## Consequences

- The v0.1 release comes later, but friends see the polished product in the matches that decide the gate.
- Players get accounts in v0.2 (through invites), earlier than planned; privacy for under-18 players must be designed in the roles plan.
- Organizer tools (registration, posters) arrive one release later than planned.
