# 0011. Record a swap of strike as its own event

- Status: accepted
- Date: 2026-12-08

## Context

The engine works out who is on strike from the runs and the end of each over. At the ground the umpire sometimes says the other batter is facing: the batters crossed on a catch, a short run was called, or the scorer missed a crossing. Undoing balls to fix the strike would remove runs that were right.

## Decision

Add a `swapStrike` scoring event with no fields. It swaps the two batters at the crease, between any two deliveries. It is refused when there is only one batter (last man standing) or no open innings. The scoring screen offers it under More.

## Consequences

- Strike problems are fixed without touching runs, and the swap stays visible in the event log for review.
- Balls after the swap record their striker (ADR 0009), so a later correction that makes the swap wrong is caught on replay.
- A scorecard reading the log sees the swap as a non-delivery event and skips it.
