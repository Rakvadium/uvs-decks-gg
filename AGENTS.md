# AGENTS.md

## Stack

Next.js 16 (App Router, React 19) with a Convex backend. Bun is the package manager and runner.

## Commands

- **Local dev:** `bunx convex dev` (local backend) plus `bun run dev` (port 8090, or `PORT` in `.env.local`).
  - Multi-game hosts: `http://tcgdecks.localhost:8090` (apex), `http://uvs.tcgdecks.localhost:8090` (UniVersus), `http://cyberpunk.tcgdecks.localhost:8090` (Cyberpunk TCG). Plain `localhost:8090` is single-game UVS.
  - Local test account: `LOCAL_TEST_*` in `.env.local`; `bun run local:seed --admin` (re)creates it. Details, snapshot refresh, and worktree caveats: [docs/local-convex.md](docs/local-convex.md).
- **New worktree:** run `bun install` then `bun run worktree:setup` before anything else.
- **CI gates:** `bun run typecheck`, `bun test`, `bun run lint`.
- **Design lint:** `bun run lint:design` checks design-system rules (`docs/UI_UX_DESIGN.md`); `bun run design:codemod` applies mechanical fixes. Live catalog at `/design` in dev/previews.

## Hard rules

- **Production Convex is `honorable-shrimp-618`.** The dashboard labels it `dev:`, but it serves the live site. The main checkout's `.env.local` targets a local backend instead; production values live in the gitignored `.env.local.live-backup`. Never run a Convex CLI command, migration, or deploy against production without the owner's explicit approval of the exact command.
- Branch work uses a local Convex deployment ([docs/local-convex.md](docs/local-convex.md)). Production Convex deploys come from `dev`/`master`. Before and after a deploy, diff the full `convex function-spec` output, not just function names.
- Write env var names, never values, in tracked files, commits, PR text, and logs.
- PRs target `dev`.

## Reference docs

See [docs/README.md](docs/README.md).
