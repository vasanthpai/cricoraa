# 0004. Use Supabase as the backend

- Status: accepted
- Date: 2026-12-03

## Context

Zero budget, solo developer, need Postgres, auth, realtime updates, server functions and multi-tenant security.

## Decision

Supabase: Postgres with Row Level Security as the authorization layer, Supabase Auth, Realtime for live scores, Edge Functions for validated writes. No custom API server. Two free projects for staging and production; local development with the Supabase CLI.

## Consequences

Fast to build and free to start. Security depends on correct RLS policies (reviewed in every migration, linted in CI). Free projects pause when idle; production moves to the Pro plan once real tournaments depend on it. Plain Postgres keeps an exit path open.
