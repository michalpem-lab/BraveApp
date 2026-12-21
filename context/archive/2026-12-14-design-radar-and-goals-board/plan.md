# Assessment Radar, Goals Board and Orange Theme Implementation Plan

## Overview

Bring the UI in line with the two confirmed design images: the assessment radar (`docs/design/assessment-radar.png`) and the "<year> GOALS [<project>]" board (`docs/design/report-goals-by-dimension.png`). The radar replaces the per-category level bars on the summary, opens the report's Assessment section, and shows live on the assessment screen. The board is added to the report. The burnt-orange look of the images becomes the app-wide accent colour.

## Current State Analysis

- The summary's "Current vs. target" block is a table of five small bars per category, built inline in `src/pages/p/[projectId]/index.astro` from `categoryTargets()` (`src/lib/page.ts`).
- The report (`src/pages/p/[projectId]/report.astro`) shows the assessment as text per category (current → target, explanations, the five definitions with [current]/[target] tags), then a "Goals by priority" table. It can show a locked snapshot via `?assessment=<id>`.
- The assessment screen (`src/components/project/AssessmentWorkspace.tsx`) is a React island that already holds the live draft (`useLiveResource` on `assessments`/`assessment_entries`).
- There is no chart library. `lucide-react` is installed.
- The accent colour is Tailwind `indigo-*`, written directly in ~35 places (layout, summary, report, goal/assessment components, auth fields, dashboard). The shadcn `--primary`/`--ring` tokens in `src/styles/global.css` are near-black/grey.
- The smoke test only checks that the summary and report pages return 200 (`scripts/smoke.mjs:431-440`).

## Desired End State

- Every page uses burnt orange as its accent: an orange top bar, orange links, buttons, active tab, focus rings and highlights; content stays on white cards.
- The summary shows the radar instead of the bars: six sectors, rings 1–5 from the centre, a blue marker for the current level and a green marker for the target, joined by a yellow arrow, on a burnt-orange panel.
- The report opens its Assessment section with the same radar for the assessment being viewed (draft or locked snapshot).
- The assessment screen shows the radar and it redraws as anyone changes a level.
- The report contains a "<year> GOALS [<project name>]" board before the "Goals by priority" table: six icon columns (Technology, Efficiency, Quality, Innovation, Operation, People), each listing that category's goals in rank order with title, owner, status badge and latest progress. It starts on a new printed page.

### Key Discoveries:

- `categoryTargets()` (`src/lib/page.ts`) already maps entries to `{ current, target, description }` per category; it is the radar's input everywhere.
- `AssessmentWorkspace.tsx:40` exposes `assessment.data.draft` (live), so the island can derive the radar input with the same helper.
- React components rendered in `.astro` without a `client:*` directive become static HTML, so one SVG React component serves both static pages and the island.
- Category order differs by view: the radar goes clockwise from the top Quality, Efficiency, Innovation, People, Technology, Operation; the board goes Technology, Efficiency, Quality, Innovation, Operation, People; `CATEGORIES` (`src/lib/domain.ts`) has a third order. Each view keeps its own order constant.
- Goal list data (`listGoals`) already carries rank order, owner, status and `latest_progress`; `ownerName`, `formatProgress`, `GOAL_STATUS_LABELS`/`GOAL_STATUS_STYLES` exist.

## What We're NOT Doing

- No database, migration, API or Realtime changes.
- No interactive charting (hover, zoom, animation) — the radar is a static drawing of the data (PRD Non-Goals).
- No full-orange page backgrounds outside the radar and board panels; forms and text stay on white.
- No dark-mode theme work.
- No changes to the report's per-category text or the "Goals by priority" table, other than recolouring highlights.
- No board on the summary or goals pages.
- The image's "OPERATIONS" label is not adopted; the app keeps its "Operation" label everywhere.
- No changes to the definitions history view (S-04).

## Implementation Approach

Three self-contained phases, each shippable. Phase 1 introduces a `brand` colour palette once in the Tailwind theme and swaps the `indigo-*` accent classes to it, so later phases use brand colours from the start. Phase 2 puts all radar maths in a pure helper with unit tests, then one presentational SVG component renders it in three places. Phase 3 is a static Astro section of the report using existing goal data and formatting helpers.

## Critical Implementation Details

- **Radar geometry**: sector boundaries are at 0°, 60°, … from the top (a vertical line splits Operation and Quality), so each category's centre angle is 30° + 60°·i clockwise from the top in the order Quality, Efficiency, Innovation, People, Technology, Operation. Level n sits in the band between ring n−1 and ring n (radius (n − 0.5)/5 of the outer radius), as in the image.
- **Edge cases** (agreed): no level → no marker and "not set" under the category label; only one level set → that marker alone; target below current → the arrow points inward; current equal to target → green marker drawn inside the blue one, no arrow.

## Phase 1: App-wide orange theme

### Overview

Make burnt orange the accent colour of every page while keeping content readable on white.

### Changes Required:

#### 1. Brand palette and tokens

**File**: `src/styles/global.css`

**Intent**: Define the mockup colours once so every component uses the same orange.

**Contract**: `@theme` gains `--color-brand-50` … `--color-brand-900` built around the image's burnt orange (#B45F06, ~brand-700) and light orange (#E69138, ~brand-400). Light-mode `--primary` becomes the brand orange with a white `--primary-foreground`, and `--ring` becomes a brand shade, so shadcn `Button` and focus rings follow.

#### 2. Header bar

**File**: `src/layouts/AppLayout.astro`

**Intent**: Turn the header into the orange top bar of the images.

**Contract**: The header background becomes brand-700 with white text; the "manager" pill, the "Sign out" link and the active tab underline use white/brand-50 so they stay readable on orange. The tab nav stays in the bar. The header stays `print:hidden`.

#### 3. Accent class swap

**Files**: `src/pages/p/[projectId]/index.astro`, `src/pages/p/[projectId]/report.astro`, `src/pages/dashboard.astro`, `src/components/project/{AssessmentWorkspace,GoalDetailView,GoalForm,GoalsBoard,ui}.tsx`, `src/components/auth/FormField.tsx`, `src/components/ui/button.tsx`, `src/components/Welcome.astro`

**Intent**: Replace every `indigo-*` accent with the matching `brand-*` shade so links, buttons, highlights and focus states are orange.

**Contract**: After the phase, `src/` (excluding `*.scaffold`) contains no `indigo-` classes. Shade numbers keep their role (e.g. `text-indigo-700` → `text-brand-700`, `bg-indigo-50` → `bg-brand-50`). Status badge colours (`GOAL_STATUS_STYLES`) are unchanged.

### Success Criteria:

#### Automated Verification:

- No accent classes remain: `rg "indigo-" src --glob "!*.scaffold"` returns nothing
- Lint passes: `npm run lint`
- Type check passes: `npx astro check`
- Tests pass: `npm run test:run`

#### Manual Verification:

- Sign-in, dashboard, summary, assessment, goals, goal detail and report pages show the orange top bar and orange accents, with no leftover indigo
- Text on the orange header and on orange buttons is readable

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 2: Assessment radar

### Overview

Draw the mockup radar from the current and target levels, and show it on the summary, the report and live on the assessment screen.

### Changes Required:

#### 1. Radar geometry helper

**File**: `src/lib/radar.ts` (new), `src/lib/radar.test.ts` (new)

**Intent**: Keep all angle/radius/marker maths in a pure, tested function so the component only draws.

**Contract**: `RADAR_ORDER` (Quality, Efficiency, Innovation, People, Technology, Operation) and `radarLayout(targets: Record<Category, CategoryTarget>, size: number)` returning, per category, its label position, sector boundary lines, and the markers to draw: `current` point or null, `target` point or null, `arrow` (from current to target) or null when either is missing or both are equal, and a `notSet` flag when both are missing. Ring radii for levels 1–5 are part of the result.

#### 2. Radar component

**File**: `src/components/project/AssessmentRadar.tsx` (new)

**Intent**: One presentational SVG in the mockup style, usable statically from Astro and inside the React island.

**Contract**: Props `{ targets: Record<Category, CategoryTarget>; className?: string }`; no hooks, no client JS. Burnt-orange panel, white rings and sector lines, level numbers 1–5 boxed on the top axis, uppercase white category labels outside the rings with "not set" under a label when that category has no levels, blue current marker, smaller green target marker, yellow arrow with arrowhead. Has an accessible name ("Assessment radar") and a visually hidden list of "<Category>: current X, target Y" for screen readers. Scales to its container width.

#### 3. Summary

**File**: `src/pages/p/[projectId]/index.astro`

**Intent**: Replace the bar table with the radar.

**Contract**: The "Current vs. target" section renders `<AssessmentRadar targets={targets} />` (no client directive) plus a one-line legend (blue = now, green = target); the bars table and its footnote are removed. The "Open assessment" link stays.

#### 4. Report

**File**: `src/pages/p/[projectId]/report.astro`

**Intent**: Open the Assessment section with the radar of the assessment being viewed.

**Contract**: The radar input is `categoryTargets(assessment.entries)` for the displayed assessment (draft or the `?assessment=` snapshot), rendered above the per-category text, kept on one printed page (`break-inside-avoid`), and printed with its background colours (`print-color-adjust: exact`).

#### 5. Assessment screen

**File**: `src/components/project/AssessmentWorkspace.tsx`

**Intent**: Show the radar while the team assesses, redrawn as levels change locally or arrive via Realtime.

**Contract**: The island renders `AssessmentRadar` from `categoryTargets(draft.entries)` near the top of the workspace, derived from the same live state the pickers use; nothing renders when there is no draft. `categoryTargets` must be importable in the browser bundle (move it to a client-safe module such as `src/lib/domain.ts` or a new `src/lib/targets.ts` if `src/lib/page.ts`'s server imports block it, and update its imports).

### Success Criteria:

#### Automated Verification:

- Radar helper tests pass, covering: centre angles in `RADAR_ORDER`, level band radii, current-only, target-only, target below current (arrow inward), equal levels (no arrow), and no levels (`notSet`): `npm run test:run`
- Lint passes: `npm run lint`
- Type check passes: `npx astro check`
- Build succeeds: `npm run build`

#### Manual Verification:

- The summary radar matches the image's layout: sector order, rings 1–5, blue/green markers, yellow arrows
- Changing a level in one browser redraws the radar on the assessment screen in a second browser within seconds
- The report radar shows the locked snapshot's levels when opened with `?assessment=<id>`
- Edge cases look right: a category with no levels shows "not set"; a lower target draws an inward arrow; equal levels show green inside blue
- The report radar prints on one page with its colours

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 3: Goals-by-dimension board

### Overview

Add the "<year> GOALS [<project>]" board to the report, before the priority table.

### Changes Required:

#### 1. Board component

**File**: `src/components/project/GoalsByCategoryBoard.astro` (new)

**Intent**: Static board in the mockup style built from data the report already loads.

**Contract**: Props `{ year: number; projectName: string; goals: GoalWithProgress[]; members: Member[] }` (types as returned by `listGoals` / in `ProjectContext`). Title "<year> GOALS [<project name>]" in white on burnt orange; a row of six white circular icons on a grey connecting line, in the order Technology, Efficiency, Quality, Innovation, Operation, People (`BOARD_ORDER`), with lucide icons close to the image (network/orbit, gauge, award, brain-circuit, chart, users) and uppercase labels; under each icon a light-orange column listing every goal of that category in rank order. Each card shows the title, owner (`ownerName`), status badge (`GOAL_STATUS_LABELS`/`GOAL_STATUS_STYLES`) and latest progress (`formatProgress`). A column with no goals shows "No goals". Lucide icons render statically (no client directive).

#### 2. Report placement and print

**File**: `src/pages/p/[projectId]/report.astro`

**Intent**: Put the board between the Assessment section and "Goals by priority", printing cleanly.

**Contract**: The board section starts a new printed page (`break-before-page`), keeps its background colours in print (`print-color-adjust: exact`), and its cards avoid breaking inside (`break-inside-avoid`); columns may continue onto the next page when a category has many goals. The "Goals by priority" table is unchanged.

### Success Criteria:

#### Automated Verification:

- Lint passes: `npm run lint`
- Type check passes: `npx astro check`
- Tests pass: `npm run test:run`
- Build succeeds: `npm run build`

#### Manual Verification:

- The report board matches the image: title with year and project name, six icon columns in the image order, light-orange columns
- Every goal appears once in its category column, in rank order, with title, owner, status badge and latest progress; completed and stopped goals are included
- A category without goals shows "No goals"
- Printing (or saving as PDF) puts the board on its own page with its colours, and a column with many goals stays readable

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Testing Strategy

### Unit Tests:

- `src/lib/radar.test.ts`: sector angles and order, level band radii, every marker edge case (current only, target only, lower target, equal, none).

### Integration Tests:

- The CI smoke test already requires the summary, assessment and report pages to return 200 for the manager, which catches render errors in the new components on a real build.

### Manual Testing Steps:

1. Open the summary of a project with a partial assessment: orange header, radar with "not set" categories.
2. In two browsers on the assessment screen, set Quality 3 → 4 in one; the other's radar shows the blue marker at 3, the green at 4 and an arrow outward.
3. Set a target lower than the current level for one category; the arrow points inward. Set equal levels for another; green sits inside blue.
4. Lock the assessment, open the report for the locked snapshot: radar matches the locked levels.
5. Create goals in several categories (one completed), open the report: board columns list them in rank order with owner, status and progress; an empty category shows "No goals".
6. Print the report: radar on one page, board starts on a new page, colours kept.

## Performance Considerations

The radar is a small inline SVG computed on the server (summary, report) or in memory in the island; there is no extra request or library. The board reuses the goals the report already loads.

## Migration Notes

None — no data changes. The theme change is pure CSS/class edits and can be reverted by reverting the phase commit.

## References

- Design images: `docs/design/assessment-radar.png`, `docs/design/report-goals-by-dimension.png`
- Roadmap slices: `context/foundation/roadmap.md` S-05 (assessment-target-radar), S-06 (report-goals-by-dimension)
- Summary bars being replaced: `src/pages/p/[projectId]/index.astro`
- Report: `src/pages/p/[projectId]/report.astro`
- Live assessment state: `src/components/project/AssessmentWorkspace.tsx:34-41`
- Radar input helper: `src/lib/page.ts` (`categoryTargets`)
- Theme tokens: `src/styles/global.css`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: App-wide orange theme

#### Automated

- [x] 1.1 No accent classes remain: `rg "indigo-" src --glob "!*.scaffold"` returns nothing — 7ca60ba
- [x] 1.2 Lint passes: `npm run lint` — 7ca60ba
- [x] 1.3 Type check passes: `npx astro check` — 7ca60ba
- [x] 1.4 Tests pass: `npm run test:run` — 7ca60ba

#### Manual

- [x] 1.5 All pages show the orange top bar and orange accents, with no leftover indigo — 7ca60ba
- [x] 1.6 Text on the orange header and on orange buttons is readable — 7ca60ba

### Phase 2: Assessment radar

#### Automated

- [x] 2.1 Radar helper tests pass, covering angles, band radii and every marker edge case: `npm run test:run` — 0fde0be
- [x] 2.2 Lint passes: `npm run lint` — 0fde0be
- [x] 2.3 Type check passes: `npx astro check` — 0fde0be
- [x] 2.4 Build succeeds: `npm run build` — 0fde0be

#### Manual

- [x] 2.5 Summary radar matches the image's layout — 0fde0be
- [x] 2.6 A level change in one browser redraws the assessment-screen radar in another within seconds — 0fde0be
- [x] 2.7 Report radar shows the locked snapshot's levels with `?assessment=<id>` — 0fde0be
- [x] 2.8 Edge cases look right: "not set", inward arrow, green inside blue — 0fde0be
- [x] 2.9 Report radar prints on one page with its colours — 0fde0be

### Phase 3: Goals-by-dimension board

#### Automated

- [x] 3.1 Lint passes: `npm run lint` — 9f54633
- [x] 3.2 Type check passes: `npx astro check` — 9f54633
- [x] 3.3 Tests pass: `npm run test:run` — 9f54633
- [x] 3.4 Build succeeds: `npm run build` — 9f54633

#### Manual

- [x] 3.5 Report board matches the image: title, six icon columns in image order, light-orange columns — 9f54633
- [x] 3.6 Every goal appears once in its column, in rank order, with title, owner, status and progress, including closed goals — 9f54633
- [x] 3.7 A category without goals shows "No goals" — 9f54633
- [x] 3.8 The printed board starts on its own page with colours and stays readable with many goals — 9f54633
