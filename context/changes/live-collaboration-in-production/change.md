---
change_id: live-collaboration-in-production
title: Live collaboration in production
status: implementing
created: 2026-12-21
updated: 2026-12-21
archived_at: null
---

## Notes

Roadmap S-02: team members on separate devices see each other's definition, assessment, goal and ranking changes within seconds, and simultaneous edits never silently lose data. Realtime is already wired; this proves it on the hosted project, hardens the live hook and warns the second editor of a level definition.

### Manual verification (2026-12-21)

- Two-device run (signed-in manager plus anonymously joined member), local app against the production Supabase project, before merge or deploy: live updates worked between both sessions without reloading.
- The production Realtime smoke step was run locally and passed. Answers the roadmap unknown: the hosted project delivers RLS-scoped Realtime events to anonymously signed-in members.
- Open: delete behaviour was not tested manually, so it is still unknown whether DELETE events pass the `project_id` filter; the 60s safety poll covers deletes either way. The smoke step logs an `INFO comment DELETE event ...` line that answers this on the next run.
- Open: the post-deploy "Verify production" CI step has not run yet (change not merged or deployed).
