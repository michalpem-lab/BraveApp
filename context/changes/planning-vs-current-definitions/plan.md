# Planning-time vs current definitions Implementation Plan

## Overview

Roadmap slice S-04. The team must be able to see what each level definition said when the assessment was locked next to what it says now, in the summary and the printable report. This serves the three-month check-in promise: "what we agreed vs. what changed". The data already exists (`assessments.definitions_snapshot`), so this plan adds a comparison and a shared presentation, with no schema or API change.

## Current State Analysis

- The report at `/p/<id>/report?assessment=<lockedId>` shows only the frozen snapshot wording (`src/pages/p/[projectId]/report.astro`: `snapshotSchema` parses `definitions_snapshot`, and `definitions` falls back to current wording only for an unlocked draft). It never shows current wording next to it.
- The default report (no `?assessment`) shows the draft with current definitions and no comparison.
- The summary page (`src/pages/p/[projectId]/index.astro`) shows no definitions at all.
- The assessment screen's per-definition History (`DefinitionCell` in `AssessmentWorkspace.tsx`) lists versions, not tied to the moment of lock.
- `getAssessmentState` (`src/lib/services/assessments.ts`) already returns `locked` assessments with `definitions_snapshot` (`select("*")`), and `listDefinitions` returns the current definitions.
- The snapshot is a JSON array of `{ category, level, body }` (`SnapshotDefinition` in `src/types.ts`), written by `lock_assessment` in `supabase/migrations/20261208190000_core_schema.sql`.

## Desired End State

- The summary and the report show a "Definitions changed since lock" section: for every level whose wording differs, the agreed text and the current text side by side, grouped by category.
- On the summary and the default report the baseline is the most recent lock. A report opened for a specific snapshot (`?assessment=<id>`) compares that snapshot to today, so any older lock stays reachable through its link.
- When nothing is locked the section is hidden; when something is locked but nothing changed, one line says so with the lock date.

### Key Discoveries:

- The snapshot parsing is inline in `report.astro`; both pages need it, so it moves to a shared module.
- The production smoke run never locks (`scripts/smoke.mjs` header), so the page-level check can only run in CI mode, where the throwaway project is locked.
- No schema change means `src/db/schema.test.ts` and `src/db/database.types.ts` stay untouched.

## What We're NOT Doing

- A selector to choose which lock to compare against (decided: most recent lock; other locks via their report link).
- Comparing against the first lock or showing drift across several locks.
- A full 30-level table or inline highlighting in the report's level list.
- Showing the comparison on the assessment screen or in the per-definition History.
- Any schema, RLS, API or migration change.
- Production smoke coverage (it never locks); production correctness is covered by CI mode plus the manual check.

## Implementation Approach

Put the logic in a pure, unit-tested module, then render it through one shared Astro component used by both pages so the wording and layout cannot drift. The pages only fetch (`getAssessmentState`, `listDefinitions`) and pass data in.

## Phase 1: Compare logic

### Overview

A shared snapshot parser and a pure comparison, covered by unit tests.

### Changes Required:

#### 1. Comparison module

**File**: `src/lib/definition-changes.ts`

**Intent**: Own everything about "agreed vs now" so pages stay thin: parse the stored snapshot safely, pick the baseline lock, and list changed levels.

**Contract**:
- `parseSnapshot(value: unknown): SnapshotDefinition[] | null` using zod from `astro/zod` (the schema currently inline in `report.astro`); returns `null` when the stored JSON is missing or malformed.
- `latestLocked(assessments: readonly Assessment[]): Assessment | null`: the locked assessment with the greatest `locked_at`.
- `diffDefinitions(snapshot, current)` returns `DefinitionChange[]` of `{ category, level, agreed, current }`, only for levels whose `body` differs, ordered by `CATEGORIES` then level. A level absent from the snapshot is not reported.

#### 2. Unit tests

**File**: `src/lib/definition-changes.test.ts`

**Intent**: Pin the edge cases from the decision interview, including the multi-lock case.

**Contract**: Cases: unchanged returns an empty list; one changed body is reported with both texts; ordering follows category then level; `parseSnapshot` returns `null` for `null`, a non-array and an array with a bad row; `latestLocked` picks L2 over L1 when two locks exist and returns `null` when none are locked.

### Success Criteria:

#### Automated Verification:

- New tests pass: `npm run test:run`
- Type check passes: `npx astro check`
- Lint passes: `npm run lint`

#### Manual Verification:

- None for this phase (pure logic).

**Implementation Note**: After this phase and its automated checks pass, pause for confirmation before Phase 2.

---

## Phase 2: Summary and report wiring

### Overview

Show the shared section on the summary and the report, and cover it in CI smoke.

### Changes Required:

#### 1. Shared section component

**File**: `src/components/project/DefinitionChanges.astro`

**Intent**: Render the "Definitions changed since lock" section so both pages look the same and print cleanly.

**Contract**: Props `changes: DefinitionChange[]`, `lockedAt: string`. Heading "Definitions changed since lock" with the formatted lock date (`formatDateTime`). Changes are grouped under `CATEGORY_LABELS` headings, one row per level showing "Level N", the agreed text and the current text in two columns. Empty `changes` renders a single line "No definitions have changed since this lock." Each category group carries `break-inside-avoid`. Follows the card styling used by `GoalsByCategoryBoard.astro`.

#### 2. Summary page

**File**: `src/pages/p/[projectId]/index.astro`

**Intent**: Compare the most recent lock to the current definitions and show the section; hide it when nothing is locked.

**Contract**: Reuse the already-fetched `assessment` (`getAssessmentState`) for `locked`; additionally call `listDefinitions`; derive the baseline with `latestLocked` and `parseSnapshot` (a missing or malformed snapshot also hides the section). Place the section below "Ranked goals" in the main column.

#### 3. Report page

**File**: `src/pages/p/[projectId]/report.astro`

**Intent**: Show the section in the report with the right baseline and replace the inline snapshot schema with the shared parser.

**Contract**: When `?assessment=<id>` resolves to a locked assessment, the baseline is that assessment's snapshot; otherwise it is `latestLocked` of the project's locked assessments (needs `getAssessmentState(...).locked`, one extra read on the default path). Current wording comes from `listDefinitions`, which the page already calls on the fallback path. Place the section directly after the Assessment section. The existing level list keeps its present behaviour. Remove the local `snapshotSchema` in favour of `parseSnapshot`.

#### 4. CI smoke step

**File**: `scripts/smoke.mjs`

**Intent**: Prove the pages show a post-lock definition change end to end in CI mode, where the throwaway project is locked.

**Contract**: After the existing "manager locks the assessment" step (CI mode only), the member edits one definition (the same quality level 1 definition the earlier step edited) to a new text, then the member fetches `/p/<id>` and `/p/<id>/report` and the check passes when both HTML bodies contain "Definitions changed since lock" and the new text. This needs a small helper that returns a page body (the existing `request` helper returns only status and location). If S-02's stale-save protection has landed, the PATCH must send `expectedUpdatedAt` from the definition returned by the previous edit.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm run test:run`
- Type check passes: `npx astro check`
- Lint passes: `npm run lint`
- Build passes: `npm run build`
- Smoke passes against a local build with local Supabase (includes the new step): `npm run smoke`

#### Manual Verification:

- After locking an assessment and editing one definition, the summary shows that level with the agreed and current wording side by side, under its category.
- The report for the default view shows the same section; a report opened from "Locked snapshots" compares that snapshot to today's wording.
- With two locks, the summary compares to the second one only.
- With nothing locked the section is absent; with a lock and no later edits it shows the "No definitions have changed" line.
- Print preview of the report keeps each category group together and fits the section on one page for a handful of changes.

**Implementation Note**: After this phase and its automated checks pass, pause for manual confirmation.

---

## Testing Strategy

### Unit Tests:

- `parseSnapshot`, `latestLocked`, `diffDefinitions` edge cases as listed in Phase 1.

### Integration Tests:

- CI-mode smoke step: lock, edit a definition, assert both pages show the change.

### Manual Testing Steps:

1. Lock, edit a definition, open the summary and the report.
2. Lock again, edit once more, confirm the summary baseline moved to the second lock and the first snapshot's report still compares correctly.
3. Print preview the report.

## Performance Considerations

One extra definitions read on the summary and the default report. Negligible next to the existing goal queries.

## Migration Notes

None. Existing locked assessments already carry `definitions_snapshot`; an assessment with a missing or malformed snapshot simply shows no section.

## References

- Roadmap item: `context/foundation/roadmap.md` (S-04)
- Snapshot written by: `lock_assessment` in `supabase/migrations/20261208190000_core_schema.sql`
- Current report parsing: `src/pages/p/[projectId]/report.astro`
- Layout precedent: `src/components/project/GoalsByCategoryBoard.astro`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Compare logic

#### Automated

- [x] 1.1 New tests pass: `npm run test:run` — e30a183
- [x] 1.2 Type check passes: `npx astro check` — e30a183
- [x] 1.3 Lint passes: `npm run lint` — e30a183

### Phase 2: Summary and report wiring

#### Automated

- [x] 2.1 Unit tests pass: `npm run test:run` — adc0df0
- [x] 2.2 Type check passes: `npx astro check` — adc0df0
- [x] 2.3 Lint passes: `npm run lint` — adc0df0
- [x] 2.4 Build passes: `npm run build` — adc0df0
- [x] 2.5 Smoke passes against a local build with local Supabase, including the new step: `npm run smoke` — adc0df0

#### Manual

- [x] 2.6 After lock and a definition edit, the summary shows the level with agreed and current wording side by side under its category — adc0df0
- [x] 2.7 The default report shows the same section; a report opened from "Locked snapshots" compares that snapshot to today's wording — adc0df0
- [x] 2.8 With two locks, the summary compares to the second one only — adc0df0
- [x] 2.9 With nothing locked the section is absent; with a lock and no later edits it shows the "No definitions have changed" line — adc0df0
- [x] 2.10 Print preview of the report keeps each category group together and fits a handful of changes on one page — adc0df0
