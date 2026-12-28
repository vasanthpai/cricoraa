# Plan: growth and earning after v0.2

- Status: approved 2026-12-23
- Date: 2026-12-23
- Decision record: [ADR 0024](../adr/0024-growth-before-billing.md)
- Never: betting or real-money fantasy ([product vision](../product-vision.md))

## Why

v0.2 makes Cricoraa good at running a league. The next question is why an organizer, a player or a venue would choose it over the apps they already use, and how it pays for itself.

## The rule for what is free and what is paid

- **Free:** scoring, and everything players and fans see. The more people share it, the more organizers find us.
- **Paid:** tools that save the organizer time, or help them earn money.
- **Sponsors are the main sale.** The organizer sells space for a sponsor's logo on the live stream, the big screen and the posters. With Pro they earn more than the plan costs.
- **A free beta until v1.0.** Pro features are free for the first organizers. In return we ask for feedback, permission to mention them and a quote. Earning starts at v1.0, with billing, once the business is registered (see [Before we earn](#before-we-earn-v10)).

## Every idea and where it goes

### Finish v0.2 before it goes public

| Item                            | What we do                                                                                                                                                                                                                                                                   | Free or paid |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Public matches on the home page | Signed-out home page shows "Live now", "Recent results" and "Tournaments". Matches from public tournaments are listed. Quick matches are not listed; a public one can be found by searching a team or player name. Private matches stay private, and hidden pages never show | Free         |
| New home page (product page)    | The signed-out home page becomes the product page, with the public matches in it. See [Home page](#home-page). Design mockup with 2–3 directions first                                                                                                                       | Free         |
| Roles written down              | One ADR. Roles are hats one person can wear; see [Roles](#roles)                                                                                                                                                                                                             | —            |
| Production backups              | A nightly locked copy now ([ADR 0027](../adr/0027-nightly-locked-backups.md)); the Supabase paid plan with daily backups, and one practised restore, before the first real tournament                                                                                        | —            |
| Domain and contact email        | When the domain is bought                                                                                                                                                                                                                                                    | —            |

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

| Idea                               | Why                                                                                                                                                                               |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Our own LED scoreboard to sell     | A hardware product: manufacturing, stock and repairs. Big-screen mode on a TV covers the need for now. Worth a pilot later; see [Scoreboard hardware](#scoreboard-hardware-later) |
| Captains confirm the result        | Adds work for captains at the end of every match. Verified stats can come from tournament matches with an assigned scorer instead                                                 |
| Announcer mode (spoken commentary) | Little value over the written commentary we already have                                                                                                                          |
| A marathon and running-events app  | A separate product. See [Other products](#other-products)                                                                                                                         |

## Home page

The signed-out home page is where every new visitor lands, so it becomes the product page. Live matches from real games show the app working better than any screenshot.

**Sections:**

1. Top: the line "Other apps score your matches. Cricoraa runs your tournament.", a "Start scoring free" button, and a phone showing the scoring screen.
2. Live now and recent results, with search ([above](#finish-v02-before-it-goes-public)).
3. How it works in 3 steps: create a tournament, score ball by ball (even offline), share the live link.
4. What's different: every local rule, the points table with NRR done right, works without internet, all stats free and no ads on scorecards.
5. Screenshots of scoring, scorecard, points table, player page and admin tools, on phone and desktop.
6. A short part each for organizers, players and fans.
7. Questions: is it free, does it work offline, can I use my local rules.
8. Latest from the blog, and the footer.

**How:**

- A design mockup with 2–3 directions first, in our theme colours and fonts; the product owner picks.
- Screenshots taken by Playwright from demo data on every release, so they never show an old screen.
- The text is in the HTML for search engines, as for the blog; pictures load as the visitor scrolls, so the page stays fast.
- Other apps are compared by feature, never by name.
- Best on our own domain, which is bought before v0.2 goes public.

**When:**

| When                        | What                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------ |
| v0.2, before it goes public | Mockup, then the page: top, live matches and search, how it works, what's different, screenshots, questions  |
| v0.2.x                      | Sections for the streaming overlay, player cards and the Android app (Play Store button), a short demo video |
| v1.0                        | A pricing page, when Pro is sold                                                                             |

## Streaming overlay

Local tournaments stream on YouTube and Facebook with OBS, and often pay someone for a score overlay. We already have every ball live, so the overlay is that same data drawn differently.

- **Setup:** on the match page, "Streaming overlay" gives a link. In OBS (or another app that shows a web page) the organizer adds it as a Browser Source. The background is see-through.
- **Shows:** both teams, score, overs, run rate, target and runs needed; the two batters and the bowler; this over as ball circles; a short banner for four, six, wicket, fifty and hundred (from the #67 celebrations); a summary between innings and at the end.
- **Layouts:** a bar along the bottom and a corner box, with the tournament logo.
- **Cards:** a new batter or bowler gets a card with their details and figures, and a round spot for their photo once players can add one (v0.3); a wicket gets a card with the batter's innings and the fall. Decided in [ADR 0029](../adr/0029-streaming-overlay.md).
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

**WhatsApp codes first, in v0.2.x, if they work for a small beta without full Meta business verification** (to be checked before building; unverified accounts have message limits). **SMS waits for v1.0**, because DLT registration needs a registered business. WhatsApp is cheaper and needs no DLT; SMS reaches phones without WhatsApp. Sign-ins are rare because sessions last, so 1,000 sign-ins cost roughly ₹150–300.

**Must have:** a bot check on the sign-in form and limits per number and per device. Without them someone can send thousands of codes at our cost.

**Depends on:** the domain, and for full limits on WhatsApp and for SMS, the registered business at v1.0.

## Roles

Roles are hats, not kinds of people ([ADR 0028](../adr/0028-roles-are-hats.md), building on [ADR 0019](../adr/0019-team-roles-and-player-accounts.md) and [ADR 0021](../adr/0021-platform-admins.md)). One account can organize tournament A, captain a team and play in tournament B.

- **User:** anyone signed in.
- **Player:** a name in a squad. Many never sign in; when they do, they claim their record.
- **Captain and team owner:** run their team and its squad.
- **Organizer:** full control of their own tournaments only. **May play**, as organizers often do in local cricket. Everything they change is recorded and visible on the match page.
- **Admin:** platform staff, separate. Being an organizer or captain gives no admin rights, and admin rights don't open private matches. Every admin action is logged.
- **Later:** auctioneer and team owner roles for the auction (v0.3).

## When v0.1.x happens

The v0.1.x items stay, folded into v0.2.x:

- **Before the first real tournament:** #87 second half (mid-over bowler change, retire and penalty between overs). Scorers will need these in real matches. Done.
- **With player cards:** player of the match (#69) and charts (#68), because both are made to be shared.
- **v0.2.x:** Kannada and Hindi (#70).

## Scoreboard hardware (later)

An outdoor LED scoreboard, readable in daylight, that an organizer buys once and runs on ordinary power. It shows our big-screen page from a small Android stick, so the software is what we already build.

**What one board of about 6 × 3 ft costs to make (rough, from seller listings):**

| Part                                                             | Cost                     |
| ---------------------------------------------------------------- | ------------------------ |
| 36 outdoor full-colour P10 modules (320 × 160 mm), ₹350–750 each | ₹13,000–27,000           |
| Controller card, power supplies, cables                          | ₹8,000–13,000            |
| Weatherproof frame and stand                                     | ₹10,000–20,000           |
| Android stick to show the page                                   | ₹3,000                   |
| Assembly, testing, delivery                                      | ₹6,000–9,000             |
| **Total**                                                        | **about ₹40,000–70,000** |

**Earning from it:**

| Way             | Price to test               | What we keep                                                                   |
| --------------- | --------------------------- | ------------------------------------------------------------------------------ |
| Sell it         | ₹80,000–1,20,000            | About ₹25,000–40,000 a board, before warranty and repairs                      |
| Rent it         | ₹3,000–5,000 a day          | Pays back after about 15–20 rental days; then profit, minus transport and wear |
| Bundle with Pro | Board plus Organizer Annual | The board brings the subscription, which earns every year                      |

**Compared with what organizers use now:** a projector washes out in daylight, and a rented LED wall costs roughly ₹50–150 per sq ft per day plus transport. A board they own pays for itself in a season of tournaments.

**Risks:** money tied up in stock, rain and dust damage, repairs in other cities, and theft at grounds. It needs about 0.5–1 kW, so a generator or inverter where there is no power.

**The lean first step:** big-screen mode works with **any** LED panel that takes HDMI. We partner with local LED rental vendors first, who already own panels, and build one or two boards of our own as a pilot only when organizers ask for it. Not planned for now.

## Costs and earning

### What it costs us to run (rough)

| Item                                | Cost                                                  | When                             |
| ----------------------------------- | ----------------------------------------------------- | -------------------------------- |
| Supabase paid plan                  | $25 a month (about ₹2,100)                            | Before the first real tournament |
| Domain                              | about ₹1,000 a year                                   | Before v0.2 goes public          |
| Cloudflare, GitHub, Sentry, PostHog | ₹0 on free plans                                      | Now                              |
| Google Play                         | $25 once                                              | v0.2.x                           |
| Sign-in codes                       | about ₹0.12–0.25 each, so ₹150–300 per 1,000 sign-ins | With mobile sign-in              |
| Apple developer                     | $99 a year (about ₹700 a month)                       | v1.x                             |
| Payment gateway                     | about 2% of each sale                                 | v1.0, with billing               |

**About ₹2,500–3,000 a month at first, about ₹3,500 with the iPhone app.** GST registration becomes required once yearly earnings pass ₹20 lakh.

### What it can earn (guesses to test)

| Stage              | Sales a month                                                                                                | Earning a month |
| ------------------ | ------------------------------------------------------------------------------------------------------------ | --------------- |
| First sales (v1.0) | 3 Tournament Pro at ₹1,499                                                                                   | about ₹4,500    |
| One city           | 10 Tournament Pro, 2 Organizer Annual (₹4,999, spread over the year), 3 auctions at ₹699, 2 venues at ₹1,499 | about ₹20,000   |
| Several cities     | 40 Tournament Pro, 10 Organizer Annual, 10 auctions, 10 venues, 5 clubs at ₹699                              | about ₹90,000   |

Scoreboard hardware, if piloted, comes on top: one board sold earns about ₹25,000–40,000 once.

The first stage already covers the running costs. The numbers are guesses until real organizers pay. Until v1.0 the running costs, about ₹2,500 a month, are paid personally.

## Before we earn (v1.0)

The founder has a full-time job. Before Cricoraa takes any money:

- **Check the employment contract** for rules on side work, who owns work made while employed, and conflicts of interest. Ask HR in writing or a lawyer if unclear. Until then, Cricoraa is built on personal time, a personal laptop and personal accounts, and stays free.
- **Register the business**, most simply as a sole proprietorship: Udyam registration, a current bank account, a payment gateway such as Razorpay, and GST once yearly earnings pass ₹20 lakh. Check the current steps with a chartered accountant.
- **Then:** SMS sign-in (DLT), full WhatsApp limits (Meta business verification), billing and the first sales.

## Other products

**A marathon and running-events app** was suggested. India has roughly 1,500 timed running events a year, and the running economy is put at about $450 million a year. It could earn well, but:

- It is a different product: registration, bibs, chip timing (RFID hardware at the start and finish), live tracking, results, photos and certificates.
- Established timing companies and big organizers already serve the large races.
- One person can't build two products at once without both suffering.

**Decision:** parked until Cricoraa has paying organizers (v1.0). Much of what we build for organizers (registration with UPI, branding, posters, public results pages) could later serve running events too. Before any code, talk to 3–5 race organizers about what they pay for today.

## Answers (2026-12-23)

1. **Quick matches on the home page:** not listed. Public ones can be found by searching a team or player name; private ones stay private.
2. **The organizer plays in their own tournament:** yes, with every change they make visible on the match page. They can send a neutral scorer a link for their own team's matches.
3. **Sign-in codes:** WhatsApp and SMS both stay in the plan; we choose when we build it.
4. **The order:** below, approved.

## Order

1. **Finish v0.2 for the public:** the new home page (mockup first) with public matches and search, roles ADR, #87 second half, production backups and a practised restore, domain and contact email.
2. **v0.2.x Growth:** streaming overlay first, then player cards and badges with player of the match (#69) and charts (#68), ground QR code and big-screen mode, change history, Android app, mobile sign-in (after the domain), Kannada and Hindi (#70), visual polish (mockup first).
3. **v0.3 Auction.**
4. **v0.4 Organizer:** registration with UPI, templates and the 2-minute wizard, grounds with maps and time slots, poster templates, player import, push notifications, tournaments near me and looking for a team.
5. **v0.5 CricketIQ:** qualification simulator, AI reports and commentary.
6. **v1.0 Pro:** business registered first, then billing, branding, sponsor slots, premium themes, SMS sign-in. The first sales happen here; until then Pro is free for beta organizers.
7. **v1.x** (the releases after 1.0): iPhone app, ClubOS, venue leagues.
8. **Later, not planned:** scoreboard hardware. A lot of work; looked at again only when organizers ask for it.
