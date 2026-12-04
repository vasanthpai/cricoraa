# 0008. Record super overs as extra innings with organizer-chosen tie rules

- Status: accepted
- Date: 2026-12-04

## Context

Tied limited-overs matches are often decided by a super over, and local tournaments disagree on the details: how many wickets, what happens if the super over is tied too, and whether the same bowler may bowl again. The engine needs one representation that the scorer, the scorecard, points tables and NRR can all read, and that replays from the event log like everything else.

## Decision

- A super over is played as ordinary innings appended to `MatchState.innings`, each marked with `superOver: <round>` (`null` for the main innings). The same `inningsStart`, `ball`, `batterIn` and `bowlerChange` events score them; no new event type.
- The rules live in Playing Conditions (`superOverOnTie` plus `superOver.{wickets, overs, ifTiedAgain, maxSuperOvers, sameBowlerAgain}`), with ICC defaults (2 wickets, 1 over, repeat, no repeat bowler). The organizer chooses them per tournament or match.
- The result is a normal `win` with margin `{ type: 'superOver', round }` or `{ type: 'boundaryCount' }`, or a `tie`. The main-innings margin is not reported once a super over decides the match.
- Main-innings figures exclude super overs: anything reading the match (scorecards, NRR, player statistics) filters on `superOver === null` unless it means to include them.

## Consequences

- Scoring a super over needs no new screens beyond starting an innings; undo works across the boundary between the match and the super over.
- Every consumer of `innings` must decide whether super-over innings count. NRR and player aggregates must exclude them (ICC practice); this is easy to forget, so their tests should include a match decided by a super over.
- New tie-break kinds (bowl-out, coin toss) become new `ifTiedAgain` values and margins rather than new structures.
- Verified against all 28 super-over internationals in Cricsheet data that the converter supports, including one decided in the third super over.
