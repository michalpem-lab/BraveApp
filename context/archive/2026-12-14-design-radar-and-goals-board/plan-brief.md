# Assessment Radar, Goals Board and Orange Theme — Plan Brief

> Full plan: `context/changes/design-radar-and-goals-board/plan.md`

## What & Why

Make the app look and read the way the team plans: an assessment radar (`docs/design/assessment-radar.png`) that shows where each of the six categories is today and where the team wants it, and a "<year> GOALS [<project>]" board (`docs/design/report-goals-by-dimension.png`) in the printed report. Burnt orange from the images becomes the app's accent colour. This covers roadmap slices S-05 and S-06 in one change.

## Starting Point

The summary shows current vs. target as five small bars per category; the report shows the assessment as text plus a "Goals by priority" table; the assessment screen is a live React island with level pickers. The accent colour is Tailwind indigo, written directly in about 35 places. There is no chart library; `lucide-react` is installed.

## Desired End State

Every page has an orange top bar and orange accents on white cards. The summary shows the radar (six sectors, rings 1–5, blue = now, green = target, yellow arrow for the move); the report opens its Assessment section with the radar of the assessment being viewed; the assessment screen shows it redrawing live as levels change. The report has the goals board before the priority table: six icon columns, every goal in rank order with title, owner, status and latest progress, printed on its own page.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Scope | Both images in one change | User confirmed the images and chose one combined change |
| Radar placement | Summary (replaces bars) + report + live on assessment screen | Team sees the shape while assessing, on the summary and in print |
| Theme scope | Orange app-wide | User chose app-wide over "these views only" (beyond the milestone's UI scope by decision) |
| Theme depth | Orange header bar + orange accents via tokens; content on white | Matches the images' brand while keeping forms readable and printing light |
| Board placement | Report only, before the "Goals by priority" table | Keeps the global priority order and metric detail alongside the board |
| Goal card | Title, owner, status, latest progress | The board alone answers who owns what and how far it is |
| Which goals | All goals in rank order, with status badges | The report is a full-year record; status shows the outcome |
| Radar edge cases | Draw what exists: "not set", single marker, inward arrow, green inside blue | Honest display of partial assessments without invented data |
| Category label | Keep "Operation" (not the image's "Operations") | Radar, board and forms use the same label |
| Rendering | One SVG React component, server-rendered on pages, live in the island; no chart library | Static display per PRD Non-Goals, prints cleanly, no new dependency |

## Scope

**In scope:**
- Brand colour palette, orange header, `indigo-*` → `brand-*` across `src/`, shadcn primary/ring tokens
- Pure radar geometry helper with unit tests and one radar component
- Radar on summary, report (draft or locked snapshot) and assessment screen
- Goals-by-dimension board in the report, with print styles

**Out of scope:**
- Database, API or Realtime changes
- Interactive charting; dark mode; full-orange page backgrounds
- Board on the summary or goals pages
- Changes to the report's per-category text or priority table (other than colour)

## Architecture / Approach

`src/lib/radar.ts` turns `categoryTargets()` output into sector angles, ring radii and markers (tested in isolation). `AssessmentRadar.tsx` is a hook-free SVG drawing of that layout: Astro pages render it to static HTML, and `AssessmentWorkspace` renders it from its live draft. `GoalsByCategoryBoard.astro` builds the board from the goals the report already loads, using existing owner/progress/status helpers and lucide icons. The theme is a `brand` palette in `global.css` plus a class swap.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. App-wide orange theme | Orange header and accents on every page | Missed indigo classes or poor contrast on orange |
| 2. Assessment radar | Radar on summary, report and live assessment screen | Geometry drifting from the image; `categoryTargets` needing a client-safe home |
| 3. Goals-by-dimension board | Report board with six icon columns of goals | Print layout with many goals in one column |

**Prerequisites:** none — no migrations; S-03 is archived.
**Estimated effort:** ~2–3 sessions across 3 phases.

## Open Risks & Assumptions

- The roadmap tracks this work as S-05 and S-06 under other change IDs; their status there will not update automatically.
- App-wide theming goes beyond the milestone's "only S-05/S-06 UI" scope by explicit decision.
- S-04 will also change the report; whichever lands second adapts to the other.

## Success Criteria (Summary)

- A manager running a planning session sees the team's assessment as the radar from the image, live while assessing and on the summary.
- The printed report contains the radar and a goals board that matches the image, with every goal's owner, status and progress.
- The whole app carries the orange look without losing readability.
