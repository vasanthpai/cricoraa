# 0033. Player cards and badges

- Status: accepted
- Date: 2026-12-31

## Context

Players share their big days on WhatsApp status and Instagram stories, usually as a screenshot of a scorebook or a scorecard. The growth plan ([ADR 0024](0024-growth-before-billing.md)) calls for cards made for sharing: a milestone card for a big moment and a season card. It also calls for badges on the player page. A mockup with three directions was made first; direction A (the navy "scoreboard") was chosen for milestones and direction C (the light "collectible") for the season.

## Decision

- **Badges and cards are worked out from the player's matches every time, never stored.** The player page already loads every public match the player took part in, with their figures. A corrected ball or a changed award changes the badges and cards with it, and there is nothing to keep in step and no database change.
- **Nine badges:** First fifty, First hundred, 1,000 runs, Five wickets, Hat-trick, Safe hands (three catches in a match), Player of the match (counted: "Earned twice"), 50 matches and 100 matches. A badge not yet earned shows progress: "Best so far 61", "312 of 1,000", or "Not yet".
- **A hat-trick is now an engine stat** (`bowling.hatTricks`): three of the bowler's deliveries in a row in one innings that take wickets credited to the bowler, across overs. A wide or no-ball without a wicket doesn't break the run; any legal ball without one does, a run out included. Four in a row is still one hat-trick.
- **Milestone cards:** one for an innings of 50 or more ("First fifty", "Fifty", "First hundred", "Hundred"), one for five wickets or a hat-trick, and a "Player of the match" card only when that match has no other card. Each shows every ball of the innings or spell, worked out by replaying the match. Only matches with a milestone are replayed.
- **Season cards:** one per calendar year with a match, with matches, runs, average, strike rate, wickets, best bowling, the last five innings and that year's badges.
- **Two sizes:** Story 9:16 (1080×1920) and Square 1:1 (1080×1080), picked in the share sheet. Drawn on the phone on a canvas, so it works offline, like the match summary card.
- **Cards always use the Broadcast light colours,** whatever theme the viewer uses, so a shared card looks the same everywhere. On the page, the badges use theme tokens; bowling badges use the chart colour, because brand and accent are both yellow in dark mode.
- **No "Champions" badge yet.** Knowing who won a final needs tournament data the player page doesn't load. It can come with tournament awards on player pages.

## Consequences

- No database change and no new event. `PlayerStats` gains `bowling.hatTricks`, and old snapshots without it still read, since figures are worked out again from events.
- The card drawing code is its own chunk, loaded only when a card is opened.
- A player with many milestone matches makes the page replay those matches; this is small next to loading the events, which the page already does.
