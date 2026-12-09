---
checkpoint:
  current_phase: 7
  phases_completed: [1, 2, 3, 4, 5, 6]
  frs_drafted: 14
  quality_check_status: pending
context_type: greenfield
project: Team Goals Management Platform 2027
created: 2026-11-27
updated: 2026-11-27
product_type: web-app
target_scale: medium
timeline_budget:
  mvp_weeks: 3
  after_hours_only: true
  hard_deadline: "2027-01-10"
---

# Shape Notes: Team Goals Management Platform 2027

## Vision & Problem Statement

**The pain:** Strategic planning sessions fail to create lasting alignment. Teams assess their capability (e.g., "Quality = level 3") but different people interpret "level 3" differently, so the shared understanding evaporates. Goals set during planning lose urgency mid-year because there's no continuous visibility or discipline to track them. Managers lack objective data to understand real completion and re-prioritize as business needs shift.

**The insight:** The problem isn't the planning — it's the shared language and the follow-through. If a team can collaboratively define what each capability level _actually means_ in their context, make explicit both where they are and where they want to be, and then track progress against objective metrics, strategic focus persists.

**The moment:** A manager runs a planning session with their team. They need to assess the team across six dimensions (Quality, Technology, Efficiency, Innovation, Operation, People), agree on definitions of what each level means _for them_, set targets, define concrete SMART goals aligned to those targets, and create a durable mechanism to track progress and re-prioritize without losing momentum.

## User & Persona

**Primary persona:** Manager (you) + their team (6–12 people)

- Uses the tool to run annual strategic planning sessions
- Needs to establish and maintain a shared mental model of capability levels
- Needs objective progress data to stay aligned on priorities mid-year
- Needs the ability to re-prioritize and mark goals complete/postponed as business reality shifts

## Access Control

**Entry mechanism:** Access code / invite link (no login; all invited users join via shared link)

**Role model:**

- **Team member:** can see everything (assessments, goals, progress, comments); can contribute to assessments and add progress updates/comments; cannot change goal status or re-rank goals
- **Goal owner:** assigned to specific goals; same permissions as team member; also owns the goal responsibility
- **Manager:** can see everything; can contribute to assessments and progress; **exclusive ability**: set goal status (completed / postponed / not applicable / stopped / not completed) and re-rank all goals globally by priority

All roles see the same data and can collaborate. Manager is the only role gate for goal-state transitions and prioritization.

## Success Criteria

### Primary

User flow: (1) Manager creates project and invites team via link. (2) Team opens app, reviews and fine-tunes level definitions for each of 6 categories (Quality, Technology, Efficiency, Innovation, Operation, People). (3) Team assesses current state (pick level 1–5 for each category + explanation). (4) Team sets target state (pick desired end-of-year level + describe what that level looks like in their context). (5) Team creates SMART goals aligned to target improvements and assigns owners. (6) Manager re-ranks all goals globally by priority. (7) Team tracks progress on goals using objective metrics. (8) Manager can view progress and change goal status (complete, postpone, etc.). The app proves value when: a manager can run a full planning session, store the results, and check in on progress 3 months later without losing context or forgetting a goal.

### Secondary

- Simple visual summary of current vs. target state per category (not interactive; just a data display)
- Comments/discussion thread on individual goals so team can collaborate asynchronously
- Basic report export (snapshot of assessments + goals + current progress)

### Guardrails

- Do not break the shared assessment model — if a team member changes a level definition, it must be visible to everyone immediately (collaborative edit, not conflicting copies)
- Do not allow goal status to be changed by non-managers (enforced by backend)
- Preserve all historical versions of level definitions (so team can see what they agreed on at planning time vs. mid-year adjustments)

## Timeline acknowledgment

Acknowledged on 2026-11-27: 3–4 week MVP (24–42 hours at 4–6 hrs/week through 2027-01-10); user (Michał) accepted sustained after-hours effort to deliver full planning flow, tracking, and manager controls.

---

## Functional Requirements

### Setup & Access

- FR-001: Manager can create a new project (name, manager name, team member list). Priority: must-have
- FR-002: Manager can generate and share an access code/link that team members use to join. Priority: must-have

### Assessment & Level Definition

- FR-003: Team can view current level definitions (1-5 for each of 6 categories). Priority: must-have
- FR-004: Team can edit/fine-tune level definitions collaboratively (all changes visible to everyone in real-time). Priority: must-have

  > Socrates: Counter-argument considered: "Real-time editing could cause confusion if definitions shift mid-discussion." Resolution: Kept — real-time visibility is core to your normalization goal. Lock definitions after assessment session so team sees what they agreed to.

- FR-005: Team can assess current state (pick level 1-5 for each category + add explanation). Priority: must-have
- FR-006: Team can set target state (pick desired end-of-year level + describe what it looks like). Priority: must-have

### Goal Creation & Management

- FR-007: Team can create SMART goals aligned to target improvements. Priority: must-have
- FR-008: Team can assign goal owners (pick from team member list). Priority: must-have
- FR-009: Manager can re-rank all goals by global priority (simple drag-to-rank or list order). Priority: must-have

  > Socrates: Counter-argument considered: "Global ranking across categories might be unclear; re-ranking mid-year could confuse teams." Resolution: Kept — manager visibility and re-prioritization is core to your goal-drift problem. This is how you maintain urgency.

- FR-010: Team can update goal progress using objective metrics (percentage complete, actual numbers, or other measurable data). Priority: must-have

  > Socrates: Counter-argument considered: "Different goals need different metric types — complex to implement. Could use simple text/notes instead." Resolution: Kept — objective metrics are essential to your problem: avoiding subjective status and understanding real completion. Simple text is a fallback if needed during implementation.

- FR-011: Team can add comments/notes to individual goals (threaded discussion). Priority: must-have

### Goal Status & Completion

- FR-012: Manager can mark a goal as completed / postponed / not applicable / stopped / not completed. Priority: must-have

### Reporting & Visibility

- FR-013: Team can view current state summary (assessment snapshot + ranked goals + progress overview). Priority: must-have
- FR-014: Team can export or generate report (snapshot of assessments + goals + current progress). Priority: nice-to-have

## User Stories

### US-01: Planning Session Setup & Assessment

**Given** a manager opens the app for the first time  
**When** they create a project, add team members, and share the access link  
**Then** team members can join via link and see the 6 assessment categories ready to be evaluated

**And given** the team is in assessment mode  
**When** they review the Level 1 definition for Quality and decide "light, not written process" fits better than "no defined process"  
**Then** they can edit that definition and all team members immediately see the updated text

**And given** the team is assessing Quality  
**When** they select "current state = level 3" and add explanation "we have documented process but inconsistent enforcement"  
**Then** that assessment is recorded and visible to all

**And given** the assessment is complete  
**When** they set target state to "level 4" and describe "documented process, consistent enforcement, automated checks"  
**Then** that target is locked and shown alongside the current state for reference during goal creation

### US-02: SMART Goal Creation & Prioritization

**Given** team has completed assessment and target definition for Quality  
**When** they create a goal "Implement automated quality checks for 100% of PRs"  
**And** assign it to a team member (goal owner)  
**Then** the goal is recorded with that owner and appears in the ranked goal list

**And given** multiple goals exist  
**When** the manager re-ranks them by dragging or reordering  
**Then** the new priority order is persisted and all team members see the same ranking

### US-03: Goal Progress Tracking & Status Management

**Given** a goal "Implement automated quality checks for 100% of PRs" is in progress  
**When** the goal owner adds an update "3 of 5 services now have CI/CD linting checks in place (60% complete)"  
**Then** the progress is recorded with a timestamp and visible to all team members

**And given** the goal owner adds a comment "blocked by infrastructure team approval"  
**Then** the comment appears as a threaded discussion on that goal so team can collaborate

**And given** the goal is complete  
**When** the manager marks it as "completed"  
**Then** that status is recorded and the goal is visually marked as done in the summary

## Business Logic

**The domain rule:** This is a strategic planning and tracking system. The app doesn't decide what goals are or should be — the team and manager decide that. But the app enforces these domain rules:

1. **Assessment integrity** — once the team completes an assessment (current + target states for all 6 categories), that snapshot is immutable. Future sessions create new assessments, but historical assessments remain unchanged so you can track progress over time.

2. **Goal-to-target alignment** — goals are semantically tied to the target state improvements the team described. The app doesn't enforce this automatically, but it makes the connection visible (you create goals with reference to "we want to move Quality from 3 to 4 by doing X").

3. **Priority as global order** — the manager's ranking of goals is a single ordered list that applies across all 6 categories. If Goal-A (Quality) is ranked #1 and Goal-B (Innovation) is ranked #2, that's the team's unified priority — not "Quality goals are more important than Innovation goals."

4. **Status transitions are manager-only** — goal status (completed, postponed, not applicable, stopped, not completed) is a manager decision only. This prevents team members from marking their own work "done" and ensures the manager maintains visibility and discipline.

5. **Objective metrics over status alone** — progress is tracked via objective data (numbers, percentages, specific outputs) so the team can't hide behind vague "in progress" status. This addresses your goal-drift pain: visible progress = sustained focus.

## Non-Functional Requirements

- **Real-time visibility:** When one team member updates an assessment definition or goal progress, all other participants see the change within seconds (not on page refresh). This supports live collaboration during planning sessions.
- **Data durability:** All assessments, goals, and progress updates are persisted. Historical versions of level definitions are preserved so the team can compare "what we agreed to at planning" vs. "what we changed mid-year."
- **Access simplicity:** No login required; access link is the only gate. This removes friction for quick planning sessions and aligns with your team's workflow.
- **Multi-user concurrent safety:** If two team members edit a level definition or goal progress at the same time, the app resolves conflicts (last write wins, or merge if feasible) without data loss.
- **Report clarity:** The report/export view is readable and printable; it shows the full assessment (current + target + definitions used) alongside ranked goals and current progress in a single cohesive view.

## Non-Goals

- **Real-time charting or dashboards:** Assessment radar charts are static, generated from data, not real-time visualizations. The report is a snapshot, not a live dashboard.
- **Third-party integrations:** No Slack notifications, Jira sync, or other external tool connections in MVP. Focus is on the planning and tracking flow itself.
- **Multi-year projects or sub-goals:** Each project is single-year. Goals are top-level; no hierarchical sub-goals or dependencies in MVP.
- **Role-based UI customization:** All users see the same UI. Role differences (manager-only status changes) are enforced at the data level, not by hiding parts of the interface.
- **Historical trend analysis:** No multi-year trend reports or forecasting. Report shows current year snapshot, not "how Quality has evolved across years."
- **AI-assisted goal recommendations:** MVP relies on team discussion to generate SMART goals. AI suggestions for improvements/goals are deferred to v2.
- **MCP server integration for data pull:** Assessment data is manually entered by team. Integration with external systems (MCP or otherwise) to auto-populate metrics is deferred to v2.

## Forward: Future Enhancements

- **v2: AI-assisted recommendations** — use LLM to suggest SMART goals based on team's target descriptions and historical patterns
- **v2: MCP server integration** — pull objective metrics (defect counts, deployment frequency, automation percentage, etc.) from external data sources to auto-populate goal progress
- **v2: Multi-year trend analysis** — track how capability levels (Quality, Technology, etc.) evolve year-over-year; show patterns and acceleration
