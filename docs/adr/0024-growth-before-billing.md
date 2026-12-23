# 0024. Add a growth release after v0.2 and earn from organizers' sponsors

- Status: accepted
- Date: 2026-12-23

## Context

With v0.2 nearly done, the product owner reviewed what would make people choose Cricoraa and how it earns. Organizers stream local matches with paid overlays, rent projectors for scores, make posters by hand and look for teams on WhatsApp. People expect to sign in with their mobile number. The full list and where each item goes is in the [growth and earning plan](../plans/growth-and-earning.md).

## Decision

- **A new v0.2.x growth release** comes after v0.2: streaming overlay, player cards and badges, ground QR code and big-screen mode, change history on the match page, the Android app, sign-in with a mobile number, and the v0.1.x items.
- **The Android app moves up from v0.4 to v0.2.x.** It is the same app wrapped with Capacitor ([ADR 0005](0005-pwa-first-capacitor-later.md)); nothing is rebuilt. The iPhone app stays in v1.x.
- **Mobile number becomes the main sign-in**, with a one-time code by WhatsApp in v0.2.x if a small beta works without full Meta business verification, and by SMS from v1.0 (DLT needs a registered business). Google and email stay as the second way. It waits for the domain.
- **Match and tournament templates are made by the admin** and stored in the database (v0.4). This replaces decision 1 of the [admin panel plan](../plans/admin-panel.md#decisions-approved-2026-12-18) once built. Every template is checked by the rules schema and the engine before it is saved, and a tournament keeps its own copy.
- **v0.4 gains** grounds with a map location, time slots and captain reminders, poster templates, player import, tournaments near me and looking for a team.
- **Earning:** scoring and everything players see stay free. Organizers pay for time-saving tools and for sponsor space on the overlay, big screen and posters. Until v1.0 it is a free beta, with Pro free for the first organizers. Earning starts at v1.0, after the founder's employment contract is checked and the business is registered.
- **The signed-out home page becomes the product page** before v0.2 goes public, with live public matches in it; a design mockup comes first.
- **Quick matches are not listed on the home page**; public ones can be found by search.
- **An organizer may play in their own tournament.** Every change they make is recorded and visible on the match page.
- **Parked:** our own LED scoreboard hardware (not planned; looked at again only when organizers ask), captains confirming the result, spoken announcements, and a separate marathon app (until v1.0).

## Consequences

- v0.3 Auction starts later.
- Mobile sign-in costs money for every code and needs a bot check and limits from the start.
- Templates in the database need the same tests as the code presets, or a broken one could reach every organizer.
- The Play Store listing gives people a familiar way to find and trust the app before the first tournaments.
