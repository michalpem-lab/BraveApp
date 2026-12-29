# Production error visibility — Plan Brief

> Full plan: `context/changes/production-error-visibility/plan.md`

## What & Why

Capture unexpected server, page and browser errors on the live app with enough context (route, project, user, role) to diagnose them after the fact (roadmap F-01). It lets the pilot team's "it broke" be traced to one log line, and it fixes a blind spot: database failures are never logged today.

## Starting Point

Cloudflare Workers Logs are already enabled, but the only error logging is a bare `console.error(error)` in the API `handler()`. Unexpected database errors are turned into a generic 500 by `fromPostgrest` with the original error discarded, and `handler()` returns any `HttpError` without logging. Pages, the middleware and the browser have no error capture, and nothing ties a user's report to a log line.

## Desired End State

Every unexpected error writes one structured log entry (`event: "app_error"`) with an `errorId`, source (api, page or browser), route, project id, user id, role, request id and the error with its stack and cause. Users see the same `errorId` in 5xx JSON responses, in the inline error message of a failed action, and on a plain 500 page. One production check shows a deliberate browser error can be found by its id in Workers Logs.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Destination | Structured lines in Cloudflare Workers Logs | No dependency, secret or third party, and it ships in one session, which fits F-01's "capture only" scope. |
| Browser errors | Authenticated POST `/api/client-errors`; anonymous sessions must belong to the reported project; capped at 5 per page load in the browser | Reaches the same logger with project and role context. Anyone can obtain an anonymous session, so the membership check is what keeps strangers from writing log lines. |
| User-visible reference | Short `errorId` in 5xx JSON and a plain 500 page | Ties a pilot user's report to exactly one log line. |
| Role | Derived from the session (email = manager, anonymous = member) | Needs no database query, and `create_project` already rejects anonymous users. |
| What counts as an error | 5xx, thrown exceptions and uncaught browser errors only | Logging 4xx (RLS denials, validation) would flood the logs with expected noise. |
| Testability | Pure `error-log.ts`; `api.ts` and middleware are thin glue | `api.ts` imports `astro:env/server`, so it cannot run under Vitest. |

## Scope

**In scope:** error log module, Postgrest `cause`, `handler()` and middleware logging, reference in inline error messages, plain 500 page, client report route and reporter, smoke steps, docs, production check.

**Out of scope:** Sentry or any external service, a database error table, dashboards or alerts, retention changes, 4xx reporting, unauthenticated reporting, React error boundaries.

## Architecture / Approach

`src/lib/error-log.ts` owns the line shape, ids and the "log this?" decision (`captureThrown`). Three entry points call it: `handler()` for API routes (5xx and unexpected throws, now including database failures via `HttpError.cause`), the middleware for page errors (returning a plain 500 with the id), and `POST /api/client-errors` for browser errors reported by a small layout script.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Capture core and API errors | `error-log.ts`, tests, Postgrest cause, 5xx logging with `errorId` | Logging too much (guarded: 5xx only) or leaking data (guarded: no bodies, emails or Postgrest details) |
| 2. Page errors | Middleware try/catch and a plain 500 page with reference | Only frontmatter and middleware errors are caught; errors while the page streams stay as Astro's plain log line |
| 3. Browser errors and proof | Report route, reporter, layout script, smoke steps, docs, production check | Log spam from the browser, and Workers Logs keeps entries for at most 7 days |

**Prerequisites:** none (S-01 to S-06 are done); access to the Cloudflare dashboard or `wrangler tail` for the production check.
**Estimated effort:** about 3 sessions across 3 phases.

## Open Risks & Assumptions

- Workers Logs keeps entries for at most 7 days, so a reference has to be looked up within a week of the error; the account's actual window is recorded during Phase 3.
- Page exceptions in the page's own frontmatter reach the middleware (checked in the installed Astro); exceptions thrown while the page streams do not, and are only logged by Astro as a plain line without a reference.
- Browser reporting only works on signed-in pages, so errors before sign-in are not captured.

## Success Criteria (Summary)

- A database failure, a page exception and a browser error each produce one findable log line with route, project, user and role.
- A user can quote the on-screen reference to locate that line.
- The production check finds a deliberate test error by its id in Workers Logs.
