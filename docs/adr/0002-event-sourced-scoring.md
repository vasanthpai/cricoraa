# 0002. Store every ball as an event; derive everything else

- Status: accepted
- Date: 2026-12-03

## Context

Scorers make mistakes and need undo and corrections. Scoring must work offline and sync later. Organizers dispute results and need an audit trail. Statistics must always agree with scorecards.

## Decision

`match_events` is an append-only log. Match state is a pure function: `state = replay(conditions, events)`. Undo and corrections are new events. The same engine runs on the phone (offline) and in the `submit-events` function (validation). `match_snapshots` caches the replayed state for viewers.

## Consequences

Full history and easy undo; offline sync is a matter of appending events in order; client and server cannot disagree. Replaying long matches costs CPU (acceptable; snapshots can be checkpointed later). Event schema changes need versioning.
