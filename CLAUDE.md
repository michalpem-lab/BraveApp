# Rules for AI

This file holds architecture and environment detail. Rules, commands, and conventions live in @AGENTS.md.

## Extra commands

- `npm run preview`: preview the production build.
- `npm run format`: Prettier (with prettier-plugin-astro and prettier-plugin-tailwindcss).
- `npm run smoke`: runs `scripts/smoke.mjs` against `BASE_URL` (default `http://localhost:4321`). Run it after dependency upgrades; CI runs it against the production preview with a local Supabase.

## Architecture

**Astro 7 SSR app** with React 19 islands, Tailwind 4, Supabase auth, and shadcn/ui components. Deployed to Cloudflare Workers.

### Rendering mode

Full server-side rendering (`output: "server"` in astro.config.mjs). All pages are server-rendered by default. API routes must export `const prerender = false`.

### Auth flow

- `src/lib/supabase.ts` — creates a typed (`Database`) Supabase SSR client using `@supabase/ssr` with cookie-based sessions. Uses `astro:env/server` for `SUPABASE_URL` and `SUPABASE_KEY` (server-only secrets declared in astro.config.mjs `env.schema`).
- `src/lib/supabase-browser.ts` — browser client used only for Realtime; reads `PUBLIC_SUPABASE_URL`/`PUBLIC_SUPABASE_ANON_KEY` from `astro:env/client` and shares the cookie session, so subscriptions are RLS-scoped.
- `src/middleware.ts` — runs on every request, resolves the current user, attaches to `context.locals.user`. Redirects unauthenticated users away from routes listed in `PROTECTED_ROUTES`.
- Managers use email auth (`src/pages/api/auth/{signin,signup,signout}.ts`). Team members join through `/join/[code]` → `POST /api/join`, which calls `signInAnonymously()` and then the `join_project` RPC. `create_project` rejects anonymous users.
- Auth pages: `src/pages/auth/{signin,signup,confirm-email}.astro`

### Data model

Migrations live in `supabase/migrations/`. Tables: `projects`, `project_members`, `level_definitions` (+ trigger-written `level_definition_versions`), `assessments` (draft/locked with `definitions_snapshot`) + `assessment_entries`, `goals`, `goal_progress_updates` (append-only, must carry a number), `goal_comments` (one reply level). Locking an assessment freezes it and opens a new draft copied from it.

### shadcn/ui

"new-york" style variant. Install new components with `npx shadcn@latest add [name]`.

### Environment

- Node.js v26.13.0 (see `.nvmrc`)
- Env vars: `SUPABASE_URL`, `SUPABASE_KEY`, optional `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY` (Realtime; without them islands poll). Copy `.env.example` to `.env` for Node, or `.dev.vars` for Cloudflare local dev; `.dev.vars` is gitignored.
- Deploy: `npm run deploy` (build + `wrangler deploy`); CI auto-deploys `master` when the `CLOUDFLARE_API_TOKEN` secret is set. Live URL: https://braveapp.teamgoals.workers.dev
