---
change_id: live-collaboration-in-production
title: Live collaboration in production
status: archived
created: 2026-12-21
updated: 2026-12-21
archived_at: 2026-12-21T13:20:16Z
---

## Notes

Roadmap S-02: team members on separate devices see each other's definition, assessment, goal and ranking changes within seconds, and simultaneous edits never silently lose data. Realtime is already wired; this proves it on the hosted project, hardens the live hook and warns the second editor of a level definition.

### Manual verification (2026-12-21)

- Two-device run (signed-in manager plus anonymously joined member), local app against the production Supabase project, before merge or deploy: live updates worked between both sessions without reloading.
- The production Realtime smoke step was run locally and passed. Answers the roadmap unknown: the hosted project delivers RLS-scoped Realtime events to anonymously signed-in members.
- Open: delete behaviour was not tested manually, so it is still unknown whether DELETE events pass the `project_id` filter; the 60s safety poll covers deletes either way. The smoke step logs an `INFO comment DELETE event ...` line that answers this on the next run.
- Open: the post-deploy "Verify production" CI step has not run yet (change not merged or deployed).

### Production deploy check (2026-12-21)

- The first post-deploy run (after merging PR #4) skipped the Realtime steps: the repo secrets `SUPABASE_URL` and `SUPABASE_KEY` did not exist, so the smoke vars were empty (and the client bundle was built without the public Supabase values). Both secrets were added afterwards; the plan's "no new secrets" assumption was wrong.
- Re-run of that master workflow with the secrets: the "Verify production" step is green with the Realtime steps reported. Attempt 1 failed once (the member did not receive the manager's definition UPDATE within 10s; the comment INSERT arrived); the automatic retry passed every Realtime step.
- DELETE events do not arrive for a `project_id`-filtered subscription (`INFO comment DELETE event did not arrive` in both attempts). Roadmap unknown answered: deletes are covered by the 60s safety poll in `useLiveResource`, not by Realtime.
- Known risk: the first-event flake above can fail one attempt; two consecutive failures roll the Worker back.
