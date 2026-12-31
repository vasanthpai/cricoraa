# Rules engine: formats, rules and results

Every match is played under a **Playing Conditions** object (`packages/schema/src/playing-conditions.ts`): versioned JSON, set as a tournament default and snapshotted onto each match at the toss. The engine reads every rule from it; nothing is hard-coded.

## Catalogue layers

| Layer                  | Managed by        | Example                                  | Available                            |
| ---------------------- | ----------------- | ---------------------------------------- | ------------------------------------ |
| System presets         | Platform admin    | T10, T20, T8 tennis-ball, box 6-a-side   | Code + seed now; admin panel in v0.2 |
| Organization templates | Organizer         | "Our Sunday League rules"                | v0.3                                 |
| Tournament settings    | Organizer         | Picks a template, overrides single rules | v0.2                                 |
| Match snapshot         | Automatic at toss | Exact rules the match used               | v0.1                                 |

Any **combination** of supported options needs no code. A new **kind** of rule needs a rule module (use the `add-rule-module` skill), after which it appears as an option.

## Supported settings

| Setting                                        | Values                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `oversPerInnings`                              | 1–50, or `null` for unlimited                                                                                                                                                                                                                                                                 |
| `ballsPerOver`                                 | 1–10 (default 6)                                                                                                                                                                                                                                                                              |
| `playersPerSide`                               | 2–11                                                                                                                                                                                                                                                                                          |
| `maxOversPerBowler`                            | number or `null`                                                                                                                                                                                                                                                                              |
| `partOverCountsAsOver`                         | for the over limit, a bowler who bowls part of an over (hurt or replaced, or finishing one) has used a whole over (default yes, as most playing conditions say). Off: balls count, and a bowler may start or finish an over only if its balls fit the limit                                   |
| `bowlersAllowedMore`                           | local rule: `[{ bowlers, maxOvers }]`, a few bowlers may bowl more than `maxOversPerBowler`, first come first served (5 overs "2+1+1+1" = 1 each, `[{ bowlers: 1, maxOvers: 2 }]`). Overs count as `partOverCountsAsOver` says; limits scale with rain like `maxOversPerBowler`. Default `[]` |
| `extras.wideRuns`, `extras.noBallRuns`         | 0, 1 or 2                                                                                                                                                                                                                                                                                     |
| `extras.wideRebowled`, `extras.noBallRebowled` | if false, the delivery counts as a ball                                                                                                                                                                                                                                                       |
| `extras.freeHitOnNoBall`                       | free hit after a no-ball                                                                                                                                                                                                                                                                      |
| `lastManStanding`                              | last batter may bat alone                                                                                                                                                                                                                                                                     |
| `newBatterFacesNextBall`                       | local rule: every incoming batter faces the next ball (off = Laws: new batter takes the end where the wicket fell)                                                                                                                                                                            |
| `retirement.retireAtRuns`                      | compulsory retirement (not out) at N runs                                                                                                                                                                                                                                                     |
| `retirement.retiredHurtCanReturn`              | retired-hurt batter may return                                                                                                                                                                                                                                                                |
| `powerplays`                                   | phases for statistics and the Phases chart: several powerplays are the phases; with one, the overs after it are the middle and the last quarter (rounded up) the death; with none, early overs and the death                                                                                  |
| `superOverOnTie`                               | a tied match goes to a super over                                                                                                                                                                                                                                                             |
| `superOver.wickets`, `superOver.overs`         | super-over innings ends after N wickets (default 2) or its overs (default 1)                                                                                                                                                                                                                  |
| `superOver.ifTiedAgain`                        | `repeat` (default), `tie` or `boundaryCount`                                                                                                                                                                                                                                                  |
| `superOver.maxSuperOvers`                      | with `repeat`: cap before calling it a tie (`null` = none)                                                                                                                                                                                                                                    |
| `superOver.sameBowlerAgain`                    | bowler of a super over may bowl the next one for that side (default no)                                                                                                                                                                                                                       |
| `tieDecidedBy`                                 | `rules` (default: the settings above decide) or `scorer`: a tie waits for the scorer's `tieDecision` (super over, tie or coin toss) ([ADR 0030](adr/0030-the-scorer-settles-a-tie.md))                                                                                                        |

## Supported deliveries

Runs 0–8 off the bat, and up to 8 byes, leg byes or wide runs (four run plus four overthrows, Law 19.8; overthrow runs are never a boundary); boundaries; wides with runs; no-balls with bat runs, or with byes or leg byes (`noBallRunsKind`; only the penalty counts as a no-ball extra and is charged to the bowler, the rest is recorded as byes or leg byes, per Laws 18 and 21; a missing kind means byes); byes; leg byes; dismissals: bowled, caught, LBW, run out (either end, after completed runs), stumped, hit wicket, obstructing the field, hit the ball twice. Run outs and obstructing the field record whether the batters had crossed (`wicket.crossed`); if so they change ends before the dismissed batter leaves, so the incoming batter takes the end where the wicket was broken (Law 38.2). Validity is enforced: only run out, obstructing and hit-twice on no-balls and free hits; only stumped, run out, hit wicket and obstructing on wides; no runs when caught. Timed out is rejected on a delivery (planned as its own event).

## Bowler changes

A `bowlerChange` at the start of an over picks its bowler. One during an over replaces a bowler who is hurt or suspended, and the replacement finishes the over (Law 17.8). Each ball counts for the bowler who bowled it. No bowler may bowl two overs in a row, or parts of them (Law 17.6): everyone who bowled in the last over is barred from the whole of this one (`consecutiveOvers`), and everyone who bowled in this over is barred from the next. A bowler picked and changed before bowling a ball is not barred. The over limit applies to a replacement as well: a bowler who has bowled all their overs can't finish someone else's (`bowlerOverLimit`). By default each over a bowler bowls in, even partly, uses one of their overs (`partOverCountsAsOver`), so with 1 over each a bowler who bowled 3 balls of an over can't bowl again and never ends on 1.3 overs. The innings keeps `oversBowledIn` per bowler for this. The innings keeps both lists (`thisOverBowlerIds`, `previousOverBowlerIds`); a state from before they existed falls back to `previousOverBowlerId`.

## Undo and corrections

`undo` reverses the latest step. `correction { from, events }` fixes an earlier event without undoing everything after it: the effective events from position `from` (0-based, after earlier undos and corrections) are replaced by `events`, which are the corrected event followed by the rest of the match, repaired. The replaced events stay in the log, and an `undo` straight after a correction brings them back. A correction is accepted only if the whole match still replays; `from` past the end is `correctionOutOfRange`.

Balls record what the scorer saw: `strikerId`, `nonStrikerId` and `bowlerId`. Bowler changes record `overStart` (a new over, or a mid-over replacement). All are optional, so older events still replay, but the app always sends them. Replay rejects a ball or bowler change that disagrees with the engine (`strikerMismatch`, `nonStrikerMismatch`, `bowlerMismatch`, `overStartMismatch`). This means a correction that changes the strike (2 runs → 1), the wickets (not out ↔ out) or where an over ends (legal ↔ wide) can't silently move later balls to another player. The app has to repair the tail first, asking the scorer what it can't know. See [ADR 0009](adr/0009-corrections-with-recorded-names.md).

How the app repairs the tail (`apps/web/src/features/scoring/edit-ball.ts`). Later balls keep their runs, extras and wickets; only who faced and who bowled them can move:

| The edit                                                   | Repair                                                                                                                                                       |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Same batters at the same ends (4 → 6, runs → leg byes)     | None; the later balls replay unchanged.                                                                                                                      |
| The batters end up at the other ends                       | Asks "Who faced the next ball?" **Follow the change** gives later balls to the batter now on strike; **as scored** adds a `swapStrike` before the next ball. |
| Adds a wicket                                              | Asks who came in; the dismissed batter's later balls go to them.                                                                                             |
| Removes a wicket                                           | Drops the replacement's `batterIn`; their later balls go back to the batter who stayed in.                                                                   |
| Moves the end of an over (legal ↔ wide/no-ball, or remove) | Moves each bowler change to the new end of the over; asks who bowled an over that has no bowler change.                                                      |
| Ends the innings or match sooner                           | Leaves out the later balls of that innings (they stay in the log) and says how many.                                                                         |
| Anything the engine still rejects                          | Nothing is saved; the scorer is told to undo back to that ball and score it again.                                                                           |

The scorer sees a before → after preview of every total and figure that changed, then saves one `correction`. The app's Undo label reads "Undo edit" while the correction is the latest step.

`replacePlayer { playerId, byId }` is for a wrong name in the XI who has already played: everything so far under `playerId`, also balls an undo could still bring back, belongs to `byId`. It is not a step, so `undo` after it reverses the ball before. It is refused if `byId` already took part (`playerAlreadyNamed`). No score changes. Only the server writes it, together with the XI ([ADR 0022](adr/0022-replace-player-event.md)).

## Super overs

When the match is tied and `superOverOnTie` is on, the result waits for a super over. The side that batted second bats first; in each repeat the side that batted second in the previous super over bats first. A super-over innings ends after `superOver.wickets` wickets, its overs, or when the target (first super-over score + 1) is reached. If it is tied again the organizer's `ifTiedAgain` applies: `repeat` (up to `maxSuperOvers`), `tie`, or `boundaryCount` (fours and sixes by batters across the whole match, super overs included; level is a tie). Unless `sameBowlerAgain` is on, whoever bowled the previous super over for a side can't bowl the next one. Rain revisions don't apply to super overs. The result is `win` with margin `{ type: 'superOver', round }` or `{ type: 'boundaryCount' }`.

With `tieDecidedBy: 'scorer'` a level finish waits for `tieDecision { decision, winner? }` instead ([ADR 0030](adr/0030-the-scorer-settles-a-tie.md)):

- `superOver` lets the next super over start, under the super-over rules above. A tied super over asks again; `ifTiedAgain` and `maxSuperOvers` don't apply.
- `tie` ends the match tied.
- `coinToss` with `winner` is a win with margin `{ type: 'coinToss' }`.

It is refused when nothing is waiting to be settled (`notTied`) or a coin toss has no winner (`coinTossWinner`). A super over started before the choice is refused (`tieUndecided`).

## Rain-reduced matches

A `reviseInnings { overs, target? }` event records the umpires' revision. It can come before the match, during an innings or between innings, and applies to the current innings and every one after it. `overs` can't be fewer than the overs already bowled (equal ends the innings at once) or more than the match allows. `target` is only accepted for the chase; the engine applies it and does not compute DLS. Bowler limits scale with the overs, rounded up (20 overs / 4 each → 10 overs / 2 each; 12 overs → 3 each). Against a revised target the result compares the chase with the target (defeat by `target − 1 − runs`, tie on `target − 1`) and carries `revisedTarget: true`. Revised overs must be whole overs for now.

On the scoring screen this is **Rain or end the match**, which shows what the change leads to before it is saved. Once there is a target, the screen always records it with the new overs, even when the number is the same, so net run rate counts the side batting first over the chase's overs.

## Penalty runs

A `penalty` event awards runs to either side (Law 41.17). Runs to the batting side are added to the current innings. Runs to the fielding side are added to its most recent completed innings, which raises the target if it batted first; if it hasn't batted yet they are held and added when its innings starts (and can win the chase outright). Penalty runs are shown as penalty extras and are never credited to a batter or charged to a bowler. Penalties are rejected between innings and after the result.

## Swap strike

A `swapStrike` event swaps the striker and non-striker without a delivery, for when the umpire says the other batter is facing (the scorer can't always see whether the batters crossed). It needs two batters at the crease and an open innings. Later balls record their striker, so a swap that disagrees with them fails replay with `strikerMismatch`. Undo reverses it like any other event.

## Supported results

An innings closes automatically when the side is all out, the overs are complete or the target is reached. If a retired-hurt batter can't return and nobody else is left to bat, the scorer ends the innings with `inningsEnd { reason: 'allOut' }`; the engine accepts it only in that situation.

Win by runs · win by wickets (with balls remaining) · tie · conceded · abandoned (no result) · awarded · super over · boundary count · coin toss.

Once there is a result the only event accepted is `playerOfMatch` (see [Tournament stats](#tournament-stats)); anything else fails with `matchComplete`.

`inningsEnd { reason: 'abandoned' }` is also accepted with no innings in progress, before the first ball or between innings, and gives no result. `matchAwarded { winner, reason }` records a result decided off the field: `walkover` (the other side didn't turn up), `forfeit`, or `awarded` by the umpires or organizer (Law 16.3, e.g. a side refuses to play on). It is accepted before the first ball or during play, and the result is a win with margin `{ type: 'awarded', reason }`.

The scoring screen offers these under **Rain or end the match**: declare (first innings only), no result, or either side gives up. The batting side giving up is `conceded`; the fielding side, or either side between innings, is a `forfeit`. A conceded match counts for NRR (the side that gave up faces its full quota); a forfeit doesn't. "Nobody can come in: all out" appears with the next-batter list when only retired-hurt batters are left.

## Points and NRR

`netRunRate()` works in balls, treats an all-out innings as the full quota, and aggregates across matches before dividing.

`nrrOf(state, side)` gives one finished match's figures from one side's point of view:

- Only the main innings count; super overs are left out.
- The quota is each innings' balls limit, so rain-revised overs are used.
- Against a revised target, the side batting first is counted as scoring `target − 1` off the chase's revised overs (ICC playing regulations).
- A side that concedes is counted as facing its full quota.
- Unfinished, no-result and awarded matches return `null`: they don't count.

`standings(rules, teamIds, matches, { draws })` builds the points table:

- Points rank first, then the rules' `tieBreakers` in order. Each tie-breaker splits a level group into smaller groups, and each smaller group goes on to the next tie-breaker.
- `headToHead` is a mini-table of the matches between the level teams only. If it separates nobody, the next tie-breaker decides.
- Every row says why it is above the next team when they are level on points (`aboveNext: { by, value, nextValue }`).
- Teams still level after every tie-breaker share a position (`levelWithNext`) until the organizer records a draw of lots, passed in as `draws`.
- A super-over win is a full win; a tie that stands is a tie.

Checked against the published tables of 10 real seasons ([testing.md](testing.md#golden-points-tables-seasons)).

**The match calculator** (`packages/engine/src/calculator.ts`) answers "what does this team need from this match?". The aim is a place (`{ place: 4 }`, top 4) or a team to finish above (`{ above: id }`).

- `battingFirstNeed(question, score)`: batting first and scoring `score`, the smallest winning margin in runs that reaches the aim.
- `chasingNeed(question, firstInnings)`: chasing, the most legal balls the chase can take and still reach the aim. The chase is taken to end exactly on the target.
- Each answer is `anyWin`, a margin or ball count, or `impossible` (even the biggest win isn't enough).
- It adds the result to the others (`hypotheticalMatch`) and recomputes with the same `standings()`, so it can never disagree with the table. A bigger win never lowers a team's place, so a binary search finds the answer.
- `aimMet` counts a place only when no draw of lots could push the team out of it.
- Assumptions: both innings last the full quota, nobody is bowled out unless the real first innings was, and results the user assumes for other matches are passed in like real ones. Matches with revised overs or a revised target aren't modelled.
- Checked both ways (the answer works, one run or ball less doesn't), against hand-worked seasons and against a brute-force search on random seasons.

`roundRobin(teamIds, { rounds: 1 | 2 })` makes league fixtures by the circle method:

- One team sits out each round when the number is odd.
- Every team is at home within one game of its away count (exactly even with an odd number of teams); the second round swaps home and away.
- Rounds are ordered so nobody plays two matches in a row where there are enough teams (6 or more).

`groupFixtures(groups, { rounds })` plays every group's round robin side by side: round 1 of all the groups, then round 2, with the groups taking turns. `dealIntoGroups(teamIds, count)` deals teams one at a time, so groups differ by at most one team. Neither is random: for a random draw the app shuffles the teams first.

## Tournament rules

A tournament's **Tournament Rules** (`packages/schema/src/tournament-rules.ts`) turn results into a table. Like Playing Conditions they are versioned JSON with presets ([ADR 0016](adr/0016-tournaments-and-standings.md), [plan](plans/v0.2-league.md)).

| Setting                                                      | Values                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `points.win`, `points.tie`, `points.noResult`, `points.loss` | −5 to 10; defaults 2, 1, 1, 0. A tie scores only when it stands after any super over                                                                                                                                                                                                                                                                                                                                        |
| `points.awardedWin`, `points.awardedLoss`                    | walkover, forfeit or awarded match; defaults 2 and 0                                                                                                                                                                                                                                                                                                                                                                        |
| `tieBreakers`                                                | after points, an ordered list from `wins`, `nrr`, `headToHead`, `boundaryCount`, `drawOfLots`; each once, draw of lots last. Default `nrr`, `headToHead`, `drawOfLots`                                                                                                                                                                                                                                                      |
| `oneTeamPerPlayer`                                           | a player can be in only one team's squad in the tournament (default on). The database refuses the same player record in a second team, and the same person when their records are linked to one account (also when they claim a record). Typed-in players without accounts can't be matched for sure: when the names match (ignoring case, dots and spaces) the squad editor warns "Same person?" and the organizer decides |
| `stats.minBallsFaced`, `stats.minBallsBowled`                | fewest balls to appear in the strike-rate and economy tables and awards; `null` (default) = one innings' quota faced, half of it bowled (T20: 120 and 60; T5: 30 and 15)                                                                                                                                                                                                                                                    |
| `awards.impact`                                              | impact score weights (see [Tournament stats](#tournament-stats)); each can be changed on its own                                                                                                                                                                                                                                                                                                                            |

Presets: `standard`, `icc` (wins before NRR) and `noShowPenalty` (awarded loss −1). The engine never draws lots: teams still level are marked for the organizer's draw.

## Tournament stats

`tournamentStats(matches, weights)` (`packages/engine/src/stats.ts`) replays each match from its events and adds up every player's figures. Like the table, stats are computed, never stored.

`careerStats(matches, playerIds, weights)` does the same for one person across any matches (player pages): their figures in each match, and the career total. `playerIds` are the records of one person (the record and the others claimed by the same account), all credited to the first.

- **Batting:** innings, not outs (retired hurt and retired not out count as not out; retired out as out), runs, balls, fours, sixes, highest score, 50s (50–99), 100s, ducks (out for nought) and the fewest balls to a fifty. Average and strike rate are worked out from these (`battingAverage`, `strikeRate`); no average until the batter has been out.
- **Bowling:** innings, legal balls, runs charged to the bowler, wickets, wides, no-balls, best figures, 3-fors (3–4) and 5-fors. Ball by ball, it also counts dot balls (a legal ball with nothing charged to the bowler, a wicket ball included) and maidens (a whole over by one bowler with nothing charged; a bowler changed mid-over starts afresh), and hat-tricks (three deliveries in a row by one bowler in one innings, across overs, each taking a wicket credited to the bowler; a wide or no-ball without a wicket doesn't break the run, any legal ball without one does; four in a row is one hat-trick).
- **Fielding:** catches, run outs and stumpings, from the dismissal's fielder, and the keeper's catches when the match names its keepers.
- **Records:** highest total, lowest completed total (all out or overs used up), biggest wins by runs and by wickets, highest score, best bowling (at least one wicket), highest partnership (runs while the same two batters were together, the ball a wicket fell on included), fastest fifty and most sixes in an innings. Of equal records, the earlier stands.
- Super overs are left out, as in published statistics.

**Impact score** (`awards.impact` in Tournament Rules) gives each player points per match:

| For                      | Default                                                    |
| ------------------------ | ---------------------------------------------------------- |
| Run; four; six           | 1; +1; +2                                                  |
| Fifty; hundred           | 8; 16 (a hundred instead of a fifty)                       |
| Fast scoring             | 0.5 per run above the match's run rate for the balls faced |
| Wicket; dot ball; maiden | 25; 1; 12                                                  |
| 3 wickets; 5 wickets     | 8; 16 (five instead of three)                              |
| Runs saved               | 1 per run below the match's run rate for the balls bowled  |
| Catch; run out; stumping | 8; 8; 12                                                   |
| Win (`win`)              | 10, in the player of the match suggestion only             |

Fast scoring and runs saved compare with the match's own run rate (both innings), so slow batting and expensive bowling cost points, and the score means the same in a T5 as in a T20. `matchStats` lists a match's players highest impact first.

**Player of the match** ([ADR 0032](adr/0032-player-of-the-match.md)): `suggestPlayerOfMatch(match, weights)` lists the players who took part by impact plus `win` for the winning side (none after a tie or no result); the first is the suggestion. The scorer names one with `playerOfMatch { playerId }`, the one event accepted after the result (before it: `noResultYet`). A later one replaces it, and undo takes it back first. An edit to an earlier ball keeps it while the match still has a result and drops it if the match reopens. Quick matches use the standard weights.

**Leaderboards** (`leaderboard(players, kind, { minimums, limit })`): most runs (level: fewer balls), most wickets (level: better economy), strike rate and economy (only players over the minimums), most sixes, most dismissals (level: more catches) and impact. Players level on every count share a rank, and players level with the last row shown are shown too. `suggestAwards` takes the top of each board for best batter, bowler, fielder, strike rate, economy, most sixes and MVP; when players are level it suggests all of them and the organizer picks.

Checked against the published most-runs and most-wickets tables of three real seasons ([testing.md](testing.md#golden-leaderboards-season-stats)).

## Tournament structure

A tournament is an ordered list of **stages** (`packages/schema/src/tournament-structure.ts`, [ADR 0017](adr/0017-tournament-structure.md)), up to five.

| Setting                                | Stage        | Values                                                                                                             |
| -------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------ |
| `playingConditions`                    | any          | the stage's own format, or `null` for the tournament's                                                             |
| `groups`, `rounds`                     | league       | 1 to 8 named groups, each with its own table; everyone in a group meets once or twice                              |
| `through.perGroup`, `through.bestNext` | league       | the top teams of each group that go on, and the best of the next-placed teams across the groups                    |
| `format`                               | knockout     | `bracket` (up to 16 teams, byes when needed) or `playoffs` (exactly 4 teams, IPL style)                            |
| `thirdPlace`                           | knockout     | a match for third place (brackets with at least 4 teams)                                                           |
| `carryOver`                            | later league | teams that met in the stage before keep that result (points and net run rate) and don’t meet again; off by default |
| `ifTied`                               | knockout     | `superOver` (default), `higherPlaced` or `organizer`                                                               |
| `ifNoResult`                           | knockout     | `higherPlaced` (default) or `organizer`                                                                            |

A knockout is always the last stage. Ready-made structures: `league`, `leagueFinals`, `groupsKnockouts`, `secondRound`, `playoffs` and `straightKnockout`. Before a straight knockout nobody is placed higher, so a match without a winner is always the organizer’s decision.

### Going through and knockouts

`packages/engine/src/knockout.ts`, all pure. The app shows what it works out; the organizer confirms or changes every step.

- **Who goes through** (`throughPlaces`, `qualifiers`): all the group winners, then the runners-up, and so on, then the best next-placed teams. Teams from different groups are compared per match played (points, wins, boundaries) and on net run rate, without head-to-head, because groups can differ in size. Teams that share a place leave it open: lots are drawn, or the organizer picks.
- **The bracket** (`knockoutMatches`): entrant 1 meets the last one, and 1 and 2 can only meet in the final. When the teams aren’t 2, 4, 8 or 16, the first entrants skip the first round. `knockoutEntrants` swaps entrants so two teams from one group don’t meet in the first match where that can be avoided.
- **Playoffs:** Qualifier 1 (1st v 2nd), Eliminator (3rd v 4th), Qualifier 2 (loser of Qualifier 1 v winner of the Eliminator), Final.
- **Who goes on from a match** (`knockoutOutcome`): the winner; for a tie that stands or no result, the team placed higher in the stage before, or nobody yet when the organizer decides. Teams placed equally high also leave it to the organizer.
- **A second group round** (`spreadIntoGroups`): spreads the teams evenly, winners first, keeping teams from one old group apart where there is room.

## Planned rule modules

| Rule                                                                                 | Target                      |
| ------------------------------------------------------------------------------------ | --------------------------- |
| Rain: run-rate par (result when a chase is abandoned)                                | v0.2                        |
| Timed out as its own event; retired out by rule                                      | v0.2                        |
| Void/replay (walkover, forfeit and awarded are done)                                 | v0.2                        |
| Points systems, bonus points, tie-breaker chains                                     | v0.2                        |
| Boundary-count and bowl-out tie-breakers                                             | v0.2                        |
| Batter crossing on a catch (pre-2022 local rule)                                     | v0.2                        |
| Tennis-ball / box variants: one-tip-one-hand, wall and roof rules, run zones, no LBW | v0.2–v0.3                   |
| Retire at N balls                                                                    | v0.2                        |
| Two-innings matches, declarations, follow-on                                         | later                       |
| DLS (licensed)                                                                       | only if a customer needs it |

## Versioning

`schemaVersion` increases when the shape of Playing Conditions changes incompatibly. Add a migration function from the previous version so stored match snapshots stay readable.
