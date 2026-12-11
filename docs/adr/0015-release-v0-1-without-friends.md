# 0015. Release v0.1.0 now; meet the real-match gate with a robot scorer

- Status: accepted
- Date: 2026-12-11

## Context

The v0.1 gate is "10 real matches scored with no lost balls and no wrong totals". The plan was for three friends' teams to score their weekend matches. The product owner decided friends will start only once tournaments (v0.2) and the auction (v0.3) are ready, so v0.1 has no outside scorers. The gate's purpose, proving that the scoring screen and sync never lose a ball or get a total wrong on real cricket, still matters before anyone depends on the app.

## Decision

- Release v0.1.0 to production now, as the foundation. Friends join with v0.2 or v0.3.
- Meet the gate with a **robot scorer**: real matches from Cricsheet (the golden cases) are tapped ball by ball into the real scoring screen on a phone-sized browser, with the network dropping in and out, then compared with the official scorecard on the server and on the screen. It runs on one match in every PR and on all matches nightly ([testing.md](../testing.md#robot-scorer)).
- The founder also scores two or three matches by hand while watching them, to test what a robot can't: speed, clarity and fixing mistakes.
- Matches the screen can't express are listed with the reason; each reason is a gap in the scoring screen (#87).

## Consequences

- The gate is met by 10+ real matches through the robot, not by people. Feedback on how the app feels comes later, so v0.2 planning should include early contact with at least one real organizer.
- Production gets no real traffic for a while; its free Supabase project will pause after a week and must be restored before friends start.
- Changing a label on the scoring screen can break the robot; that is intended, since the robot then shows the change was seen.
