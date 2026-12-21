# Live collaboration holds up in production — Plan Brief

> Full plan: `context/changes/live-collaboration-in-production/plan.md`

## What & Why

Team members on separate devices must see each other's definition, assessment, goal and ranking changes within seconds, and simultaneous edits must never silently lose data (roadmap S-02, NFR Real-time visibility and Multi-user concurrent safety). Live updates are the core of the shared-definitions idea and have never been observed on the hosted project.

## Starting Point

All four islands already use `useLiveResource` with Realtime and a polling fallback, and the tables are published. But nothing proves delivery (smoke is HTTP-only, CI excludes Realtime), the hook never recovers after a dropped connection, and two people editing one level definition silently overwrite each other (history keeps the old text, but no one is told).

## Desired End State

A dropped connection heals itself, a stale definition save is rejected with a side-by-side "theirs vs yours" panel, and every production deploy proves that a manager and an anonymously joined member receive each other's events within seconds.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Concurrent edit of one definition | Reject the stale save (409) and show both versions | Nobody overwrites wording they have not seen; no schema change (compare `updated_at`). |
| Fields protected | Level definitions only | Matches the roadmap outcome and the PRD guardrail; other fields stay last-write-wins and are listed as known. |
| Hook recovery | Refetch on every (re)subscribe plus a 60s safety poll | Covers dropped connections and DELETE events a `project_id` filter may not deliver, for about one GET per minute per page. |
| Proof in production | Automated two-socket check in production smoke plus one manual two-device run | Re-proven on every deploy and answers whether anonymous members receive RLS-scoped events. |
| CI smoke | Stays without Realtime | The check is production-only; local Supabase keeps `realtime` excluded. |

## Scope

**In scope:** hook resilience, stale-save protection for definitions, production Realtime check, docs and CI env wiring.

**Out of scope:** conflict protection for entries, goals, comments or progress; presence or typing indicators; Realtime in CI; schema, RLS or publication changes; error tracking (F-01).

## Architecture / Approach

Three independent changes shipped together before merging to `master`. The hook change is client-only. The conflict protection adds a required `expectedUpdatedAt` to the definition PATCH; the service updates conditionally on it and returns 409 with the current definition, which `ApiError` now exposes to the editor. The smoke check decodes each jar's session cookie into an access token, opens manager and member Realtime sockets with `@supabase/supabase-js`, edits through the API and asserts delivery.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Live hook resilience | Refetch on (re)subscribe and a 60s safety poll | Extra request load is small but real |
| 2. Stale-save protection | 409 with current wording, conflict panel, smoke step | A tab opened before deploy gets one 400 on save |
| 3. Live delivery in production | Realtime step in production smoke, CI env, docs, manual run | Decoding the session cookie; a flaky socket could trigger a rollback |

**Prerequisites:** S-01 done (it is); production test project and `SMOKE_*` secrets configured.
**Estimated effort:** about 3 sessions across 3 phases.

## Open Risks & Assumptions

- Cookie decoding (`sb-*-auth-token`, possibly chunked) is an assumption to confirm in Phase 3; the fallback is signing the manager in with supabase-js and passing the member token another way.
- If the hosted project does not deliver events to anonymous members, the slice stops and the cause is investigated rather than shipping a failing gate.
- The first local run of the Realtime check happens before it can gate a deploy.

## Success Criteria (Summary)

- A second editor of the same definition is warned and loses nothing.
- Going offline and back online leaves every open page current without a reload.
- Each production deploy shows a green Realtime step for a manager and an anonymous member.
