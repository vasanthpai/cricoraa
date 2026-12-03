# Runbook: a match is stuck mid-sync

Symptoms: the scorer's phone shows unsynced events; viewers see an old score.

1. Ask the scorer to keep the app open on a working connection. Do not clear the browser data — the outbox holds the unsynced balls.
2. Check the `submit-events` logs in Supabase (Edge Functions → Logs) for the match ID.
   - **403 scorer lock:** another device holds the lock, or it expired. Hand the lock to this scorer (organizer screen, or update `matches.scorer_id` in Studio).
   - **409 seq gap:** events arrived out of order. The client resends from the last accepted `seq`; if it doesn't, export the outbox (debug screen, planned) and file a bug.
   - **422 invalid event:** the engine rejected an event. This is a bug: capture the event list and add a golden test (`golden-test` skill).
3. Once fixed, confirm `match_snapshots.last_seq` matches the scorer's count of balls.
