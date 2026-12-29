# 0030. The scorer settles a tie: a super over, a tie or a coin toss

- Status: accepted
- Date: 2026-12-29

## Context

Until now a tie was settled by the Playing Conditions alone. `superOverOnTie` was on only in the T20 preset, and the setup screens couldn't change it, so a tied tennis-ball match always ended "Match tied". Local grounds settle ties in different ways on the day: a super over when there is light and time, a shared result when there isn't, and often a coin toss. The people at the ground decide, not the format.

## Decision

- **A new Playing Conditions field, `tieDecidedBy`:**
  - `rules` (the default, as before): `superOverOnTie` and the super-over rules decide.
  - `scorer`: a level finish waits for the scorer's choice.
  - Old matches and snapshots keep `rules`, so nothing they show changes.
- **A new scoring event, `tieDecision { decision, winner? }`,** with three choices:
  - `superOver`: the next super over may start. It is played under `superOver.wickets`, `overs` and `sameBowlerAgain`. A tied super over asks again; `ifTiedAgain` and `maxSuperOvers` don't apply, because the scorer chooses each time.
  - `tie`: the match is tied.
  - `coinToss`, with the side that won the call: a win with the new margin `{ type: 'coinToss' }`.
  - The event is refused when there is no tie to settle, or the tie has already been settled (`notTied`). A coin toss without a winner is refused (`coinTossWinner`). Starting a super over before the choice is refused (`tieUndecided`).
  - It is an event like any other, so undo takes it back. An edit that settles the match another way drops it.
- **Who chooses:**
  - New quick matches and tournament formats ask the scorer by default. "When scores are level" sits under Change rules: the scorer chooses, super over, or match tied. That choice doesn't mark the format "custom".
  - A knockout always follows its stage's "if a match is tied" setting. `stage_conditions` sets `tieDecidedBy: 'rules'`, because a knockout must send a team through.
- **In tables and stats:**
  - A coin-toss win scores as a win.
  - NRR counts only the main innings, as for a super-over win.
- **Ending a match early:**
  - The scorer's sheet is now named "Rain or end the match", so it is easier to find.
  - It adds "Award the match to …" (`matchAwarded`, reason `awarded`), next to declaring, no result and a side giving up.

## Consequences

- No database change is needed for matches: the conditions and events are JSON. One function, `stage_conditions`, gains a key.
- The edge function's bundled engine must be redeployed with this change before the app sends `tieDecision`. The staging and release workflows always rebuild it.
- A bowl-out, or a toss decided another way, can be added later as more `decision` values.
