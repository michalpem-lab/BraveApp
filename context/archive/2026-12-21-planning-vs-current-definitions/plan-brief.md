# Planning-time vs current definitions — Plan Brief

> Full plan: `context/changes/planning-vs-current-definitions/plan.md`

## What & Why

Show the level definitions as agreed when the assessment was locked next to today's wording, in the summary and the printable report (roadmap S-04). It serves the three-month check-in promise: "what we agreed vs. what changed".

## Starting Point

The locked snapshot is already stored (`assessments.definitions_snapshot`) and the report shows it for a locked assessment, but never next to current wording. The summary shows no definitions, and the default report shows only current ones. The existing History on the assessment screen lists versions without tying them to the lock.

## Desired End State

Summary and report carry a "Definitions changed since lock" section listing each changed level with the agreed and current text side by side, grouped by category. It is hidden when nothing is locked and says so in one line when nothing changed.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Baseline for "agreed at lock" | Most recent lock; a report opened for a specific snapshot compares that snapshot to today | Answers "what changed since we last agreed" and keeps older locks reachable through their link. |
| Presentation | Changed-only section shared by summary and report | Scannable, prints on about one page, and the report already lists every level. |
| Implementation | Pure module (`diffDefinitions`, `parseSnapshot`, `latestLocked`) plus one shared Astro component | Keeps both pages thin and identical. |
| Testing | Unit tests plus a CI-mode smoke step | Covers logic and page wiring; production smoke never locks, so it is excluded. |

## Scope

**In scope:** comparison module and tests, shared section component, summary and report wiring, CI smoke step.

**Out of scope:** lock selector, first-lock baseline, full 30-level table, changes on the assessment screen or History, any schema or API change.

## Architecture / Approach

Pages fetch `getAssessmentState` and `listDefinitions`, derive the baseline with `latestLocked` (or the requested snapshot on the report), parse it with the shared `parseSnapshot`, run `diffDefinitions`, and pass the result to `DefinitionChanges.astro`. A missing or malformed snapshot hides the section.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Compare logic | `src/lib/definition-changes.ts` plus unit tests | Getting the multi-lock baseline right |
| 2. Summary and report wiring | Shared section on both pages, CI smoke step | Print layout; smoke PATCH must match S-02's stale-save contract if it lands first |

**Prerequisites:** S-01 done (it is).
**Estimated effort:** about 2 sessions across 2 phases.

## Open Risks & Assumptions

- Assumes locked assessments always carry a snapshot; older or malformed ones simply show no section.
- S-02 changes the definition PATCH (`expectedUpdatedAt`); whichever slice lands second adapts its smoke step.
- Production smoke never locks, so production behaviour is verified by the manual steps.

## Success Criteria (Summary)

- After a lock and a later edit, the summary and report show the agreed and current wording side by side.
- With two locks the summary compares to the latest one, and the first snapshot's report still compares correctly.
- Nothing locked shows no section; unchanged shows a one-line confirmation.
