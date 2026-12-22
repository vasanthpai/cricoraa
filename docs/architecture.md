# Architecture

Cricoraa is a **modular monolith with event sourcing**: one codebase, one Postgres database, clear module boundaries, and every ball stored as an immutable event. The same engine package runs on the scorer's phone and on the server.

## How a ball travels

```
Scorer's phone                        Supabase                         Viewers (no login)
──────────────                        ────────                         ──────────────────
Scoring screen                        submit-events (edge function)    Live match page
   │ one tap                            │ checks scorer lock              ▲
   ▼                                    │ replays with the SAME engine    │ Realtime
Engine (in browser) ── validates        ▼                                 │
   │                                  match_events (append-only) ───► match_snapshots
   ▼                                                                      │
Offline outbox (IndexedDB) ── sync ──►                                Tournament page, link previews
```

1. The scorer taps a button. The engine applies the event locally and the score updates instantly, with or without signal.
2. The event is written to the outbox (IndexedDB) with a `clientId` idempotency key and a sequence number.
3. When online, the outbox sends events to `submit-events`, which checks the scorer lock, skips events it already has (same `clientId`), replays the full log with the engine and rejects anything invalid. The checks are `handleSubmit` in `packages/sync`, shared with the phone's sync code and tested with Vitest.
4. Accepted events are appended to `match_events` and the replayed state is written to `match_snapshots` in one transaction (`submit_match_events`), so the log and the live score can never disagree.
5. Viewers subscribe to the snapshot row through Supabase Realtime. Public pages can be cached at the CDN for a few seconds.

**Offline behaviour:** the scorer always sees their own live score. Opening a match to score saves its setup (rules, teams, XIs) in IndexedDB (`matches` table), so scoring keeps working without signal after the first open. Scoring writes each event to the outbox before the screen updates; the screen state is `replay(conditions, events)` of that log. The scorecard and over-by-over view are worked out from the same log on the phone (maidens, fall of wickets and the over list come from the order of the balls; every total comes from the engine), so they also work offline. Viewers see the last synced score with an "updated N min ago" label until the scorer reconnects; then queued balls sync in order.

### Sync

`apps/web/src/lib/sync.ts` sends the outbox to `submit-events`; `packages/sync` defines the request and reply both sides use.

- Each phone has a random id (Dexie `settings`), used for the scorer lock ([ADR 0012](adr/0012-scorer-lock.md)). Opening the scoring screen takes or renews the lock.
- After every saved event, at start-up, after signing in and when the phone comes back online, unsynced events are sent in `seq` order, at most 200 per request. An event is marked synced only after the server accepts it (or reports it already has it).
- No reply or a server error: retry after 1 s, 2 s, 4 s… up to 1 minute, and at once when the `online` event fires.
- 409 out of order: if the server has fewer events than the phone thought, the missing ones are marked unsynced and sent again; if it holds other events at those numbers, sync stops with a conflict (another phone scored the match).
- 404 match not found (deleted on the server, or from a database that was reset): the phone remembers the match is gone and stops sending it, so app starts don't keep asking. Its balls stay in the outbox; the status line says the match isn't on the server any more.
- 422: the refused event is marked with the engine's reason and sync stops there.
- 403: the phone tries to take the lock once; if another phone holds it, sync stops with "another phone is scoring".
- Only the phone holding the scorer lock opens the scoring pad; another phone waits with the server's score until it is handed scoring, or takes over deliberately when the scoring phone is off or lost ([ADR 0012](adr/0012-scorer-lock.md)). The scoring screen shows the sync state under its top bar ("✓ Synced", "3 balls waiting", "Offline · … saved on this phone", "Sync problem: tap for details"). Tapping it explains and offers **Try again**, **Hand over scoring** (confirm; sends what is waiting, releases the lock, leaves the scoring screen), or after a conflict **Use the server's scoring**.
- A phone that gains the lock starts from the server's events (loaded into the outbox, marked synced); the phone that kept it continues with its own copy. After a conflict the scorer can choose the server's version (the server log is never changed by it).
- The home screen lists **In progress on this phone**: matches with events here and no result, from the cached setup and the outbox, so a restart leads straight back.

### Admin checks

When `submit-events` refuses someone who may score the match, it notes the match, reason and event number in `sync_refusals`, which System health lists. The `admin` edge function replays a match's stored events and compares the result with its snapshot (`handleAdmin` in `packages/sync`); Rebuild writes the snapshot again in one transaction, unless a ball arrived meanwhile. Events are never written there ([ADR 0021](adr/0021-platform-admins.md)).

The `delete-account` edge function erases the person who is signed in and keeps the cricket (`handleDeleteAccount` in `packages/sync`, [ADR 0023](adr/0023-delete-my-account.md)): our data in one transaction, then pictures, the sign-in and its log.

### Live page

`/m/:matchId` is public (no sign-in). It reads the match and its events as the anonymous role, so Row Level Security hides private matches ("This match isn't public"). The viewer's phone replays the events with the same engine and shows the header, chase and scorecard the scorer sees.

- Supabase Realtime announces each new `match_snapshots` row; the page then fetches only the events after the last `seq` it holds. A 30-second poll backs it up when Realtime drops.
- After 2 minutes with no new balls the page says "Updated N min ago", because the scorer may be offline.
- **Share** uses the phone's share sheet, or a `wa.me` link where there is none. The match page and the scorer's scorecard screen offer the same link for public matches.
- **Link preview:** WhatsApp doesn't run JavaScript, so the Cloudflare Pages Function `apps/web/functions/m/[matchId].ts` adds the title and `og:` tags ("Lions 85/3 (8.2 ov) v Tigers", "Live · Tigers need 40 off 22") to `index.html` with `HTMLRewriter`. It reads the public match through the REST API using `live-config.json`, which the build writes with the public Supabase URL and anon key. The tags come from `liveHead` in `src/features/live`, which is unit tested. For a finished match it also adds `og:image`, the match card the scorer's phone uploaded, with its ETag as a version so WhatsApp fetches a corrected card. Without a card the preview stays text only. On any failure the plain page is served.
- **Blog for search engines:** `functions/blog/[slug].ts` and `functions/blog/index.ts` add the title, preview tags (an article with its cover), a canonical link and `BlogPosting` JSON-LD. They also put the post's HTML, with its stats blocks' figures, inside `#root`, so search engines read the text without running JavaScript; the app replaces it when it starts. They read only published posts whose time has come, as an anonymous visitor. `functions/sitemap.xml.ts` lists the home page, `/blog` and every post. `functions/robots.txt.ts` keeps the app's private screens out and blocks everything on staging and preview copies (any `*.pages.dev` address other than `cricoraa.pages.dev`). The code is `blog-head.ts` in `src/features/blog`, unit tested. Posts are read with the same Markdown reader as the app (`markdown.ts`), which never turns text into HTML.

### Summary card

**Share summary card** (scorer, match page, live page) makes a PNG on the phone, with no server, so it works offline. `matchSummary` (`src/features/summary`, unit tested) picks the scores, result, top 2 batters and bowlers per side from the scorecard, which comes from the engine's replay, so the card and scorecard always agree. `summary-card.ts` draws it on a 1080×1350 canvas with the current theme's `--cr-*` tokens. Team names and the result wrap rather than being cut; a long player name is shortened but the figures never are. The phone's share sheet gets the image file where it accepts files; elsewhere it downloads. The link preview has no image yet (planned).

### Commentary and milestones

`commentary(conditions, events, roster)` (`src/features/commentary`, unit tested) writes the ball-by-ball commentary from the event log: it replays the resolved events (after undos and corrections) one at a time and compares each state with the one before. Each delivery gives a line ("Tarun to Lalit, FOUR!", with the over, the score and a free-hit prefix), and the replay adds lines for new batters and bowlers, end-of-over summaries, innings ends and the result. Like the scorecard, it needs no server and works offline, and every phone that has the same events writes the same lines.

The same pass finds **milestones**: team fifties, a batter's fifty and hundred, 50-run partnerships, five wickets, a hat-trick (three wickets credited to the bowler on his consecutive legal balls; a run out or any other legal ball breaks the run, and a note after two says he is on a hat-trick), and the result. The Commentary tab (scorer, match page and live page) highlights them. `Celebration` pops a short banner on the scorer and live pages when a milestone arrives while the page is open (ones already in the match when it loaded are not shown again). It is a polite live region, and the animation runs only when the phone doesn't ask for reduced motion. Push notifications for milestones come later with #78.

## Modules

| Module  | Package / folder     | Depends on                                         |
| ------- | -------------------- | -------------------------------------------------- |
| Schema  | `packages/schema`    | zod                                                |
| Engine  | `packages/engine`    | schema (types only at runtime boundaries)          |
| Sync    | `packages/sync`      | engine, schema (submit protocol and checks)        |
| Themes  | `packages/themes`    | —                                                  |
| Web app | `apps/web`           | engine, schema, sync, themes, Supabase, Dexie      |
| Preview | `apps/web/functions` | web app's preview code (Cloudflare Pages Function) |
| Backend | `supabase/`          | engine + sync bundle (`pnpm build:functions`)      |

Dependencies only point downwards. The engine never imports UI, storage or network code (ESLint enforces it).

## Why this shape

- **One engine everywhere** removes the classic bug of client and server disagreeing on the score. ([ADR 0002](adr/0002-event-sourced-scoring.md))
- **Rules as data** lets organizers configure formats without deploys. ([ADR 0003](adr/0003-rules-as-data.md))
- **Supabase** gives Postgres, auth, realtime and functions on a free tier with RLS-based multi-tenancy. ([ADR 0004](adr/0004-supabase-backend.md))
- **PWA first, Capacitor later** reuses the same React code for Android and iOS. ([ADR 0005](adr/0005-pwa-first-capacitor-later.md))

## Scaling path

| Stage           | Trigger                                      | Change                                                          |
| --------------- | -------------------------------------------- | --------------------------------------------------------------- |
| Free tier       | Up to v0.2                                   | Nothing                                                         |
| Supabase Pro    | Paying users, or production must never pause | Upgrade plan, daily backups                                     |
| Busy match days | Hundreds of viewers on one match             | CDN-cache public pages; viewers subscribe to snapshots only     |
| Large data      | Millions of events                           | Partition `match_events` by month; materialized views for stats |
| Heavy analytics | CricketIQ queries slow the app               | Read replica or a separate analytics store                      |
| Many teams      | Several developer teams                      | Split realtime or analytics into separate services              |

## Mobile

Capacitor wraps the PWA as Android (after v0.2) and iOS apps. Engine, schema and API code are shared by every client; only screens differ.
