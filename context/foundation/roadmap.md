---
project: Team Goals Management Platform 2027
version: 1
status: draft
created: 2026-12-10
updated: 2026-12-21
prd_version: 1
main_goal: speed
top_blocker: decisions
milestone_id: pilot-ready-planning-session
milestone_seq: 1
milestone_status: open
---

# Roadmap: Team Goals Management Platform 2027

> Derived from `context/foundation/prd.md` (v1) + auto-researched codebase baseline.
> Edit-in-place; the next milestone continues this file. Archive only when an independent roadmap replaces it.
> Slices below are listed in dependency order. The "At a glance" table is the index.

## Milestone

**M-1: Pilot-ready planning session** — Status: open

- **Intent:** A real manager and team can run their annual planning session on the live app and come back months later to track progress, with every step proven on production, the team roster set up by the manager, and the assessment and report presented the way the team reads them (radar and goals-by-dimension board). Most features already exist; this milestone verifies, hardens and closes the gaps rather than building from scratch.
- **Source materials:** `context/foundation/prd.md` (v1)
- **Done when:** every F-NN and S-NN below is `done`.
- **Scope anchors:** FR-001–FR-014, US-01–US-03, NFRs (Real-time visibility, Data durability, Multi-user concurrent safety, Report clarity), Business Logic rule 1, Guardrails, Access Control.

Sequencing bias: `speed` (hard deadline 2027-01-10, after-hours work), with hardening treated as part of the required path rather than polish. Only the two UI changes with reference mockups (S-05, S-06) are in scope; other UI work waits for a later milestone.

Decisions recorded 2026-12-10: the manager enters the team member list first (FR-001); level presentation becomes a radar (`docs/design/assessment-radar.png`); the final report gets a goals-by-dimension board (`docs/design/report-goals-by-dimension.png`).

## Vision recap

Strategic planning sessions fail because people interpret capability levels differently and goals lose urgency mid-year. The product lets a team agree on what each level means in their context, record where they are and where they want to be, and track SMART goals against objective metrics so the focus survives the whole year.

## North star

**S-01: Manager and an invited member can complete the whole planning flow on the live app, and every deploy re-proves it** — the north star is the smallest end-to-end slice whose success proves the product works; here that is the PRD's primary success criterion (a full planning session, stored, and checked again later) running on production, which is the fastest way to know the deadline is safe.

## At a glance

| ID   | Change ID                        | Outcome (user can …)                                                                                     | Prerequisites | PRD refs                                                                                                         | Status   |
| ---- | -------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------- | -------- |
| F-01 | production-error-visibility      | (foundation) production errors are captured with enough context to diagnose them                         | —             | NFR Data durability, NFR Multi-user concurrent safety                                                            | ready    |
| S-01 | full-planning-flow-check         | manager and an invited member can complete the whole planning flow on the live app, re-proven per deploy | —             | US-01, US-02, US-03, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011, FR-012, FR-013, FR-014 | done |
| S-02 | live-collaboration-in-production | team members on separate devices see each other's changes within seconds without losing edits            | S-01          | US-01, US-02, FR-004, FR-009, NFR Real-time visibility, NFR Multi-user concurrent safety                         | done |
| S-03 | team-access-and-roster           | manager enters the team list first and each member joins as (and returns to) their roster entry          | —             | US-01, FR-001, FR-002, FR-008, Access Control                                                                    | done        |
| S-04 | planning-vs-current-definitions  | team can see the definitions agreed at lock next to the current wording, in the summary and report       | S-01          | US-01, FR-004, FR-013, FR-014, Business Logic rule 1                                                             | done |
| S-05 | assessment-target-radar          | team sees all six categories on one radar with current level, target level and the gap between them      | —             | US-01, FR-005, FR-006, FR-013                                                                                    | done     |
| S-06 | report-goals-by-dimension        | manager prints a report with a board of goals grouped in one column per category                         | —             | US-02, FR-007, FR-014, NFR Report clarity                                                                        | done     |

## Streams

Navigation aid — groups items that share a Prerequisites chain. Canonical ordering still lives in the dependency graph below; this table is the proposed reading order across parallel tracks.

| Stream | Theme                 | Chain                      | Note                                                                                       |
| ------ | --------------------- | -------------------------- | ------------------------------------------------------------------------------------------ |
| A      | Planning flow on prod | `S-01` → `S-02` → `S-04`   | The required path to the deadline; S-02 and S-04 both build on S-01's live-site check.     |
| B      | Hardening             | `F-01`                     | Runs alongside Stream A so failures found on production can be diagnosed, not guessed.    |
| C      | Team access           | `S-03`                     | Unblocked by the roster decision; independent of the flow check, can run in parallel.     |
| D      | Visual presentation   | `S-05` → `S-06`            | The two mockup-driven views; independent of each other and of Stream A.                   |

## Baseline

What's already in place in the codebase as of `2026-12-10` (auto-researched + user-confirmed).
Foundations below assume these are present and do NOT re-scaffold them.

- **Frontend:** present — Astro pages with React islands (`src/pages/p/[projectId]/*`, `src/components/project/*`).
- **Backend / API:** present — API routes with shared handler, input validation and service modules (`src/pages/api/**`, `src/lib/services/*`).
- **Data:** present — migrations with RLS and manager-only triggers, typed client, PGlite migration tests (`supabase/migrations/`, `src/db/`).
- **Auth:** present — Supabase sessions and middleware; email sign-in for managers, anonymous join by invite link for members (`src/middleware.ts`, `src/pages/api/join.ts`). How members regain access changes with the manager-entered roster (see S-03).
- **Deploy / infra:** present — CI → smoke → auto-deploy to Cloudflare Workers (`.github/workflows/ci.yml`, `wrangler.jsonc`); live at https://braveapp.teamgoals.workers.dev.
- **Observability:** partial — Cloudflare Workers logs plus `console.error` in the API error handler; no error tracking or metrics.

Feature coverage at milestone start: FR-002–FR-014 are implemented end to end; FR-001 is partial (no team member list at project creation — members join via link). Realtime refresh is wired on the assessment, goal list and goal detail screens but unverified in production. The smoke test covers auth, project creation, join, goal creation and the manager-only status change only.

## Foundations

### F-01: Production error visibility

- **Outcome:** (foundation) unhandled server and browser errors on the live app are captured with enough context (route, project, user role) to diagnose them after the fact.
- **Change ID:** production-error-visibility
- **PRD refs:** NFR Data durability, NFR Multi-user concurrent safety
- **Unlocks:** verification path "diagnose failures surfaced by S-01's live-site check and by the pilot session"; S-02 (diagnosing missed or conflicting live updates).
- **Prerequisites:** —
- **Parallel with:** S-01, S-03, S-05, S-06
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Kept to error capture only (no dashboards or metrics) so it does not grow into a monitoring project before the deadline.
- **Status:** ready

## Slices

### S-01: Whole planning flow proven on the live app

- **Outcome:** manager and an invited member can complete the whole planning flow on the live app — join, edit definitions and view their history, assess current and target state, lock, create and assign goals, re-rank, record progress, comment, set status, view the summary and print the report — and every deploy re-proves it automatically.
- **Change ID:** full-planning-flow-check
- **PRD refs:** US-01, US-02, US-03, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011, FR-012, FR-013, FR-014
- **Prerequisites:** —
- **Parallel with:** F-01, S-03, S-05, S-06
- **Blockers:** —
- **Unknowns:**
  - Can the automated check run against the production setup without polluting real team data (e.g. a dedicated test project, cleanup)? — Owner: team. Block: no.
- **Risk:** Broad by design — the PRD defines one eight-step workflow that is already built, so this slice verifies and fixes rather than builds; any defect it finds becomes a fix inside this change.
- **Status:** done

### S-02: Live collaboration holds up in production

- **Outcome:** team members on separate devices see each other's definition, assessment, goal and ranking changes within seconds, and simultaneous edits never silently lose data.
- **Change ID:** live-collaboration-in-production
- **PRD refs:** US-01, US-02, FR-004, FR-009, NFR Real-time visibility, NFR Multi-user concurrent safety
- **Prerequisites:** S-01
- **Parallel with:** F-01, S-03, S-04, S-05, S-06
- **Blockers:** —
- **Unknowns:**
  - Does the hosted Supabase project deliver RLS-scoped live updates to anonymously signed-in members? — Owner: team. Block: no.
  - When two people edit the same definition, is silent last-write-wins acceptable, or should the second editor be warned? — Owner: user. Block: no.
- **Risk:** Live updates are the core of the shared-definitions idea and have never been observed in production; sequenced right after S-01 so the flow check can drive a two-user session.
- **Status:** done

### S-03: Team access and roster

- **Outcome:** manager enters the team member list first (at or right after project creation); goals can be assigned to listed members before they join, and each member joins via the link by picking their own roster entry — and can return to it from a new device or after clearing the browser.
- **Change ID:** team-access-and-roster
- **PRD refs:** US-01, FR-001, FR-002, FR-008, Access Control
- **Prerequisites:** —
- **Parallel with:** F-01, S-01, S-02, S-04, S-05, S-06
- **Blockers:** —
- **Unknowns:**
  - Decided 2026-12-10: the manager enters the team list first (FR-001).
  - What stops one member from claiming another member's roster entry via the shared link (e.g. manager confirms claims, or a per-member link)? — Owner: user. Block: no (default: manager can release a wrong claim).
  - Can people not on the roster still join, or is the roster closed? — Owner: user. Block: no (default: closed; manager adds names).
- **Risk:** Changes identity and goal ownership under existing data and manager-only rules; independent of the flow check but S-01's check must be updated to the roster-based join once this lands.
- **Status:** done

### S-04: Planning-time vs current definitions

- **Outcome:** team can see the level definitions as agreed when the assessment was locked next to the current wording, in the summary and the printable report.
- **Change ID:** planning-vs-current-definitions
- **PRD refs:** US-01, FR-004, FR-013, FR-014, Business Logic rule 1
- **Prerequisites:** S-01
- **Parallel with:** F-01, S-02, S-03, S-05, S-06
- **Blockers:** —
- **Unknowns:**
  - Do the existing history view and report already present the locked snapshot, or only current definitions? — Owner: team. Block: no.
- **Risk:** Serves the 3-month check-in promise ("what we agreed vs. what changed"); placed after S-01 because the flow check produces a locked assessment to compare against.
- **Status:** done

### S-05: Assessment radar (current vs. target)

- **Outcome:** team sees all six categories on one radar — rings 1–5 from the centre outward, one sector per category, current level and target level as distinct markers with an arrow showing the planned move — matching `docs/design/assessment-radar.png`.
- **Change ID:** assessment-target-radar
- **PRD refs:** US-01, FR-005, FR-006, FR-013
- **Prerequisites:** —
- **Parallel with:** F-01, S-01, S-02, S-03, S-04, S-06
- **Blockers:** —
- **Unknowns:**
  - Where does the radar appear: summary only, or also on the assessment screen and in the printed report? — Owner: user. Block: no (default: summary + report).
  - Should the orange theme from the mockups apply app-wide or only to these views? — Owner: user. Block: no (default: these views only).
- **Risk:** Static, data-driven display per PRD §Non-Goals (no interactive charting); replaces the current per-category bars, so the summary layout changes.
- **Status:** done

### S-06: Report board of goals by dimension

- **Outcome:** manager prints a final report that includes a "<year> GOALS [<project>]" board — one column per category (Technology, Efficiency, Quality, Innovation, Operation, People) with the goals entered for that category listed beneath — matching `docs/design/report-goals-by-dimension.png`.
- **Change ID:** report-goals-by-dimension
- **PRD refs:** US-02, FR-007, FR-014, NFR Report clarity
- **Prerequisites:** —
- **Parallel with:** F-01, S-01, S-02, S-03, S-04, S-05
- **Blockers:** —
- **Unknowns:**
  - What does each goal show inside its column: title only, or also owner, rank, status and latest progress? — Owner: user. Block: no (default: title, owner, status, latest progress).
- **Risk:** Must stay readable when printed with many goals in one category; S-04 also changes the report, so whichever lands second adapts to the other.
- **Status:** done

## Backlog Handoff

| Roadmap ID | Change ID                        | Suggested issue title                                                  | Ready for `/10x-plan` | Notes                                                     |
| ---------- | -------------------------------- | ---------------------------------------------------------------------- | --------------------- | --------------------------------------------------------- |
| F-01       | production-error-visibility      | Capture production errors with diagnostic context                      | yes                   | Run `/10x-plan production-error-visibility`               |
| S-01       | full-planning-flow-check         | Prove the full planning flow on the live app on every deploy           | yes                   | Run `/10x-plan full-planning-flow-check` (north star)     |
| S-02       | live-collaboration-in-production | Verify live updates and concurrent-edit safety in production           | yes                   | Run `/10x-implement live-collaboration-in-production phase 1` |
| S-03       | team-access-and-roster           | Manager-entered team roster with join-by-claim and re-access           | yes                   | Run `/10x-plan team-access-and-roster`                    |
| S-04       | planning-vs-current-definitions  | Show locked-assessment definitions next to current ones                | yes                   | Run `/10x-implement planning-vs-current-definitions phase 1` |
| S-05       | assessment-target-radar          | Radar view of current vs. target level per category                    | yes                   | Run `/10x-plan assessment-target-radar`                   |
| S-06       | report-goals-by-dimension        | Report board with goals grouped by category                            | yes                   | Run `/10x-plan report-goals-by-dimension`                 |

## Open Roadmap Questions

1. **Which team runs the pilot session, and when?** Needed to close this milestone with a real session rather than only automated checks. — Owner: user. Block: none.
2. **Any further UI improvements beyond the radar (S-05) and goals board (S-06)?** No slice exists until they are written into the PRD. — Owner: user. Block: roadmap-wide (scope of the next milestone).

Resolved 2026-12-10: team access model → manager enters the team list first (S-03); UI before pilot → radar + report goals board (S-05, S-06).

## Parked

- **Other UI improvements / redesign** — Why parked: only the two mockup-driven views (S-05, S-06) are in this milestone; further changes pending Open Roadmap Question 2.
- **Metrics, tracing and dashboards beyond error capture** — Why parked: speed goal; F-01 covers only what the pilot needs.
- **Real-time charting or dashboards** — Why parked: PRD §Non-Goals.
- **Third-party integrations (Slack, Jira, …)** — Why parked: PRD §Non-Goals.
- **Multi-year projects and sub-goals** — Why parked: PRD §Non-Goals.
- **Role-based UI customization** — Why parked: PRD §Non-Goals.
- **Historical trend analysis** — Why parked: PRD §Non-Goals.
- **AI-assisted goal recommendations** — Why parked: PRD §Non-Goals (v2).
- **MCP / external data pull for metrics** — Why parked: PRD §Non-Goals (v2).

## Milestone History

## Done

- **S-01: manager and an invited member can complete the whole planning flow on the live app — join, edit definitions and view their history, assess current and target state, lock, create and assign goals, re-rank, record progress, comment, set status, view the summary and print the report — and every deploy re-proves it automatically.** — Archived 2026-12-10 → `context/archive/2026-12-10-full-planning-flow-check/`. Lesson: —.
- **S-03: manager enters the team member list first (at or right after project creation); goals can be assigned to listed members before they join, and each member joins via the link by picking their own roster entry — and can return to it from a new device or after clearing the browser.** — Archived 2026-12-14 → `context/archive/2026-12-10-team-access-and-roster/`. Lesson: —.
- **S-05: team sees all six categories on one radar — rings 1–5 from the centre outward, one sector per category, current level and target level as distinct markers with an arrow showing the planned move — matching `docs/design/assessment-radar.png`.** — Archived 2026-12-14 → `context/archive/2026-12-14-design-radar-and-goals-board/` (delivered with S-06 under change `design-radar-and-goals-board`). Lesson: —.
- **S-06: manager prints a final report that includes a "<year> GOALS [<project>]" board — one column per category (Technology, Efficiency, Quality, Innovation, Operation, People) with the goals entered for that category listed beneath — matching `docs/design/report-goals-by-dimension.png`.** — Archived 2026-12-14 → `context/archive/2026-12-14-design-radar-and-goals-board/` (delivered with S-05 under change `design-radar-and-goals-board`). Lesson: —.
- **S-02: team members on separate devices see each other's definition, assessment, goal and ranking changes within seconds, and simultaneous edits never silently lose data.** — Archived 2026-12-21 → `context/archive/2026-12-21-live-collaboration-in-production/`. Lesson: —.
- **S-04: team can see the level definitions as agreed when the assessment was locked next to the current wording, in the summary and the printable report.** — Archived 2026-12-21 → `context/archive/2026-12-21-planning-vs-current-definitions/`. Lesson: —.
