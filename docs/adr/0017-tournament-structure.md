# 0017. Groups, later rounds and knockouts as stages the organizer builds

- Status: accepted
- Date: 2026-12-13

## Context

v0.2 was planned as one league, with groups and knockouts in v0.4. Most local tournaments with more than six teams use groups and then a knockout, so a league-only release would not fit the first real tournaments we want. Organizers also differ in how teams go through, and in what happens when a knockout is tied or rained off. Full plan: [v0.2 League](../plans/v0.2-league.md).

## Decision

- **Groups, later group rounds and knockouts move into v0.2.** Registration, payments, posters and exports stay in v0.4.
- **A tournament is an ordered list of stages.** Each stage is a `league` (one or more groups, each with its own table) or a `knockout`. Ready-made structures (league and final, groups and knockouts, a second group round, IPL-style playoffs, straight knockout) only fill in this list. The organizer can change every part of it.
- **How a place is filled is data.** A place in a later stage names its source: a team, "2nd in Group A", "winner of Semi-final 1" or "loser of Qualifier 1". The pure engine works out who that is from the tables and results.
- **The organizer confirms who goes through.** The app suggests the qualified teams and shows why. Nothing moves to the next stage until the organizer confirms, because protests and withdrawals happen.
- **Undecided matches are not `matches` rows.** They are kept as planned matches and become `matches` rows once both teams are confirmed. Every existing screen, function and phone can keep relying on a match having two teams.
- **Each stage can override the Playing Conditions**, for example longer overs or a super over in the final. A match still freezes its own conditions at the toss.

## Consequences

- v0.2 grows by three PRs, and ships later than first planned.
- A team can be in one group per stage, so group membership needs its own table. `tournament_teams.group_id` stays for the first stage until a later release.
- `standings` already ranks any list of teams, so it works per group unchanged. Points carried into a second group round are a new input to it.
- Comparing teams across groups ("best third-placed team") is needed for some structures. It uses the same tie-breakers without head-to-head, as those teams haven't met.

## Update 2026-12-14: how knockouts are stored

- The bracket is derived by the engine from the stage's settings and the number of teams, so it is never stored and can't disagree with them. Only the organizer's decisions are: `stage_entrants` (who entered, in order), `planned_matches` (date and ground of a match still waiting for its teams) and `tournaments.champion_team_id` (a final without a winner).
- Who plays whom is suggested and can be changed when the organizer confirms the teams, not in advance.
- Once a knockout match exists it keeps its teams, even if an earlier result is corrected. The organizer removes it and confirms again.
