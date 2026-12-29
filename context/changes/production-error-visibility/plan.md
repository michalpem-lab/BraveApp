# Production error visibility Implementation Plan

## Overview

Roadmap foundation F-01. Unhandled server, page and browser errors on the live app must be captured with enough context (route, project, user, role) to diagnose them after the fact. Capture goes to the Cloudflare Workers Logs that are already enabled, as one structured log entry per error, and every captured error gets a short reference id that users can quote. No new dependency, secret, database table or dashboard (the roadmap keeps F-01 to error capture only).

## Current State Analysis

- `wrangler.jsonc` has `observability.enabled: true`, so `console.*` output is already ingested into Workers Logs. Workers Logs keeps entries for at most 7 days (Cloudflare docs, checked 2026-12-29; the account's plan may give less), so a reference can only be traced within that window.
- `handler()` in `src/lib/api.ts` is the only error logger, and it logs a bare `console.error(error)` with no route, project or user.
- **Silent database failures:** `fromPostgrest` (`src/lib/api.ts`) maps an unexpected database error to `HttpError(500, "Unexpected database error")` and drops the original error; `handler()` treats every `HttpError` as an expected response and returns it without logging. So the most likely production failure is never logged.
- `src/middleware.ts` has no error handling. An exception in a server-rendered page (or in the middleware's own `auth.getUser()` call) produces Astro's default 500 with no log line carrying context. There is no `500.astro` or `404.astro`.
- Browser: components catch errors only to show an inline message (`ErrorNote`); there is no `window.onerror` / `unhandledrejection` reporting. React 19 reports uncaught render errors through `window.reportError`, which fires the window `error` event, so no React error boundary is needed. An island that fails to load is different: `astro-island` catches the failure and emits a bubbling `astro:hydration-error` event instead. Hydration mismatches also reach the window `error` event, so they count toward the reporter's cap.
- `Layout.astro` contains no scripts; `App.Locals` (`src/env.d.ts`) only has `user`.
- Context is cheap: managers sign in with email, team members join anonymously (`is_anonymous`), and `create_project` rejects anonymous users, so role can be derived from the session with no database query. `APIContext.routePattern` is available, and Cloudflare adds a `cf-ray` request header.

## Desired End State

- Every unexpected error (any 5xx from an API route including database failures, any exception from the middleware or from a page's own frontmatter, where every database load lives, any uncaught browser error or unhandled promise rejection on a signed-in page) writes exactly one structured log entry (a plain object passed to `console.error`, so Workers Logs indexes its fields; a JSON string would be stored as one `message` text) with: `event: "app_error"`, `errorId`, `source` (`api` | `page` | `browser`), `route`, `method`, `projectId`, `userId`, `role` (`manager` | `member` | `signed-out`), `requestId` (`cf-ray`), `status` (when known), `name`, `message`, `stack`, and the underlying `cause` message/code.
- The same `errorId` (8 hex characters) is returned to the user: as `errorId` in 5xx JSON responses, appended to the inline error message that islands already show, and on a plain 500 page that shows "Reference: <id>".
- A reported id can be searched in Workers Logs; one production check proves this end to end.
- Request bodies, headers, cookies and email addresses are never logged.
- Not covered by `app_error`: an exception thrown while the page body is streaming (a child component, a layout, or a React component rendered on the server). Streaming is on, so the response has already started and the middleware cannot see it. Astro logs these itself in production as a plain error-level stack line and the user gets a truncated page with no reference. They are found in Workers Logs by time and tied to the request through `$metadata.requestId`.

### Key Discoveries:

- `src/lib/api.ts:42` (`fromPostgrest`) discards the original error for 500s and `src/lib/api.ts:84` (`handler`) returns any `HttpError` unlogged: database failures are invisible today.
- `Layout.astro` is shared by every page (via `AppLayout.astro`), so one `<script>` there covers every page.
- `api.ts` imports `astro:env/server` through `@/lib/supabase`, so it cannot be imported by Vitest; the logging decision must live in a pure module (`src/lib/error-log.ts`) that `api.ts` only calls.
- Node/Workers provide `crypto.getRandomValues`, so the id needs no dependency.

## What We're NOT Doing

- Sentry or any external error service, and no `error_events` database table (decided: Workers Logs only).
- Dashboards, metrics, alerting, sampling configuration, or log retention changes (Workers Logs keeps at most 7 days; the account's actual window is recorded in notes).
- Reporting expected 4xx responses (auth, validation, RLS denials) or browser `console.error` calls; only unexpected failures.
- An unauthenticated report endpoint: signed-out pages do not report (the route returns 401 and the reporter ignores it).
- A React error boundary or fallback UI for crashed islands.
- Changing user-facing messages for 4xx errors or the existing inline `ErrorNote` behaviour.

## Implementation Approach

One pure module owns the shape of a log line and the decision of what counts as an error; three thin glue points call it (API `handler()`, the middleware, the browser report route). Build the core and the API path first (it fixes the largest blind spot, database failures), then pages, then the browser, finishing with a production check that proves the lines reach Workers Logs.

## Critical Implementation Details

- **State sequencing:** `fromPostgrest` must attach the original error as `cause` before `handler()` can log it; `handler()` logs `HttpError`s with `status >= 500` only. Do not log 4xx, or RLS denials and validation failures would flood the logs.
- **Timing & lifecycle:** the middleware catch must cover its own `auth.getUser()` call as well as `next()`. `getUser()` does not throw on auth failures: it returns them as `error`, which the middleware ignores today, so the catch alone would miss a Supabase outage (handled in the middleware contract, Phase 2). Checked in the installed Astro (7.4.13) during plan review: an exception in the page's own frontmatter propagates through `next()` and is caught; an exception thrown later, while the body streams, does not, and cannot become a 500 page because the headers are already sent. There is no `500.astro` fallback: a middleware 500 that carries a body bypasses it.
- **Debug & observability:** privacy is part of the contract: log only the user id (a UUID), role, route pattern and project id, never emails, bodies, headers, cookies or personal link codes. Postgrest `details`/`hint` can contain row values, so log only the error `code` and `message`, truncated.

## Phase 1: Capture core and API errors

### Overview

Introduce the pure logging module, keep the cause of database failures, and make `handler()` log and reference every 5xx.

### Changes Required:

#### 1. Error log module

**File**: `src/lib/error-log.ts` (new, pure: no `astro:*` imports)

**Intent**: Single owner of the log line shape, error ids, role derivation and the "is this an error worth logging" decision.

**Contract**:
- `newErrorId(): string` returns 8 lowercase hex characters from `crypto.getRandomValues`.
- `describeUser(user: { id: string; is_anonymous?: boolean } | null | undefined): { userId?: string; role: "manager" | "member" | "signed-out" }` (email user → `manager`, anonymous → `member`).
- `ErrorContext`: `{ source: "api" | "page" | "browser"; route: string; method?: string; projectId?: string; userId?: string; role?: string; requestId?: string; status?: number; clientPath?: string }`.
- `buildErrorLog(error: unknown, context: ErrorContext, errorId: string): ErrorLogEntry` returns one flat plain object with `level: "error"`, `event: "app_error"`, `errorId`, the context fields, and `name`, `message` (≤ 500 chars), `stack` (≤ 4000 chars), and the cause as `causeMessage` and `causeCode` (taken from `error.cause` when present). Never includes bodies, headers, cookies or emails; a non-Error value is stringified safely.
- `logError(error, context): string` generates the id, calls `console.error(buildErrorLog(...))` (single targeted `eslint-disable-next-line no-console` with a one-line reason) and returns the id. "JSON line" in the checks and step titles below means this one log entry; locally the preview prints it as an object.
- `captureThrown(error: unknown, context: ErrorContext): string | null` returns `null` (nothing logged) for duck-typed `{ status: number }` errors below 500, otherwise logs and returns the id. This is the decision `handler()` calls. The middleware does not use it: it logs everything it catches with `logError`.

#### 2. HttpError cause and Postgrest mapping

**File**: `src/lib/api.ts`

**Intent**: Stop discarding the original error for unexpected database failures, and route every 5xx through the logger with request context.

**Contract**: `HttpError` gains an optional fourth constructor argument `cause` (forwarded to `super(message, { cause })`); existing callers keep working. `fromPostgrest` passes the original error as `cause` on its 500 path. `handler()` builds an `ErrorContext` from the `APIContext` (`routePattern`, `request.method`, `params.projectId` when present, `describeUser(locals.user)`, `cf-ray` header) and calls `captureThrown` for both unexpected throws and `HttpError`s with `status >= 500`; those responses carry `errorId` in the JSON body (`{ error, details, errorId }`); 4xx responses are unchanged. The bare `console.error(error)` is removed.

#### 3. Reference in client error messages

**File**: `src/lib/client-api.ts`

**Intent**: Put the reference on screen when an island action fails, so the user has something to quote.

**Contract**: When a failed response's JSON carries a string `errorId`, `apiFetch` appends ` (reference: <id>)` to the `ApiError` message and exposes the id as `ApiError.errorId`. Responses without an `errorId` (all 4xx) are unchanged. Components keep showing `err.message` through `ErrorNote`, so no component changes.

### Success Criteria:

#### Automated Verification:

- Unit tests for the new module pass: `npm run test:run`
- Type check passes: `npx astro check`
- Lint passes: `npm run lint`
- Build passes: `npm run build`

#### Manual Verification:

- With a service temporarily forced to throw a database-style 500 (revert afterwards) and a signed-in user calling the route locally, the response is 500 with an `errorId`, and the preview output shows exactly one log entry with the same `errorId`, the route pattern, the user id and role, and the cause.
- A normal 4xx (for example a forbidden status change by a member) produces no log line.
- In the same forced-500 test, triggered from an island in the browser, the inline error message shows the same reference.

**Implementation Note**: After this phase and its automated checks pass, pause for manual confirmation before Phase 2.

---

## Phase 2: Page errors

### Overview

Log unhandled page and middleware errors with the same context and show the user a plain 500 page with the reference.

### Changes Required:

#### 1. Plain error page renderer

**File**: `src/lib/error-page.ts` (new, pure)

**Intent**: Build the HTML for the 500 response without depending on Astro rendering (which may be what failed).

**Contract**: `renderErrorPage(errorId: string): string` returns a minimal self-contained HTML document ("Something went wrong", "Reference: <id>", link to `/dashboard`); the id is emitted only if it matches `^[0-9a-f]{8}$`, otherwise omitted.

#### 2. Middleware

**File**: `src/middleware.ts`

**Intent**: Catch anything thrown by the middleware body or by `next()`, log it with context, and return a safe response.

**Contract**: The whole `onRequest` body runs inside `try/catch`. On error it calls `logError` with `source: "page"` (route from `context.routePattern`, `context.params.projectId`, `describeUser(context.locals.user)`, `cf-ray`) and returns a 500 `Response`. It never uses `captureThrown`: an error that reaches the middleware was not turned into a response by anyone, so it is logged whatever its `status` (for example a 403 mapped from a missing table grant thrown in page frontmatter). The body is `renderErrorPage(errorId)` as `text/html; charset=utf-8` with `Cache-Control: no-store` when the request's `Accept` header includes `text/html` (page loads and the form-post routes under `/api/auth/`), otherwise JSON `{ error, errorId }`. The middleware also reads `error` from `auth.getUser()`: when it has no `status`, a `status` of 0 (network failure) or a `status >= 500` (Supabase outage), it is logged once with `logError` (`source: "page"`, role `signed-out`) and the request continues as signed-out as it does today. Expected results (no session, expired or invalid token, all 4xx) are not logged. The status rule is a small exported function in `src/lib/error-log.ts` so it is unit-tested. Existing redirect and protected-route behaviour is unchanged.

#### 3. Unit tests

**File**: `src/lib/error-page.test.ts` (new)

**Intent**: Pin the escaping and the id rule.

**Contract**: id rendered when valid; an id containing markup is not rendered; output contains no external resources.

### Success Criteria:

#### Automated Verification:

- Tests pass: `npm run test:run`
- Type check passes: `npx astro check`
- Lint passes: `npm run lint`
- Build passes: `npm run build`

#### Manual Verification:

- With a page temporarily made to throw in its own frontmatter (revert afterwards) under `npm run preview`, loading it shows the plain 500 page with a reference, and the preview output has one log entry (`source: "page"`) with the same id.
- Signed-out `/dashboard` still redirects to sign-in, and a normal page and a 404 API route behave as before.

**Implementation Note**: After this phase and its automated checks pass, pause for manual confirmation before Phase 3.

---

## Phase 3: Browser errors and proof

### Overview

Report uncaught browser errors through an authenticated route into the same log line, add smoke coverage and docs, and prove the lines reach Workers Logs in production.

### Changes Required:

#### 1. Request schema

**File**: `src/lib/schemas.ts`

**Intent**: Validate what the browser may send.

**Contract**: `clientErrorSchema`: `source` enum (`"error"` | `"unhandledrejection"` | `"hydration"`), `message` (trimmed, 1–500), `stack` (trimmed, ≤ 4000, optional), `path` (trimmed, ≤ 300), `projectId` (`z.uuid()`, optional). Cases added to `src/lib/schemas.test.ts`.

#### 2. Report route

**File**: `src/pages/api/client-errors.ts` (new)

**Intent**: Accept a browser error from a signed-in user and write the same log line.

**Contract**: `export const prerender = false`; `POST` wrapped in `handler()`, uses `requireAuth` (401 when signed out) and `parseBody(request, clientErrorSchema)`. Anyone can obtain an anonymous session (`/api/join` signs in before it checks the link code), so a session alone does not prove team membership: for an anonymous user (`user.is_anonymous`) a `projectId` is required (400 without it) and `assertMember(supabase, projectId)` must pass (404 otherwise); nothing is logged in either case. Registered users are accepted with or without a `projectId`. Then `logError(new Error(message), { source: "browser", route: "/api/client-errors", projectId, clientPath: path, ...describeUser(user), requestId })` with the stack taken from the payload; responds `201 { errorId }`.

#### 3. Reporter

**File**: `src/lib/client-error-reporter.ts` (new)

**Intent**: Collect window errors without ever causing new ones or flooding the logs.

**Contract**: `createReporter({ send, getPath })` returns `report(source, message, stack)`; it caps at 5 reports per page load, drops duplicates (same message + first stack line), ignores the cross-origin `Script error.` and `ResizeObserver loop` noise, derives `projectId` from a `/p/<uuid>` path prefix, reports only the pathname (never the query string or hash) with the segment after `/join/` replaced by `[code]` (a personal link code is a login and must not reach the logs), truncates to the schema limits, and swallows any failure of `send`. `installErrorReporter()` wires `window` `error`, `unhandledrejection` and `astro:hydration-error` (reported as source `"hydration"`) listeners to it with `send` = `fetch("/api/client-errors", { method: "POST", keepalive: true, credentials: "same-origin", ... })`. Unit tests in `src/lib/client-error-reporter.test.ts` cover cap, dedupe, noise filter, project id parsing, path masking (join code, query string, hash) and swallowed send failure.

#### 4. Layout script

**File**: `src/layouts/Layout.astro`

**Intent**: Install the reporter on every page.

**Contract**: One Astro `<script>` that imports and calls `installErrorReporter()`.

#### 5. Smoke steps

**File**: `scripts/smoke.mjs`

**Intent**: Keep the route honest in CI and leave a findable line in production logs.

**Contract**: After the member has joined, in both modes: a signed-out POST to `/api/client-errors` returns 401; an invalid body returns 400; a member report without a `projectId` returns 400; a valid report from the member, carrying the smoke project's `projectId`, returns 201 with `errorId` matching `^[0-9a-f]{8}$`, using the message `smoke-client-error <timestamp>`.

#### 6. Docs

**File**: `CLAUDE.md`

**Intent**: Document where errors go and how to find them.

**Contract**: A short "Error capture" note under Architecture: the `app_error` log entry, its fields and privacy rules, the `errorId` on 5xx responses and the 500 page, `POST /api/client-errors`, that render-time errors (after the response has started) appear only as Astro's plain error line, the retention ceiling of 7 days, and how to look up a reference in Workers Logs (the dashboard Query Builder; `npx wrangler tail` only streams live output and cannot find a past line).

### Success Criteria:

#### Automated Verification:

- Tests pass (reporter, schema): `npm run test:run`
- Type check passes: `npx astro check`
- Lint passes: `npm run lint`
- Build passes: `npm run build`
- CI smoke (local Supabase) passes including the new client-error steps: `npm run smoke`

#### Manual Verification:

- In a signed-in local session, running `setTimeout(() => { throw new Error("manual test") })` in the DevTools console results in a 201 from `/api/client-errors` and one `source: "browser"` log entry in the preview output; running it five more times does not exceed the cap.
- After the deploy, the same console test on production yields a line findable by its `errorId` in Cloudflare Workers Logs (dashboard Query Builder; `npx wrangler tail` can be used to watch it arrive live) with route, role and project id present; the production smoke run's `smoke-client-error` line is findable too.
- The observed retention window and the exact search steps are recorded in `change.md` Notes.

**Implementation Note**: After this phase and its automated checks pass, pause for manual confirmation before merging.

---

## Testing Strategy

### Unit Tests:

- `error-log`: id format and uniqueness, role derivation, log line shape and truncation, no email/body fields, `cause` unwrapping, `captureThrown` ignores 4xx and logs 5xx and non-HTTP errors.
- `error-page`: id rule and escaping.
- `client-error-reporter`: cap, dedupe, noise filter, project id parsing, path masking, swallowed send failures.
- `schemas`: `clientErrorSchema` accept and reject cases.

### Integration Tests:

- CI smoke: signed-out 401, invalid 400, member without `projectId` 400, valid 201 with `errorId`.

### Manual Testing Steps:

1. Forced 5xx through an API route and a forced page exception, locally.
2. A console-triggered browser error, locally and then in production.
3. Search Workers Logs by `errorId` in production and record the steps.

## Performance Considerations

Logging is one `console.error` per failure, nothing on the success path. The browser reporter sends at most 5 small requests per page load; each report from an anonymous member costs one membership query.

## Migration Notes

None: no schema, secret or dependency change. Existing 5xx JSON responses gain an `errorId` field; the app's own `apiFetch` appends it to the error message, other clients ignore unknown fields.

## References

- Roadmap item: `context/foundation/roadmap.md` (F-01)
- Current handler and Postgrest mapping: `src/lib/api.ts`
- Middleware: `src/middleware.ts`
- Smoke conventions: `scripts/smoke.mjs`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Capture core and API errors

#### Automated

- [x] 1.1 Unit tests for the new module pass: `npm run test:run` — b550b13
- [x] 1.2 Type check passes: `npx astro check` — b550b13
- [x] 1.3 Lint passes: `npm run lint` — b550b13
- [x] 1.4 Build passes: `npm run build` — b550b13

#### Manual

- [x] 1.5 A forced database-style 500 returns an `errorId` and logs exactly one matching JSON line with route, user id, role and cause — b550b13
- [x] 1.6 A normal 4xx (forbidden status change by a member) produces no log line — b550b13
- [x] 1.7 The inline error message of an island shows the same reference for a forced 500 — b550b13

### Phase 2: Page errors

#### Automated

- [x] 2.1 Tests pass: `npm run test:run` — d00e132
- [x] 2.2 Type check passes: `npx astro check` — d00e132
- [x] 2.3 Lint passes: `npm run lint` — d00e132
- [x] 2.4 Build passes: `npm run build` — d00e132

#### Manual

- [x] 2.5 A page forced to throw shows the plain 500 page with a reference and logs one `source: "page"` line with the same id — d00e132
- [x] 2.6 Signed-out `/dashboard` still redirects to sign-in; a normal page and a 404 API route behave as before — d00e132

### Phase 3: Browser errors and proof

#### Automated

- [x] 3.1 Tests pass (reporter, schema): `npm run test:run` — b8902aa
- [x] 3.2 Type check passes: `npx astro check` — b8902aa
- [x] 3.3 Lint passes: `npm run lint` — b8902aa
- [x] 3.4 Build passes: `npm run build` — b8902aa
- [x] 3.5 CI smoke passes including the new client-error steps: `npm run smoke` — 0e8b6c4

#### Manual

- [x] 3.6 A console-thrown error locally gives a 201 and one `source: "browser"` line; further errors respect the cap of 5 — b8902aa
- [x] 3.7 After deploy, a console-thrown error on production is findable by `errorId` in Workers Logs with route, role and project id, and the smoke `smoke-client-error` line is findable — 84c680b
- [x] 3.8 Retention window and search steps recorded in `change.md` Notes — 84c680b
