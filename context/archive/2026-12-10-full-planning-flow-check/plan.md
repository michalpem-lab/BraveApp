# Full Planning Flow Check Implementation Plan

## Overview

Turn the existing smoke test into an automated walk through the whole planning flow (PRD Success Criteria steps 1–8) and run it in two places: against the local production preview in CI on every push/PR, and against https://braveapp.teamgoals.workers.dev right after every deploy, rolling the Worker back automatically when the production check fails. This is roadmap item S-01, the north star of milestone M-1.

## Current State Analysis

- `scripts/smoke.mjs` is a zero-dependency step runner: a `steps` array of `[name, run, expected]`, separate cookie jars for manager and member, `request()` for form posts/pages and `api()` for JSON routes (`scripts/smoke.mjs:6-59`). `planningFlowSteps()` covers only project creation, invite code, anonymous join, project page, goal creation and manager-only status (`scripts/smoke.mjs:85-157`).
- The `smoke` job in `.github/workflows/ci.yml` starts a local Supabase, builds, serves `npm run preview` and runs `npm run smoke`. Local sign-up needs no email confirmation (`supabase/config.toml` `[auth.email] enable_confirmations = false`), which is why the script can create a manager.
- The `deploy` job runs `npm run deploy` (`astro build && wrangler deploy`) only when `CLOUDFLARE_API_TOKEN` is set; nothing verifies the live site afterwards.
- Every remaining flow step already has a validated route (schemas in `src/lib/schemas.ts`):
  - `GET /api/projects/:id/definitions`, `PATCH /api/projects/:id/definitions/:definitionId` `{ body }`, `GET …/definitions/:definitionId/versions`
  - `GET /api/projects/:id/assessment`, `PATCH /api/projects/:id/assessment/entries/:entryId` `{ currentLevel, currentExplanation, targetLevel, targetDescription }` (partial), `POST /api/projects/:id/assessment/lock` `{ assessmentId }` (manager)
  - `GET|POST /api/projects/:id/goals`, `PATCH|DELETE /api/projects/:id/goals/:goalId` (`ownerId` etc.; delete is manager-only), `PUT /api/projects/:id/goals/order` `{ goalIds }` (manager, must list every goal of the project)
  - `POST …/goals/:goalId/progress` `{ percentComplete | metricValue, … }`, `POST …/goals/:goalId/comments` `{ body, parentId }`, `PUT …/goals/:goalId/status` (manager)
  - Pages: `/p/:id`, `/p/:id/assessment`, `/p/:id/goals`, `/p/:id/goals/:goalId`, `/p/:id/report`
- `wrangler rollback -y -m "<reason>"` rolls back to the previous Worker version without prompting (verified with `npx wrangler rollback --help`).

## Desired End State

- `npm run smoke` (default `SMOKE_MODE=ci`) walks the whole planning flow with a manager and an anonymous member and fails with a named step if any of it breaks; the CI `smoke` job runs it on every push and PR.
- `SMOKE_MODE=production npm run smoke` signs in a pre-confirmed test manager, works inside one fixed test project, leaves that project without goals afterwards, and never locks its assessment.
- After every deploy to `master`, the deploy job waits for the live site, runs the production check (retrying once), and on a second failure rolls the Worker back and fails the job. Without the three smoke secrets the step is skipped with a warning.
- Any app defect the new steps expose is fixed in this change.

### Key Discoveries:

- Reorder must list every goal of the project exactly once (`reorder_goals` in `supabase/migrations/20261208190000_core_schema.sql`), so production runs must start by removing leftover goals from earlier failed runs.
- Locking is one-way and spawns a new draft (`lock_assessment`), so it is exercised only in CI mode.
- Every definition edit writes a version row (`level_definitions_record_version` trigger); production mode restores the original text, which adds two versions per run to the test project — accepted.
- Each anonymous join creates a new auth user and roster entry; there is no API to remove members, so the test project's member list grows by one per deploy — accepted until S-03 (team roster) changes joining.

## What We're NOT Doing

- No browser-level checks (hydration, live updates) — S-02 owns that.
- Page checks assert HTTP 200 only, not page content (decision: status codes only).
- No locking on production; no new production test project per run.
- No API for removing members or deleting projects; no cleanup of anonymous auth users.
- No new dependencies; the script stays plain Node.
- No changes to the app's features beyond fixing defects the flow uncovers.

## Implementation Approach

Keep one script with a mode switch so CI and production run the same step definitions. Steps share a `state` object (ids captured from earlier responses). CI mode builds everything from scratch; production mode replaces sign-up and project creation with sign-in plus a fixture project and adds cleanup steps before and after. The workflow wraps the production run with a readiness wait, a single retry and `wrangler rollback`.

## Critical Implementation Details

- **State sequencing (production):** cleanup of leftover goals must run before any reorder step, and the final goal deletion must run even when earlier steps fail, so a failed run doesn't poison the next one. The original definition body must be captured before editing and restored afterwards, also in a finally-style step.
- **Rollback semantics:** retry the check once before rolling back so a transient network failure does not undo a good deploy; after rolling back, still exit non-zero so the run is red and GitHub notifies.
- **Readiness:** Workers deploys propagate quickly but not instantly — poll the home page until it returns 200 (bounded, e.g. 60 attempts × 2 s) before the first check.

## Phase 1: Full planning flow in CI

### Overview

Add every planning step to the CI-mode smoke run and fix any defects it exposes.

### Changes Required:

#### 1. Smoke flow steps

**File**: `scripts/smoke.mjs`

**Intent**: Extend `planningFlowSteps()` so one manager and one anonymous member complete the PRD flow end to end, with each step checking the status code (and capturing ids into `state`).

**Contract**: Steps, in order, each `[name, run, expected]`:
- manager creates project; reads invite code; member joins; member opens `/p/:id` (existing)
- member lists definitions; edits Quality level 1 body; reads its versions and sees ≥ 2 entries (check: count in step output; expected status 200)
- member reads assessment; sets current + target level/explanation/description on all six entries (PATCH each); member cannot lock (403); manager locks (200); member cannot edit the locked entry (403)
- member creates two goals in different categories; member assigns itself as owner via PATCH (`ownerId` = `created_by` from the create response — the full goal row is returned, and no route exposes the member list); member cannot reorder (403); manager reorders `[b, a]` (200) and `GET goals` returns that order
- member adds a progress update with `percentComplete`; progress without a number is rejected (400); member comments, manager replies
- member cannot change status (403); manager sets `completed` (200) (existing)
- pages return 200 for manager: `/p/:id`, `/p/:id/assessment`, `/p/:id/goals`, `/p/:id/goals/:goalId`, `/p/:id/report`
The step runner's PASS/FAIL output and exit code stay as they are.

#### 2. Defect fixes (conditional)

**File**: whichever app file a failing step implicates (`src/pages/api/**`, `src/lib/services/**`, pages)

**Intent**: If a new step fails because of an app bug (not a wrong expectation), fix it in the app following existing patterns (`handler()`, zod, `fromPostgrest`), and add a focused test where the bug is unit-testable.

**Contract**: No API contract changes unless the bug is in the contract itself; any schema change follows the repo's migration + `src/db/schema.test.ts` + `database.types.ts` rules.

### Success Criteria:

#### Automated Verification:

- Lint passes: `npm run lint`
- Type check passes: `npx astro check`
- Unit and schema tests pass: `npm run test:run`
- CI `smoke` job passes on the pushed branch with every new step reported as PASS

#### Manual Verification:

- Smoke log in CI lists all planning steps (definitions, assessment, lock, goals, ranking, progress, comments, status, pages) in order

**Implementation Note**: After automated verification passes, pause for manual confirmation before Phase 2.

---

## Phase 2: Production mode

### Overview

Let the same script run safely against production inside a fixed test project.

### Changes Required:

#### 1. Mode switch and fixture handling

**File**: `scripts/smoke.mjs`

**Intent**: Read `SMOKE_MODE` (`ci` default, `production`). In production mode, replace sign-up/project creation with sign-in of the test manager and use `SMOKE_PROJECT_ID`; skip steps that are one-way or create unbounded data (sign-up, project creation, lock, editing a locked entry); add cleanup.

**Contract**:
- Env: `SMOKE_MODE`, `BASE_URL` (existing), and in production `SMOKE_MANAGER_EMAIL`, `SMOKE_MANAGER_PASSWORD`, `SMOKE_PROJECT_ID`; missing values → exit 1 with a clear message.
- Production step order: home; dashboard redirect; signin wrong password; signin; manager deletes all existing goals in the fixture project; invite code from `GET /api/projects`; member joins; definitions edit (capture original body) + versions; assessment entry edits (draft only); goals create/owner/reorder; progress; comments; status; pages; **cleanup**: restore original definition body, manager deletes the goals created by this run; signout.
- Cleanup steps run even after earlier failures (the runner continues through all steps today; keep that, and make cleanup steps tolerate missing ids).

#### 2. Local usage note

**File**: `CLAUDE.md` (section "Extra commands", `npm run smoke` bullet)

**Intent**: Document `SMOKE_MODE=production` and its three env vars, and that it must target a dedicated test project.

**Contract**: One or two sentences under the existing `npm run smoke` bullet.

### Success Criteria:

#### Automated Verification:

- Lint passes: `npm run lint`
- CI `smoke` job (CI mode) still passes unchanged
- Production mode without its env vars exits 1 with a message naming the missing variables: `SMOKE_MODE=production node scripts/smoke.mjs`

#### Manual Verification:

- With the test manager credentials and project id set locally, `SMOKE_MODE=production BASE_URL=https://braveapp.teamgoals.workers.dev npm run smoke` passes
- Afterwards the test project has no goals and its Quality level 1 definition shows the original text

**Implementation Note**: The manual run needs the one-time setup from Phase 3 ("Setup") done first; pause for confirmation before Phase 3.

---

## Phase 3: Post-deploy check and rollback

### Overview

Run the production check after every deploy and roll back automatically when it fails.

### Changes Required:

#### 1. Deploy job steps

**File**: `.github/workflows/ci.yml` (`deploy` job)

**Intent**: After `npm run deploy`, verify the live site and roll back on failure.

**Contract**: New steps, all gated on `steps.token.outputs.ready == 'true'`:
- "Check smoke secrets": sets an output `ready` when `SMOKE_MANAGER_EMAIL`, `SMOKE_MANAGER_PASSWORD` and `SMOKE_PROJECT_ID` are all set, otherwise emits `::warning::` and skips the rest (same pattern as "Check Cloudflare token").
- "Verify production": waits for `https://braveapp.teamgoals.workers.dev/` to return 200 (bounded poll), then runs `SMOKE_MODE=production BASE_URL=… npm run smoke`; on failure waits briefly and runs it once more; on a second failure runs `npx wrangler rollback -y -m "Post-deploy smoke failed for ${{ github.sha }}"` with `CLOUDFLARE_API_TOKEN` and exits 1.
- Production URL lives in one job-level `env` value (`PRODUCTION_URL`).

#### 2. Setup documentation

**File**: `CLAUDE.md` (Environment → Deploy bullet)

**Intent**: Record the one-time setup the production check depends on.

**Contract**: Short list: create a manager account on the live site and confirm its email; create a project named e.g. "Smoke test (do not use)"; add GitHub secrets `SMOKE_MANAGER_EMAIL`, `SMOKE_MANAGER_PASSWORD`, `SMOKE_PROJECT_ID`; note that a failed check rolls the Worker back and marks the run red.

### Success Criteria:

#### Automated Verification:

- Workflow is valid and the full pipeline (`ci`, `smoke`, `deploy`) passes on `master`, with the deploy log showing "All smoke steps passed" from the production run
- Lint passes: `npm run lint`

#### Manual Verification:

- With the smoke secrets removed (or before adding them), the deploy job shows the skip warning and stays green
- Rollback path proven once: run the production check with a deliberately wrong `SMOKE_PROJECT_ID` (temporary secret value) and confirm the job retries, runs `wrangler rollback`, ends red, and the site still serves the previous version; then restore the secret

**Implementation Note**: Restore the correct secret immediately after the rollback test and re-run the pipeline to confirm green.

---

## Addendum (post-implementation, 2026-12-10)

Changes made after the phases, from the first production run and the implementation review (`reviews/impl-review.md`):

- **Project-ID guard (730a6e6):** production mode trims `SMOKE_PROJECT_ID` and exits 1 unless it is a UUID. Run #23 had the project name in the secret, which made every route 404 and rolled back a healthy deploy.
- **Setup failures don't roll back (review F1):** in production mode, failures of "signin accepts correct password" or "manager removes leftover goals" exit 2; the deploy step reports a secrets problem and fails without `wrangler rollback`. App failures still exit 1 → retry → rollback.
- **Invite code kept out of logs (review F2):** the "manager sees invite code" step logs only whether the code was found.
- **Evidence for manual items (review F4):** 3.4 was satisfied by run #23 (wrong `SMOKE_PROJECT_ID` → two failures → `wrangler rollback` → red run, site kept serving) rather than a deliberate test; 3.3 was accepted on review (same skip pattern as the Cloudflare token check) without being observed.

## Testing Strategy

### Unit Tests:

- None new for the script itself (it is the test); add unit tests only for app defects fixed in Phase 1 where they are unit-testable.

### Integration Tests:

- The smoke flow in CI mode is the integration test of the whole planning flow against local Supabase.
- The production run is the post-deploy integration test against hosted Supabase and the Worker.

### Manual Testing Steps:

1. Push a branch; confirm the CI smoke log lists every planning step as PASS.
2. Run the production mode locally against the live site with the test credentials; confirm cleanup left the test project with no goals.
3. Merge to `master`; confirm the deploy log shows the production check passing.
4. Temporarily break `SMOKE_PROJECT_ID`; confirm retry → rollback → red run; restore and re-run.

## Performance Considerations

The CI smoke run gains roughly 30 extra requests; the production check adds well under a minute to the deploy job. No app performance impact.

## Migration Notes

No schema or data migration. One-time manual setup on production: test manager account (email confirmed), test project, three GitHub secrets.

## References

- Roadmap item: `context/foundation/roadmap.md` (S-01, `full-planning-flow-check`)
- PRD flow: `context/foundation/prd.md` (Success Criteria → Primary, US-01–US-03)
- Existing runner: `scripts/smoke.mjs:6-59`, `scripts/smoke.mjs:85-157`
- Route schemas: `src/lib/schemas.ts`
- Reorder/lock rules: `supabase/migrations/20261208190000_core_schema.sql` (`reorder_goals`, `lock_assessment`)
- Workflow: `.github/workflows/ci.yml` (`smoke`, `deploy` jobs)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Full planning flow in CI

#### Automated

- [x] 1.1 Lint passes: `npm run lint` — 6018221
- [x] 1.2 Type check passes: `npx astro check` — 6018221
- [x] 1.3 Unit and schema tests pass: `npm run test:run` — 6018221
- [x] 1.4 CI `smoke` job passes on the pushed branch with every new step reported as PASS — 6018221

#### Manual

- [x] 1.5 Smoke log in CI lists all planning steps (definitions, assessment, lock, goals, ranking, progress, comments, status, pages) in order — 6018221

### Phase 2: Production mode

#### Automated

- [x] 2.1 Lint passes: `npm run lint` — 6cae609
- [x] 2.2 CI `smoke` job (CI mode) still passes unchanged — 6cae609
- [x] 2.3 Production mode without its env vars exits 1 with a message naming the missing variables — 6cae609

#### Manual

- [x] 2.4 Production mode passes against the live site with the test manager credentials and project id — 6cae609
- [x] 2.5 Afterwards the test project has no goals and its Quality level 1 definition shows the original text — 6cae609

### Phase 3: Post-deploy check and rollback

#### Automated

- [x] 3.1 Full pipeline passes on `master` with the deploy log showing the production run passing — fc58756
- [x] 3.2 Lint passes: `npm run lint` — fc58756

#### Manual

- [x] 3.3 Without the smoke secrets the deploy job shows the skip warning and stays green — fc58756
- [x] 3.4 Rollback path proven once with a deliberately wrong `SMOKE_PROJECT_ID`, then the secret restored — fc58756
