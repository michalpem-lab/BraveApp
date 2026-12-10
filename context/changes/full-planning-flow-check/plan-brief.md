# Full Planning Flow Check — Plan Brief

> Full plan: `context/changes/full-planning-flow-check/plan.md`

## What & Why

Prove that a manager and a team can run the whole planning session — definitions, assessment, lock, goals, ranking, progress, comments, status, summary and report — on the app, and keep proving it on every deploy. It is the roadmap's north star (S-01): the PRD's primary success criterion, checked automatically, so the 2027-01-10 deadline isn't put at risk by an unnoticed regression.

## Starting Point

`scripts/smoke.mjs` already runs a manager and an anonymous member through sign-up, project creation, join, goal creation and the manager-only status change, in the CI `smoke` job against a local Supabase. Every other step of the flow has a working, validated API route, but nothing exercises them, and nothing checks the live site after a deploy.

## Desired End State

Every push and PR runs the whole planning flow in CI. Every deploy to `master` then runs a production variant against https://braveapp.teamgoals.workers.dev inside a dedicated test project; if it fails twice, the Worker is rolled back to the previous version and the run turns red.

## Key Decisions Made

| Decision                   | Choice                                          | Why (1 sentence)                                                                 |
| -------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------- |
| Where the check runs       | CI preview + post-deploy production check       | Only production proves hosted Supabase, auth settings and Worker secrets.         |
| Production data            | One reusable test project, cleaned each run     | Keeps production to one test project; lock (one-way) is tested only in CI.        |
| Failure handling           | Retry once, then `wrangler rollback`, job red   | Users never stay on a broken build; the retry protects against network blips.     |
| Page assertions            | HTTP status only                                | Simplest and never brittle; content and hydration are left to S-02.               |
| Script shape               | One zero-dependency script, `SMOKE_MODE` switch | Same steps in both places, no new packages.                                      |
| Missing smoke secrets      | Skip with a warning                             | Same pattern as the Cloudflare token check; never blocks a deploy by accident.    |

## Scope

**In scope:**
- All planning steps added to the smoke test (CI mode), including negative manager-only checks
- Production mode with fixture project, cleanup before/after, no lock
- Deploy-job verification with readiness wait, retry and automatic rollback
- Fixing any app defect the new steps expose
- Setup and usage notes in `CLAUDE.md`

**Out of scope:**
- Browser/hydration/live-update checks (S-02)
- Page content assertions
- Member or project deletion APIs; cleanup of anonymous auth users
- New dependencies

## Architecture / Approach

The step runner stays as is (`[name, run, expected]`, two cookie jars, PASS/FAIL log). Steps share a `state` object for ids. `SMOKE_MODE=ci` builds everything from scratch; `SMOKE_MODE=production` signs in a pre-confirmed manager, removes leftover goals, runs the flow without locking, and restores/deletes what it changed. The deploy job wraps the production run: wait for 200 → run → retry once → `wrangler rollback -y` → exit 1.

## Phases at a Glance

| Phase                             | What it delivers                                       | Key risk                                                         |
| --------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------- |
| 1. Full planning flow in CI       | Whole flow checked on every push/PR; bugs found fixed  | New steps surface real app bugs that need fixing first           |
| 2. Production mode                | Safe production run inside a fixed test project        | Leftover data from failed runs breaking the next run (reorder)   |
| 3. Post-deploy check and rollback | Automatic verification and rollback after each deploy  | A flaky check rolling back a good deploy (mitigated by a retry) |

**Prerequisites:** a manager account on the live site with confirmed email, a test project it owns, GitHub secrets `SMOKE_MANAGER_EMAIL`, `SMOKE_MANAGER_PASSWORD`, `SMOKE_PROJECT_ID` (needed from Phase 2's manual check on).
**Estimated effort:** ~2–3 sessions across 3 phases.

## Open Risks & Assumptions

- The test project's member list grows by one anonymous member per deploy until S-03 changes joining.
- Each production run adds two definition versions to the test project (edit + restore).
- Assumes `wrangler rollback` with no version id targets the immediately previous version (verified via `--help`).

## Success Criteria (Summary)

- A broken step anywhere in the planning flow fails CI with the step's name.
- After each deploy the live site is proven working, or it is rolled back automatically and you're notified.
- The production test project is left without goals after every run.
