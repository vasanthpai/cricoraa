# Cricoraa — project memory for Claude Code

Cricoraa is a cricket tournament platform for grassroots cricket: offline-first ball-by-ball
scoring, every format and local rule, points tables and NRR, then organizer tools, analytics
and clubs. Solo-founder product, built in public as a portfolio piece, run like a real product.

@AGENTS.md

## Where things are decided

Read these before planning work in their area. They are the source of truth; this chat is not.

- Product vision and positioning: @docs/product-vision.md
- Releases, gates and the current checklist: @docs/roadmap.md
- Architecture and data flow: docs/architecture.md
- Every rule, format and result the engine supports: docs/rules-engine.md
- Database tables and RLS: docs/data-model.md
- Testing strategy: docs/testing.md
- Environments, secrets, releases: docs/environments.md, docs/releasing.md
- How we work with coding agents: docs/ai-workflow.md
- Themes and design tokens: docs/theming.md
- Past decisions: docs/adr/

## Current focus

v0.1 "Scorebook" — see the checklist in docs/roadmap.md. Update that checklist as items land.

## Keeping memory current

When a decision is made in a session (new rule, schema change, changed plan), update the
relevant doc in the same PR, and add an ADR in docs/adr/ for anything significant.
