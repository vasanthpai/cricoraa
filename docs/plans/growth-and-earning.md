# Plan: growth and earning after v0.2

- Status: proposed 2026-12-23, waiting for the product owner's approval
- Date: 2026-12-23
- Decision record: [ADR 0024](../adr/0024-growth-before-billing.md)
- Never: betting or real-money fantasy ([product vision](../product-vision.md))

## Why

v0.2 makes Cricoraa good at running a league. The next question is why an organizer, a player or a venue would choose it over the apps they already use, and how it pays for itself.

## The rule for what is free and what is paid

- **Free:** scoring, and everything players and fans see. The more people share it, the more organizers find us.
- **Paid:** tools that save the organizer time, or help them earn money.
- **Sponsors are the main sale.** The organizer sells space for a sponsor's logo on the live stream, the big screen and the posters. With Pro they earn more than the plan costs.
- **Sell before billing is built.** Once the overlay and sponsor logos exist, offer them to the first organizers for a UPI payment. An admin unlocks Pro by hand. Billing in the app waits for v1.0, when we know people pay.

## Every idea and where it goes

### Finish v0.2 before it goes public

| Item                            | What we do                                                                                                                                                                                                                            | Free or paid |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Public matches on the home page | Signed-out home page shows "Live now", "Recent results" and "Tournaments". Matches from public tournaments are listed by themselves; a quick match only if the scorer ticks "Show on the Cricoraa home page". Hidden pages never show | Free         |
| Roles written down              | One ADR. Roles are hats one person can wear; see [Roles](#roles)                                                                                                                                                                      | —            |
| Production backups              | Supabase paid plan with daily backups, and one practised restore, before the first real tournament                                                                                                                                    | —            |
| Domain and contact email        | When the domain is bought                                                                                                                                                                                                             | —            |

### v0.2.x — growth

| Item                               | What we do                                                                                                                                                                                                                             | Free or paid                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Streaming overlay                  | See [Streaming overlay](#streaming-overlay)                                                                                                                                                                                            | Free with a small Cricoraa mark; Pro removes it and adds sponsor logos |
| Player cards and badges            | Season and milestone cards (first fifty, five wickets, hat-trick, 100 matches), sized for WhatsApp status and Instagram stories                                                                                                        | Free                                                                   |
| Ground QR code and big-screen mode | A poster with a QR code to the live page; a full-screen scoreboard for a TV or projector, from the same live link                                                                                                                      | Free with the mark; Pro sponsor logos                                  |
| Change history on the match page   | Show the changes we already record (toss, XI, corrections, support fixes) in plain words                                                                                                                                               | Free                                                                   |
| Android app                        | The same app wrapped with Capacitor, on the Play Store ([ADR 0005](../adr/0005-pwa-first-capacitor-later.md)). Moved up from v0.4                                                                                                      | Free                                                                   |
| Sign in with a mobile number       | See [Sign-in with a mobile number](#sign-in-with-a-mobile-number)                                                                                                                                                                      | Free                                                                   |
| The v0.1.x items                   | See [When v0.1.x happens](#when-v01x-happens)                                                                                                                                                                                          | Free                                                                   |
| Visual admin panel and app polish  | Charts in the admin panel, one confirm dialog everywhere, loading screens shaped like the page, transitions. A mockup with 2–3 directions first. The scoring screen stays fast; animations stop when the phone asks for reduced motion | —                                                                      |

### v0.4 Organizer additions

| Item                                    | What we do                                                                                                                                                                                                                                                                                                                                                                                                                                 | Free or paid                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Match and tournament templates by admin | Templates stored in the database: match formats (overs, players, extras, local rules) and tournament types (groups, knockouts, points, tie-breakers). Checked against the rules schema and by a test match in the engine before saving. A tournament keeps its own copy, so editing a template never changes one already running. The built-in presets stay. Changes the admin panel decision of 2026-12-18 that presets live only in code | Ready-made free; an organizer's own saved templates Pro |
| Tournament in 2 minutes                 | A wizard: pick a template, add teams, fixtures are made                                                                                                                                                                                                                                                                                                                                                                                    | Free                                                    |
| Grounds with a map location             | A ground has a name and a pin. The pin opens in Google Maps for directions. A plain Maps link is free; an embedded map needs a Google key, to decide when built                                                                                                                                                                                                                                                                            | Free                                                    |
| Time slots and captain reminders        | Fixtures filled with grounds and times; a reminder message for each captain, ready to send on WhatsApp                                                                                                                                                                                                                                                                                                                                     | Pro                                                     |
| Poster templates                        | Automatic posters after every match, with several designs the organizer picks from                                                                                                                                                                                                                                                                                                                                                         | Free with a watermark; Pro branded and more designs     |
| Import players from a list              | Paste names or upload a spreadsheet                                                                                                                                                                                                                                                                                                                                                                                                        | Free                                                    |
| Tournaments near me                     | Teams find tournaments taking entries near them, from the ground pins and registration                                                                                                                                                                                                                                                                                                                                                     | Free; a featured listing paid later                     |
| Looking for a team                      | Players say they are free to play; captains find them nearby                                                                                                                                                                                                                                                                                                                                                                               | Free                                                    |

Already planned and unchanged: v0.3 Auction, v0.4 registration with UPI, push notifications and exports, v0.5 CricketIQ with AI reports and commentary (Pro), v1.0 billing, branding, sponsor slots and premium themes, v1.x iPhone app and ClubOS.

### Parked (not now)

| Idea                               | Why                                                                                                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Our own LED scoreboard to sell     | A hardware product: manufacturing, stock and repairs. Big-screen mode on a TV covers the need for now. Look again once organizers pay for Pro |
| Captains confirm the result        | Adds work for captains at the end of every match. Verified stats can come from tournament matches with an assigned scorer instead             |
| Announcer mode (spoken commentary) | Little value over the written commentary we already have                                                                                      |

## Streaming overlay

Local tournaments stream on YouTube and Facebook with OBS, and often pay someone for a score overlay. We already have every ball live, so the overlay is that same data drawn differently.

- **Setup:** on the match page, "Streaming overlay" gives a link. In OBS (or another app that shows a web page) the organizer adds it as a Browser Source. The background is see-through.
- **Shows:** both teams, score, overs, run rate, target and runs needed; the two batters and the bowler; this over as ball circles; a short banner for four, six, wicket, fifty and hundred (from the #67 celebrations); a summary between innings and at the end.
- **Layouts:** a bar along the bottom and a corner box, with the tournament logo.
- **Delay:** a stream reaches viewers 10–30 seconds late. A delay setting on the link holds the overlay back by the same time, so "SIX!" doesn't show before the ball is hit.
- **Apps:** OBS and Streamlabs on a computer show web pages. Phone streaming apps vary; we test the common ones and say which work.
- **Size:** about two PRs: the overlay page with layouts and delay, then a setup screen with a preview.

## Sign-in with a mobile number

Most people expect to sign in with their mobile number. The plan: **mobile number first, Google and email as the second way.** One account can have more than one, linked.

**There is no free plan for one-time codes.** Every code sent costs a little. Supabase sends codes through a provider:

| Way          | How                                                                                          | Cost per code (approx.)                        | What it needs                                                                                                                              |
| ------------ | -------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **WhatsApp** | Supabase supports WhatsApp codes through Twilio, or any provider through its "send SMS" hook | about ₹0.12 from Meta, plus the provider's fee | A WhatsApp Business account, a phone number only for it, and Meta business verification for higher limits (needs a website, so the domain) |
| **SMS**      | Indian providers such as MSG91, through the hook; or Twilio, MessageBird, Vonage             | about ₹0.15–0.25 (Twilio about ₹0.45)          | **DLT registration** with a sender ID and message template, required by law for every SMS in India; takes days and business documents      |

**Recommendation:** WhatsApp codes first (cheaper, no DLT, nearly everyone has WhatsApp), SMS as a fallback later. Sign-ins are rare because sessions last, so 1,000 sign-ins cost roughly ₹150–300.

**Must have:** a bot check on the sign-in form and limits per number and per device. Without them someone can send thousands of codes at our cost.

**Depends on:** the domain (for Meta business verification), so it comes with the domain purchase.

## Roles

Roles are hats, not kinds of people ([ADR 0019](../adr/0019-team-roles-and-player-accounts.md), [ADR 0021](../adr/0021-platform-admins.md)). One account can organize tournament A, captain a team and play in tournament B.

- **User:** anyone signed in.
- **Player:** a name in a squad. Many never sign in; when they do, they claim their record.
- **Captain and team owner:** run their team and its squad.
- **Organizer:** full control of their own tournaments only. **May play**, as organizers often do in local cricket. Everything they change is recorded and visible on the match page.
- **Admin:** platform staff, separate. Being an organizer or captain gives no admin rights, and admin rights don't open private matches. Every admin action is logged.
- **Later:** auctioneer and team owner roles for the auction (v0.3).

## When v0.1.x happens

The v0.1.x items stay, folded into v0.2.x:

- **Before the first real tournament:** #87 second half (mid-over bowler change, retire and penalty between overs). Scorers will need these in real matches.
- **With player cards:** player of the match (#69) and charts (#68), because both are made to be shared.
- **v0.2.x:** Kannada and Hindi (#70).

## Costs and earning

Running costs once public, roughly: Supabase paid plan $25 a month, domain about ₹1,000 a year, Play Store $25 once, Apple $99 a year later, and sign-in codes. About ₹2,500–3,000 a month, so two or three Tournament Pro sales a month cover it.

## Questions for the product owner

1. Quick matches on the home page only when the scorer ticks the box? _Recommended: yes._
2. May the organizer play in their own tournament? _Recommended: yes, with their changes visible._
3. Sign-in codes by WhatsApp first, SMS later? _Recommended: yes._
4. The order above: finish v0.2, then v0.2.x growth starting with the streaming overlay? _Recommended: yes._
