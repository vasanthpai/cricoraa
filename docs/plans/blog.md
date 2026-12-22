# Plan: blog with match stories and stats articles

- Status: approved 2026-12-22 with the recommended answers; built in #134, #135, #136 and the PR that ticks it in the roadmap
- Date: 2026-12-22
- Issue: #81. Part of v0.2 League, the first public release ([roadmap](../roadmap.md))
- Never: betting or fantasy tips ([product vision](../product-vision.md))

## Why

Two reasons, both about being found:

- **Search.** Someone searching "T10 tennis-ball tournament Bengaluru" or "highest chase box cricket" should land on Cricoraa. Today every page is a single-page app that search engines see as almost empty.
- **A reason to come back.** Organizers and players share a story about their own tournament far more readily than an app link.

The blog is a small part of v0.2. It must not become a second product, so the first version is deliberately narrow.

## What exists today

| Thing                   | Today                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------------- |
| Promotion tab           | Totals and records from public matches, ready to copy (`admin_highlights`). Only public, unhidden matches |
| Tournament stats engine | Leaderboards, records and awards for one tournament, computed in the app from snapshots                   |
| Link previews           | Pages Functions add title, description and picture for `/m/…` and `/t/…`                                  |
| Pictures                | The public `images` bucket, with folders that only their owner may write                                  |
| Cities                  | **Not recorded.** `ground` is free text, so "in Bengaluru" can't be a filter yet                          |
| Players' ages           | **Not recorded.** Accounts are 18+, but typed-in players can be any age                                   |

## What it looks like

- **`/blog`**: the newest posts as cards (cover picture, title, one line, date). Public, no sign-in.
- **`/blog/<slug>`**: one post. Title, cover, date, body, and at the end links to the matches, tournaments and players it mentions.
- **Admin → Blog**: a list of drafts, scheduled and published posts, and an editor with a preview beside it on a computer.
- A **Blog** link in the footer of public pages and in the top menu on a computer. Not in the phone's bottom menu, which is for scoring.

### A post

Written in Markdown: headings, bold, lists, links and pictures. No raw HTML, so a post can't run scripts.

**Stats blocks** sit on their own line and show live figures from our own matches:

```stats
leaderboard: most runs
format: T10
period: 2026-12
limit: 10
```

| Block       | Shows                                          | Examples                                                     |
| ----------- | ---------------------------------------------- | ------------------------------------------------------------ |
| Leaderboard | A ranked list of players or teams              | Most runs, most wickets, most sixes, best strike rate        |
| Record list | The top performances, each linked to its match | Highest scores, best bowling, highest totals, biggest chases |
| Single stat | One big number with a line of text             | Matches scored this month, sixes hit this season             |

Filters for every block: a **tournament**, a **format** (overs per innings), a **period** (a month, a year or all time). The editor shows the block's result in the preview as you type.

## Decisions to make

| #   | Question                         | Recommendation                                                                                                                                                     | Why                                                                                                                                                    |
| --- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Who writes?                      | **Admins only** in v0.2. Organizers writing about their own tournament comes with v0.4 Organizer                                                                   | No moderation queue to build or run while there is one admin                                                                                           |
| 2   | Where are posts kept?            | **In the database** (`posts` table), written in Admin → Blog                                                                                                       | Writing and scheduling without a code change or a deploy; organizers can write later with the same table                                               |
| 3   | Stats in a post: live or frozen? | **Live, from public matches only.** A block for a past month stops changing by itself                                                                              | Frozen copies go stale after a correction, a hidden page or a deleted account. Live blocks follow all three automatically                              |
| 4   | Draft posts made from data?      | **Not in the first version.** Start with a "Copy as Markdown" button on the Promotion tab that writes blocks for this month's records                              | Templated articles read as spam to search engines and to people. Real stories need someone who was there                                               |
| 5   | Players who may be under 18      | **Blocks count everyone but name only players linked to an account (18+).** Others show as their team's "player". An admin can also exclude any player from blocks | We don't record ages. Accounts are 18+ by confirmation, so they are the only names we know are adults. Admin exclusion covers a request to be left out |
| 6   | Search engines                   | **A Pages Function writes the post's text into the page**, with its title, description and picture, plus `sitemap.xml` and `robots.txt`                            | The same approach as the live link preview. Crawlers that don't run JavaScript still read the whole post                                               |
| 7   | Comments                         | **None.** Share buttons only                                                                                                                                       | Comments need moderation, and WhatsApp is where people talk anyway                                                                                     |
| 8   | Language                         | **English first.** Kannada and Hindi posts with the app translation work (#70)                                                                                     | One language to check before publishing                                                                                                                |

### Rules for what is published

- Only public, unhidden matches in public tournaments feed a block, as on the Promotion tab.
- Before naming a tournament or a team in a story, ask its organizer.
- A deleted account's player shows as "Former player" in every block, because blocks read the live data.
- Anyone can ask for a post to be changed or taken down through the contact address. An admin can unpublish at once.
- Never odds, predictions, betting or fantasy tips. This is a check in the admin's publish step, not only a promise.

## How it is built

- **`posts` table:** `slug` (unique), `title`, `summary`, `body` (Markdown), `cover_path`, `status` (draft, published), `publish_at`, `author_id`, `created_at`, `updated_at`. RLS: everyone reads published posts whose `publish_at` has passed; admins read and write everything. Scheduling needs no timer, because readers simply can't see a post before its time.
- **`excluded_players` table:** players an admin left out of stats blocks. Admins only.
- **`blog_stat(block jsonb)`**: a security definer function that answers one stats block from public matches only, with the rules above. Readable by anyone, so the post page and the Pages Function use the same answer. The figures come from match snapshots, like `admin_highlights`.
- **Covers:** uploaded to `images/posts/<post id>/<random>.jpg`, made 1200×630 on the phone like the match card, and used as the link preview's picture.
- **Markdown:** our own small reader (`apps/web/src/features/blog/markdown.ts`) instead of a library: headings, bold, italic, lists, quotes, links, pictures and stats blocks, nothing else. It never produces HTML from the text, links only go to the web, our pages or email, and pictures only over https. It has no dependencies, so the Pages Function can use the same file. The blog pages load separately, so scorers never download it.
- **Pages Function `functions/blog/[slug].ts`:** reads the post as an anonymous visitor and writes its title, tags and HTML into the page. The app then takes over in the browser.

## PRs

| #   | What                                                                                                                      | Needs approval |
| --- | ------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 1   | `feat(db)`: `posts`, `excluded_players`, `blog_stat` with the three block types, RLS and pgTAP tests                      | yes (database) |
| 2   | `feat(web)`: Admin → Blog: list, editor with live preview and stats blocks, cover upload, schedule, publish and unpublish | no             |
| 3   | `feat(web)`: `/blog` and `/blog/<slug>`, blocks rendered on the page, share buttons, links in footers and the top menu    | no             |
| 4   | `feat(web)`: Pages Function for posts, `sitemap.xml`, `robots.txt`; "Copy as Markdown" on the Promotion tab               | no             |

## Open questions

- **Cities.** The best searches name a city. Adding a city to tournaments (a list, not free text) is a small change that would make "in Bengaluru" blocks possible. Suggested for v0.2 as well, after this plan; it needs its own decision because organizers must fill it in.
- **Who writes the first posts?** The blog only helps if posts appear regularly. One story per real tournament is a realistic start.
