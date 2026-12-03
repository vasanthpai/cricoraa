---
name: golden-test
description: Turn a real scorecard, a bug report or a Cricsheet match into a permanent engine test (golden replay). Use when a scoring bug is reported or new real match data is available.
---

# Add a golden test

1. Get the source: a bug report's event list, a local scorecard (photo or text), or a Cricsheet
   JSON file (credit Cricsheet; see docs/testing.md).
2. Pick or define the Playing Conditions the match was played under.
3. Convert the match into Cricoraa events (`inningsStart`, `ball`, `batterIn`, `bowlerChange`, …).
   For Cricsheet files, use the converter in `packages/engine/test/golden/` once it exists; create
   it if this is the first Cricsheet match.
4. Store the case in `packages/engine/test/golden/<source>-<short-name>.json` with: conditions,
   events, and the expected final totals, wickets, overs and result.
5. Ensure the golden runner test replays it and compares every expected value.
6. For a bug: confirm the test fails before the fix and passes after it.
7. `pnpm check`, then commit: `test(engine): add golden match <short-name>`.
