# Data model and security

`match_events` is the source of truth. Every score, table and statistic is computed from it; `match_snapshots` is a cache that can be rebuilt at any time.

## Tables (v0.1)

| Table             | Purpose                                | Key columns                                                                                                                                                                                                     |
| ----------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`        | One per auth user (created by trigger) | `id`, `display_name`, `avatar_url`                                                                                                                                                                              |
| `format_presets`  | System preset catalogue                | `key`, `name`, `conditions` (jsonb), `status`                                                                                                                                                                   |
| `teams`           | Teams                                  | `name`, `short_name`, `owner_id`                                                                                                                                                                                |
| `players`         | Players                                | `name`, `nickname` (≤ 40), `batting_style`, `profile_id` (linked later), `owner_id`                                                                                                                             |
| `team_players`    | Squads: which players are in a team    | `team_id`, `player_id`, `added_at`. A player can be in several squads ([ADR 0010](adr/0010-squads-and-online-team-setup.md))                                                                                    |
| `matches`         | One match                              | `home_team_id`, `away_team_id`, `playing_conditions` (jsonb snapshot), `status`, `visibility`, `scorer_id`, `scorer_device_id`, `scorer_lock_expires_at` (the scorer lock, [ADR 0012](adr/0012-scorer-lock.md)) |
| `match_players`   | Playing XIs                            | `match_id`, `team_id`, `player_id`, `is_captain`, `is_keeper`                                                                                                                                                   |
| `match_events`    | Append-only event log                  | `match_id`, `seq` (unique per match), `client_id` (idempotency, unique), `type`, `payload`                                                                                                                      |
| `match_snapshots` | Replayed state for viewers (Realtime)  | `match_id`, `state`, `last_seq`, `result`                                                                                                                                                                       |

## Planned

| Release | Tables                                                                                                     |
| ------- | ---------------------------------------------------------------------------------------------------------- |
| v0.2    | `tournaments`, `stages`, `groups`, `tournament_teams`, `tournament_players` ([plan](plans/v0.2-league.md)) |
| v0.3    | `organizations`, `organization_members`, `registrations`, `payments`, `sponsors`, `themes`                 |
| v0.5    | `auctions`, `auction_lots`, `bids`                                                                         |
| v1.x    | `clubs`, `memberships`, `training_sessions`, `attendance`, `coach_reviews`, `player_goals`                 |

## Row Level Security

| Table                             | Read                                | Write                                 |
| --------------------------------- | ----------------------------------- | ------------------------------------- |
| `profiles`                        | own row                             | own row                               |
| `format_presets`                  | published rows, everyone            | service role only (admin tools)       |
| `teams`, `players`                | everyone (names only)               | owner                                 |
| `team_players`                    | everyone                            | team owner adds and removes           |
| `matches`, `match_players`        | public matches, or creator / scorer | creator                               |
| `match_events`, `match_snapshots` | same as the match                   | **edge function only** (service role) |

`can_read_match(match_id)` centralises the visibility check.

## Functions

| Function                                         | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `take_scorer_lock(match, device, force = false)` | The match creator takes or renews the scorer lock for one phone (renewed by every submit). The lock is free, already this phone's, or taken with `force` (a deliberate take-over); otherwise `{granted: false, lastSeenAt}`. An expired lock does **not** pass to another phone by itself. Security definer, signed-in users only.                                                                                                             |
| `release_scorer_lock(match, device)`             | The phone holding the lock hands it over; the creator's other phone can take it at once.                                                                                                                                                                                                                                                                                                                                                       |
| `submit_match_events`                            | Called only by the `submit-events` edge function (service role). One transaction: locks the match row, checks this phone holds the lock and that `p_next_seq` is the next free seq (else `CR409`, DETAIL = expected seq), inserts the events (`23505` on a reused `client_id`), upserts the snapshot, renews the lock and sets the match `live` or `completed`.                                                                                |
| `create_match`                                   | Quick match setup in one transaction: the match with its Playing Conditions frozen onto it, the toss (`{winner: home/away, choice: bat/bowl}`) and both playing XIs. Runs as the caller (RLS applies). Checks: both teams are the caller's, each XI has exactly `playersPerSide` players from its own squad, a captain in the XI, a keeper (optional) in the XI, and no player on both sides. Errors use code `22023` with a readable message. |

## Conventions

- UUID primary keys; `created_at timestamptz default now()`.
- jsonb for rule documents validated by Zod at the edges.
- Every migration enables RLS and adds policies for tables it creates.
- Generate TypeScript types after migrations: `pnpm db:types` (needs Docker). CI regenerates them and fails if `database.types.ts` is stale; the job uploads the fresh file as the `database-types` artifact.
- RLS tests live in `supabase/tests/*.sql` (pgTAP) and run with `supabase test db` in CI.
- Teams and players are not deleted in v0.1: matches point to them. Removing a player from a squad deletes only the `team_players` row.
