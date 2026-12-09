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

The web app's scorecard (`apps/web/src/features/scoring/scorecard.test.ts`) is also checked against every golden match: each batter's and bowler's figures equal the engine's, batters' runs plus extras equal the total, the fall of wickets counts every wicket, and the over-by-over runs add up to the total.

### Importing Cricsheet matches

Download a zip from [cricsheet.org/downloads](https://cricsheet.org/downloads/) (e.g. `t20s_json.zip`, `odis_json.zip`) and unzip it outside the repo, then:

```bash
pnpm golden:import survey <folder>              # replay every match, summarise what passes and why others are skipped
pnpm golden:import add <folder>/<id>.json ...   # write golden cases to packages/engine/test/golden
```

The converter (`packages/engine/test/golden/cricsheet.ts`) replays each delivery through the engine as it converts, so problems are reported at the exact ball. Expected values come from the Cricsheet data alone: innings totals, wickets and balls, plus every batter's runs and balls and every bowler's balls, runs and wickets. Rain revisions are recorded before the chase (DLS targets) or where the data cuts the first innings short on a completed over. Matches the engine can't represent yet are skipped with a reason (before October 2022, bowl-outs, revisions to part of an over, absent-hurt batters, miscounted overs). `survey` is the quickest way to find engine bugs against thousands of real matches.

## Commands

```bash
pnpm test                          # everything in Vitest
pnpm exec vitest --project @cricoraa/engine   # one package, watch mode
pnpm build && pnpm test:e2e        # Playwright against the built app
BASE_URL=https://staging… pnpm test:e2e       # smoke-test a deployed environment
```

The e2e job runs against a local Supabase with the edge functions, so sync is tested for real. `e2e/offline-match.spec.ts` plays a whole T5 match on a phone viewport: extras, a wicket, two overs with the network off (`context.setOffline`), a reload while offline (the app comes from its service worker), the chase to a result. It then checks that the server's `match_events`, snapshot, result and match status equal the phone's.
