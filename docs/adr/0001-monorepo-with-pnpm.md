# 0001. Use a pnpm monorepo

- Status: accepted
- Date: 2026-12-03

## Context

The cricket engine must be shared by the web app, edge functions and, later, mobile apps. A solo developer needs one place to change, test and release everything.

## Decision

One repository with pnpm workspaces: `apps/*` for deployables, `packages/*` for shared libraries (`engine`, `schema`, `themes`). Packages are consumed as TypeScript source; no separate publishing.

## Consequences

Atomic changes across engine and UI in one PR; one CI pipeline. Edge functions (Deno) need a bundling step (`pnpm build:functions`) to consume workspace packages.
