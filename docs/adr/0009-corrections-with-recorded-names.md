# 0009. Correct earlier balls by replacing the tail, checked against recorded names

- Status: accepted
- Date: 2026-12-04

## Context

Scorers make mistakes they notice overs later: a four that was a six, runs that were leg byes, a wicket that was not out. `undo` only reverses the latest event, so fixing a ball two overs back meant undoing a dozen events and scoring them again. The engine derived who faced and who bowled each ball from the events before it, so changing an earlier ball could silently move every later ball to another batter or bowler: changing the runs from even to odd flips the strike, adding or removing a wicket changes who is in, and turning a legal ball into a wide moves where the over ends.

## Decision

- Balls carry optional `strikerId`, `nonStrikerId` and `bowlerId`, and bowler changes carry optional `overStart`. They record what the scorer saw. Replay rejects any of them that disagrees with the engine's own state. Events without them, such as older events and golden tests, replay as before.
- A new `correction { from, events }` event replaces the effective events from position `from` onwards with a corrected, repaired tail. The original events stay in the log (events are never deleted). Each correction is one step for `undo`.
- The engine validates and does not repair. Repairing the tail (moving balls to the right batter, regrouping overs, asking the scorer what it can't know) is done by the app before it sends the correction, with a before/after preview.
- `from` is a position in the effective event list, not a database `seq`, because the engine never sees database ids. The app works from the same effective list it renders.

## Consequences

- One correction event fixes any earlier ball, and the audit trail keeps both versions.
- A correction that leaves the match inconsistent is rejected with the first event that no longer fits, which the app can use to show the scorer what to repair.
- A correction near the start of a long innings carries hundreds of events (capped at 5,000). That is acceptable for jsonb and for replay cost.
- The app must always send recorded names; if it forgets, corrections lose their safety net silently. A test in the scorer should check it.
- The Cricsheet converter could add the per-ball batter from Cricsheet to golden tests. This is left for later because it would rewrite all golden files.

## Update (2026-12-09): the app's repair

The scorer edits a ball from the Overs tab. The repair rules and the questions the app asks are listed in [rules-engine.md](../rules-engine.md#undo-and-corrections). Two choices made while building it:

- A change of ends (including a legal ball turned into a wide, which moves where the over ends) always asks who faced the next ball. The app can't tell whether the recorded name was what the scorer saw or what the screen showed.
- A scorer test checks that every ball the app builds carries `strikerId`, `nonStrikerId` and `bowlerId`, as this ADR asked.
