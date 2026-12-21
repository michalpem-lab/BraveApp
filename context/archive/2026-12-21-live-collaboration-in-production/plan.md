# Live collaboration holds up in production Implementation Plan

## Overview

Roadmap slice S-02. Team members on separate devices must see each other's definition, assessment, goal and ranking changes within seconds, and simultaneous edits must never silently lose data. Realtime is already wired into every island, but it has never been observed on the hosted project, the live hook has no recovery path, and two people editing one level definition silently overwrite each other. This plan fixes those three gaps and makes the production smoke run prove live delivery on every deploy.

## Current State Analysis

- All four islands use `useLiveResource`: `AssessmentWorkspace.tsx` (`level_definitions`, `assessments`, `assessment_entries`), `GoalsBoard.tsx` (`goals`, `goal_progress_updates`), `GoalDetailView.tsx` (`goals`, `goal_progress_updates`, `goal_comments`), `TeamPanel.tsx` (`project_members`). Tables are in the `supabase_realtime` publication (`supabase/migrations/20261208190000_core_schema.sql`, Realtime section).
- Nothing has proven delivery: `scripts/smoke.mjs` is HTTP-only, and the CI smoke job starts Supabase with `realtime` excluded (`.github/workflows/ci.yml`, "Start local Supabase").
- `src/components/hooks/useLiveResource.ts` polls only when the browser client is not configured. When Realtime is on, a dropped connection is never followed by a refetch, so events missed during the drop are lost. Supabase may also not deliver DELETE events through a `project_id=eq.` filter (goal and comment deletes); this is unverified.
- `DefinitionCell` in `AssessmentWorkspace.tsx` keeps its own edit text, and `updateDefinition` (`src/lib/services/definitions.ts`) is an unconditional update, so the second saver silently replaces the first. `level_definition_versions` keeps the older text, but nobody is told.
- `apiFetch` (`src/lib/client-api.ts`) throws `ApiError(status, message)` and drops the response `details`; `handler()` in `src/lib/api.ts` already returns `{ error, details }`.
- Browser Realtime shares the cookie session (`src/lib/supabase-browser.ts`), so anonymous members subscribe under their own RLS.

## Desired End State

- A dropped Realtime connection heals itself: the page refetches on every (re)subscribe, and a 60s safety poll covers events Realtime never delivers (deletes).
- Saving a level definition that changed since the editor opened is rejected with 409; the editor shows the other person's wording next to the user's and lets them re-apply deliberately or discard.
- Every production deploy opens a manager and an anonymous member Realtime socket against the production test project and asserts the member receives definition and comment events within seconds. A manual two-device run has been done once and recorded.

### Key Discoveries:

- `PG_STATUS` in `src/lib/api.ts` already maps `23505` to 409, and `HttpError` accepts `details`, so a 409 carrying the current definition needs no new error plumbing on the server.
- The smoke script keeps three cookie jars (`managerJar`, `memberJar`, `secondDeviceJar`) and the production member is a fixed roster entry, so the Realtime check can reuse the member session instead of creating identities.
- Production smoke never locks and cleans up after itself (`scripts/smoke.mjs` header), so the Realtime check must restore what it edits.
- No schema change is needed, so `src/db/schema.test.ts` and `src/db/database.types.ts` stay untouched.

## What We're NOT Doing

- Conflict protection for assessment entry text, goal edits, comments or progress (decided: level definitions only; those stay last-write-wins and are listed as known).
- Live "X is editing" presence or a typing banner while the editor is open.
- Running Realtime in the CI smoke job (it stays excluded; the check is production-only).
- Any schema, RLS or publication change.
- New charts, dashboards or error tracking (F-01 owns error capture).

## Implementation Approach

Three independent changes, ordered so the cheapest fix lands first and the proof lands last, when the thing it proves exists. All three ship together before merging to `master`, so the post-deploy production check never runs against code that lacks the hook fixes. The production smoke check is first run locally against the test project, which answers the two roadmap unknowns (anonymous RLS delivery, DELETE behaviour) before it can gate a deploy.

## Critical Implementation Details

- **Timing & lifecycle:** refetch on `SUBSCRIBED` also fires on the very first subscribe. Keep it: it closes the gap between server render and subscription. The `scheduleRefresh` debounce already collapses bursts.
- **State sequencing:** the concurrency token is the `updated_at` the editor opened with, captured when edit mode starts, not the live value, because live updates replace `definition` while the user types.

## Phase 1: Live hook resilience

### Overview

Make `useLiveResource` recover from dropped connections and cover events Realtime does not deliver.

### Changes Required:

#### 1. Live resource hook

**File**: `src/components/hooks/useLiveResource.ts`

**Intent**: Refetch whenever the channel reaches `SUBSCRIBED` (first subscribe and every re-subscribe after a drop), and run a 60s safety poll even when Realtime is configured, so missed and unfilterable (DELETE) events converge. Both paths go through the existing debounced `scheduleRefresh`.

**Contract**: `channel.subscribe(status => ...)` triggers `scheduleRefresh()` on `"SUBSCRIBED"`; a `setInterval(scheduleRefresh, SAFETY_POLL_MS)` with `SAFETY_POLL_MS = 60_000` is registered next to the channel and cleared in the same cleanup as the channel and the visibility listener. The 15s no-Realtime polling stays unchanged. Public signature of `useLiveResource` is unchanged.

### Success Criteria:

#### Automated Verification:

- Type check passes: `npx astro check`
- Lint passes: `npm run lint`
- Existing tests pass: `npm run test:run`

#### Manual Verification:

- With the app open on the goal list, going offline in DevTools for 30s, making a change from another browser, then going back online updates the list without a reload.
- A goal comment deleted in another browser disappears from an open goal page within about 60s.

**Implementation Note**: After this phase and its automated checks pass, pause for manual confirmation before Phase 2.

---

## Phase 2: Stale-save protection for level definitions

### Overview

Reject a definition save that was based on outdated wording and show the user both versions.

### Changes Required:

#### 1. Request schema

**File**: `src/lib/schemas.ts`

**Intent**: Require the base version on definition updates so the server can detect staleness.

**Contract**: `updateDefinitionSchema` gains `expectedUpdatedAt` (ISO timestamp string, required) next to `body`. Add cases to `src/lib/schemas.test.ts`: accepted with both fields, rejected when `expectedUpdatedAt` is missing or not a timestamp.

#### 2. Service

**File**: `src/lib/services/definitions.ts`

**Intent**: Make the update atomic and conditional on the base version, and turn "no row matched" into the right error.

**Contract**: `updateDefinition(supabase, projectId, definitionId, body, expectedUpdatedAt)` adds `.eq("updated_at", expectedUpdatedAt)` and `.maybeSingle()`. When no row comes back it re-reads the definition: missing (or RLS-hidden) throws `HttpError(404)`, present throws `HttpError(409, "This definition was changed by someone else", currentDefinition)`.

#### 3. Route

**File**: `src/pages/api/projects/[projectId]/definitions/[definitionId]/index.ts`

**Intent**: Pass the new field through; no other change (the `handler()` wrapper already emits `details`).

**Contract**: `PATCH` reads `{ body, expectedUpdatedAt }` from `updateDefinitionSchema`.

#### 4. Client error details

**File**: `src/lib/client-api.ts`

**Intent**: Let callers read the 409 payload.

**Contract**: `ApiError` gains an optional `details: unknown` populated from the response `details`; existing constructor callers keep working.

#### 5. Editor and conflict UI

**File**: `src/components/project/AssessmentWorkspace.tsx`

**Intent**: Send the base version with every save, and on 409 show a conflict panel in the cell instead of closing the editor.

**Contract**: `DefinitionCell` records `baseUpdatedAt` when edit mode opens. `saveDefinition` returns a result the cell can distinguish: saved, failed, or conflict carrying the current `LevelDefinition`. The conflict panel shows "Changed by <name> at <time>", their wording and the user's text, with two actions: "Keep editing mine" (rebase `baseUpdatedAt` onto their `updated_at`, keep the text, re-enable Save) and "Use theirs" (discard, close the editor). Reuse `memberName` and `formatDateTime`; keep `ErrorNote` for non-conflict failures.

#### 6. Smoke coverage

**File**: `scripts/smoke.mjs`

**Intent**: Update the existing definition-edit step to send `expectedUpdatedAt`, and add a step proving a stale save is rejected without overwriting.

**Contract**: After the member's edit, the manager PATCHes the same definition with the member's pre-edit `updated_at`; expect 409 and a `details.body` equal to the member's text; the definition history still has no extra version. Runs in both `ci` and `production` modes and restores the original body like the existing step.

### Success Criteria:

#### Automated Verification:

- Schema cases pass: `npm run test:run`
- Type check passes: `npx astro check`
- Lint passes: `npm run lint`
- Smoke passes against a local build with local Supabase, including the stale-save step: `npm run smoke`

#### Manual Verification:

- Two browsers open the same definition in edit mode; the first saves; the second's save shows the conflict panel with both versions and loses nothing.
- "Keep editing mine" then saves successfully; "Use theirs" closes the editor with their wording shown.
- A single editor saving repeatedly (no concurrent edit) never sees a conflict.

**Implementation Note**: After this phase and its automated checks pass, pause for manual confirmation before Phase 3.

---

## Phase 3: Live delivery proven in production

### Overview

Add a Realtime check to production smoke and record one manual two-device run, answering the roadmap unknown about anonymous members on the hosted project.

### Changes Required:

#### 1. Realtime check in smoke

**File**: `scripts/smoke.mjs`

**Intent**: After the member has joined, open a manager socket and a member socket with each session's access token, subscribe to `level_definitions` and `goal_comments` filtered by the project, make changes through the API, and assert the other side receives them within 10 seconds. Production mode only; it is skipped with a warning when the Supabase URL/key are not provided.

**Contract**: Uses `@supabase/supabase-js` (already a dependency) with `realtime.setAuth(accessToken)`; the access token is decoded from the session cookie in each jar (the `sb-*-auth-token` cookie, possibly chunked as `.0`, `.1`, with a `base64-` prefix). Inputs: `SMOKE_SUPABASE_URL` and `SMOKE_SUPABASE_ANON_KEY`. Required: member receives an UPDATE for a definition edit made by the manager; manager receives an INSERT for a comment made by the member. Informational only (logged, not failed): whether a comment DELETE event arrives. Every socket is closed and every change restored (definition body, comment deleted) in a `finally`. A failed assertion returns exit code 1 like other steps; a socket that cannot authenticate with the smoke credentials returns exit code 2 (no rollback), matching the existing sign-in convention. Update the file header comment, which claims zero dependencies.

#### 2. CI wiring

**File**: `.github/workflows/ci.yml`

**Intent**: Give the post-deploy verify step the public Supabase values it needs.

**Contract**: In "Verify production (rollback on failure)" add `SMOKE_SUPABASE_URL: ${{ secrets.SUPABASE_URL }}` and `SMOKE_SUPABASE_ANON_KEY: ${{ secrets.SUPABASE_KEY }}` (the same repo secrets already used for `PUBLIC_SUPABASE_*`). No new secrets.

#### 3. Docs

**File**: `CLAUDE.md`

**Intent**: Keep the smoke and post-deploy descriptions accurate.

**Contract**: The `npm run smoke` bullet and the Post-deploy check bullet mention the production-only Realtime step and its two env vars.

#### 4. Manual run record

**File**: `context/changes/live-collaboration-in-production/change.md`

**Intent**: Record the manual two-device result (date, devices, what was seen, DELETE behaviour) under `## Notes`, answering the roadmap unknowns.

**Contract**: Notes section only; frontmatter untouched by hand.

### Success Criteria:

#### Automated Verification:

- Lint and types pass: `npm run lint` and `npx astro check`
- The Realtime step passes locally against the production test project: `SMOKE_MODE=production BASE_URL=https://braveapp.teamgoals.workers.dev SMOKE_SUPABASE_URL=<url> SMOKE_SUPABASE_ANON_KEY=<key> SMOKE_MANAGER_EMAIL=<email> SMOKE_MANAGER_PASSWORD=<password> SMOKE_PROJECT_ID=<id> npm run smoke`
- CI smoke (local Supabase, no Realtime) still passes unchanged: `npm run smoke`

#### Manual Verification:

- Two devices (one signed-in manager, one anonymously joined member) edit a definition, assess a category, create a goal, re-rank and add a progress update; each sees the other's change within a few seconds without reloading.
- The roadmap unknowns are answered in `change.md` Notes: anonymous members do or do not receive events on the hosted project; DELETE events do or do not arrive.
- After the production deploy, the "Verify production" CI step is green with the Realtime step reported.

**Implementation Note**: After this phase and its automated checks pass, pause for manual confirmation before merging; if the anonymous member receives no events, stop and revisit rather than shipping a failing gate.

---

## Testing Strategy

### Unit Tests:

- `updateDefinitionSchema` accepts a valid `{ body, expectedUpdatedAt }` and rejects a missing or malformed `expectedUpdatedAt` and an empty body.

### Integration Tests:

- Smoke stale-save step (409 with the current definition, no new version) in `ci` and `production` modes.
- Smoke Realtime step in `production` mode only.

### Manual Testing Steps:

1. Offline/online recovery on the goal list (Phase 1).
2. Two browsers, same definition, conflict panel and both actions (Phase 2).
3. Two real devices through a planning-style sequence (Phase 3).

## Performance Considerations

The safety poll adds about one GET per minute per open island (each island fetches one JSON route); the refetch on subscribe adds one GET per page load. Both go through the existing 200ms debounce.

## Migration Notes

No database change. Because `expectedUpdatedAt` is required, a browser tab opened before the deploy that saves a definition gets a 400 once; reloading fixes it. Apply nothing by hand in Supabase.

## References

- Roadmap item: `context/foundation/roadmap.md` (S-02)
- Live hook: `src/components/hooks/useLiveResource.ts`
- Definition editor: `src/components/project/AssessmentWorkspace.tsx` (`DefinitionCell`)
- Smoke test and production conventions: `scripts/smoke.mjs`, `.github/workflows/ci.yml` (deploy job)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Live hook resilience

#### Automated

- [x] 1.1 Type check passes: `npx astro check` — 5f937df
- [x] 1.2 Lint passes: `npm run lint` — 5f937df
- [x] 1.3 Existing tests pass: `npm run test:run` — 5f937df

#### Manual

- [x] 1.4 Offline for 30s then back online updates the goal list without a reload — 5f937df
- [x] 1.5 A comment deleted in another browser disappears from an open goal page within about 60s — 5f937df

### Phase 2: Stale-save protection for level definitions

#### Automated

- [x] 2.1 Schema cases pass: `npm run test:run` — 74c61bd
- [x] 2.2 Type check passes: `npx astro check` — 74c61bd
- [x] 2.3 Lint passes: `npm run lint` — 74c61bd
- [x] 2.4 Smoke passes against a local build with local Supabase, including the stale-save step: `npm run smoke`

#### Manual

- [x] 2.5 Two browsers on the same definition: the second save shows the conflict panel with both versions and loses nothing — 74c61bd
- [x] 2.6 "Keep editing mine" saves successfully; "Use theirs" closes the editor with their wording shown — 74c61bd
- [x] 2.7 A single editor saving repeatedly never sees a conflict — 74c61bd

### Phase 3: Live delivery proven in production

#### Automated

- [x] 3.1 Lint and types pass: `npm run lint` and `npx astro check` — b12ac51
- [x] 3.2 The Realtime step passes locally against the production test project (command in Phase 3)
- [x] 3.3 CI smoke (local Supabase, no Realtime) still passes unchanged: `npm run smoke`

#### Manual

- [x] 3.4 Two devices (manager plus anonymous member) see each other's definition, assessment, goal, ranking and progress changes within a few seconds
- [x] 3.5 Roadmap unknowns answered in `change.md` Notes: anonymous delivery and DELETE behaviour
- [x] 3.6 After the production deploy the "Verify production" CI step is green with the Realtime step reported
