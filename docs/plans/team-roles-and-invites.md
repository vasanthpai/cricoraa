# Plan: team roles, invite links and one team per player

- Status: approved 2026-12-15 with the recommended answers ([ADR 0019](../adr/0019-team-roles-and-player-accounts.md)); PRs 1–4 built
- Date: 2026-12-15
- Issues: #71 team roles, #72 invite links, #73 one team per player, and the fixture scorers promised in the [v0.2 plan](v0.2-league.md) ("assigned scorers arrive with team roles")
- Gate it serves: _one full league finished on the app_ ([roadmap](../roadmap.md)). A real league needs teams that look after their own squads and more than one scorer.

## Why now

Today one account does everything. The organizer creates every team, types every player, enters every squad and scores every match on their own phone. That works for a test league. It doesn't work for a real one with 8 teams playing on two grounds at once.

This plan lets four kinds of people share the work: team owners, captains, players and scorers. The organizer keeps the final say over the tournament.

## What exists today

| Thing                     | Today                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| `teams.owner_id`          | One owner per team. Only they edit the team, its squad and its contacts                         |
| `players.owner_id`        | Whoever typed the player in. Only they edit the record                                          |
| `players.profile_id`      | In the schema since v0.1, never set or used                                                     |
| `team_players.is_captain` | The team's usual captain (a cricket fact, shown as "(c)"). Gives no rights                      |
| `tournament_teams`        | The organizer can only enter teams **they own**                                                 |
| `tournament_players`      | Only the organizer edits tournament squads                                                      |
| `oneTeamPerPlayer`        | A tournament setting, on by default, with a toggle. The database checks it **by player record** |
| Scoring                   | Only the match creator (for fixtures: the organizer), with the scorer lock per phone            |
| `profiles`                | One per account. Each person reads only their own                                               |

## Who can do what (proposed)

| Action                                             | Organizer         | Team owner | Captain | Player (own record) | Fixture scorer  |
| -------------------------------------------------- | ----------------- | ---------- | ------- | ------------------- | --------------- |
| Edit the tournament, fixtures, results, awards     | ✅                |            |         |                     |                 |
| Enter a team in the tournament                     | ✅ (with consent) |            |         |                     |                 |
| Edit the team's tournament squad                   | ✅                | ✅         | ✅      |                     |                 |
| Edit team details, logo, colours                   |                   | ✅         | ✅      |                     |                 |
| Add, edit and remove squad players                 |                   | ✅         | ✅      |                     |                 |
| Make and revoke the squad invite link              |                   | ✅         | ✅      |                     |                 |
| Read team contacts                                 |                   | ✅         | ✅      |                     |                 |
| Choose the captain, hand the team over             |                   | ✅         |         |                     |                 |
| Edit their own name, role, styles; leave the squad |                   |            |         | ✅                  |                 |
| Start a fixture and score it                       | ✅                |            |         |                     | ✅ (that match) |

"Captain" here is the **account linked to the squad's captain**: the player marked (c), once they have joined through an invite. Captain rights aren't a separate setting. Making someone captain gives those rights, and making someone else captain takes them away. See open question 1.

## The pieces

### 1. Invite links (#72)

One `invites` table holds every kind of link:

| Kind         | Made by                  | Who opens it  | What it does                                       | Uses | Lasts (default)      |
| ------------ | ------------------------ | ------------- | -------------------------------------------------- | ---- | -------------------- |
| `squad`      | team owner or captain    | players       | Join the team's squad, or claim an existing record | many | 7 days               |
| `team_owner` | team owner, or organizer | the new owner | Take over the team (hand-over)                     | one  | 2 days               |
| `scorer`     | organizer                | a scorer      | Score one fixture                                  | one  | until the match ends |

- **Links can't be guessed.** Each holds a random 128-bit token (`/join/<token>`). The table stores only a SHA-256 hash of the token, so even a database leak gives no working links.
- **Nothing happens without a tap.** Opening a link shows "Join Eagles?" with the team's logo. "No" does nothing.
- **Sign-in keeps the link.** Someone who isn't signed in goes through Google sign-in and comes back to the same `/join/<token>` page.
- **First time only, a short profile:** name and role (batter, bowler, all-rounder, keeper). This creates their player record.
- **"Are you one of these?"** If the squad has players with no account yet, the page lists them. Picking one links that record (`players.profile_id`), so the player keeps every ball they've already played. "None of these" creates a new record.
- **Mistakes can be undone.** The owner or captain sees who joined and who claimed which record, and can unlink a wrong claim. The ball-by-ball record never changes. Only the link to the account goes.
- **Expired or revoked links** say so, with the team's name, so the player knows whom to ask.
- **Database:** functions `create_invite`, `revoke_invite`, `invite_preview(token)` and `accept_invite(token, player?)`. They are security definer and check everything. Clients never write to `invites` directly. There are pgTAP tests for each path.

### 2. Team roles (#71)

- `is_team_manager(team)`: true for the team owner, or the account linked to the squad's captain. Policies on `teams`, `team_players`, `team_contacts`, the `images` bucket and the squad invite use it instead of `owner_id = auth.uid()`.
- **Player records:** the record's owner, or a manager of a squad it's in, edits it until the player claims it. After that, only the player edits their name, role and styles. The team still sets jersey numbers and the captain.
- **Hand-over:** the owner makes a `team_owner` link, and whoever accepts becomes `teams.owner_id`. The old owner keeps nothing unless they're also in the squad. This is how an organizer who typed in all 8 teams gives each one to its real owner.
- **Tournament squads:** the organizer and the team's managers edit them. The organizer can mark squads final; after that only the organizer can change them. Every change is still checked by the existing trigger.
- **Entering a team someone else owns:** the organizer can't add a stranger's team on their own. They send the team owner an "enter your team" request, and the team owner accepts it. For v0.2, the simpler route is enough: the organizer creates the teams and hands them over. See open question 2.
- **"My teams"** lists the teams I own, the teams I captain and the teams I play for.

### 3. One team per player (#73)

The setting and the check by player record already exist. The missing parts:

- **For players with accounts:** the trigger also refuses a player whose account is already linked to a player record in another team's squad in the same tournament. Message: "Asha already plays for Eagles in this tournament."
- **For players without accounts:** a warning, never a refusal. When names match after normalising (case, spaces, dots), the screen says "Asha R. is also in Tigers' squad. Same person?" The organizer decides.
- **Auction (v0.3):** sales go through the same trigger, so the rule holds there with no extra work.
- Documented in rules-engine.md under Tournament rules.

### 4. Fixture scorers

- The organizer sends a `scorer` link for a fixture. Whoever accepts becomes the match's `assigned_scorer_id` (the lock holder stays in `scorer_id`). They can start that fixture (toss and XIs) and score it with the usual scorer lock. They can do nothing else in the tournament.
- The organizer can still score, take the lock over, or send the link to someone else. The existing take-over flow decides who holds the phone.
- `start_fixture`, `take_scorer_lock` and `release_scorer_lock` accept the assigned scorer as well as the creator. `submit-events` is unchanged, because it already checks whoever holds the lock.

## Privacy and under-18 players

- **Accounts are for players aged 18 or over in v0.2.** The join page asks "Are you 18 or older?". Under "No" it says the team owner will add them by name instead. India's DPDP Act treats under-18s as children whose data needs verifiable parental consent. We don't build that until there's a real need (clubs and academies, v1.x).
- Hand-typed under-18 players stay exactly as today: a name in a squad and their stats, with no account, no photo and no contact.
- A player's account and email are never shown to other players. Team managers see only the player's name and that it's linked to an account.
- A player can leave a squad and unlink their account at any time. Their past balls stay in the scorecards under the recorded name (events are never deleted).

## Order of work (each one PR, each merged before the next)

| #   | PR                                                                                                                                         | Needs approval     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| 1   | `feat(db)` + `feat(web)`: invite links for squads: `invites`, join page, first-time profile, claim a record, unlink; pgTAP and e2e         | yes (DB, >5 files) |
| 2   | `feat(db)` + `feat(web)`: team roles: `is_team_manager`, captain rights, hand-over link, tournament squads by team managers, "My teams"    | yes (DB, >5 files) |
| 3   | `feat(db)` + `feat(web)`: one team per player by account, name warnings, rules-engine.md                                                   | yes (DB)           |
| 4   | `feat(db)` + `feat(web)`: fixture scorers: scorer link, `start_fixture` and the scorer lock for the assigned scorer; e2e with two accounts | yes (DB, >5 files) |

Each PR updates data-model.md and the roadmap. An ADR records the roles model once the plan is approved.

**Testing with two people:** the e2e tests sign in two accounts in two browser contexts (the owner and the player, or the organizer and the scorer). The local test sign-in already makes any number of accounts.

## Decisions on the open questions (approved 2026-12-15)

All five recommended answers were approved.

1. **Captain rights: derived or a separate setting?**
   - _Recommended:_ derived from the squad captain, as above. There's one thing to set, and it matches how teams think about it.
   - The alternative is a `team_members` table with any number of helpers (a manager who doesn't play, a vice-captain). It's more flexible, but more to explain. We can add it later without breaking anything.
2. **How a team someone else owns enters a tournament.**
   - _Recommended for v0.2:_ the organizer creates the teams, then hands each one over. This is what organizers do today on paper.
   - The "enter your team" request is for v0.4 with registration and fees. Teams pay to enter there, so it belongs with that work.
3. **Can a captain edit the tournament squad after the organizer marks squads final?** _Recommended:_ no. Only the organizer can, so late changes stay visible to one person.
4. **Accounts for under-18 players:** _Recommended:_ not in v0.2, as above.
5. **Fixture scorers in this plan or later?** _Recommended:_ in this plan (PR 4). Without them the organizer must be at every ground, which makes the v0.2 gate hard to meet.
