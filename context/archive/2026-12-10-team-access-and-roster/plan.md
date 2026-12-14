# Team Access and Roster Implementation Plan

## Overview

Replace "join with the shared team link and type a name" with a team list the manager enters. Each list entry (roster entry) has a stable ID and a personal link. Goals can be assigned to entries before people join. A member joins, and later returns from any device, by opening their personal link; opening it on a new device signs out the previous one while their history keeps their name. This is roadmap item S-03 (FR-001, FR-002, FR-008, Access Control).

## Current State Analysis

- `project_members` is keyed `(project_id, user_id)` and `goals.owner_id` references it through `foreign key (project_id, owner_id) references project_members (project_id, user_id)` (`supabase/migrations/20261208190000_core_schema.sql`). Nobody can be listed or assigned before they have a login.
- Members are anonymous Supabase users created by `POST /api/join` (`src/pages/api/join.ts`) and attached by the `join_project(p_code, p_display_name)` RPC using the project-wide `projects.invite_code`. Re-joining from another device creates a second member; the production smoke project gains a member per deploy.
- `memberName(members, userId)` (`src/lib/format.ts:3`) resolves goal owners **and** every author/editor/status-changer (comments, progress, definition edits and versions, status changes) by auth user ID across `AssessmentWorkspace`, `GoalDetailView`, `GoalsBoard`, `index.astro`, `report.astro`.
- Any member can select every `project_members` row, and the table is in the `supabase_realtime` publication — so a secret stored on that table would leak to all members.
- Shared-link surface: `projects.invite_code`, `join_project`, `rotate_invite_code`, `POST /api/projects/:id/invite`, `InvitePanel`, `joinProjectSchema`, `JoinForm`, and smoke steps "manager sees invite code" / "member joins anonymously".
- Migrations: `20261208190000_core_schema.sql`, `20261208203000_api_role_grants.sql`. Schema tests run every migration in PGlite (`src/db/schema.test.ts`).

## Desired End State

- Creating a project accepts an optional list of member names; the manager can later add, rename, remove entries and reset an entry's personal link from the Team panel.
- Every non-manager entry has a personal link `/join/<code>`. Opening it signs the browser in (anonymously if needed) as that entry. Opening it on another device moves the entry to the new login; the old login loses access but stays on the entry so old contributions keep the name. Resetting a link issues a new code and signs the entry's device out.
- Only the manager can see personal codes. There is no shared team link.
- Goal owners point at roster entries; the owner picker lists people who have not joined yet.
- Existing projects keep working: existing members become joined entries with personal links, goal owners carry over.
- CI and post-deploy smoke tests join through a personal link; the production test project stops growing.

### Key Discoveries:

- Composite FK `goals(project_id, owner_id) → project_members(project_id, user_id)` must be dropped before the member key changes (`20261208190000_core_schema.sql`, goals table).
- `is_project_member()` checks `m.user_id = auth.uid()`; rows with a null `user_id` (not joined, removed, or reset) automatically grant no access — no change to the function or the many policies using it.
- `AGENTS.md`: writes to `project_members` go only through RPCs; manager-only actions pair a DB check on `is_project_manager()` with `assertManager()` in the route.
- `create_project` already rejects anonymous users; `src/pages/projects/new.astro` redirects anonymous users to sign-up.

## What We're NOT Doing

- No email/password or magic-link accounts for members; members stay anonymous sessions.
- No several-devices-at-once access (decision: one device at a time).
- No uniqueness rule on display names (the production test project already holds many "Tom" entries; personal links make names unambiguous).
- No rewrite of history tables to store roster IDs; earlier logins are remembered on the entry instead.
- No shared or "open" join path, and no grace period for old shared links.
- No changes to manager email auth, assessment, definitions or goal status logic.
- No hard deletion of roster entries (removal is a soft delete so names survive).

## Implementation Approach

Data first, then server, then screens, on one branch with a draft PR; nothing merges to `master` until Phase 3 is done (CI `smoke` is expected red between Phase 1 and Phase 2 because the old join RPC is gone). Personal codes live in a separate manager-only table that is not in the Realtime publication. All roster writes go through security-definer RPCs that check `is_project_manager()`, mirrored by `assertManager()` in routes.

## Critical Implementation Details

- **State sequencing (migration):** drop the goals owner FK → add `project_members.id` (backfilled by default) → swap the primary key → make `user_id` nullable → add `owner_member_id` to goals and backfill it from `owner_id` → drop `owner_id` → add the new FK. Backfill personal codes for every existing non-manager entry before dropping `projects.invite_code`.
- **Claim race:** `claim_member` must lock the entry row (`for update`) so two devices opening the same link at once can't both bind.
- **Secret exposure:** never add `member_invites` to `supabase_realtime`, and never select its codes outside the manager-only route.

## Phase 1: Team list in the database

### Overview

Restructure membership so entries exist before anyone joins, add personal codes and remembered logins, move goal owners to entries, migrate existing data, replace the shared-link RPCs, and keep the app compiling.

### Changes Required:

#### 1. Migration

**File**: `supabase/migrations/20261210160000_team_roster.sql`

**Intent**: One migration that restructures membership, migrates data and defines the roster RPCs, with RLS and grants for anything new.

**Contract**:
- `project_members`: add `id uuid not null default gen_random_uuid()` as the new primary key; `user_id` nullable; `unique (project_id, user_id)`; `unique (project_id, id)` (target for the goals FK); add `previous_user_ids uuid[] not null default '{}'` and `removed_at timestamptz`.
- `goals`: replace `owner_id` with `owner_member_id uuid`, FK `(project_id, owner_member_id) references project_members (project_id, id) on delete set null (owner_member_id)`; backfill from the old owner's entry.
- New `member_invites (member_id uuid primary key references project_members(id) on delete cascade, project_id uuid not null references projects(id) on delete cascade, code text not null unique default replace(gen_random_uuid()::text,'-',''))`; RLS enabled; one select policy for the manager (`is_project_manager(project_id)`); no write policies; `grant select … to authenticated`, `grant all … to service_role`; not added to Realtime. Backfill one row per existing non-manager, non-removed entry.
- Drop `projects.invite_code`, `join_project`, `rotate_invite_code`, the old `create_project(text, integer, text)`, the direct delete policy on `project_members` and `delete` grant on it.
- New security-definer RPCs (`set search_path = ''`, revoke from `public, anon`, grant to `authenticated`):
  - `create_project(p_name text, p_year integer, p_manager_name text, p_member_names text[] default '{}') returns uuid` — as before, plus one entry + invite per trimmed non-empty name (1–60 chars).
  - `add_members(p_project_id uuid, p_names text[]) returns void` — manager-only.
  - `rename_member(p_member_id uuid, p_display_name text) returns void` — manager-only.
  - `remove_member(p_member_id uuid) returns void` — manager-only; refuses the manager entry; sets `removed_at`, moves `user_id` into `previous_user_ids` and nulls it, deletes the invite, clears `owner_member_id` on that entry's goals.
  - `reset_member_link(p_member_id uuid) returns text` — manager-only; refuses the manager entry and removed entries; new code; moves a bound `user_id` into `previous_user_ids` and nulls it; returns the code.
  - `claim_member(p_code text) returns uuid` (project id) — requires `auth.uid()`; locks the entry; unknown code → `P0002 'Invalid personal link'`; caller already bound to a **different** entry of the same project → `23505 'This browser is already signed in as <name> in this project'`; entry bound to the caller → no-op; entry bound to another login → append it to `previous_user_ids`; set `user_id = auth.uid()`.

#### 2. Types

**File**: `src/db/database.types.ts`

**Intent**: Mirror the new schema by hand.

**Contract**: `project_members` Row/Insert/Update gain `id`, nullable `user_id`, `previous_user_ids: string[]`, `removed_at: string | null`; `goals` swaps `owner_id` for `owner_member_id`; new `member_invites` table; `projects` loses `invite_code`; Functions: new `create_project` args, `add_members`, `rename_member`, `remove_member`, `reset_member_link`, `claim_member`; `join_project`/`rotate_invite_code` removed.

#### 3. Schema tests

**File**: `src/db/schema.test.ts`

**Intent**: Move helpers to the roster flow and cover the new rules.

**Contract**: `createProject()` creates the project with `['Tom Team']` and claims Tom's code as MEMBER; `createGoal()` sets `owner_member_id`. New cases: unknown code rejected; members cannot read `member_invites` (0 rows) while the manager can; a second login claiming the same code moves the entry, the first login loses access (no goals visible) and is in `previous_user_ids`; a login bound to another entry of the same project cannot claim; reset makes the old code invalid and unbinds; remove refuses the manager, unassigns the entry's goals and keeps the row with `removed_at`; members cannot call `add_members`/`rename_member`/`remove_member`/`reset_member_link`; owner must belong to the same project; goals can be assigned to an entry that has not joined.

#### 4. Compile adaptations

**Files**: `src/types.ts`, `src/lib/format.ts`, `src/lib/services/projects.ts`, `src/lib/services/goals.ts`, `src/components/project/{GoalForm,GoalsBoard,GoalDetailView}.tsx`, `src/pages/p/[projectId]/{index,report}.astro`, `src/layouts/AppLayout.astro`

**Intent**: Keep `npx astro check` green against the new types without building the new UI yet.

**Contract**: `Member` = `id, user_id, display_name, role, previous_user_ids, removed_at`; `getProjectContext` selects those. `memberName(members, userId)` matches `user_id` or `previous_user_ids`; new `ownerName(members, memberId)` and `activeMembers(members)` (not removed). Goal owner reads/writes use `owner_member_id`; the owner picker uses entry `id` and only active entries. `InvitePanel` is removed from the summary page (Team panel arrives in Phase 3); `joinProject`/`rotateInviteCode` services are removed with their callers left for Phase 2 (`/api/join`, `/api/projects/:id/invite` are rewritten/deleted there — Phase 1 may stub them only if needed to compile).

### Success Criteria:

#### Automated Verification:

- Schema tests (including the new roster cases) pass: `npm run test:run`
- Type check passes: `npx astro check`
- Lint passes: `npm run lint`

#### Manual Verification:

- Migration reviewed against the sequencing note (owner FK dropped before the key swap; codes backfilled before `invite_code` is dropped)

**Implementation Note**: Commit on the feature branch but do not push until Phase 2 (CI smoke would fail on the removed join RPC).

---

## Phase 2: Server routes and joining

### Overview

Expose the roster through validated API routes, switch joining to personal codes, and move both smoke modes onto personal links.

### Changes Required:

#### 1. Schemas and services

**Files**: `src/lib/schemas.ts`, `src/lib/services/projects.ts` (or new `src/lib/services/members.ts`)

**Intent**: Validate and call the new RPCs.

**Contract**: `createProjectSchema` gains `members: array(trimmed(60).min(1)).max(50).default([])`; `joinProjectSchema` becomes `{ code: 32 hex }`; new `addMembersSchema { names: array(1–60).min(1).max(50) }`, `renameMemberSchema { displayName }`. Services: `createProject` passes `p_member_names`; `claimMember(code)`; `listRoster(projectId)` (entries not removed + `code` from `member_invites`, manager use only); `addMembers`, `renameMember`, `removeMember`, `resetMemberLink`.

#### 2. Routes

**Files**: `src/pages/api/join.ts`, `src/pages/api/projects/[projectId]/members/index.ts`, `src/pages/api/projects/[projectId]/members/[memberId]/index.ts`, `src/pages/api/projects/[projectId]/members/[memberId]/link.ts`; delete `src/pages/api/projects/[projectId]/invite.ts`

**Intent**: One route per action, each wrapped in `handler()`, zod-validated, manager routes guarded by `assertManager()`.

**Contract**:
- `POST /api/join { code }` → sign in anonymously when there is no session, then `claim_member`; `200 { projectId }`; unknown code 404; already in project as someone else 409.
- `GET /api/projects/:id/members` (manager) → `[{ id, displayName, role, joined, code | null }]`.
- `POST /api/projects/:id/members { names }` (manager) → `201`.
- `PATCH /api/projects/:id/members/:memberId { displayName }` (manager) → `200`.
- `DELETE /api/projects/:id/members/:memberId` (manager) → `200`.
- `POST /api/projects/:id/members/:memberId/link` (manager) → `200 { code }`.

#### 3. Smoke test

**File**: `scripts/smoke.mjs`

**Intent**: Join through a personal link in both modes and cover roster rules end to end.

**Contract**:
- CI: create the project with `members: ["Tom"]`; manager reads the roster and takes Tom's code; member joins with it; owner assignment uses Tom's entry id. Steps added: unknown personal link rejected (404); member cannot read the roster (403); after the page checks, a second browser opens Tom's link (200), the first browser no longer opens the project page (404), and the manager resets Tom's link so the old code is rejected (404).
- Production: replace "removes leftover goals" setup with a setup step that also removes every non-manager entry except one named "Smoke member", adds it if missing, and captures its id and code (marked `setup`). The rest matches CI except lock. Each run re-claims the same entry, so the test project stops growing.

### Success Criteria:

#### Automated Verification:

- Lint passes: `npm run lint`
- Type check passes: `npx astro check`
- Unit and schema tests pass: `npm run test:run`
- CI `smoke` job passes on the draft PR with every roster step reported as PASS

#### Manual Verification:

- Production-mode smoke run locally against a deploy preview is not possible before merge; review the production setup step against the test project's current data (legacy "Tom" entries) instead

**Implementation Note**: Push the branch and open the draft PR at the end of this phase.

---

## Phase 3: Team screens, release and migration check

### Overview

Give managers and members the screens for the roster, then merge, deploy and confirm the migration on production data.

### Changes Required:

#### 1. New project form

**File**: `src/components/project/NewProjectForm.tsx`

**Intent**: Optional "Team members (one per line)" box sent as `members`.

**Contract**: Blank lines ignored; client-side validation with `createProjectSchema`.

#### 2. Team panel

**Files**: new `src/components/project/TeamPanel.tsx`; delete `src/components/project/InvitePanel.tsx`; `src/pages/p/[projectId]/index.astro`

**Intent**: Replace the invite panel and static team list.

**Contract**: Everyone sees active entries with "Joined" / "Not joined yet". The manager additionally loads `GET …/members` and can copy each personal link (`<origin>/join/<code>`), add names, rename, remove (confirm: "Their goals become unassigned; their past contributions keep their name"), and reset a link (confirm: "Their device is signed out and the old link stops working"). Refreshes via `useLiveResource` on `project_members` or after each action.

#### 3. Join page

**Files**: `src/pages/join/[code].astro`, `src/components/project/JoinForm.tsx`

**Intent**: Personal-link wording, no name field.

**Contract**: Text: this is your personal link; open it on any device to get back in; opening it on a new device signs out the previous one. Button posts `{ code }`. Errors shown via `ErrorNote`.

#### 4. Owner picker and wording

**Files**: `src/components/project/GoalForm.tsx`, `src/pages/dashboard.astro`

**Intent**: Picker labels people who have not joined ("(not joined yet)"); dashboard empty state says "Ask your manager for your personal link."

#### 5. Docs

**Files**: `CLAUDE.md` (Auth flow, Data model, Environment)

**Intent**: Describe personal links, `claim_member`, roster RPCs and `member_invites`, and record that migrations are applied to hosted Supabase by hand before the code that needs them is merged.

#### 6. Release (manual, ordered)

**Intent**: Nothing in CI applies migrations to the hosted database, and the new code and the old code each break against the other schema. Keep the gap between them to minutes.

**Contract**: (1) take a Supabase backup point; (2) apply `20261210160000_team_roster.sql` to the hosted project (SQL editor, or `npx supabase link` + `npx supabase db push`); (3) immediately mark PR ready and merge, so the deploy and its production check run against the new schema. If the check fails and rolls back, the rolled-back code is the old code against the new schema — fix forward rather than re-running.

### Success Criteria:

#### Automated Verification:

- Lint passes: `npm run lint`
- Type check passes: `npx astro check`
- Unit and schema tests pass: `npm run test:run`
- After merge, the `master` pipeline passes including the post-deploy production check

#### Manual Verification:

- Migration applied to hosted Supabase (after a backup point) immediately before merging
- Manager creates a project with three names, copies one personal link, opens it in a private window, and lands in the project as that person
- Opening the same link in a second browser signs the first one out; their earlier comment still shows their name
- Reset link and remove work from the Team panel; removed person's goals show as unassigned
- A goal can be assigned to someone who has not joined yet
- On production after deploy: an existing project still shows its members and goal owners, and "Smoke Test Project" no longer gains a member per deploy

**Implementation Note**: Mark the PR ready and merge only after the manual checks above pass on the preview or branch build.

---

## Testing Strategy

### Unit Tests:

- PGlite schema tests for every roster rule listed in Phase 1 (claim, re-claim, reset, remove, manager-only, invite secrecy, owner constraints).
- Schema tests for the new zod schemas (`createProjectSchema.members`, `joinProjectSchema`, `addMembersSchema`) in `src/lib/schemas.test.ts`.

### Integration Tests:

- CI smoke: create with members → personal-link join → full planning flow → device takeover → link reset.
- Post-deploy production smoke: same flow inside the test project with one reused "Smoke member" entry.

### Manual Testing Steps:

1. Create a project with "Ana, Ben, Cy"; assign a goal to Ben before he joins.
2. Copy Ben's link, open it in a private window → lands in the project as Ben; the goal shows Ben as owner.
3. Ben comments; open Ben's link in another browser → the private window loses access; Ben's comment still shows "Ben".
4. Reset Ben's link → the old link shows "Invalid personal link".
5. Remove Cy → Cy disappears from the team and owner picker; Cy's goals show "Unassigned".

## Performance Considerations

Roster sizes are small (6–12 people). Name lookups scan a short array per member; no new queries on hot paths besides the manager-only roster route.

## Migration Notes

- The migration rewrites `project_members` and `goals` in place. It is not applied by CI: apply it to hosted Supabase by hand right before merging (Phase 3, step 6), after taking a backup point.
- Between applying the migration and the new deploy finishing, the live site's joining and goal pages fail (old code, new schema). Pilot use has not started, so a few minutes is acceptable; keep it short.
- Existing members stay signed in (their `user_id` is unchanged) and get a personal link the manager can copy.
- Old shared links (`/join/<project code>`) stop working; they return "Invalid personal link".
- Rollback path: there is no down migration. Fix forward, or restore the backup point and revert the merge together.

## References

- Roadmap item: `context/foundation/roadmap.md` (S-03, `team-access-and-roster`)
- PRD: `context/foundation/prd.md` (FR-001, FR-002, FR-008, Access Control)
- Core schema: `supabase/migrations/20261208190000_core_schema.sql`
- Grants convention: `supabase/migrations/20261208203000_api_role_grants.sql`
- Join flow: `src/pages/api/join.ts`, `src/components/project/JoinForm.tsx`
- Name lookups: `src/lib/format.ts:3`
- Smoke test: `scripts/smoke.mjs`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Team list in the database

#### Automated

- [x] 1.1 Schema tests (including the new roster cases) pass: `npm run test:run` — 9641719
- [x] 1.2 Type check passes: `npx astro check` — 9641719
- [x] 1.3 Lint passes: `npm run lint` — 9641719

#### Manual

- [x] 1.4 Migration reviewed against the sequencing note — 9641719

### Phase 2: Server routes and joining

#### Automated

- [x] 2.1 Lint passes: `npm run lint` — d342852
- [x] 2.2 Type check passes: `npx astro check` — d342852
- [x] 2.3 Unit and schema tests pass: `npm run test:run` — d342852
- [x] 2.4 CI `smoke` job passes on the draft PR with every roster step reported as PASS — 9117578

#### Manual

- [x] 2.5 Production setup step reviewed against the test project's current data — d342852

### Phase 3: Team screens, release and migration check

#### Automated

- [x] 3.1 Lint passes: `npm run lint`
- [x] 3.2 Type check passes: `npx astro check`
- [x] 3.3 Unit and schema tests pass: `npm run test:run`
- [x] 3.4 After merge, the `master` pipeline passes including the post-deploy production check — 2178c88

#### Manual

- [x] 3.5 Migration applied to hosted Supabase (after a backup point) immediately before merging — 2178c88
- [x] 3.6 Manager creates a project with three names and joins as one of them via a personal link — 2178c88
- [x] 3.7 Second browser signs the first out; earlier comment keeps the name — 2178c88
- [x] 3.8 Reset link and remove work from the Team panel; removed person's goals are unassigned — 2178c88
- [x] 3.9 A goal can be assigned to someone who has not joined yet — 2178c88
- [x] 3.10 On production: existing project keeps members and owners; test project stops growing — 2178c88
