# 0019. Link players to accounts through invite links, and derive captain rights from the squad

- Status: accepted
- Date: 2026-12-15

## Context

Until v0.2 one account did everything: it created every team, typed every player and scored every match. A real league has 8 teams, each with an owner who wants to look after their own squad, and players who want their runs and wickets to follow them. `players.profile_id` had been in the schema since v0.1 but was never set. ADR 0013 asked for under-18 privacy to be designed before players get accounts. The [plan](../plans/team-roles-and-invites.md) was approved on 2026-12-15 with its recommended answers.

## Decision

- **Players get accounts through invite links.** A team shares one link. A player signs in from it and either claims a record the team already typed in (keeping its stats) or joins with a new one. Links carry 128 random bits; only a SHA-256 hash is stored. One link works per team at a time, for at most 30 days (7 by default), and the team can stop it.
- **Clients never link an account to a record.** `players.profile_id` and `owner_id` change only in security-definer functions (`accept_squad_invite`, `unlink_player`). Column privileges stop a direct update.
- **A claimed record belongs to the player.** Only they edit its name, role and styles. The team that typed it in can unlink a wrong claim, and the record and its balls stay. Anyone can be taken out of a squad by the team, and a player can leave on their own.
- **One record per person where possible.** A player who already has a record joins a second team with it, instead of a new one, so their stats aren't split.
- **Accounts are for players aged 18 or over in v0.2.** India's DPDP Act treats under-18s as children whose data needs verifiable parental consent. Younger players stay as names their team types in, with no account, no photo and no contact. The confirmation is recorded in `profiles.adult_confirmed_at`.
- **Captain rights follow the squad captain** (PR 2 of the plan): the account linked to the player marked captain manages the squad with the owner. There is no separate list of helpers yet.
- **Teams reach other owners by hand-over** (PR 2): the organizer creates the teams and sends each owner a hand-over link. Teams entering a tournament on their own come with registration in v0.4.

## Consequences

- An organizer types names once; players fix their own details, and their stats carry across teams and tournaments (player pages, #74, group them by account).
- Someone with the link could claim the wrong name. The team sees "Joined" on every claimed row and can unlink it.
- A lost link can't be shown again; the team makes a new one, which stops the old.
- `invites.kind` allows only `squad` for now; the hand-over and fixture-scorer kinds widen the check in later migrations.
- A fixture scorer is kept in `matches.assigned_scorer_id`, apart from the lock holder in `scorer_id`, so a lock hand-over between phones never changes who may score. Taking scoring back clears both.
- Clubs and academies (v1.x) will need parental consent before children get accounts.
