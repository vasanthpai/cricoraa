# 0032. Player of the match

- Status: accepted
- Date: 2026-12-29

## Context

Every local match ends with a player of the match, often decided in a hurry by whoever holds the scorebook. The engine already gives every player an impact score per match (runs and how fast they came, wickets, dots, maidens, runs saved, catches, run outs and stumpings) for the tournament MVP. [ADR 0013](0013-feature-plan-december-2026.md) planned the award as a suggestion the scorer accepts or changes, saved as a match event.

## Decision

- **The suggestion is the highest impact, plus a bonus for the winning side.** A new impact weight, `win` (10 by default, set per tournament like the others), is added to each player of the side that won. It counts only in the suggestion: the MVP still adds up figures, not wins. A tie or no result gives no one the bonus. `suggestPlayerOfMatch` in the engine returns everyone who took part, best first.
- **Quick matches use the standard weights;** a fixture uses its tournament's, and the standard ones until they load or when offline.
- **Saved as a match event, `playerOfMatch { playerId }`,** so it works offline, syncs, and passes the server's replay like a ball. It is the one event the engine accepts after the result (`noResultYet` before it). A later one replaces it; undo takes it back first, and a second undo takes back the last ball, as before. An edit to an earlier ball keeps the award while the match still has a result and drops it if the match reopens.
- **The engine doesn't check the player is in an XI:** it doesn't know the XIs. The scoring screen offers only the two XIs.
- **The scoring screen, after the result,** shows "Suggested: name, figures, impact" with **Accept** and **Pick another**. The list puts everyone who took part in the suggestion's order, with their figures and impact, then the rest of both XIs. Once named, **Change** opens the list again.
- **Shown** on the match page and the live page (in the score band), the shareable summary card, the commentary, the change history, the overlay's result scene and the big screen's result.

## Consequences

- Old matches have no award and show nothing; their snapshots still read, since `playerOfMatch` is optional in the match state.
- No database change: the award lives in the events and the snapshot.
- Counting awards on player pages and in tournament summaries can come later, from the same events.
