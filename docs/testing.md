# Testing

Correctness is the product: a wrong score loses an organizer for good. The bar rises with each release: **30+ golden matches before v0.1, 100+ before v0.2**.

## Test layers

| Layer         | What it checks                                 | Where                                        | Runs                                           |
| ------------- | ---------------------------------------------- | -------------------------------------------- | ---------------------------------------------- |
| Unit          | Each rule and Law                              | `packages/*/test`, `*.test.ts`               | Every commit (`pnpm test`)                     |
| Golden replay | Real matches give identical totals and results | `packages/engine/test/golden/`               | Every PR                                       |
| Property      | Invariants over thousands of random matches    | `packages/engine/test/invariants.test.ts`    | Every PR                                       |
| Seed sync     | `seed.sql` presets equal code presets          | `packages/schema/src/seed-sync.test.ts`      | Every PR                                       |
| Database      | Migrations apply; lint; RLS tests; types fresh | CI job `database`, `supabase/tests/` (pgTAP) | Every PR                                       |
| End to end    | Real browser flows on mobile and desktop       | `e2e/` (Playwright)                          | Every PR, and as smoke tests after each deploy |
| Load test     | Many scorers and viewers at once on staging    | `packages/load-test`                         | By hand: Actions → Load test → Run workflow    |
| Field test    | Real scorers at real matches                   | You, at the ground                           | Before each release                            |

## Invariants checked today

- Team runs = sum of batter runs + extras.
- Sum of bowlers' legal balls = innings legal balls.
- Legal balls never exceed the quota; wickets stay below players per side.

## Golden matches

Sources, in priority order:

1. **Cricsheet** — free ball-by-ball JSON for thousands of international and league matches ([cricsheet.org/matches](https://cricsheet.org/matches)). Licensed under the Open Data Commons Attribution License: credit Cricsheet in the README (already done) and keep the licence notice with any redistributed files.
2. **Local scorecards** — tennis-ball and box matches with local rules Cricsheet doesn't have.
3. **Hand-written edge cases** — one per rule option and result type.
4. **Bugs from real matches** — every one becomes a golden test before the fix.

Golden case format (`packages/engine/test/golden/<source>-<name>.json`):

```json
{
  "source": "cricsheet:1234567",
  "conditions": { "...": "Playing Conditions" },
  "events": [{ "type": "inningsStart", "...": "..." }],
  "expected": {
    "innings": [{ "runs": 182, "wickets": 6, "legalBalls": 120 }],
    "result": { "kind": "win", "winner": "home", "margin": { "type": "runs", "runs": 14 } }
  }
}
```

Use the `golden-test` skill to add one.

There are 108 golden matches (December 2026), 107 of them from Cricsheet: a mix of men's and women's T20Is and ODIs, associate nations, super overs, ties, rain revisions (including DLS targets), heavy extras and last-over chases. A survey of every Cricsheet T20I and ODI (`pnpm golden:import survey <dir>`) replays 3,073 T20Is and 710 ODIs to the published totals and result. Four T20Is (1491604, 1495657, 1506668, 1536405) differ only in the margin, and there Cricsheet's own ball data agrees with the engine: the result line is wrong. Three have a bowler over the limit because the chase was cut partway through, which Cricsheet records only as the final overs; those are left out.

The web app's scorecard (`apps/web/src/features/scoring/scorecard.test.ts`) is also checked against every golden match: each batter's and bowler's figures equal the engine's, batters' runs plus extras equal the total, the fall of wickets counts every wicket, and the over-by-over runs add up to the total.

### Importing Cricsheet matches

Download a zip from [cricsheet.org/downloads](https://cricsheet.org/downloads/) (e.g. `t20s_json.zip`, `odis_json.zip`) and unzip it outside the repo, then:

```bash
pnpm golden:import survey <folder>              # replay every match, summarise what passes and why others are skipped
pnpm golden:import add <folder>/<id>.json ...   # write golden cases to packages/engine/test/golden
```

The converter (`packages/engine/test/golden/cricsheet.ts`) replays each delivery through the engine as it converts, so problems are reported at the exact ball. Expected values come from the Cricsheet data alone: innings totals, wickets and balls, plus every batter's runs and balls and every bowler's balls, runs and wickets. Rain revisions are recorded before the chase (DLS targets) or where the data cuts the first innings short on a completed over. Matches the engine can't represent yet are skipped with a reason (before October 2022, bowl-outs, revisions to part of an over, absent-hurt batters, miscounted overs). `survey` is the quickest way to find engine bugs against thousands of real matches.

### Golden points tables (seasons)

`packages/engine/test/golden/seasons/*.json` hold every league match of a real season (IPL 2017, 2020, 2021, 2022, 2024; WPL 2023–2025; PSL 2019, 2023) and the table published at the end of the league stage. `seasons.test.ts` feeds the matches to `standings` and expects the published positions, results, points and NRR to 3 decimals.

The same test plays the real playoffs of seven of these seasons (IPL 2017, 2020, 2021, 2022, 2024; PSL 2019, 2023): the engine must pick the four teams from the table and pair them as they met, up to the champions. The playoff results were typed in by hand, not taken from the Cricsheet files.

- Match results and NRR figures come from the Cricsheet data alone (`test/golden/seasons.ts`), following the ICC rules: balls not decimal overs, an all-out side counts its full quota (including a side whose last batter is absent or retired hurt), super overs left out, a miscounted over still one over, and in a shorter chase the side batting first counted as target − 1 off the chase's overs.
- Matches abandoned without a ball aren't in Cricsheet; they are added by hand (`"source": "added"`).
- Published tables are copied from the source named in each file. A figure we had to correct is explained in `published.corrections` (WPL 2023: a missing minus sign on Wikipedia).
- Choose seasons with no matches decided by DLS part-way through the chase: the par score at the stop isn't in the data.

```bash
pnpm golden:import season <folder> <season> <name>   # e.g. season ~/cricsheet/ipl 2024 ipl-2024
```

The import also replays each match the engine can convert and checks `nrrOf` against the Cricsheet figures (153 matches across these seasons).

### Golden leaderboards (season stats)

`packages/engine/test/golden/season-stats/*.json` hold every match of a real season ball by ball (WPL 2023, 2025 and 2026, 22 matches each, playoffs included) and the season's published most-runs and most-wickets tables. `season-stats.test.ts` replays them through `tournamentStats` and expects the published figures; players level at the bottom of a table are all listed.

- The events come from the Cricsheet converter. Every match of the season must convert, because one missing match changes the totals (WPL 2024 has one match the converter skips, so it isn't used).
- The published tables were also checked against a tally made straight from the Cricsheet files, without the engine.

```bash
pnpm golden:import stats <folder> <name>   # a folder holding one season's Cricsheet files
```

## Robot scorer

The golden matches check the engine. The robot scorer checks the **app** with the same real matches: the scoring screen, the outbox, sync and the scorecard.

1. `apps/web/src/test-support/robot-plan.ts` turns a golden case into the taps a scorer makes (openers, runs pad, extras sheets, wicket sheet, new batter, next bowler, retire, penalty, rain revision, all out early). Each tap is checked with the app's own event builders to give exactly the real delivery. Its unit test runs on every PR and fails if a match is skipped for a reason that isn't a known gap.
2. `e2e/robot/robot.spec.ts` signs in, creates the teams and match through the API, then makes every tap on a phone-sized browser, waiting for each ball to be saved. The network goes off for 30 taps in every 150.
3. At the end it checks that the server has every event (no lost balls), that the server's snapshot matches the official scorecard (every innings total, batter and bowler figure, and the result, with the golden test's `diffGolden`), and that the screen shows the right totals.
4. **Memory:** after the first 30 taps, every 100 taps and at the end it measures the memory the page still holds after a garbage collection (`e2e/support/memory.ts`, Chromium). It fails if that grows by more than 50 MB over the match, and writes each match's numbers to the job summary. The limit is a first, generous one (2026-12-26): tighten `MEMORY_GROWTH_MB` once the nightly numbers show what is normal.

Where it runs: the two shortest matches (one hand-written, one real) in the CI e2e job on every PR, and all of them nightly in the **Robot scorer** workflow (also runnable by hand from the Actions tab). Locally, with `pnpm db:start` and a build: `pnpm test:robot`, choosing matches with `ROBOT_MATCHES` (`all`, a number for the shortest N, or sources such as `cricsheet:1514528`).

The screen can express all 108 golden matches. #87 added a mid-over bowler change, and retiring or penalty runs between overs or while a new batter is picked; the 100-match set added overthrows on every kind of ball (up to 8 runs), a run out while running byes or leg byes, and a rain target that is the same number as the plain one. A match the screen can't express is skipped with the reason, and the unit test fails on any reason that isn't a known gap. New golden matches are picked up automatically.

## Database checks

The migrations job applies every migration to a fresh database, then runs `supabase db lint` (functions), `scripts/db-advisors.sh` (Supabase's security and performance checks, `supabase issues`) and the pgTAP tests. The advisors step fails on any warning not accepted in the script, where each accepted one has its reason; today only `multiple_permissive_policies`. This checks the schema the migrations make, so a change made by hand in a hosted project wouldn't show; nothing should be made by hand.

## Speed and size

Every page loads its own code when it is first opened (`lazy` routes in `App.tsx`), so a first visit downloads only the home page; the offline copy still stores every page except admin and blog. Sentry and PostHog, bigger than the app itself, start once the page has shown and the phone is idle.

- **Size budget** (`pnpm size`, after `pnpm build`, in the CI checks job): compressed sizes of the first page's scripts (200 KB), its CSS (15 KB) and the whole offline copy (750 KB). Raise a budget only on purpose, in the same PR, and say why.
- **Lighthouse CI** (`lighthouserc.cjs`, in the e2e job): the home, sign-in, live match and tournament pages, three runs each on a throttled mid-range phone. Speed must score 80+, accessibility and good practice 90+; reports are kept as a CI artifact for 7 days. The live match and tournament links have no data in CI; they still load each page's code.

- **Real phones** (`web_vital` in PostHog, staging and production only, not with Do Not Track): the browser's own timings (LCP, INP, CLS, FCP, TTFB) for the page each visit landed on, by route pattern (`/m/:matchId`, never the address) and the network type. Lab scores say what could be slow; these say what people get.

First measured on 2026-12-25: the first page's scripts went from 351 KB to 176 KB. On 2026-12-26 the public tournament page's own code went from 94 KB to 86 KB (stats load when shown).

## Load test

Many matches scored at once against **staging**, never production. It runs only when started by hand: GitHub → Actions → **Load test** → Run workflow, then pick a size. One run at a time.

| Size    | Matches | Viewers | Minutes | A ball every | Like                                      |
| ------- | ------- | ------- | ------- | ------------ | ----------------------------------------- |
| `small` | 5       | 10      | 5       | 5 s          | A check that the test itself works        |
| `full`  | 50      | 200     | 20      | 4 s          | About 200 matches at a real scorer's pace |

The numbers can be changed when starting a run. What one run does:

1. Removes accounts an earlier run left behind (`load-test+…@example.com`), if it was cut short.
2. Makes a few scorer accounts (at most 10 matches each, because Supabase limits sign-ins from one machine), two teams of 11 each, and public matches with a toss and both XIs, through the same `create_match` and scorer lock as the app.
3. Each match replays a real T20 (Pakistan v India, Cricsheet 1298150) ball by ball through `submit-events`, retrying a failed ball the way the outbox does. Viewers join the live pages and fetch new balls when Realtime tells them, as `use-live-match` does.
4. Checks that every ball the server saved is stored, and that each match's stored score equals the engine's.
5. Deletes the test accounts through `delete-account` after making their matches private, so their matches and balls go with them (ADR 0023).

It **passes** when fewer than 1 ball in 100 fails on the first try, 95 balls in 100 are saved within 2 seconds and reach a viewer within 5, every viewer connects, every score matches and the test data is gone. The report is on the run's summary page. The service key is read from Supabase with the deploy token for that run only, and hidden in the logs. Functions are asked to run in the database's region (`x-region`), as they do for a phone in India; without that, a GitHub machine in the US gets a function there, a world away from every database query. The report also shows the round trip on its own and the save time by stage of the match, because the server replays the whole match for every ball.

Staging is on the free plan, which allows about 200 live connections at once, so a `full` run there mostly measures the free plan. Run `small` after changing the test, and `full` after the move to the paid plan, before the first big tournament.

**New features:** the test covers scoring, sync and live pages. A feature that adds traffic while matches are on (the auction room, the streaming overlay, the big-screen scoreboard, push notifications) adds its own viewers or actions to `packages/load-test` in the same PR, and its PR runs `small` once.

## Accessibility

`e2e/accessibility.spec.ts` checks the main pages with axe (WCAG 2.1 A and AA) in the light and dark themes, on a phone and a computer: the public pages, a match, the scoring screen, the live page, teams, a new tournament and the tournament pages. Serious and critical problems fail the test, listed with the elements to fix. Use `expectAccessible(page, 'what')` from `e2e/support/axe.ts` in any new test of a new screen. Lighthouse also scores accessibility (90+) on its four pages.

## Commands

```bash
pnpm test                          # everything in Vitest
pnpm exec vitest --project @cricoraa/engine   # one package, watch mode
pnpm build && pnpm test:e2e        # Playwright against the built app
BASE_URL=https://staging… pnpm test:e2e       # smoke-test a deployed environment
```

The e2e job runs against a local Supabase with the edge functions, so sync is tested for real. `e2e/offline-match.spec.ts` plays a whole T5 match on a phone viewport: extras, a wicket, two overs with the network off (`context.setOffline`), a reload while offline (the app comes from its service worker), the chase to a result. It then checks that the server's `match_events`, snapshot, result and match status equal the phone's.
