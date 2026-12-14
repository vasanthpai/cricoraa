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

## Tables (v0.2: tournaments)

| Table                | Purpose                              | Key columns                                                                                                                                                                                                                                                  |
| -------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tournaments`        | A tournament                         | `name`, `slug` (unique, the public link `/t/<slug>`), `owner_id`, `playing_conditions` (default for fixtures), `rules` (Tournament Rules), `draws` (recorded draws of lots), `status` (draft/live/completed), `visibility`, `starts_on`, `ends_on`, `ground` |
| `stages`             | A stage of a tournament              | `tournament_id`, `kind` (`league`; knockouts in v0.4), `name`, `sort_order`, `rounds` (1 or 2)                                                                                                                                                               |
| `groups`             | Groups in a stage (a league has one) | `stage_id`, `name`, `sort_order`                                                                                                                                                                                                                             |
| `tournament_teams`   | Teams entered                        | `tournament_id`, `team_id`, `group_id`                                                                                                                                                                                                                       |
| `tournament_players` | Tournament squads                    | `tournament_id`, `team_id`, `player_id`. A trigger checks the player is in the team's squad and, unless the rules set `oneTeamPerPlayer: false`, in no other team's squad in the tournament                                                                  |
| `matches` (columns)  | Fixtures are matches                 | `tournament_id`, `stage_id`, `group_id`, `round`, `match_number`, all nullable so quick matches are unchanged                                                                                                                                                |

Standings are never stored: the app computes them from `match_snapshots` with the engine ([ADR 0016](adr/0016-tournaments-and-standings.md)).

A result without play (walkover, forfeit, awarded, abandoned before the first ball) is an ordinary event sent through `submit-events`, so a fixture can be `completed` with no toss or XIs. Undoing it puts a fixture without a toss back to `scheduled`. A fixture that has any events can no longer be removed, because events are never deleted.

## Planned

| Release | Tables                                                                                     |
| ------- | ------------------------------------------------------------------------------------------ |
| v0.2    | `tournament_awards` ([plan](plans/v0.2-league.md))                                         |
| v0.3    | `organizations`, `organization_members`, `registrations`, `payments`, `sponsors`, `themes` |
| v0.5    | `auctions`, `auction_lots`, `bids`                                                         |
| v1.x    | `clubs`, `memberships`, `training_sessions`, `attendance`, `coach_reviews`, `player_goals` |

## Row Level Security

| Table                                                        | Read                                | Write                                               |
| ------------------------------------------------------------ | ----------------------------------- | --------------------------------------------------- |
| `profiles`                                                   | own row                             | own row                                             |
| `format_presets`                                             | published rows, everyone            | service role only (admin tools)                     |
| `teams`, `players`                                           | everyone (names only)               | owner                                               |
| `team_players`                                               | everyone                            | team owner adds and removes                         |
| `matches`, `match_players`                                   | public matches, or creator / scorer | creator                                             |
| `match_events`, `match_snapshots`                            | same as the match                   | **edge function only** (service role)               |
| `tournaments`                                                | public, or the owner                | owner                                               |
| `stages`, `groups`, `tournament_teams`, `tournament_players` | same as the tournament              | tournament owner (in v0.2 only with teams they own) |
| `matches` (delete)                                           | —                                   | creator, only an unstarted fixture (no toss)        |

`can_read_match(match_id)` and `can_read_tournament(tournament_id)` centralise the visibility checks; `owns_tournament(tournament_id)` the organizer check.

## Functions

| Function                                                                                           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `take_scorer_lock(match, device, force = false)`                                                   | The match creator takes or renews the scorer lock for one phone (renewed by every submit). The lock is free, already this phone's, or taken with `force` (a deliberate take-over); otherwise `{granted: false, lastSeenAt}`. An expired lock does **not** pass to another phone by itself. Security definer, signed-in users only.                                                                                                             |
| `release_scorer_lock(match, device)`                                                               | The phone holding the lock hands it over; the creator's other phone can take it at once.                                                                                                                                                                                                                                                                                                                                                       |
| `submit_match_events`                                                                              | Called only by the `submit-events` edge function (service role). One transaction: locks the match row, checks this phone holds the lock and that `p_next_seq` is the next free seq (else `CR409`, DETAIL = expected seq), inserts the events (`23505` on a reused `client_id`), upserts the snapshot, renews the lock and sets the match `live` or `completed`.                                                                                |
| `create_match`                                                                                     | Quick match setup in one transaction: the match with its Playing Conditions frozen onto it, the toss (`{winner: home/away, choice: bat/bowl}`) and both playing XIs. Runs as the caller (RLS applies). Checks: both teams are the caller's, each XI has exactly `playersPerSide` players from its own squad, a captain in the XI, a keeper (optional) in the XI, and no player on both sides. Errors use code `22023` with a readable message. |
| `create_tournament(name, slug, conditions, rules, visibility, rounds, starts_on, ends_on, ground)` | A tournament with its league stage and one group, in one transaction. Runs as the caller. Errors: link taken (`23505`), missing `playersPerSide` or rules version (`22023`).                                                                                                                                                                                                                                                                   |
| `add_fixtures(stage, fixtures)`                                                                    | Inserts fixtures (`[{home, away, round, matchNumber, scheduledAt?, ground?}]`, e.g. from the engine's `roundRobin`) as scheduled matches with the tournament's Playing Conditions and visibility and no toss. Organizer only; both teams must be in the tournament.                                                                                                                                                                            |
| `start_fixture(match, toss, home_xi, away_xi)`                                                     | The tournament version of `create_match`: same toss and XI shapes and checks, but players come from the tournament squads, and the tournament's Playing Conditions are frozen onto the match again at the toss. Organizer only; a fixture starts once.                                                                                                                                                                                         |

## Conventions

- UUID primary keys; `created_at timestamptz default now()`.
- jsonb for rule documents validated by Zod at the edges.
- Every migration enables RLS and adds policies for tables it creates.
- Generate TypeScript types after migrations: `pnpm db:types` (needs Docker). CI regenerates them and fails if `database.types.ts` is stale; the job uploads the fresh file as the `database-types` artifact.
- RLS tests live in `supabase/tests/*.sql` (pgTAP) and run with `supabase test db` in CI.
- Teams and players are not deleted in v0.1: matches point to them. Removing a player from a squad deletes only the `team_players` row.
