# 0018. Images in public storage, contacts in a private table

- Status: accepted
- Date: 2026-12-14

## Context

Organizers want logos, banners, team colours and player details on pages anyone can open, and they also want to keep each team's phone number. Teams are readable by everyone, so a phone number must not be a column there. Images need somewhere to live, and phones take photos of several megabytes.

## Decision

- **One public Supabase Storage bucket, `images`**, for team and tournament pictures: PNG, JPEG or WebP, 1 MB at most, no SVG (it can carry scripts). Files are at `teams/<id>/<random>` and `tournaments/<id>/<random>`; only the owner of that team or tournament can upload, list or delete there.
- **Rows store a path, never a link**, and a check ties the path to the row's own id. A page can then only load pictures uploaded here, not a tracker on another site.
- **Pictures are resized on the phone** (logo 320 px, banner 1200 × 400) and drawn again, which also drops hidden data such as where a photo was taken. A replaced picture gets a new name, so it can be cached for a year.
- **Contacts are in `team_contacts`**, which only the team's owner can read. In v0.2 the organizer owns the teams in the tournament. When team roles arrive (#71), who can read it is decided again.
- **The usual captain is a flag on the squad row**, so a captain is always in the squad. A foreign key from `teams` to the squad would also have made the app's existing team queries ambiguous during a deploy.
- **A team colour is data.** It is only a ring around the badge, so themes and text contrast are not affected ([ADR 0007](0007-design-tokens.md)).

## Consequences

- Anyone who has a picture's exact link can open it, even for a private tournament. The names are random and can't be listed.
- Deleting the old file after a replacement is best effort, so a few unused files can stay behind.
- Player photos are not included. They come in v0.3 with profile claims, which also cover consent for under-18s.
- `teams.logo_url` was never used and can be removed in a later release.
