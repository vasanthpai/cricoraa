# 0023. Deleting an account erases the person and keeps the cricket

- Status: accepted
- Date: 2026-12-21

## Context

v0.2 is the first public release, and there is no way to delete an account. People will ask for it, and India's DPDP Act gives them a right to have their personal data erased. Two things pull against each other: the person's data must go, and a scorecard belongs to everyone who played in the match.

The [admin panel plan](../plans/admin-panel.md) said that someone who runs a tournament or owns a team "hands it over or deletes it first". That can't work today: teams and tournaments can't be deleted, and a tournament can't be handed over. An organizer could never leave.

Teams, players, tournaments, matches and events all need an account ID (`owner_id`, `created_by`). Removing the account's row would remove or block all of them. Emptying those columns isn't safe either: checks such as `created_by <> auth.uid()` don't refuse anyone when `created_by` is empty.

## Decision

**The person is erased. An empty account with only a random ID stays behind, so that the cricket stays whole.**

| What                                                                                         | What happens                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email, name, picture, Google link, sign-ins on every phone                                   | Erased with Supabase's soft delete. Signing up again with the same email makes a new, empty account                                                                                                                                |
| Supabase's sign-in log and half-finished sign-ins                                            | Deleted too: the log keeps the email, even of the deletion itself, and an unfinished sign-in can hold Google's tokens                                                                                                              |
| Profile, and that they confirmed being 18                                                    | Deleted                                                                                                                                                                                                                            |
| Contact name and phone of teams they still own; their own name as a tournament's organizer   | Deleted                                                                                                                                                                                                                            |
| Their player record                                                                          | Unlinked. They choose: **keep my name in the scorecards**, or **replace it with "Former player"** everywhere, including the match's list of corrections, with the nickname, styles and shirt number removed. Runs and wickets stay |
| Players they typed in for others                                                             | Stay while a team or match uses them                                                                                                                                                                                               |
| Teams they own that never played and nobody else has joined, and tournaments without a match | Deleted, with their pictures                                                                                                                                                                                                       |
| Other teams they own                                                                         | Stay with their name. A linked captain goes on managing the squad                                                                                                                                                                  |
| Private quick matches, and private tournaments, where nobody else has an account in them     | Deleted, with their balls                                                                                                                                                                                                          |
| Public matches and tournaments, and private ones with other people in them                   | Stay as they are                                                                                                                                                                                                                   |
| Matches they were to score, open invite links, open requests for help, the scoring phone     | Released or closed                                                                                                                                                                                                                 |
| The copy on the phone they are using                                                         | Deleted                                                                                                                                                                                                                            |

- **Nothing blocks a deletion except balls that aren't sent yet.** Those would be lost for both teams, so the app asks to send them first. An admin account is removed from `platform_admins` first, by hand.
- **The page shows what will happen, by name,** before anything is deleted: teams to hand over (with the link to do it), and tournaments that are still running and would be left without an organizer.
- **It happens at once and can't be undone.** The person types DELETE to confirm. No waiting period: it needs a second system to do the work later, and people expect "delete" to mean delete.
- **How:** a `delete-account` edge function, because only the server may erase a sign-in. It takes the account from the session, never from the request. One database function (`erase_account`) does our part in one transaction, then the pictures go, then the sign-in, then the log. Every step can be repeated, so a failure halfway is finished by trying again. Pictures and log entries that couldn't be removed go with the next deletion.
- **"Events are never deleted" gets one exception:** private matches that nobody else has a part in.

## Consequences

- Anyone can leave at any time, and other teams keep their results and tables.
- A public tournament whose organizer left can't be changed by anyone. **Handing over a tournament** comes in a small PR of its own first, with the same kind of link as for a team, so an organizer can leave it in good hands. They can include the teams they own in it.
- A name can still stand in text that someone typed, such as a tournament's notes or a post. The organizer or an admin removes those when asked.
- Backups keep deleted data until they expire. The Privacy page says so, and a restore must be followed by deleting those accounts again ([runbook](../runbooks/database-restore.md)).
- For up to an hour, a phone that was signed in elsewhere may still show, or save, something: its pass is checked without asking whether the account exists. Scoring does ask, and the phone can't sign in again.
- New tables that point to an account must say what happens to them here. A test creates an account that uses everything, deletes it, and searches the whole database for its email, name and phone number.
