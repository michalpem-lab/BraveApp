---
bootstrapped_at: 2026-12-01T11:30:00Z
starter_id: 10x-astro-starter
starter_name: "10x Astro Starter (Astro + Supabase + Cloudflare)"
project_name: team-goals-management-platform
language_family: js
package_manager: npm
cwd_strategy: git-clone
bootstrapper_confidence: first-class
phase_3_status: ok
audit_command: "npm audit --json"
---

## Hand-off

```yaml
starter_id: 10x-astro-starter
package_manager: npm
project_name: team-goals-management-platform
hints:
  language_family: js
  team_size: solo
  deployment_target: cloudflare-pages
  ci_provider: github-actions
  ci_default_flow: auto-deploy-on-merge
  bootstrapper_confidence: first-class
  path_taken: standard
  quality_override: false
  self_check_answers: null
  has_auth: true
  has_payments: false
  has_realtime: true
  has_ai: false
  has_background_jobs: false
```

**Why this stack**: A solo developer is building a web app for dozens of users, working after hours with a January 10 deadline. The project needs a TypeScript-first starter that includes auth, a PostgreSQL database, and deployment from the start. The 10x Astro Starter (Astro + React + TypeScript + Supabase + Cloudflare Pages) is the registry default for JavaScript web apps and passes all four agent-friendly quality gates. Supabase covers the project's main technical needs: Postgres stores assessments, SMART goals, rankings, and comments (matching the stated Postgres preference). Supabase Auth handles the manager and team roles along with joining by access link. Supabase Realtime keeps collaborative editing of level definitions live for everyone. AI goal suggestions and MCP data pulls are deferred to v2, and no payments or background jobs are in scope. CI runs on GitHub Actions and deploys to Cloudflare Pages automatically after each merge to main. Scaffolding confidence is first-class, so expect occasional manual steps during setup. Configure Supabase row-level security early so access gaps don't creep in.

## Pre-scaffold verification

| Signal      | Value                                                                 | Severity | Notes                                                                                                   |
| ----------- | --------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------- |
| npm package | not run                                                               | n/a      | cmd_template starts with `git clone`; no `create-*` CLI to check                                        |
| GitHub repo | przeprogramowani/10x-astro-starter last commit 2026-10-29 (`d85617c`) | fresh    | GitHub API rate-limited (anonymous; `gh` not authenticated) — used HEAD commit date of the fresh clone |

## Scaffold log

This is a **re-run** into an already-scaffolded cwd (first run: 2026-11-27). The user confirmed continuing past the populated-directory warning (`package.json` present).

**Resolved invocation**: `git clone https://github.com/przeprogramowani/10x-astro-starter .bootstrap-scaffold` (the `&& cd .bootstrap-scaffold && npm install` tail was skipped: cwd already has `node_modules` from the first run, and installing in the temp dir would only sideline thousands of `node_modules` files as `.scaffold` siblings)
**Strategy**: git-clone
**Exit code**: 0
**Files moved**: 0
**Conflicts (.scaffold siblings)**: 50 — every starter file already existed in cwd; all 50 siblings are byte-identical to the existing files (upstream starter unchanged since the first run). Safe to delete with `Get-ChildItem -Recurse -Filter *.scaffold -Exclude node_modules | Remove-Item`.
**.gitignore handling**: append-merged (0 new lines — scaffold lines already present)
**.bootstrap-scaffold cleanup**: deleted (upstream `.git/` removed before move-up)

**Registry note**: dependencies resolve via the JFrog Curation registry (project `.npmrc` → `https://curation.motorolasolutions.com/artifactory/api/npm/public-npm/`; auth token lives in the user-level `~/.npmrc`, not in the repo). Setup docs: https://confluence.mot-solutions.com/spaces/ARTIFACT/pages/1225147372/Curation

## Post-scaffold audit

**Tool**: npm audit --json (run against the installed tree in cwd)
**Summary**: 1 CRITICAL, 0 HIGH, 10 MODERATE, 0 LOW
**Direct vs transitive**: 0/0/3/0 direct of total 1/0/10/0 (direct: `astro`, `eslint`, `typescript-eslint`)

#### CRITICAL findings

- `cross-spawn@7.0.6` (transitive, via `eslint@10.13.0`) — GHSA-ghv9-86vm-4v8m, command injection on Windows when spawning batch files (affected `>=7.0.0 <7.1.0`). Fix available (non-major): `npm audit fix` / `npm update cross-spawn`. New since the 2026-11-27 run. Dev-time tooling (lint), but relevant on this Windows machine.

#### HIGH findings

None.

#### MODERATE findings

- `astro` (direct, range `<=7.4.6`) — GHSA-mh32-jxcr-mh9f (XSS via attribute injection in dynamic tag names); GHSA-r3h5-4585-7x3w (`@astrojs/node` image endpoint case-variant sibling read). Fix available (non-major).
- `eslint` (direct, range `10.0.0-alpha.0 - 10.14.0`) — via `minimatch`. Fix available.
- `typescript-eslint` (direct, range `<=8.72.2`) — via `@typescript-eslint/*` → `minimatch`. npm-suggested fix `typescript-eslint@8.36.0` (flagged semver-major).
- `minimatch` (transitive, `7.0.0 - 11.0.0`) — GHSA-g3hv-75wg-m249 (DoS via globparts amplification).
- `@eslint/config-array`, `@typescript-eslint/eslint-plugin`, `@typescript-eslint/parser`, `@typescript-eslint/type-utils`, `@typescript-eslint/typescript-estree`, `@typescript-eslint/utils` (transitive) — all via `minimatch`.

#### LOW / INFO findings

None.

## Hints recorded but not acted on

| Hint                    | Value                |
| ----------------------- | -------------------- |
| bootstrapper_confidence | first-class          |
| quality_override        | false                |
| path_taken              | standard             |
| self_check_answers      | null                 |
| team_size               | solo                 |
| deployment_target       | cloudflare-pages     |
| ci_provider             | github-actions       |
| ci_default_flow         | auto-deploy-on-merge |
| has_auth                | true                 |
| has_payments            | false                |
| has_realtime            | true                 |
| has_ai                  | false                |
| has_background_jobs     | false                |

## Next steps

Next: a future skill will set up agent context (CLAUDE.md, AGENTS.md). For now, your project is scaffolded and verified — happy hacking.

Useful manual steps in the meantime:
- Delete the 50 identical `.scaffold` siblings from this re-run.
- `npm audit fix` (non-major fixes: `cross-spawn`, `astro`, `eslint`), then re-run `npm audit`.
- `git init` (if you have not already) to start your own repo history.
- The starter's `.github/workflows/ci.yml` runs `npm ci` and targets branch `master`; CI needs the curation registry token as a repo secret before it will pass under org policy.
