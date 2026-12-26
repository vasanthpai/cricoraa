# Plan: lists, squads and speed

- Status: approved 2026-12-25. Everything here comes before v0.2 goes public
- Date: 2026-12-25
- Gate it serves: v0.2 is the first public release ([roadmap](../roadmap.md)). Strangers will open the app on cheap phones, organizers will run the first real tournament, and the admin will look after it

## Why now

Five gaps showed up while trying the app:

- **Every page downloads the whole app first.** The main script is about 350 KB compressed (1.2 MB unpacked), even for the public home page. On a cheap phone on 4G that is a 3–5 second wait. Nothing measures speed, so it can only get worse.
- **Matches have no page of their own.** Home shows a few; there is no full list, no search and no public list. The roadmap item "public matches on the home page" needs the same list.
- **Lists don't scale.** The tournaments list has no pages, filters or sort. The admin finds a match only by pasting its ID.
- **Squads only grow.** Removing a player from a team squad deletes the row, so the team page forgets them. Keeping everyone makes the XI and tournament pickers long.
- **Picking an XI is one tap per player**, before every match.

## What exists today

| Thing             | Today                                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Team squads       | `team_players` is the team's pool; `tournament_players` is a squad per tournament, picked from it. Removing from the pool keeps old tournament squads and all stats |
| Menu              | Home, Tournaments, Teams, Account                                                                                                                                   |
| Admin matches     | Paste a link or ID, then repair actions                                                                                                                             |
| Pages loaded late | Admin and blog only                                                                                                                                                 |
| Health            | Uptime check every 30 minutes, Sentry, PostHog, the admin Health tab, the nightly robot, nightly backups                                                            |

Same team, changing players, needs no new team: the owner keeps one team with its name, logo and history, and picks a squad for each tournament.

## The pieces, in order

One PR each.

| #   | PR                                                                | What it does                                                                                                                                                                                                                                                                                                                                                              |
| --- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `perf(web)`: load each page's code when it is opened              | Pages load on demand; the scorer keeps working offline (the service worker still stores every page). A size budget fails a PR that grows the first download past its limit, and Lighthouse CI scores the home, live match and tournament pages on every PR. Targets are set from the first measurements                                                                   |
| 2   | `feat(web)`: Matches page and the home page's live section        | **Matches** in the menu (Home, Matches, Tournaments, Teams, Account). Tabs "Yours" and "All public"; signed out, public only. Filters: live, finished, not started; format; search by team or player. Sort newest or oldest. "Load more", 20 at a time, from a database function that reads only what visitors may see. Home's "Live right now" and recent results use it |
| 3   | `feat(web)`: filters, sort and "Load more" on Tournaments         | Filters: upcoming, live, finished; yours or all public; search by name. Sort by start date or newest created. Also splits the organizer's screens out of the public tournament page (127 KB of its code today), and puts its Lighthouse speed target back to 80                                                                                                           |
| 4   | `feat(web)`: admin match list and Tournaments tab                 | Matches tab: a table of every match with page numbers (admin is a computer screen), filters for status and stuck (a held scorer lock, a refused ball), search by team, tournament or ID; a row opens today's repair actions. New Tournaments tab: every tournament with search, status and owner                                                                          |
| 5   | `feat(db)` + `feat(web)`: past players and copying the last squad | `team_players.left_at` (added, nothing removed). "Move to past players" and "Bring back" on the team page. Pickers show only the current squad. When a team enters a tournament, "Start from last tournament's squad". The auction (v0.3) will add bought players to the team and the tournament squad                                                                    |
| 6   | `feat(web)`: same XI as last match, select all, clear             | **Same XI as last match** (with its captain and keeper) when the team has played; **Select all** only when the squad has exactly enough players; **Clear** when anyone is picked. Quick matches and fixtures                                                                                                                                                              |
| 7   | `feat(ci)` + `feat(web)`: health checks                           | Real-phone speed (web-vitals to PostHog); accessibility with axe in the Playwright tests; memory use measured in the nightly robot, failing on growth during a long match; Supabase's database advisors in a weekly job. Then, once, a load test of many matches scored at once against staging (k6), before the first big tournament                                     |

## Decisions

- **"Load more" for the public and the user's own lists, page numbers for admin.** It is easier with a thumb, and it stays fast as the lists grow.
- **Nothing is deleted from squads.** A player who leaves becomes a past player; old matches and stats stay.
- **"Select all" doesn't pick more than the XI.** It shows only when the squad has exactly enough players. "Same XI as last match" is the everyday shortcut.
- **Speed first.** The new list pages add code, so measuring starts before them.
- **All tools are free.** Lighthouse CI, axe, web-vitals, k6 and the Supabase advisors cost nothing, so this fits no spending before v1.0.
