---
name: verify-uvs-decks-gg
description: "Run tcgdecks.gg (Next.js + Convex) against a throwaway anonymous local Convex backend, drive it in headless Chrome the way a user does, and capture screenshots and accessibility snapshots as proof. Use before calling a UI, auth, deck or Convex change done, or to reproduce a reported bug in the real app."
---

# Verify uvs-decks-gg

The real path is a person in a browser: the Next.js app on top of Convex functions, auth and data. This skill starts both against an **anonymous local Convex backend** that it owns, drives Chrome through `playwright-core`, and writes proof. It never talks to a cloud deployment.

Run everything from the repo root with `bun`. The harness is `.agents/skills/verify-uvs-decks-gg/scripts/verify.ts`.

```bash
bun .agents/skills/verify-uvs-decks-gg/scripts/verify.ts launch
bun .agents/skills/verify-uvs-decks-gg/scripts/verify.ts doctor
bun .agents/skills/verify-uvs-decks-gg/scripts/verify.ts drive deck-create
bun .agents/skills/verify-uvs-decks-gg/scripts/verify.ts cleanup
```

Every command takes `--port N` (default `8190`, or `UVS_VERIFY_PORT`). Use the same port for every command of one instance.

## Safety

Production Convex is `honorable-shrimp-618` and serves the live site. `launch` refuses to start when `.env.local` names any deployment that is not `anonymous:`, or when the shell sets a different `CONVEX_DEPLOYMENT`. A worktree set up with `bun run worktree:setup` has a `local:` `.env.local` that shares the main checkout's backend; move that file aside before verifying, and put it back after `cleanup`. Never point this skill at a `dev:` or `prod:` deployment.

## Launch

Needs `bun install` once and Google Chrome (`UVS_VERIFY_CHROME`, `CHROME` or `CHROME_PATH`, else the standard install path). No Convex login and no secrets.

`launch`:

1. Runs `bunx convex dev --tail-logs disable` with `CONVEX_AGENT_MODE=anonymous`, detached. The first run writes `.env.local` (`CONVEX_DEPLOYMENT=anonymous:anonymous-agent`, `NEXT_PUBLIC_CONVEX_URL=http://127.0.0.1:3210`) and keeps backend data in `.convex/local/default/`. Both are gitignored. It waits for `Convex functions ready`, and keeps watching `convex/`, so a backend edit is live a few seconds after you save it.
2. Sets `JWT_PRIVATE_KEY` and `JWKS` (a fresh RSA key, only when missing) and `SITE_URL` on that deployment with `convex env set`, so password sign-up works.
3. Runs `bun x next dev -p <port>` detached and waits until `GET /sign-up` returns 200.

It prints `result: ok` and `base: http://localhost:<port>`. Plain `localhost` is the standalone UniVersus host (no game switcher, local sign-in). State and logs (`convex.log`, `next.log`, `state.json`) live in `<os tmpdir>/uvs-verify/<port>/`. A failed launch stops what it started.

The backend starts empty: no cards, sets or formats. The gallery shows nothing, and the browser console logs catalog sync errors (`claimCatalogSyncBudget` rate limits, catalog 404s). That noise is expected on an empty backend and is not a failure. Flows that need cards need a seed you add through the app or `bunx convex run` against this anonymous deployment.

## Doctor

`doctor` is read-only. `result: ok` means both recorded pids are alive, `<convex url>/version` and `<base>/sign-up` return 200, and HEAD still matches the commit at launch. Anything else prints `result: not-ok` and `recovery: cleanup, then launch`.

## Drive

`drive <journey>` runs `journeys/<journey>.ts`, or any `.ts` file path, in a fresh headless Chrome profile (1280×800). Pass `--headed` to watch it. A journey default-exports `async (ctx) => {}` where `ctx` is `DriveContext` from `scripts/verify.ts`: `page`, `context`, `baseUrl`, `evidence`, `log(line)` and `shot(label)`. Locate by role and accessible name. Any thrown error (a Playwright `waitFor` timeout included) fails the run.

It prints each `log` line, every console error (first line only), then `result: pass` (exit 0) or `result: fail` with `reason:` (exit 1). On failure it takes a `failure` screenshot first.

### `deck-create`

The core journey, through real auth, mutations and queries:

1. `/sign-up` with a new random user, submits **Create account**.
2. Lands on `/home` with the heading `Welcome back, <username>`.
3. Sidebar **Decks**: heading `Decks`, text `No decks yet`.
4. **New Deck**, types `Verify deck <suffix>` in **Deck name**, **Create Deck**.
5. URL becomes `/decks/<id>` and the page heading is exactly that deck name.
6. `/decks`, then a reload: the deck name is still listed.

Write a new journey under `journeys/` for a new user path, and keep each assertion on something a user sees.

## Evidence

Proof goes to `.agents/skills/verify-uvs-decks-gg/artifacts/<journey>/` (gitignored; override with `--evidence <dir>` or `UVS_VERIFY_EVIDENCE`). Each `shot` writes `NN-<label>.png` and `NN-<label>.png.aria.txt` holding the URL, title, launch HEAD and the page's accessibility snapshot. `transcript.txt` holds the full stdout of the run. Quote the transcript lines and attach the screenshots in the report beside the commit they ran on. To prove a bug, run the journey on the base commit (fails) and on the fix (passes).

## Cleanup

`cleanup` kills only the recorded pid trees (`taskkill /T /F` on Windows, the process group on POSIX), deletes `convex/tsconfig.json` if `convex dev` created it and git does not track it, and deletes the state directory. It keeps `.env.local`, `.convex/` and the evidence. With no instance it prints `result: no-instance`. Run it after every session, including a failed one.

## Checks and single tests

The Station's checks are `bun run typecheck`, `bun test`, `bun run lint`, `bun run build` and `gitleaks git --no-banner --redact --log-opts=origin/dev..HEAD .`. To run one test by name:

```bash
bun scripts/test-case.ts only tests/deck-empty.test.ts "isDeckQuantitiesEmpty > treats null and undefined as empty"
```

The name is the `describe` path and test name joined with ` > `; a bare test name works when it is unique in the file. `except` runs the whole suite and requires everything other than that test to pass. Exit codes: 0 pass, 10 fail, 11 no runnable test with that name, 12 setup error (missing file, a file that fails to load, no report).
