# 0010. Keep squads in their own table, and edit teams online only

- Status: accepted
- Date: 2026-12-08

## Context

The first migration had `teams` and `players` but nothing saying which players are in which team. In local cricket the same player often plays for two or three teams (a street team, an office team, a weekend tournament side), so a `team_id` column on `players` would force duplicate player records and split their statistics later (PlayerOS).

Setting up teams and players also has to decide what happens without signal. Scoring must work offline, but team setup usually happens at home, the night before.

## Decision

- A `team_players` table (`team_id`, `player_id`, `added_at`) holds squads. Anyone can read it, like team and player names; only the team's owner adds or removes rows. Removing a player from a squad deletes only that row: the player stays in past matches.
- Teams and players are not deleted in v0.1, because matches point to them. Archiving can come later.
- Editing teams and players needs a connection. Offline, the last loaded list stays readable, the Save buttons are disabled and a notice says "connect to edit teams". Quick match setup (#14 part 2) follows the same rule; scoring stays fully offline through the outbox.
- Server data in the web app goes through TanStack Query; the generated `database.types.ts` types the Supabase client, and CI checks it is current.

## Consequences

- One player record can appear in several squads, so player statistics across teams work without merging records later.
- Picking an existing player for a second team needs a "add from my players" picker; until then the scorer types the name again, creating a second record.
- Online-only setup keeps the outbox for scoring events only, which keeps sync simple. If scorers at grounds without signal need to create teams on the spot, setup must move into the outbox: revisit after the v0.1 field test.
