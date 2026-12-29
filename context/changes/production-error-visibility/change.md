---
change_id: production-error-visibility
title: Production error visibility
status: implementing
created: 2026-12-21
updated: 2026-12-29
archived_at: null
---

## Notes

Roadmap F-01: unhandled server and browser errors on the live app are captured with enough context (route, project, user role) to diagnose them after the fact. Error capture only; no dashboards or metrics (parked in the roadmap).

### Production check (2026-12-29)

Shipped in PR #8 (merge commit `0704a8f`); the master run, including the deploy and the production smoke, succeeded. The live check of a console-thrown error on production was done by the owner.

- **Retention:** 3 days on the Cloudflare Free plan, as observed by the owner. Cloudflare documents a 7-day maximum for Workers Logs; the account's plan gives less. A reference can only be traced within 3 days of the error.
- **Daily limit:** the Free plan ingests at most 0.5 GB of observability data per day (Cloudflare docs); logs beyond that are dropped, so a flood of reports could hide real errors for the rest of the day.
- **Finding an error by its reference** (documented procedure, not a record of the owner's clicks): Cloudflare dashboard > Workers & Pages > `braveapp` > Observability > Query Builder, filter on the field `errorId` equal to the id the user quoted (`event` equals `app_error` narrows it further), time range covering the retention window. The entry shows `source`, `route`, `projectId`, `userId`, `role`, `requestId`, `status`, `message`, `stack` and the cause. The smoke run's report is found the same way by its `message` (`smoke-client-error <timestamp>`).
- **Live view:** `npx wrangler tail` streams new entries only and cannot look up a past one.
- **Not covered:** errors thrown while a streamed page renders appear only as Astro's plain error line without an `errorId`; find them by time and the invocation's `$metadata.requestId`.
