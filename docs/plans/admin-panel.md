# Plan: admin panel v1

- Status: approved 2026-12-18 with the recommended answers ([ADR 0021](../adr/0021-platform-admins.md)); PRs 1 to 4 built
- Date: 2026-12-18
- Issue: #75. The blog (#81) is written in the admin panel but gets its own plan
- Gate it serves: v0.2 is the first public release ([roadmap](../roadmap.md)). Once strangers use the app, we need to see that it works, help a scorer who is stuck, and take down a page that shouldn't be public

## Why now

Today the only ways to know how Cricoraa is doing are the Supabase, Sentry and PostHog dashboards, and Studio for changing data by hand. That has three problems:

- **Nobody sees the whole picture.** "Is tonight's match fine?" takes three logins.
- **Studio can change anything.** One wrong edit in production can damage a real match, and nothing records who did it.
- **A stuck match is slow to fix.** The [stuck-sync runbook](../runbooks/stuck-sync.md) means reading function logs. The rebuild script promised in the [restore runbook](../runbooks/database-restore.md) doesn't exist yet.

## What exists today

| Thing            | Today                                                                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admin role       | None                                                                                                                                                           |
| Refused balls    | The phone shows them and reports to Sentry and PostHog. Our server only writes a log line at most, so we can't list them                                       |
| `format_presets` | The table exists, but **the app never reads it**. Presets come from `packages/schema/src/presets.ts`. Production isn't seeded, so the table can be empty there |
| Cities           | Not recorded anywhere. `ground` is free text                                                                                                                   |
| Taking down      | Not possible in the app. Only the organizer can make a tournament private                                                                                      |

## What it looks like

`/admin`, opened from the Account page and from the top menu on a computer. Only admins see the link. It is built for a computer first, but the health page must also read well on a phone, because that is where you are when something breaks. It loads separately, so scorers never download it.

| Tab               | Question it answers                              | In short                                                                         |
| ----------------- | ------------------------------------------------ | -------------------------------------------------------------------------------- |
| **Overview**      | Is it growing?                                   | Numbers for today, 7 and 30 days, a matches-per-day chart, formats used          |
| **System health** | Is anything broken right now?                    | One line per check, green, amber or red, with what to do about it                |
| **Matches**       | A scorer called. What is wrong with their match? | Find a match, see its sync state, check it against the engine, rebuild its score |
| **Pages**         | Should this be public?                           | Find a public tournament or match, hide it, show it again                        |
| **Promotion**     | What can I post this week?                       | Totals and highlights from public matches, ready to copy                         |

### Overview

- Matches created, started and finished; balls bowled; tournaments running; new accounts; active scorers (accounts that had a ball accepted).
- Matches per day for 30 days, by the day in India. Formats used ("5 overs, 6 a side"), which also shows which presets matter.
- Each number shows the change from the period before. Counts only, no list of users.

### System health

| Check              | Red or amber when                                                             | Comes from                 |
| ------------------ | ----------------------------------------------------------------------------- | -------------------------- |
| Quiet live matches | A match is live but no ball has arrived for 30 minutes                        | Our database               |
| Refused balls      | `submit-events` refused balls in the last 24 hours, by reason, with the match | New table `sync_refusals`  |
| Scores behind      | A snapshot's `last_seq` isn't the last event's `seq`                          | Our database               |
| Database size      | Over 70% (amber) or 90% (red) of the plan's limit                             | Our database               |
| New errors         | Sentry has unresolved errors from the last 24 hours                           | Sentry, through our server |
| Version            | Shown only: the app version running, and the last migration applied           | The build and our database |

PostHog and the Supabase dashboard are links, not copies. A quiet match isn't always a fault (rain, tea, a phone without signal), so the page says "quiet", not "broken".

**What this page can't do:** tell you the site is down. If it is down, this page is down too. For that we need a check from outside. PR 6 adds a scheduled GitHub workflow that opens the production site and the API and fails if either doesn't answer; GitHub emails you when it fails. Scheduled workflows can start late, so this catches an outage in minutes to an hour, not seconds.

### Matches

- Find a match by its ID or link, or pick it from the health page.
- See: status, teams (public matches only), last ball received, number of events, the lock and when it expires, recent refusals.
- **Check:** replays the stored events with the engine and compares the result with the snapshot. Changes nothing.
- **Rebuild the score:** replays and writes the snapshot again. Events are never touched, so this is always safe to repeat.
- **Free the scorer lock:** lets the right phone take over.
- **Fix this match:** see the next section.

### Fixing a match

The admin can help with **any mistake in a match**, but not secretly and not by editing the database. Two rival teams have to trust that nobody quietly changed a score, so "total control" stops at four lines:

1. **The people in the match come first.** If the scorer or organizer can fix it, the app should let them. Support is for when they can't.
2. **A fix is a new event**, the same `correction` the scorer uses. The engine checks it, the old balls stay in the log, and it can be undone. Events are never deleted.
3. **Everyone can see it.** The match's Info tab says "Corrected by Cricoraa support", with the date and the reason.
4. **Only when asked.** The organizer or scorer taps "Get help" on the match, which opens it to support for 24 hours. This is also the only way an admin sees the teams and score of a private match.

| Mistake                                         | Organizer or scorer                                                                                     | Admin, when asked                                                                                     |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Wrong runs, extra, wicket, batter or bowler     | Works today: Undo, or edit the ball                                                                     | The same edit, on their behalf                                                                        |
| Wrong toss, before the first ball               | **Missing today.** To build: "Change toss"                                                              | The same                                                                                              |
| Wrong toss, after balls were scored             | To build: allowed if the team that batted first stays the same                                          | The same                                                                                              |
| The wrong team was scored as batting first      | Those balls name the wrong players, so nothing can repair them. Undo to the start, then change the toss | The same, with the scorer                                                                             |
| Wrong player in the XI                          | Works today: swap a player who hasn't batted, bowled or fielded yet                                     | Also one who has: their balls move to the right one ([ADR 0022](../adr/0022-replace-player-event.md)) |
| Wrong result without play (walkover, abandoned) | Works today: undo it on the tournament page                                                             | The same                                                                                              |
| Balls stuck on a phone                          | The app keeps trying                                                                                    | Check, Rebuild, Free the lock                                                                         |
| Wrong sale or price in an auction (v0.3)        | The auctioneer undoes or corrects the sale                                                              | The same, with the same rules                                                                         |

- **During a live match** the admin first takes the scorer lock, like any other phone. The scorer's phone then shows that scoring moved, and takes the server's version when it continues. Two people never write at the same time.
- **After a finished match** a fix can change the table and who goes through. The admin sees this before saving. If the next round has already started, its teams don't change by themselves; the organizer decides.
- **The auction** gets this from the start: its plan will store sales as events, with undo and corrections, so support works the same way.

**What an admin can never do:** delete a ball, change a score without a trace, sign in as someone else, or read emails and phone numbers.

### Pages

- Hide a public tournament or match, with a reason. Viewers get "This page isn't available". The owner still sees it, with a note that it was hidden, and can contact us. Nothing is deleted, and it can be shown again.
- A "Report this page" link on public pages opens an email to us. A report form comes later, if there are enough reports to need one.

### Promotion

- Totals: matches, balls, runs, sixes and wickets, all time and this month.
- Highlights: highest total, highest score, best bowling and the busiest tournaments.
- **Only public matches count here**, and hidden ones don't.
- A button copies the text, without names unless you add them on purpose.

## Who is an admin

- A new table, `platform_admins`, with one row per admin account. **Nobody can become an admin through the app.** You add yourself once with one line of SQL in the Supabase dashboard, for staging and for production.
- `is_platform_admin()` is checked **in the database and in the edge function**. Hiding the menu link is only tidiness, not protection.
- The table has RLS and no client access at all. Being an organizer or a captain gives no admin rights.
- Every admin action that changes something writes a row to `admin_actions`: who, what, which match or page, the reason, when. Rows can't be changed or removed through the app.
- Your Google account is the key to all this, so turn on 2-step verification for it. A second factor inside Cricoraa can wait until there is a second admin.

## Privacy

An admin panel is where a privacy promise is easiest to break, so the limits are in the database, not in good intentions.

- **No list of users, no emails, no phone numbers.** `team_contacts` stays closed to admins.
- **Private matches:** the admin sees the ID, status, times and event count. Not the teams, players or score, unless the organizer or scorer asked for help in the last 24 hours. Check and Rebuild run on the server and answer only "matches" or "differs at ball 43".
- **Figures are counts.** The database functions return totals, not rows.
- **What may be published:** totals, and facts already visible on a public page. Before naming a tournament or a player in a post, ask the organizer. Never name anyone who may be under 18.
- The Privacy page gets two sentences: that we keep refused syncs, and that we can hide a public page and see technical details of a match to fix it.
- `sync_refusals` holds the match, the reason, the event number and the time. Not the ball, and not the person. Rows older than 30 days are removed.

## How it is built

- **Reading:** security definer functions that check `is_platform_admin()` first: `admin_overview(days)`, `admin_health()`, `admin_match(id)`, `admin_highlights()`. No new read policies on existing tables, so a mistake here can't open data to other users.
- **Writing:** an `admin` edge function for Check and Rebuild (it needs the engine) and for asking Sentry. `admin_hide_page`, `admin_show_page` and `admin_free_lock` are database functions.
- **Fixes:** a row in `support_requests`, made only by the match's organizer or scorer, is checked on the server for every fix (not a column on `matches`, which is public). The admin gives a reason first, then uses the same scoring screen, lock, checks and transaction as a scorer. What they save is counted in `support_fixes` by the database, so it can't stay hidden.
- **Toss and XI:** `change_toss` and `swap_player` are database functions for the organizer and the assigned scorer. Each change is recorded with the old value, because these live on the match and not in the event log.
- **Secrets:** a read-only Sentry token, kept only in Supabase's function secrets. You set it yourself; it never goes in the repo, the browser or a chat. Without it, the Sentry line says "not connected" and everything else works.
- **Hidden pages:** a row in `hidden_pages` (not columns on `tournaments`: an organizer may update those and could undo it), checked by `can_read_match` and `can_read_tournament`. Every table that follows those functions is covered, and so is the link preview. Hiding a tournament hides its matches too.
- **Cost:** the overview counts rows when opened. That is fine for thousands of matches. If it becomes slow, a nightly summary table comes next, not before.
- Super admin, support staff and editor roles are not built. `platform_admins` can gain a `role` column when the blog or a helper needs one.

## Order of work (each one PR, each merged before the next)

| #   | PR                                                                                                                                               | Needs approval |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| 1   | `feat(db)` + `feat(web)`: admin role, `/admin`, Overview; pgTAP that everyone else is refused                                                    | yes (DB)       |
| 2   | `feat(db)` + `feat(web)`: change the toss and swap a player in the XI, for the organizer and the scorer. Helps everyone, so it comes early       | yes (DB)       |
| 3   | `feat(db)` + `feat(functions)`: `sync_refusals`, System health from our own data, Matches with Check, Rebuild and Free the lock, `admin_actions` | yes (DB)       |
| 4   | `feat(db)` + `feat(functions)`: "Get help", Fix this match, "Corrected by Cricoraa support"                                                      | yes (DB)       |
| 4b  | `feat(db)` + `feat(functions)`: move a player's balls to the right player, with the XI, in one step                                              | yes (DB)       |
| 5   | `feat(db)` + `feat(web)`: hide and show public pages, "Report this page", Privacy page                                                           | yes (DB)       |
| 6   | `feat(web)` + `ci`: Promotion, the Sentry line, the outside check of the site                                                                    | yes (a secret) |

Each PR updates data-model.md and the runbooks it replaces. [ADR 0021](../adr/0021-platform-admins.md) records the admin role.

**Tests:** for every admin function, pgTAP checks that a signed-out visitor, an ordinary user and an organizer are all refused. Rebuild is tested by damaging a snapshot and getting the same score back. Playwright signs in an admin and a non-admin.

## Not in v1

- **Editing format presets.** See question 1.
- **Cities.** See question 2.
- **Blocking accounts, reading users, sending messages.** No need yet, and each one adds risk.
- **Revenue.** Comes with billing (v1.0).

## Gaps found while planning

All three are on the [roadmap](../roadmap.md) and should be done before v0.2 is released.

1. **The toss and the XIs can't be changed once a match is created.** Not by the scorer and not by the organizer.
   - _Recommended:_ PR 2 of this plan.
2. **There is no way to delete your account in the app.** People will ask for it once the app is public, and privacy law expects an answer.
   - _Recommended:_ a "Delete my account" button on the Account page, with its own ADR and PR. It removes the sign-in, the profile and the contacts they entered, and unlinks their player record. Balls stay in the scorecards, as the Privacy page already says. Someone who runs a tournament or owns a team hands it over or deletes it first.
3. **Production backups are manual:** a weekly export by hand, on the free plan.
   - _Recommended:_ move production to Supabase's paid plan, which has daily backups, **before the first real tournament**, and practise one restore. [environments.md](../environments.md) already says to move then. Until then, keep the weekly export.
   - Not recommended: exports made by GitHub Actions. They would put real people's data next to the code.
   - _Later (2026-12-24):_ a nightly copy by GitHub Actions came first after all, locked with the owner's key so the file next to the code can't be read; the paid plan still comes before the first real tournament ([ADR 0027](../adr/0027-nightly-locked-backups.md)).

## Decisions (approved 2026-12-18)

1. **Managing presets from the panel (asked for in #75):** not in v1. Presets live in code with tests, and a wrong one would break every new match. The Overview shows which formats people use, and adding a preset stays a small PR.
2. **Cities (asked for in #75):** not now. We don't record them, and guessing from a ground's name would often be wrong. An optional city comes with registration (v0.4).
3. **Private matches:** technical details only, unless help was asked for.
4. **Sentry:** the count in the panel, the details by link.
5. **Hiding public pages:** in v1.
6. **An admin fixes a match only when asked:** "Get help", 24 hours. It protects the admin too: when a team claims a score was changed for a rival, the record shows who asked, who did it and why.
7. **Everyone who can see the match sees a support fix.** A hidden fix looks worse than a visible one when it is found.
