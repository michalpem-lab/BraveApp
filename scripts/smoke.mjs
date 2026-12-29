// Smoke test: proves the built app, the Cloudflare adapter and the Supabase auth flow still work together.
// Only dependency: @supabase/supabase-js, used by the production-only Realtime check.
// Run against a live server: BASE_URL=http://localhost:4321 node scripts/smoke.mjs
//
// SMOKE_MODE=ci (default) signs up a fresh manager and builds a throwaway project, including a one-way lock.
// SMOKE_MODE=production signs in a pre-confirmed test manager and works inside one dedicated test project:
// it never locks, removes leftover goals first, and restores what it changed so the project stays reusable.
// It also proves live delivery: with SMOKE_SUPABASE_URL and SMOKE_SUPABASE_ANON_KEY set, a manager and a member
// WebSocket subscribe through Supabase Realtime and must see each other's edits (skipped with a warning otherwise).

import { createClient } from "@supabase/supabase-js";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:4321";
const MODE = process.env.SMOKE_MODE ?? "ci";
const PRODUCTION = MODE === "production";

if (!["ci", "production"].includes(MODE)) {
  console.error(`Unknown SMOKE_MODE "${MODE}" (expected "ci" or "production")`);
  process.exit(1);
}
if (PRODUCTION) {
  const missing = ["SMOKE_MANAGER_EMAIL", "SMOKE_MANAGER_PASSWORD", "SMOKE_PROJECT_ID"].filter((k) => !process.env[k]);
  if (missing.length) {
    console.error(`SMOKE_MODE=production needs ${missing.join(", ")}`);
    process.exit(1);
  }
  // A project name here makes every route 404 and triggers a rollback; fail fast with a clear message instead.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(process.env.SMOKE_PROJECT_ID.trim())) {
    console.error("SMOKE_PROJECT_ID must be the project's ID from its /p/<id> URL, not its name");
    process.exit(1);
  }
}

const email = PRODUCTION ? process.env.SMOKE_MANAGER_EMAIL : `smoke-${Date.now()}@example.com`;
const password = PRODUCTION ? process.env.SMOKE_MANAGER_PASSWORD : "Smoke-Test-Passw0rd!";
const managerJar = new Map();
const memberJar = new Map();
// The same team member opening their personal link on a second device.
const secondDeviceJar = new Map();
const jar = managerJar;
// Production reuses one roster entry every run so the shared test project does not grow.
const MEMBER_NAME = PRODUCTION ? "Smoke member" : "Tom";

function cookieHeader(cookies = jar) {
  return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function storeCookies(response, cookies = jar) {
  for (const raw of response.headers.getSetCookie()) {
    const [pair, ...attrs] = raw.split(";");
    const [name, ...rest] = pair.split("=");
    const expired = attrs.some((a) => /max-age=0/i.test(a.trim()));
    if (expired) cookies.delete(name.trim());
    else cookies.set(name.trim(), rest.join("="));
  }
}

async function request(path, { method = "GET", form, cookies = jar } = {}) {
  const response = await fetch(BASE_URL + path, {
    method,
    redirect: "manual",
    headers: {
      Cookie: cookieHeader(cookies),
      Origin: BASE_URL,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  storeCookies(response, cookies);
  return { status: response.status, location: response.headers.get("location") ?? "" };
}

// Returns the rendered HTML as `data`, so `check` predicates can assert on page content.
async function fetchPage(path, cookies = jar) {
  const response = await fetch(BASE_URL + path, {
    redirect: "manual",
    headers: { Cookie: cookieHeader(cookies), Origin: BASE_URL },
  });
  storeCookies(response, cookies);
  return { status: response.status, data: await response.text() };
}

async function api(cookies, path, method = "GET", body) {
  const response = await fetch(BASE_URL + path, {
    method,
    redirect: "manual",
    headers: {
      Cookie: cookieHeader(cookies),
      Origin: BASE_URL,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  storeCookies(response, cookies);
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // Non-JSON bodies (e.g. an HTML error page) are reported as text instead of crashing the run.
    data = text.slice(0, 200);
  }
  return { status: response.status, data };
}

const REALTIME_SUBSCRIBE_TIMEOUT_MS = 10_000;
const REALTIME_EVENT_TIMEOUT_MS = 20_000;
// SUBSCRIBED is reported before Realtime reliably delivers changes; the first event right after it was once lost in production.
const REALTIME_SETTLE_MS = 2_000;
const REALTIME_TABLES = ["level_definitions", "goal_comments"];

// The browser session lives in sb-<ref>-auth-token (possibly split into .0, .1 chunks) as "base64-" + base64url(JSON).
function accessTokenFrom(cookies) {
  const chunks = [];
  for (const [name, value] of cookies) {
    const match = /^sb-.+-auth-token(?:\.(\d+))?$/.exec(name);
    if (match) chunks.push([Number(match[1] ?? 0), decodeURIComponent(value)]);
  }
  chunks.sort((a, b) => a[0] - b[0]);
  const raw = chunks.map(([, value]) => value).join("");
  try {
    const json = raw.startsWith("base64-") ? Buffer.from(raw.slice(7), "base64url").toString("utf8") : raw;
    const token = JSON.parse(json).access_token;
    return typeof token === "string" && token ? token : undefined;
  } catch {
    return undefined;
  }
}

// Opens a Realtime socket authenticated as one session and resolves once the project-filtered channel is SUBSCRIBED.
// The socket is registered in `sockets` before subscribing so a failed attempt is still closed later.
async function openRealtimeSocket({ url, key, token, projectId, label, sockets }) {
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  await client.realtime.setAuth(token);
  const socket = { client, channel: undefined, events: [], listeners: new Set() };
  sockets.push(socket);
  socket.channel = client.channel(`smoke:${label}:${Date.now()}`);
  for (const table of REALTIME_TABLES) {
    socket.channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table, filter: `project_id=eq.${projectId}` },
      (payload) => {
        const event = { table, type: payload.eventType, new: payload.new, old: payload.old };
        socket.events.push(event);
        for (const listener of socket.listeners) listener(event);
      },
    );
  }
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("channel never reached SUBSCRIBED")),
      REALTIME_SUBSCRIBE_TIMEOUT_MS,
    );
    socket.channel.subscribe((status, error) => {
      if (status === "SUBSCRIBED") {
        clearTimeout(timer);
        resolve();
      } else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) {
        clearTimeout(timer);
        reject(new Error(`channel ${status}${error ? `: ${error.message}` : ""}`));
      }
    });
  });
  return socket;
}

// Resolves with the first matching event (also one that already arrived) and rejects after the timeout.
function waitForEvent(socket, predicate, timeoutMs = REALTIME_EVENT_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const seen = socket.events.find(predicate);
    if (seen) {
      resolve(seen);
      return;
    }
    const timer = setTimeout(() => {
      socket.listeners.delete(onEvent);
      reject(new Error(`no matching event within ${timeoutMs / 1000}s`));
    }, timeoutMs);
    function onEvent(event) {
      if (!predicate(event)) return;
      clearTimeout(timer);
      socket.listeners.delete(onEvent);
      resolve(event);
    }
    socket.listeners.add(onEvent);
  });
}

// Names only (table and type), never row contents, so a failure log shows what did arrive without leaking data.
function eventsSeen(socket) {
  return socket.events.length ? socket.events.map((e) => `${e.table}:${e.type}`).join(", ") : "none";
}

// Never rejects: a missing event is a failed assertion for the caller to report, not an unhandled rejection.
function eventArrives(socket, predicate, timeoutMs) {
  return waitForEvent(socket, predicate, timeoutMs).then(
    () => true,
    () => false,
  );
}

async function closeRealtimeSocket({ client, channel }) {
  if (channel) await client.removeChannel(channel);
  await client.realtime.disconnect();
}

const steps = [
  ["home renders", () => request("/"), { status: 200 }],
  ["dashboard redirects anonymous user", () => request("/dashboard"), { status: 302, location: "/auth/signin" }],
  ...(PRODUCTION
    ? []
    : [
        [
          "signup creates account and signs in (local Supabase has email confirmation off)",
          () => request("/api/auth/signup", { method: "POST", form: { email, password } }),
          { status: 302, location: "/dashboard" },
        ],
      ]),
  [
    "signin rejects wrong password",
    () => request("/api/auth/signin", { method: "POST", form: { email, password: "wrong-password" } }),
    { status: 302, location: "/auth/signin?error=" },
  ],
  [
    "signin accepts correct password",
    () => request("/api/auth/signin", { method: "POST", form: { email, password } }),
    { status: 302, location: "/" },
    { setup: true },
  ],
  ["dashboard renders for signed-in user", () => request("/dashboard"), { status: 200 }],
  ...planningFlowSteps(),
  ["signout clears session", () => request("/api/auth/signout", { method: "POST" }), { status: 302, location: "/" }],
  ["dashboard redirects after signout", () => request("/dashboard"), { status: 302, location: "/auth/signin" }],
];

// The PRD planning flow end to end: a manager and an anonymously joined member set up a project, tune definitions,
// assess (and in CI lock), create, assign and rank goals, track progress, discuss, close a goal and open every page.
function planningFlowSteps() {
  const state = { projectId: PRODUCTION ? process.env.SMOKE_PROJECT_ID.trim() : undefined };
  const editedBody = `Smoke check ${Date.now()}: light, not written process`;
  // CI only; plain letters, digits, spaces and a hyphen so Astro's HTML escaping leaves it intact.
  const postLockBody = `Post-lock wording ${Date.now()}`;
  const p = () => `/api/projects/${state.projectId}`;
  // Report the JSON body in place of a redirect location so failures are self-explanatory.
  // An optional predicate turns a wrong body into a failure (status 0) even when the status code matched.
  const check =
    (fn, predicate, why = "unexpected response body") =>
    async () => {
      let res;
      try {
        res = await fn();
      } catch (error) {
        return { status: 0, location: `threw: ${error.message}` };
      }
      const body = JSON.stringify(res.data ?? "").slice(0, 200);
      if (predicate && !predicate(res.data)) return { status: 0, location: `${why}: ${body}` };
      return { status: res.status, location: body };
    };
  const entries = () => state.assessment?.entries ?? [];
  const goal = (id) => `${p()}/goals/${id}`;
  // The message is searchable in Workers Logs after a production run.
  const clientError = (withProject = true) => ({
    source: "error",
    message: `smoke-client-error ${Date.now()}`,
    path: `/p/${state.projectId}`,
    ...(withProject && { projectId: state.projectId }),
  });
  const realtimeUrl = process.env.SMOKE_SUPABASE_URL?.trim();
  const realtimeKey = process.env.SMOKE_SUPABASE_ANON_KEY?.trim();
  const realtimeEnabled = PRODUCTION && Boolean(realtimeUrl && realtimeKey);
  if (PRODUCTION && !realtimeEnabled) {
    console.warn("WARN  Realtime check skipped: SMOKE_SUPABASE_URL and SMOKE_SUPABASE_ANON_KEY are not both set");
  }
  const sockets = [];
  const live = {};

  return [
    PRODUCTION
      ? [
          // Earlier failed runs may leave goals behind; re-ranking must list every goal, so start from none.
          "manager removes leftover goals from the test project",
          check(async () => {
            const res = await api(managerJar, `${p()}/goals`);
            if (res.status !== 200) return res;
            for (const leftover of res.data) {
              const del = await api(managerJar, goal(leftover.id), "DELETE");
              if (del.status !== 200) return del;
            }
            return { status: 200, data: `${res.data.length} leftover goal(s) removed` };
          }),
          { status: 200 },
          { setup: true },
        ]
      : [
          "manager creates project with a team list",
          check(async () => {
            const res = await api(managerJar, "/api/projects", "POST", {
              name: "Smoke",
              year: 2027,
              managerName: "Mia",
              members: [MEMBER_NAME],
            });
            state.projectId = res.data?.id;
            return res;
          }),
          { status: 201 },
        ],
    ...(PRODUCTION
      ? [
          [
            // Earlier deploys joined as new people (before personal links) or left extra entries; keep only one.
            "manager prepares the smoke member entry",
            check(async () => {
              const res = await api(managerJar, `${p()}/members`);
              if (res.status !== 200) return res;
              const extras = res.data.filter((m) => m.role === "member" && m.displayName !== MEMBER_NAME);
              for (const extra of extras) {
                const del = await api(managerJar, `${p()}/members/${extra.id}`, "DELETE");
                if (del.status !== 200) return del;
              }
              if (!res.data.some((m) => m.displayName === MEMBER_NAME)) {
                const add = await api(managerJar, `${p()}/members`, "POST", { names: [MEMBER_NAME] });
                if (add.status !== 201) return add;
              }
              return { status: 200, data: `${extras.length} old entr${extras.length === 1 ? "y" : "ies"} removed` };
            }),
            { status: 200 },
          ],
        ]
      : []),
    [
      "manager reads the team list with personal links",
      check(
        async () => {
          const res = await api(managerJar, `${p()}/members`);
          const entry = res.data?.find?.((m) => m.displayName === MEMBER_NAME);
          state.entryId = entry?.id;
          state.code = entry?.code;
          // Personal codes are access credentials; keep them out of CI logs.
          return { status: res.status, data: entry ? `${MEMBER_NAME}: not joined=${!entry.joined}` : "entry missing" };
        },
        () => Boolean(state.entryId && state.code),
        "expected an entry with a personal link",
      ),
      { status: 200 },
    ],
    [
      "signed-out visitor cannot read goals",
      check(() => api(memberJar, `${p()}/goals/00000000-0000-4000-8000-000000000000`)),
      { status: 401 },
    ],
    [
      "unknown personal link is rejected",
      check(() => api(new Map(), "/api/join", "POST", { code: "0".repeat(32) })),
      { status: 404 },
    ],
    [
      "member joins with their personal link",
      check(() => api(memberJar, "/api/join", "POST", { code: state.code })),
      { status: 200 },
    ],
    ["member opens project page", () => request(`/p/${state.projectId}`, { cookies: memberJar }), { status: 200 }],

    // Browser error reports: the route needs a session, and an anonymous member must name a project they belong to.
    [
      "signed-out visitor cannot report a browser error",
      check(() => api(new Map(), "/api/client-errors", "POST", clientError())),
      { status: 401 },
    ],
    [
      "invalid browser error report is rejected",
      check(() => api(memberJar, "/api/client-errors", "POST", { source: "console", message: "" })),
      { status: 400 },
    ],
    [
      "member report without a project id is rejected",
      check(() => api(memberJar, "/api/client-errors", "POST", clientError(false))),
      { status: 400 },
    ],
    [
      "member reports a browser error for their project",
      check(
        () => api(memberJar, "/api/client-errors", "POST", clientError()),
        (data) => /^[0-9a-f]{8}$/.test(data?.errorId ?? ""),
        "expected an 8-character errorId",
      ),
      { status: 201 },
    ],
    ["member cannot read the team list", check(() => api(memberJar, `${p()}/members`)), { status: 403 }],

    // Level definitions: shared edit with preserved history (FR-003, FR-004).
    [
      "member lists level definitions",
      check(
        async () => {
          const res = await api(memberJar, `${p()}/definitions`);
          state.definition = res.data?.find?.((d) => d.category === "quality" && d.level === 1);
          // A run that died before restoring leaves smoke text behind; fall back to the seeded wording.
          state.originalBody = state.definition?.body?.startsWith("Smoke check")
            ? "Initial: no defined Quality practices; outcomes depend on individual effort."
            : state.definition?.body;
          return res;
        },
        (data) => Array.isArray(data) && data.length === 30 && state.definition,
        "expected 30 definitions incl. quality level 1",
      ),
      { status: 200 },
    ],
    [
      "member edits a level definition",
      check(() =>
        api(memberJar, `${p()}/definitions/${state.definition?.id}`, "PATCH", {
          body: editedBody,
          expectedUpdatedAt: state.definition?.updated_at,
        }),
      ),
      { status: 200 },
    ],
    [
      "definition history keeps both versions",
      check(
        async () => {
          const res = await api(managerJar, `${p()}/definitions/${state.definition?.id}/versions`);
          state.versionCount = Array.isArray(res.data) ? res.data.length : undefined;
          return res;
        },
        (data) => Array.isArray(data) && data.length >= 2 && data[0]?.body === editedBody,
        "expected >= 2 versions, newest first",
      ),
      { status: 200 },
    ],
    [
      "stale definition save is rejected with the current version",
      check(
        () =>
          api(managerJar, `${p()}/definitions/${state.definition?.id}`, "PATCH", {
            body: `Stale overwrite ${Date.now()}`,
            expectedUpdatedAt: state.definition?.updated_at,
          }),
        (data) => data?.details?.body === editedBody,
        "expected the member's edited text in details",
      ),
      { status: 409 },
    ],
    [
      "rejected stale save leaves the history untouched",
      check(
        () => api(managerJar, `${p()}/definitions/${state.definition?.id}/versions`),
        (data) => Array.isArray(data) && data.length === state.versionCount && data[0]?.body === editedBody,
        "expected the version count and newest wording to be unchanged",
      ),
      { status: 200 },
    ],

    // Assessment: current and target state for all six categories, then a manager-only lock (FR-005, FR-006).
    [
      "member reads draft assessment",
      check(
        async () => {
          const res = await api(memberJar, `${p()}/assessment`);
          state.assessment = res.data?.draft;
          return res;
        },
        () => entries().length === 6,
        "expected a draft with 6 entries",
      ),
      { status: 200 },
    ],
    [
      "member assesses current and target state for every category",
      check(async () => {
        if (entries().length === 0) return { status: 0, data: "no draft entries" };
        for (const entry of entries()) {
          const res = await api(memberJar, `${p()}/assessment/entries/${entry.id}`, "PATCH", {
            currentLevel: 3,
            currentExplanation: "Documented but inconsistently enforced",
            targetLevel: 4,
            targetDescription: "Documented, consistently enforced, automated checks",
          });
          if (res.status !== 200) return res;
        }
        return { status: 200, data: `${entries().length} entries updated` };
      }),
      { status: 200 },
    ],
    [
      "member cannot lock the assessment",
      check(() => api(memberJar, `${p()}/assessment/lock`, "POST", { assessmentId: state.assessment?.id })),
      { status: 403 },
    ],
    // Locking is one-way, so it only runs against the throwaway CI project.
    ...(PRODUCTION
      ? []
      : [
          [
            "manager locks the assessment",
            check(
              () => api(managerJar, `${p()}/assessment/lock`, "POST", { assessmentId: state.assessment?.id }),
              (data) => typeof data?.nextDraftId === "string",
              "expected the next draft id",
            ),
            { status: 200 },
          ],
          [
            "locked assessment cannot be edited",
            check(() => api(memberJar, `${p()}/assessment/entries/${entries()[0]?.id}`, "PATCH", { currentLevel: 5 })),
            { status: 403 },
          ],
          [
            "member edits a definition after the lock",
            check(async () => {
              const list = await api(memberJar, `${p()}/definitions`);
              const current = list.status === 200 ? list.data?.find?.((d) => d.id === state.definition?.id) : undefined;
              if (!current) return list.status === 200 ? { status: 404, data: "definition not found" } : list;
              return api(memberJar, `${p()}/definitions/${current.id}`, "PATCH", {
                body: postLockBody,
                expectedUpdatedAt: current.updated_at,
              });
            }),
            { status: 200 },
          ],
          [
            "summary shows the definition changed since lock",
            check(
              () => fetchPage(`/p/${state.projectId}`, memberJar),
              (html) => html.includes("Definitions changed since lock") && html.includes(postLockBody),
              "expected the changed-definitions section with the new wording",
            ),
            { status: 200 },
          ],
          [
            "report shows the definition changed since lock",
            check(
              () => fetchPage(`/p/${state.projectId}/report`, memberJar),
              (html) => html.includes("Definitions changed since lock") && html.includes(postLockBody),
              "expected the changed-definitions section with the new wording",
            ),
            { status: 200 },
          ],
        ]),

    // Goals: SMART goals with an owner, ranked globally by the manager only (FR-007, FR-008, FR-009).
    [
      "member creates goal",
      check(async () => {
        const res = await api(memberJar, `${p()}/goals`, "POST", {
          category: "quality",
          title: "Automate PR checks",
          successMetric: "100% of PRs",
        });
        state.goalId = res.data?.id;
        return res;
      }),
      { status: 201 },
    ],
    [
      "member creates a second goal in another category",
      check(async () => {
        const res = await api(memberJar, `${p()}/goals`, "POST", {
          category: "people",
          title: "Run quarterly skills reviews",
          successMetric: "4 reviews held",
        });
        state.secondGoalId = res.data?.id;
        return res;
      }),
      { status: 201 },
    ],
    [
      "member takes ownership of a goal",
      check(
        () => api(memberJar, goal(state.goalId), "PATCH", { ownerId: state.entryId }),
        (data) => data?.owner_member_id === state.entryId,
        "owner not set",
      ),
      { status: 200 },
    ],
    [
      "member cannot re-rank goals",
      check(() => api(memberJar, `${p()}/goals/order`, "PUT", { goalIds: [state.secondGoalId, state.goalId] })),
      { status: 403 },
    ],
    [
      "manager re-ranks goals",
      check(() => api(managerJar, `${p()}/goals/order`, "PUT", { goalIds: [state.secondGoalId, state.goalId] })),
      { status: 200 },
    ],
    [
      "everyone sees the new ranking",
      check(
        () => api(memberJar, `${p()}/goals`),
        (data) => Array.isArray(data) && data.map((g) => g.id).join() === [state.secondGoalId, state.goalId].join(),
        "goal order does not match the manager's ranking",
      ),
      { status: 200 },
    ],

    // Progress and discussion (FR-010, FR-011).
    [
      "progress without a number is rejected",
      check(() => api(memberJar, `${goal(state.goalId)}/progress`, "POST", { note: "going well" })),
      { status: 400 },
    ],
    [
      "member records objective progress",
      check(() =>
        api(memberJar, `${goal(state.goalId)}/progress`, "POST", { percentComplete: 60, note: "3 of 5 services" }),
      ),
      { status: 201 },
    ],
    [
      "member comments on a goal",
      check(async () => {
        const res = await api(memberJar, `${goal(state.goalId)}/comments`, "POST", {
          body: "Blocked by infrastructure team approval",
        });
        state.commentId = res.data?.id;
        return res;
      }),
      { status: 201 },
    ],
    [
      "manager replies in the thread",
      check(() =>
        api(managerJar, `${goal(state.goalId)}/comments`, "POST", { body: "On it", parentId: state.commentId }),
      ),
      { status: 201 },
    ],
    [
      "goal detail shows progress and the thread",
      check(
        () => api(managerJar, goal(state.goalId)),
        (data) => data?.progress?.length === 1 && data?.comments?.length === 2,
        "expected 1 progress update and 2 comments",
      ),
      { status: 200 },
    ],

    // Live delivery in production: what one session changes through the API reaches the other session's socket.
    // Sockets that cannot authenticate or subscribe are a setup failure (exit 2), a missing event is a real failure.
    ...(realtimeEnabled
      ? [
          [
            "manager and member sockets authenticate and subscribe to Realtime",
            check(async () => {
              const managerToken = accessTokenFrom(managerJar);
              const memberToken = accessTokenFrom(memberJar);
              if (!managerToken || !memberToken) return { status: 0, data: "no session token in the cookie jars" };
              try {
                const common = { url: realtimeUrl, key: realtimeKey, projectId: state.projectId, sockets };
                live.manager = await openRealtimeSocket({ ...common, token: managerToken, label: "manager" });
                live.member = await openRealtimeSocket({ ...common, token: memberToken, label: "member" });
                await new Promise((resolve) => setTimeout(resolve, REALTIME_SETTLE_MS));
              } catch (error) {
                return { status: 0, data: `subscribe failed: ${error.message}` };
              }
              return { status: 200, data: "both sockets subscribed" };
            }),
            { status: 200 },
            { setup: true },
          ],
          [
            "member receives the manager's definition edit over Realtime",
            check(async () => {
              if (!live.member) return { status: 0, data: "member socket not available" };
              const list = await api(managerJar, `${p()}/definitions`);
              const current = list.status === 200 ? list.data?.find?.((d) => d.id === state.definition?.id) : undefined;
              if (!current) return list.status === 200 ? { status: 404, data: "definition not found" } : list;
              const liveBody = `${editedBody} (live)`;
              const received = eventArrives(
                live.member,
                (e) => e.table === "level_definitions" && e.type === "UPDATE" && e.new?.body === liveBody,
              );
              const edit = await api(managerJar, `${p()}/definitions/${current.id}`, "PATCH", {
                body: liveBody,
                expectedUpdatedAt: current.updated_at,
              });
              if (edit.status !== 200) return edit;
              try {
                return (await received)
                  ? { status: 200, data: "member received the UPDATE" }
                  : {
                      status: 0,
                      data: `no UPDATE event within ${REALTIME_EVENT_TIMEOUT_MS / 1000}s (member socket saw: ${eventsSeen(live.member)})`,
                    };
              } finally {
                // If this restore fails, the production cleanup step below resets the wording anyway.
                const restore = await api(managerJar, `${p()}/definitions/${current.id}`, "PATCH", {
                  body: current.body,
                  expectedUpdatedAt: edit.data?.updated_at,
                });
                if (restore.status !== 200) {
                  console.warn(`WARN  Realtime check could not restore the definition (${restore.status})`);
                }
              }
            }),
            { status: 200 },
          ],
          [
            "manager receives the member's comment over Realtime",
            check(async () => {
              if (!live.manager) return { status: 0, data: "manager socket not available" };
              const text = `Realtime smoke ${Date.now()}`;
              const received = eventArrives(
                live.manager,
                (e) => e.table === "goal_comments" && e.type === "INSERT" && e.new?.body === text,
              );
              const res = await api(memberJar, `${goal(state.goalId)}/comments`, "POST", { body: text });
              if (res.status !== 201) return res;
              state.liveCommentId = res.data?.id;
              return (await received)
                ? { status: 201, data: "manager received the INSERT" }
                : {
                    status: 0,
                    data: `no INSERT event within ${REALTIME_EVENT_TIMEOUT_MS / 1000}s (manager socket saw: ${eventsSeen(live.manager)})`,
                  };
            }),
            { status: 201 },
          ],
          [
            "member removes the realtime comment (DELETE event is informational)",
            check(async () => {
              if (!state.liveCommentId) return { status: 200, data: "no comment to remove" };
              const id = state.liveCommentId;
              const isDelete = (e) => e.table === "goal_comments" && e.type === "DELETE" && e.old?.id === id;
              const seen = live.manager ? eventArrives(live.manager, isDelete, 3000) : Promise.resolve(false);
              const res = await api(memberJar, `${goal(state.goalId)}/comments/${id}`, "DELETE");
              if (res.status !== 200) return res;
              console.log(`INFO  comment DELETE event ${(await seen) ? "arrived" : "did not arrive (not required)"}`);
              return res;
            }),
            { status: 200 },
          ],
          [
            "realtime sockets are closed",
            check(async () => {
              const results = await Promise.allSettled(sockets.map(closeRealtimeSocket));
              const failed = results.filter((r) => r.status === "rejected").length;
              return { status: failed ? 0 : 200, data: `${sockets.length} socket(s) closed, ${failed} failed` };
            }),
            { status: 200 },
          ],
        ]
      : []),

    // Manager-only status (FR-012).
    [
      "member cannot change goal status",
      check(() => api(memberJar, `${goal(state.goalId)}/status`, "PUT", { status: "completed" })),
      { status: 403 },
    ],
    [
      "manager changes goal status",
      check(() => api(managerJar, `${goal(state.goalId)}/status`, "PUT", { status: "completed" })),
      { status: 200 },
    ],

    // Every project page renders for the manager (FR-013, FR-014).
    ...[
      ["summary", () => ""],
      ["assessment", () => "/assessment"],
      ["goals", () => "/goals"],
      ["goal detail", () => `/goals/${state.goalId}`],
      ["report", () => "/report"],
    ].map(([page, suffix]) => [
      `manager opens the ${page} page`,
      () => request(`/p/${state.projectId}${suffix()}`),
      { status: 200 },
    ]),

    // Personal links: one device at a time, and the manager can revoke a link (Access Control).
    [
      "personal link signs in on a second device",
      check(() => api(secondDeviceJar, "/api/join", "POST", { code: state.code })),
      { status: 200 },
    ],
    [
      "first device is signed out of the project",
      () => request(`/p/${state.projectId}`, { cookies: memberJar }),
      { status: 404 },
    ],
    [
      "second device sees the member's earlier goal",
      check(
        () => api(secondDeviceJar, goal(state.goalId)),
        (data) => data?.goal?.owner_member_id === state.entryId,
        "goal or owner missing on the new device",
      ),
      { status: 200 },
    ],
    [
      "member cannot reset links",
      check(() => api(secondDeviceJar, `${p()}/members/${state.entryId}/link`, "POST")),
      { status: 403 },
    ],
    [
      "manager resets the personal link",
      check(
        async () => {
          const res = await api(managerJar, `${p()}/members/${state.entryId}/link`, "POST");
          state.oldCode = state.code;
          state.code = res.data?.code;
          return { status: res.status, data: "link reset" };
        },
        () => typeof state.code === "string" && state.code !== state.oldCode,
        "expected a new code",
      ),
      { status: 200 },
    ],
    [
      "old personal link stops working",
      check(() => api(new Map(), "/api/join", "POST", { code: state.oldCode })),
      { status: 404 },
    ],

    // Leave the shared test project as it was; these run even after earlier failures and skip what never got created.
    ...(PRODUCTION
      ? [
          [
            "manager restores the edited definition",
            check(async () => {
              if (!state.definition || !state.originalBody) return { status: 200, data: "nothing to restore" };
              const list = await api(managerJar, `${p()}/definitions`);
              const current = list.status === 200 ? list.data?.find?.((d) => d.id === state.definition.id) : undefined;
              if (!current) return list.status === 200 ? { status: 404, data: "definition not found" } : list;
              return api(managerJar, `${p()}/definitions/${state.definition.id}`, "PATCH", {
                body: state.originalBody,
                expectedUpdatedAt: current.updated_at,
              });
            }),
            { status: 200 },
          ],
          [
            "manager deletes the goals created by this run",
            check(async () => {
              for (const id of [state.goalId, state.secondGoalId].filter(Boolean)) {
                const res = await api(managerJar, goal(id), "DELETE");
                if (res.status !== 200) return res;
              }
              return { status: 200, data: "cleaned up" };
            }),
            { status: 200 },
          ],
        ]
      : []),
  ];
}

let failed = 0;
let setupFailed = false;
for (const [name, run, expected, { setup = false } = {}] of steps) {
  let actual;
  try {
    actual = await run();
  } catch (error) {
    // A network error must not abort the run: later steps include production cleanup.
    actual = { status: 0, location: `threw: ${error.message}` };
  }
  const ok =
    actual.status === expected.status &&
    (expected.location === undefined || actual.location.startsWith(expected.location));
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -> ${actual.status} ${actual.location}`);
  if (!ok) {
    failed++;
    setupFailed ||= setup;
    console.log(`      expected ${expected.status} ${expected.location ?? ""}`);
  }
}

console.log(failed ? `\n${failed} step(s) failed` : "\nAll smoke steps passed");
// Exit 2 in production means the check itself could not sign in, reach the test project or open an authenticated
// Realtime socket (bad SMOKE_* secrets), so the deploy workflow must not roll back a release it never got to verify.
if (PRODUCTION && setupFailed) {
  console.log(
    "Setup failed: check SMOKE_MANAGER_EMAIL, SMOKE_MANAGER_PASSWORD, SMOKE_PROJECT_ID and the Realtime credentials (SMOKE_SUPABASE_URL, SMOKE_SUPABASE_ANON_KEY).",
  );
  process.exit(2);
}
process.exit(failed ? 1 : 0);
