# 0012. One scoring phone per match: the creator's, held by a device lock

- Status: accepted
- Date: 2026-12-09

## Context

Balls reach the server only through `submit-events`. Something must decide who may submit for a match, so that two phones can't score the same match at once and corrupt its event order, and a scorer whose phone dies can carry on from another phone. Organizations and roles (who else may score) arrive in v0.3.

## Decision

- In v0.1 only the user who created the match may score it.
- The lock belongs to a phone, not only to the account: `matches.scorer_device_id` holds a random id the app keeps on the device, next to `scorer_id` and `scorer_lock_expires_at`. Two phones signed in to the same account can't both score.
- `take_scorer_lock` gives or renews the lock for 10 minutes; every accepted submit renews it. Another phone of the creator gets it when the lock has expired or after `release_scorer_lock` (a handover from the holding phone).
- `submit_match_events` re-checks the lock and the next `seq` under a row lock on the match, inside the same transaction that writes the events and the snapshot.

## Consequences

- A phone that lost signal for more than 10 minutes can be overtaken by the creator's other phone. When it comes back, its submits are refused (403) and the app must offer to take the lock back or hand over. This is handled with the sync status (#19).
- Letting another person score needs roles (v0.3): the lock functions will then check a role instead of `created_by`.
- The `seq` check doubles as a guarantee that the snapshot was computed from exactly the events stored.

## Revision (2026-12-10): switching phones is always deliberate

Letting a second phone score while the first held the lock, or take the lock once it had been quiet for 10 minutes, could still put two versions of a match on two phones (a phone scoring offline for a long over looks quiet). Now:

- The scoring screen opens only on the phone holding the lock. Any other phone waits on a screen showing the server's score and checks every 15 seconds.
- **Hand over** on the scoring phone asks for confirmation, sends every waiting ball, releases the lock and leaves the scoring screen. The waiting phone then opens scoring by itself.
- **Take over** on the waiting phone is for a phone that is off, lost or broken. It works at once, with no waiting, behind a warning showing when that phone last sent balls. Both phones are the creator's own, so the scorer knows which one is dead. `take_scorer_lock(…, p_force => true)` takes the lock.
- A phone that was taken over is shut out ("Scoring moved to your other phone"). Balls it never sent are not added.
- An expired lock no longer passes to another phone by itself. The scoring phone renews its own lock after any offline spell.
- Offline, only the phone that last held the lock may open scoring. The app remembers this in its local settings.
- Cricoraa support may hold the lock while the match's people have asked for help ([ADR 0021](0021-platform-admins.md)). The scorer's phone then waits, can take scoring back at any time, and picks up the corrected score by itself.
- A phone that gains the lock starts from the server's events. The phone that kept it continues with its own copy, including balls not yet sent.
