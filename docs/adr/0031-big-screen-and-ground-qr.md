# 0031. Big screen and ground QR codes

- Status: accepted
- Date: 2026-12-29

## Context

At a local ground, most people watching don't open an app. A TV or projector by the boundary and a QR code on the scorer's table reach them. The streaming overlay ([ADR 0029](0029-streaming-overlay.md)) already follows a match live, but it is made to sit on top of a camera picture, with a see-through background and small text. A TV needs a full, solid page that can be read from twenty metres away.

## Decision

- **A big-screen page at `/screen/<match id>`, public and with no sign-in,** for any public match. It uses the same live data as the match page and the overlay (Realtime with the backup poll). It keeps the screen awake with a wake lock where the browser allows it.
- **Two layouts, chosen in the link:** `board` (the default: a big score, the batters and bowler, this over and the partnership) and `feed` (the score with the last six balls of commentary). `moments=off` turns off the full-screen takeovers for fours, sixes and wickets. Defaults are left out of the link.
- **Sized for the room, not for a phone:** the page is sized in rem from the window's width (`html.screen`), so it fills a 1280 × 720 projector and a 4K TV the same way. It never scrolls; when long commentary lines wrap, the oldest balls are cut off.
- **Every state has a page:** before the first ball (the toss and both XIs), during play, the innings break, the result, and a message when the match isn't public.
- **QR codes are made on the device** with `uqr` (MIT, no dependencies), drawn as SVG so they print sharp. No outside QR service sees the links.
- **Two printables, printed from the browser** ("Print or save as PDF"):
  - `/t/<slug>/poster`: an A4 poster for the tournament's live page, linked from the tournament page when it is public.
  - `/m/<match id>/card`: two cards on one A4 sheet for the scorer's table, pointing at that match's live page.
- **The setup box sits on the match page** next to the overlay box, for the match's owner and support: layout, moments, the link to copy, and the card.
- The page carries the Cricoraa mark. Sponsor logos on the big screen and poster are a Pro feature for later (v1.0), as in the [plan](../plans/growth-and-earning.md).

## Consequences

- One more public page reads match events; it uses the same queries and limits as the live match page.
- The big screen and printables load only when opened, and are kept out of the offline cache like the overlay.
- Sponsor slots will need a place on the board and poster when billing arrives.
