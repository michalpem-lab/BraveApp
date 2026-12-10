# Team Access and Roster — Plan Brief

> Full plan: `context/changes/team-access-and-roster/plan.md`

## What & Why

The manager enters the team list first, and each person joins through their own personal link instead of a shared team link. Goals can be assigned to people before they join, and members can get back in from a new device. This is roadmap item S-03 (FR-001, FR-002, FR-008, Access Control). It also stops the production test project gaining a member on every deploy.

## Starting Point

Members are anonymous logins attached through one shared project link. Membership is keyed by login, so nobody can be listed or assigned a goal before joining. Re-joining from another device creates a duplicate member, and all names (owners, authors, editors) are looked up by login ID.

## Desired End State

The manager types the team when creating a project (or adds people later), copies each person's personal link, and can rename, remove or reset links. A member opens their link on any device and is in the project as themselves; opening it somewhere new signs out the old device, and their past contributions keep their name. Existing projects carry over without anyone redoing anything.

## Key Decisions Made

| Decision                | Choice                                                     | Why (1 sentence)                                                                  |
| ----------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Identity and re-access  | Personal link per member                                   | No one can take another person's name, and getting back in is reopening your link. |
| Roster openness         | Closed list, shared link removed                           | The team view, owner picker and report show exactly the team.                     |
| History on re-access    | Entry remembers earlier logins                             | Old contributions keep the name without rewriting six history tables.            |
| Devices                 | One device at a time                                       | A leaked link is noticed quickly because the real person gets signed out.         |
| Where the list is typed | New-project form and the Team panel                        | Matches "enter the team list first" while allowing later changes.                 |
| Manager actions         | Add, rename, remove (soft), reset link                     | Covers mistakes and leavers; removal keeps names on history.                      |
| Existing projects       | Migrate members to entries, keep owners, drop shared links | Nothing to redo; consistent with the closed list.                                 |
| Code secrecy            | Codes in a manager-only table, not broadcast              | Members can read the member table and it is broadcast over Realtime.              |

## Scope

**In scope:**
- Migration: entry IDs, people not yet joined, remembered logins, soft removal, goal owners on entries, manager-only personal codes, data carried over, shared link removed
- Roster database functions and routes (create with members, claim, add, rename, remove, reset)
- Personal-link joining; smoke test in CI and production on personal links
- New-project member box, Team panel, join page, owner picker, docs

**Out of scope:**
- Member accounts (email/magic link), several devices at once
- Unique display names, rewriting history tables to roster IDs
- Any shared or open join path

## Architecture / Approach

`project_members` gets its own `id`; `user_id` becomes nullable (not joined, removed or reset). `member_invites` holds one secret code per entry, readable only by the manager. `claim_member(code)` binds the caller's login to the entry, moving any previous login into `previous_user_ids`. Access rules keep using `is_project_member()`, which only matches bound logins. Name lookups check current and previous logins; goal owners use the entry id.

## Phases at a Glance

| Phase                                   | What it delivers                                              | Key risk                                                       |
| --------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------- |
| 1. Team list in the database            | Migration, roster functions, types, schema tests, compile fixes | Migration ordering on live data (owner FK, key swap, backfill) |
| 2. Server routes and joining            | Roster API, personal-link join, smoke test on personal links  | Production smoke setup cleaning the test project correctly      |
| 3. Team screens, release and migration check | Form box, Team panel, join page, owner picker; merge and verify | Existing production projects after the migration              |

**Prerequisites:** a Supabase backup point and access to apply SQL to the hosted project (SQL editor or `supabase link` + `db push`) — CI does not apply migrations; the smoke secrets from S-01 stay as they are.
**Estimated effort:** ~3–4 sessions across 3 phases.

## Open Risks & Assumptions

- The migration is applied by hand right before merging; for a few minutes the live site runs old code against the new schema. Acceptable because pilot use has not started. No down migration (rollback = restore backup point + revert merge).
- Anyone who had the old shared link but never joined needs a personal link from the manager.
- A leaked personal link gives access until the real person reopens theirs or the manager resets it.

## Success Criteria (Summary)

- A manager lists the team, assigns goals before people join, and each person gets in with their own link on any device.
- Re-joining from a new device never creates a duplicate member, and past contributions keep their names.
- Existing projects carry over intact, and the production test project stops growing.
