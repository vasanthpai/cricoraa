# 0016. Compute standings from match events, and keep points rules as data

- Status: accepted
- Date: 2026-12-11

## Context

v0.2 needs tournaments, fixtures and a points table that organizers trust. Arguments about the table and NRR are one of the jobs we promise to take away. The data model planned "points/tie-break catalogue tables". Results that aren't played (walkovers, forfeits) had no place in the event log. Full plan: [v0.2 League](../plans/v0.2-league.md).

## Decision

- **Points and tie-breakers are a versioned Zod schema (`TournamentRules`) with presets.** It follows Playing Conditions. The tie-breaker catalogue lives in code, not in database tables: each tie-breaker needs engine code anyway, and the tournament stores its chosen list as jsonb.
- **Standings are never stored.** `standings(rules, teams, matches)` in the pure engine computes them from match snapshots, in the browser, for both the organizer and the public page. Every tie-break comes with a written explanation. A cache can come later if needed, but it must always be rebuildable.
- **Results that aren't played are events.** `matchAwarded { winner, reason }` covers walkover, forfeit and awarded. An abandonment before the first ball or between innings reuses the existing abandon event. Undo, audit and sync work unchanged.
- **The engine never draws lots.** Teams still level after the list are marked as needing the organizer's draw, and the recorded outcome is an input.
- **Fixtures are `matches` rows.** They have nullable tournament, stage and group columns, so quick matches don't change. `stages` and `groups` exist from the start so knockouts (v0.4) need no reshaping.
- **Real seasons are our golden tests.** Each Cricsheet season replayed through `standings` must match the published final table.

## Consequences

- One code path for the table, with nothing to keep in sync, and the "why" explanation is the audit trail the product vision promises.
- The public page downloads every snapshot in a tournament. This is fine for grassroots sizes (≤ 100 matches); we should watch its load time.
- `data-model.md` drops the catalogue tables from its plan.
- A new tie-breaker kind needs an engine change (like a rule module), not just a database row.
