# 0022. A wrong name's balls move to the right player with one event

- Status: accepted
- Date: 2026-12-19

## Context

A scorer sometimes picks the wrong name for the XI, and that player bats, bowls or takes a catch before anyone notices. `swap_player` refuses then, because the log names the player. Editing every ball by hand is slow, and the right player isn't in the XI to choose.

A `correction` that rewrites the whole match would do it, but it is a step that Undo takes back. The scorer's next "Undo" would bring back a player who is no longer in the XI.

## Decision

- **A new event, `replacePlayer { playerId, byId }`.** The engine renames the player in every event so far, and in the events an undo could still bring back. It isn't a step: Undo after it reverses the last ball, with the right name. The replaced names stay in the log.
- **It corrects a name; it is not a substitution.** If `byId` has already taken part, replay refuses (`playerAlreadyNamed`): merging two players can't be reversed. When both were playing, the balls are edited one by one.
- **The XI changes in the same transaction.** `admin_move_player` writes the event, the XI, the snapshot and the `match_changes` row together, after the `admin` edge function has replayed the match. `submit-events` refuses the event, so no phone can send half of the change.
- **Support only, when asked.** The rules of [ADR 0021](0021-platform-admins.md) hold: an open request, a reason, the scorer lock, and a line everyone can see.

## Consequences

- No run, wicket or result can change, so neither can a points table. Batting, bowling and career figures follow the right player, because they are computed from the events.
- An award already given to the wrong player stays until the organizer changes it.
- An app version from before this change can't read the event. Such a phone or page shows an error for that match until it is reloaded.
- Letting organizers do this themselves later only needs another caller for the same function.
