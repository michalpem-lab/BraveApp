<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Assessment Radar, Goals Board and Orange Theme

- **Plan**: context/changes/design-radar-and-goals-board/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-14
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 4 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

Evidence: the plan-drift review found 0 DRIFT, 0 MISSING and 2 benign extras (the arrowhead is drawn as a polygon, and goal cards are white). Both are adaptations reported during implementation. At HEAD 2fcb973, `rg "indigo-" src` finds nothing, lint reports 0 errors, `astro check` reports 0 errors, all 44 tests pass and the build succeeds. All 23 Progress rows are ticked and carry a commit SHA, and the user confirmed every manual check. No XSS, no server-only code reaches the browser island, and missing or partial data is handled without errors.

## Findings

### F1 — Radar markers are hard to tell apart on the orange panel

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/project/AssessmentRadar.tsx:14-15, 60-70
- **Detail**: The blue current marker (#3c78d8) has about 1.1:1 contrast against the orange panel and the green target marker (#6aa84f) about 1.6:1. Non-text graphics need at least 3:1 (WCAG). Hue is the only difference between the two markers, so colour-blind readers and greyscale printouts can't tell "now" from "target". The design image uses these same colours.
- **Fix**: Give both markers a white outline (about 2px stroke), keeping the image's fill colours.
  - Strength: Each dot stands out from the orange and from the other, and the design is unchanged.
  - Tradeoff: A small visual difference from the image.
  - Confidence: HIGH — a one-attribute change in a single component.
  - Blind spot: Not checked in greyscale print; a different shape for the target (such as a hollow ring) may still be needed.
- **Decision**: FIXED (white 2px outline on both markers)

### F2 — Now/Target legend only on the summary

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/p/[projectId]/index.astro:38-46; src/pages/p/[projectId]/report.astro:65; src/components/project/AssessmentWorkspace.tsx:116
- **Detail**: Only the summary explains that blue means now and green means target. The printed report and the assessment screen show the dots with no explanation. The summary legend also repeats the marker hex colours, so it can drift from the radar if they change.
- **Fix**: Move the legend into `AssessmentRadar` as a `<figcaption>` that uses the component's colour constants, and remove the legend from the summary.
- **Decision**: FIXED (figcaption legend in AssessmentRadar; summary copy removed)

### F3 — Small text on the orange header is below contrast AA

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/layouts/AppLayout.astro:39, 66
- **Detail**: On the brand-700 header, inactive tabs and the year use `text-brand-100` (about 3.8:1) and the display name uses `text-brand-50` (about 4.3:1). Small text needs 4.5:1; white reaches about 4.6:1.
- **Fix**: Use `text-white` or `text-white/95` for small header text, and mark the active tab with its underline and bold weight instead of a lighter colour.
- **Decision**: FIXED (year, display name and all tabs white; active tab = white underline + semibold; inactive hover = brand-200 underline)

### F4 — "No goals" text is hard to read on light-orange columns

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/project/GoalsByCategoryBoard.astro:50-52
- **Detail**: The `text-white/90` placeholder on `bg-brand-400` (#e69138) has about 2.4:1 contrast.
- **Fix**: Use dark text (`text-slate-900` or `text-brand-900`) for the "No goals" placeholder.
- **Decision**: FIXED (text-brand-900)

### F5 — Print colours may be dropped in Safari and older Chrome

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/project/AssessmentRadar.tsx:26; src/pages/p/[projectId]/report.astro:65, 106; GoalsByCategoryBoard.astro root
- **Detail**: Only the unprefixed `print-color-adjust:exact` is set. Without the `-webkit-` prefix, Safari and Chrome before version 136 may print without the orange backgrounds. The radar wrapper in the report also repeats a class its figure already sets.
- **Fix**: Add `[-webkit-print-color-adjust:exact]` next to each `[print-color-adjust:exact]`, and remove the duplicate from the report's radar wrapper.
- **Decision**: FIXED (prefix added on the radar figure and the board root; duplicates removed from the report's radar wrapper and board section)

### F6 — The 6-column board is cramped on phones

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/project/GoalsByCategoryBoard.astro:38, 48
- **Detail**: The icon row and the columns use a fixed `grid-cols-6` with 11px text. This matches the image and works for printing, but is very tight when viewing the report on a phone.
- **Fix**: Use `grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 print:grid-cols-6` for the board, with each category's icon placed above its own column on narrow screens.
- **Decision**: FIXED (one grid cell per category holding its icon and column; 2/3/6 columns, 6 in print; connecting line only at lg and in print)
