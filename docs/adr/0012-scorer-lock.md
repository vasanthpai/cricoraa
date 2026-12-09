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
