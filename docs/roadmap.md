# Roadmap

Each release ships to real people before the next one starts. v0.1 is a private beta for friends; **v0.2 is the first public release**. Each release has a gate that must be met before it ships.

| Release            | Users                           | Scope                                                                                                                                                                                                                                                                                                        | Gate                                                                                     |
| ------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| **v0.1 Scorebook** | Friends (private beta)          | Sign-in, quick match with presets, ball-by-ball scoring with every extra and dismissal, undo, offline, scorecard, public live link, scorecard design, automatic commentary                                                                                                                                   | 10 real matches scored with no lost balls and no wrong totals; 30+ golden tests          |
| **v0.2 League**    | First real tournament           | Tournaments, squads, round-robin fixtures, groups and knockouts, team logos and details, every result type, points table with NRR and tie-breakers, public tournament page, team roles and invite links, one team per player, player pages, admin panel v1, blog, public matches on the home page            | One full league finished on the app; table matches a hand calculation; 100+ golden tests |
| **v0.2.x Growth**  | Players, fans, first organizers | Streaming overlay, player cards and badges, ground QR code and big-screen scoreboard, change history, Android app (Capacitor), sign-in with a mobile number, the v0.1.x items                                                                                                                                | One tournament streamed with the overlay; the app on the Play Store                      |
| **v0.3 Auction**   | League organizers               | Organizer, team owner and auctioneer roles; live auction room; players claim their profile and add a photo                                                                                                                                                                                                   | One real auction run on it                                                               |
| **v0.4 Organizer** | 2–3 organizers                  | Registration with UPI tracking, match and tournament templates by the admin, tournament in 2 minutes, grounds with map location and time slots, captain reminders, automatic posters with templates, player import, exports, organizer branding, push notifications, tournaments near me, looking for a team | 3 tournaments run without help                                                           |
| **v0.5 CricketIQ** | Organizers and captains         | Qualification simulator, phase stats, AI match reports and commentary                                                                                                                                                                                                                                        | Simulator correct on 20 test cases                                                       |
| **v1.0 Pro**       | Paying organizers               | Plans and billing, branding, sponsor slots (overlay, big screen, posters), premium themes                                                                                                                                                                                                                    | First paying customer                                                                    |
| **v1.x**           | Clubs and venues                | ClubOS, venue leagues, iOS app, wagon wheel, public stats page                                                                                                                                                                                                                                               | First monthly subscriber                                                                 |

The auction moved up from v0.5 to v0.3, and the feature plan of December 2026 was added ([ADR 0013](adr/0013-feature-plan-december-2026.md)). Groups and knockouts moved up from v0.4 to v0.2 ([ADR 0017](adr/0017-tournament-structure.md)). The v0.2.x growth release was added and the Android app moved up from v0.4 ([ADR 0024](adr/0024-growth-before-billing.md), [plan](plans/growth-and-earning.md)). Big items get a planning document or ADR before any code: admin panel, auction, roles and player sign-in, push notifications, player of the match.

## v0.1 checklist

Tick items as they land (in the same PR). Agents: keep this list current.

### Week 1 — Foundation

- [x] Monorepo with pnpm, TypeScript strict, ESLint, Prettier, Vitest, git hooks
- [x] CI, staging deploy and release workflows
- [x] Supabase config, first migration (profiles, teams, players, matches, events, snapshots) with RLS
- [x] Playing Conditions schema with presets (T5, T6, T8 tennis-ball, T10, T20, 50 overs, box 6-a-side)
- [x] Repository on GitHub with branch protection, environments and secrets ([getting-started.md](getting-started.md))
- [x] Staging Supabase and Cloudflare projects live; first staging deploy green

### Week 2 — Engine core

- [x] Legal balls, runs, boundaries, strike rotation, end of over
- [x] Wides, no-balls, byes, leg byes, free hit, configurable extra values and re-bowl rules
- [x] Dismissals with validity rules (free hit, wides, non-striker); bowler credit
- [x] Innings end (all out, overs, target) and results (runs, wickets, tie, conceded, abandoned)
- [x] Undo, retirement (hurt / out / compulsory), last man standing, bowler limits
- [x] Leg-bye and bye runs off no-balls recorded separately for scorecards
- [x] Penalty runs to the fielding side
- [x] Run out after the batters have crossed (#34, found by the Cricsheet survey)
- [x] End the innings when only retired-hurt batters remain (#35, found by the Cricsheet survey)
- [x] Super over rule module
- [x] Correct an earlier ball without undoing the balls after it; balls record striker and bowler (#41)
- [x] Rain-reduced match: revised overs and manual target
- [x] Cricsheet converter and first 30 golden matches ([testing.md](testing.md))

### Week 3 — Scorer app

- [x] Sign-in (Google and email magic link), app shell (#13)
- [x] Teams and players: squads, rename, edit (#14 part 1)
- [x] Quick match setup: teams, format preset with overrides, playing XIs, toss (#14 part 2)
- [x] Scoring screen: one-tap runs, extras sheet, wicket sheet with all dismissal types, batter and bowler prompts, undo (#15)
- [x] Live scorecard and over-by-over view (#16)
- [x] Edit an earlier ball: repair the balls after it, ask the scorer what the app can't know, preview before saving (#41)

### Week 4 — Offline and sync

- [x] Outbox writes before any network call; sync with idempotency keys (#17)
- [x] `submit-events` hardened: single transaction (Postgres function), tests, scorer-lock handover (#18)
- [x] Sync status on screen; resume after app restart (#19)
- [x] Playwright test: full T5 match with the network off mid-innings (#20)

### Week 5 — Share and ship

- [x] Public live match page via Realtime, WhatsApp link preview (Pages Function) (#21)
- [x] Shareable match summary card (#22)
- [x] Design mockup: 2–3 directions for fonts and the scorecard; all three kept as themes (#65)
- [x] Fonts and scorecard redesign: dismissal colours, extras, total, yet to bat, collapsible innings, Playing XI and bench, overs, match info; three themes behind flags, Floodlight default, Sunlight mode for the scorer (#66)
- [x] Automatic commentary and milestone celebrations (#67)
- [x] Sentry and PostHog wired in (#23)
- [x] Release v0.1.0 as the foundation; friends join with v0.2/v0.3, and the real-match gate is met by the robot scorer ([ADR 0015](adr/0015-release-v0-1-without-friends.md)) (#24)
- [x] Robot scorer: real Cricsheet matches tapped into the scoring screen, every PR and nightly ([testing.md](testing.md#robot-scorer)) (#88)

## v0.1.x — while friends use it

These are done in v0.2.x ([plan](plans/growth-and-earning.md#when-v01x-happens)). #87 comes before the first real tournament.

- [x] Scoring screen gaps found by the robot: mid-over bowler change, retire and penalty between overs (#87, second half; rain and early finishes are done)
- [x] Charts: worm, Manhattan, partnerships, run rate, phase splits (#68): a Charts tab on the match and live pages, each chart in words and as a table
- [x] Player of the match: impact score suggestion, scorer accepts or picks (#69, [ADR 0032](adr/0032-player-of-the-match.md))
- [ ] Kannada and Hindi: translation setup and first strings (#70)

## v0.2 League — additions

Tournaments, fixtures, the points table, the match calculator ("win by X runs or chase in Y overs to finish above them"), and tournament leaderboards, awards (MVP, best batter, bowler, fielder…) and the end-of-tournament summary: [plan](plans/v0.2-league.md), [ADR 0016](adr/0016-tournaments-and-standings.md), [ADR 0017](adr/0017-tournament-structure.md).

- [x] Tournament rules, walkover/forfeit/awarded results, match NRR figures (#94)
- [x] Points table with tie-breakers and round-robin fixtures; 10 real seasons as golden tables (#95)
- [x] Tournaments database: stages, groups, squads, fixtures, start a fixture (#96)
- [x] Organizer screens: create a tournament, squads, make and edit fixtures, start a match
- [x] Points table and public tournament page with link preview; walkover screen
- [x] Groups and custom structure: ready-made structures, groups by hand or random draw, format per stage
- [x] Going through and knockouts: confirm qualifiers, brackets, second group round, playoffs
- [x] Logos and details for tournaments, teams and players; contacts visible to the organizer only
- [x] Rain revision and ending an innings early on the scoring screen (#87, first half)
- [x] Match calculator: what a team needs to finish above another
- [x] Tournament stats engine, impact score and award suggestions
- [x] Leaderboards, awards and the end-of-tournament summary
- [x] Team roles: owner and captain, hand-over link, tournament squads by the teams until final (#71)
- [x] Invite link to join a squad, with confirmation; claim an existing player record (#72)
- [x] Tournament rule: a player plays for one team only (on by default), by record and by account; a warning for matching names (#73)
- [x] Fixture scorers: the organizer sends a link to score one match; the scorer starts it and scores it
- [x] Player pages: role, batting and bowling style, career stats, recent form (#74)
- [x] Desktop layout: top menu, stats cards, two columns; the scorer stays phone-first ([ADR 0020](adr/0020-desktop-layout.md))
- [x] Admin panel v1: [plan](plans/admin-panel.md) (#75)
- [x] Change the toss or swap a player in the XI after the match is created ([plan](plans/admin-panel.md#gaps-found-while-planning))
- [x] Hand over a tournament with a link, with its teams if wanted ([ADR 0023](adr/0023-delete-my-account.md))
- [x] Delete my account ([ADR 0023](adr/0023-delete-my-account.md); before v0.2 goes public)
- [x] Daily backups of production and one practised restore (before the first real tournament): a nightly locked copy, restore practised on 2026-12-24; the paid plan follows before the first real tournament ([ADR 0027](adr/0027-nightly-locked-backups.md))
- [x] Blog with match stories and stats articles ([plan](plans/blog.md), #81)
- [x] Match card image in the live link preview (#62)
- [x] Faster first load: each page's code loads when opened; a size budget and Lighthouse CI on every PR ([plan](plans/lists-squads-and-speed.md))
- [x] Public matches on the home page: live, recent results and tournaments, without signing in; search for public quick matches by team or player. A Matches page in the menu with filters, sort and "Load more" ([plan](plans/lists-squads-and-speed.md))
- [x] Tournaments list: filters, sort and "Load more"
- [x] Admin: a list of every match with filters and search, and a Tournaments tab
- [x] Past players in a team squad, bring them back; start a tournament squad from the last one
- [x] Picking the XI: same XI as last match, select all, clear
- [x] 100+ golden matches for the gate: 108, every one tapped by the robot scorer
- [x] Health checks: real-phone speed, accessibility (axe), memory in the nightly robot, database advisors
- [ ] A load test of many matches scored at once against staging, before the first big tournament: started by hand from GitHub ([testing.md](testing.md#load-test)); the full run after the paid plan
- [x] Broadcast theme with light and dark modes, following the phone; the new default ([ADR 0025](adr/0025-broadcast-theme-light-and-dark.md))
- [x] New home page as the product page: mockup with 2–3 directions first, then how it works, what's different, screenshots, questions ([plan](plans/growth-and-earning.md#home-page)). Two pages, the admin picks one in Site ([ADR 0026](adr/0026-site-settings-by-the-admin.md)): the phone tour (the default) and organizer first
- [x] Roles written down in an ADR: one person can wear several hats ([ADR 0028](adr/0028-roles-are-hats.md))

## v0.2.x Growth

[Plan](plans/growth-and-earning.md), [ADR 0024](adr/0024-growth-before-billing.md).

- [x] Streaming overlay for OBS: layouts, delay setting, big-moment banners, wicket and new batter and bowler cards, innings break and result ([ADR 0029](adr/0029-streaming-overlay.md))
- [x] Streaming overlay, second step: setup screen with a preview, before the match (toss and XIs), partnership strip, points table, tournament figures on player cards
- [x] Player cards and milestone badges to share: nine badges on the player page, milestone and season cards in story and square sizes ([ADR 0033](adr/0033-player-cards-and-badges.md))
- [x] Ground QR code poster and big-screen scoreboard: two layouts, moments, an A4 tournament poster and a scorer’s table card ([ADR 0031](adr/0031-big-screen-and-ground-qr.md))
- [x] Scorer settles a tie: super over, tie or coin toss; "Award the match" when ending early; "When scores are level" in setup ([ADR 0030](adr/0030-the-scorer-settles-a-tie.md))
- [x] Change history on the match page: a Changes tab, shown only when something changed, with toss, XI and support fixes and every ball edited or taken back
- [ ] Android app on the Play Store (Capacitor)
- [ ] Sign in with a mobile number: WhatsApp code, Google and email second (needs the domain; SMS waits for v1.0)
- [ ] Visual admin panel and app polish: mockup first
