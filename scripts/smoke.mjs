// Smoke test: proves the built app, the Cloudflare adapter and the Supabase auth flow still work together.
// Zero dependencies on purpose. Run against a live server: BASE_URL=http://localhost:4321 node scripts/smoke.mjs

const BASE_URL = process.env.BASE_URL ?? "http://localhost:4321";
const email = `smoke-${Date.now()}@example.com`;
const password = "Smoke-Test-Passw0rd!";
const managerJar = new Map();
const memberJar = new Map();
const jar = managerJar;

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
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

const steps = [
  ["home renders", () => request("/"), { status: 200 }],
  ["dashboard redirects anonymous user", () => request("/dashboard"), { status: 302, location: "/auth/signin" }],
  [
    "signup creates account and signs in (local Supabase has email confirmation off)",
    () => request("/api/auth/signup", { method: "POST", form: { email, password } }),
    { status: 302, location: "/dashboard" },
  ],
  [
    "signin rejects wrong password",
    () => request("/api/auth/signin", { method: "POST", form: { email, password: "wrong" } }),
    { status: 302, location: "/auth/signin?error=" },
  ],
  [
    "signin accepts correct password",
    () => request("/api/auth/signin", { method: "POST", form: { email, password } }),
    { status: 302, location: "/" },
  ],
  ["dashboard renders for signed-in user", () => request("/dashboard"), { status: 200 }],
  ...planningFlowSteps(),
  ["signout clears session", () => request("/api/auth/signout", { method: "POST" }), { status: 302, location: "/" }],
  ["dashboard redirects after signout", () => request("/dashboard"), { status: 302, location: "/auth/signin" }],
];

// Manager creates a project, a team member joins anonymously via the invite code, and goal status stays manager-only.
function planningFlowSteps() {
  const state = {};
  // Report the JSON body in place of a redirect location so failures are self-explanatory.
  const check = (fn) => async () => {
    const { status, data } = await fn();
    return { status, location: JSON.stringify(data ?? "").slice(0, 200) };
  };
  return [
    [
      "manager creates project",
      check(async () => {
        const res = await api(managerJar, "/api/projects", "POST", { name: "Smoke", year: 2027, managerName: "Mia" });
        state.projectId = res.data?.id;
        return res;
      }),
      { status: 201 },
    ],
    [
      "manager sees invite code",
      check(async () => {
        const res = await api(managerJar, "/api/projects");
        state.code = res.data?.find?.((p) => p.id === state.projectId)?.invite_code;
        return res;
      }),
      { status: 200 },
    ],
    [
      "signed-out visitor cannot read goals",
      check(() => api(memberJar, `/api/projects/${state.projectId}/goals/00000000-0000-4000-8000-000000000000`)),
      { status: 401 },
    ],
    [
      "member joins anonymously",
      check(() => api(memberJar, "/api/join", "POST", { code: state.code, displayName: "Tom" })),
      { status: 200 },
    ],
    ["member opens project page", () => request(`/p/${state.projectId}`, { cookies: memberJar }), { status: 200 }],
    [
      "member creates goal",
      check(async () => {
        const res = await api(memberJar, `/api/projects/${state.projectId}/goals`, "POST", {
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
      "member cannot change goal status",
      check(() =>
        api(memberJar, `/api/projects/${state.projectId}/goals/${state.goalId}/status`, "PUT", { status: "completed" }),
      ),
      { status: 403 },
    ],
    [
      "manager changes goal status",
      check(() =>
        api(managerJar, `/api/projects/${state.projectId}/goals/${state.goalId}/status`, "PUT", {
          status: "completed",
        }),
      ),
      { status: 200 },
    ],
  ];
}

let failed = 0;
for (const [name, run, expected] of steps) {
  const actual = await run();
  const ok =
    actual.status === expected.status &&
    (expected.location === undefined || actual.location.startsWith(expected.location));
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -> ${actual.status} ${actual.location}`);
  if (!ok) {
    failed++;
    console.log(`      expected ${expected.status} ${expected.location ?? ""}`);
  }
}

console.log(failed ? `\n${failed} step(s) failed` : "\nAll smoke steps passed");
process.exit(failed ? 1 : 0);
