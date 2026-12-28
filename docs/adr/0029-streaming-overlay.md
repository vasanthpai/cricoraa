# 0029. The streaming overlay is a public page that OBS shows, held back by a delay in its link

- Status: accepted
- Date: 2026-12-28

## Context

Local tournaments stream on YouTube and Facebook with OBS, and often pay someone to run a score overlay. Every ball is already live in Cricoraa, so the overlay is the same feed drawn for television ([plan](../plans/growth-and-earning.md#streaming-overlay)). It is half of the v0.2.x gate: one tournament streamed with it. The layouts were picked from a mockup: a bar along the bottom and a box in the corner, with banners and cards for the big moments.

## Decision

- **A page, not an app.** `/overlay/<match id>` is a page of the web app with no menu or footer and a see-through background. OBS and Streamlabs add it as a Browser Source. Nothing to install, and it updates with the app.
- **Public matches only.** It reads the same public live feed as viewers (Realtime, then only the new balls), so it needs no sign-in and adds no new database access. A private match shows a note saying to make it public.
- **Settings live in the link.** `?layout=corner` picks the box (the bar is the default) and `?delay=20` holds everything back 20 seconds (0 to 120), so the overlay keeps pace with the stream and "SIX!" doesn't show before viewers see the ball. The match page builds the link for the organizer.
- **Sized by the source.** The page's text scales with its width (16 px at 1920), so a 1280 or 1920 source looks the same.
- **Always the Broadcast look**, whatever theme the streaming computer has picked, with a small "Scored on Cricoraa" mark (Pro removes it and adds sponsors, in v1.0).
- **Moments come from the effective events**, as the commentary counts them: a banner for a four, six or milestone, a card for a wicket, a new batter or a new bowler. They queue, each for its own time, so the wicket card isn't cut off when the next batter is picked straight away. A ball taken back never fires one, and balls already there when the page opens are old news.
- **Between innings and at the end** the bar gives way to a summary panel: the innings, its top batters and bowlers and the chase, then the result and top performers.
- **Player cards use career figures for now.** Tournament figures would mean working out the whole tournament on every ball; they come with the setup screen, worked out once per match. The card has a round spot for the player's photo, filled once players add one (v0.3); until then it shows their initials in the team's colour.

## Consequences

- The overlay works for any public match, quick or tournament, from the first ball.
- Organizers need a computer running OBS. Phone streaming apps vary; we test the common ones and say which work.
- Next, in a second step: a setup screen with a live preview, a card before the match (toss and Playing XIs), a partnership strip, the points table between innings, and tournament figures on the player cards.
