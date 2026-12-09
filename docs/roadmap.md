# Roadmap

Each release ships to real people before the next one starts. v0.1 is a private beta for friends; **v0.2 is the first public release**. Each release has a gate that must be met before it ships.

| Release            | Users                   | Scope                                                                                                                                                                         | Gate                                                                                     |
| ------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| **v0.1 Scorebook** | Friends (private beta)  | Sign-in, quick match with presets, ball-by-ball scoring with every extra and dismissal, undo, offline, scorecard, public live link                                            | 10 real matches scored with no lost balls and no wrong totals; 30+ golden tests          |
| **v0.2 League**    | First real tournament   | Tournaments, squads, round-robin fixtures, every result type, points table with NRR and tie-breakers, public tournament page, admin panel for presets                         | One full league finished on the app; table matches a hand calculation; 100+ golden tests |
| **v0.3 Organizer** | 2–3 organizers          | Organizations and roles, groups + knockouts + playoffs, registration with UPI tracking, automatic posters, leaderboards, exports, organizer branding, Android app (Capacitor) | 3 tournaments run without help                                                           |
| **v0.4 CricketIQ** | Organizers and captains | Qualification simulator, player profiles across tournaments, phase stats                                                                                                      | Simulator correct on 20 test cases                                                       |
| **v0.5 Auction**   | League organizers       | Live auction room, AI match reports                                                                                                                                           | One real auction run on it                                                               |
| **v1.0 Pro**       | Paying organizers       | Plans and billing, branding, sponsor slots, premium themes                                                                                                                    | First paying customer                                                                    |
| **v1.x**           | Clubs and venues        | ClubOS, venue leagues, iOS app                                                                                                                                                | First monthly subscriber                                                                 |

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
- [ ] Sentry and PostHog wired in
- [ ] Release v0.1.0; three friends' teams score their weekend matches
