# 0028. Roles are hats: rights come from what you own or were given, and one person can wear several

- Status: accepted
- Date: 2026-12-27

## Context

In local cricket the same person often organizes the tournament, captains a team, opens the batting and scores the next match. The app grew these rights one at a time: tournament owners (ADR 0016), team owners and captains (ADR 0019), fixture scorers, support fixes by admins (ADR 0021), and hand-over links for teams and tournaments (ADR 0023). The [growth plan](../plans/growth-and-earning.md#roles) asked for them to be written down in one place before v0.2 goes public, and before the auction (v0.3) adds more.

## Decision

**A role is a hat, not a kind of account.** Nobody picks "I am an organizer" at sign-up. Every right comes from a row that ties the account to one thing, and the database checks that row:

| Hat            | Comes from                                                           | Gives                                                                     |
| -------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| User           | Signing in                                                           | Quick matches and teams of their own; reading public pages                |
| Player         | `players.profile_id`, set only by accepting a squad invite           | Editing their own record's name, role and styles; leaving a squad         |
| Team owner     | `teams.owner_id` (made by them, or moved by a hand-over link)        | The squad, invite links, captain, tournament squads until the final       |
| Captain        | The squad's captain row, linked to their account (`is_team_manager`) | Managing the squad with the owner                                         |
| Organizer      | `tournaments.owner_id` (`owns_tournament`)                           | Their tournament only: structure, fixtures, results, scorer links         |
| Match scorer   | `matches.created_by` or `matches.assigned_scorer_id` (a scorer link) | Scoring that match, through the same lock and engine checks as everyone   |
| Platform admin | A row in `platform_admins`, added by hand in Supabase (ADR 0021)     | Counts and hiding pages; fixing a match only while its "Get help" is open |

**Hats add up, and no hat implies another.**

- One account can be an organizer in tournament A, a team owner and captain in tournament B, and a player in both.
- Organizing a tournament gives no rights over a team someone else owns, even in that tournament. Owning a team gives none over the tournament it plays in.
- Being an admin gives no organizer, team or scorer rights, and doesn't open private matches. Organizer and captain rights give nothing in the admin panel.

**Grassroots overlaps are allowed and made visible, not forbidden.**

- An organizer may play in their own tournament, and a scorer may play in the match they score. Local cricket has nobody else to do it.
- What keeps this fair is the record. Scores change only through events the engine checks. Corrections are new events that say who made them. Toss changes, XI swaps and support fixes are logged. The change history on the match page (v0.2.x) shows all of it in plain words.
- One person has one player record where possible (ADR 0019), and the tournament rule "a player plays for one team only" (on by default) checks it by record and by account.

**One owner per thing in v0.2.** A tournament has one organizer and a team has one owner. A captain is the only helper. Ownership moves only by a hand-over link the owner sends. Co-organizers, a scorer pool for a whole tournament and the auction's hats (auctioneer, a team's bidder, v0.3) come later as a members table with a `role` column per tournament or team. That table also follows these rules: rights come from its rows, checked in security-definer functions.

**The app shows what you have.** Menus and lists show the hats an account already wears (its tournaments, teams, matches to score), never a role choice.

## Consequences

- A new hat is a new row and a check in the database, never a flag on the profile. A bug in the app's menus can't give anyone rights.
- Nobody has to understand roles to start: signing in and creating a match is enough. Rights arrive with the links people are sent.
- Fairness depends on the record being complete and easy to read. That makes the change history on the match page important before tournaments with strangers, not a nice extra.
- An organizer who can't be reached blocks their tournament. Until co-organizers exist, the way out is a hand-over link, or support through "Get help" for a stuck match.
- The members table for v0.3 needs its own plan: who adds members, what each role may do, and how it shows in the change history.
