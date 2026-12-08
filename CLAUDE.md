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

- `src/lib/supabase.ts` — creates a Supabase SSR client using `@supabase/ssr` with cookie-based sessions. Uses `astro:env/server` for `SUPABASE_URL` and `SUPABASE_KEY` (server-only secrets declared in astro.config.mjs `env.schema`).
- `src/middleware.ts` — runs on every request, resolves the current user, attaches to `context.locals.user`. Redirects unauthenticated users away from routes listed in `PROTECTED_ROUTES`.
- API endpoints: `src/pages/api/auth/{signin,signup,signout}.ts`
- Auth pages: `src/pages/auth/{signin,signup,confirm-email}.astro`
- Protected page example: `src/pages/dashboard.astro`

### shadcn/ui

"new-york" style variant. Install new components with `npx shadcn@latest add [name]`.

### Environment

- Node.js v26.13.0 (see `.nvmrc`)
- Env vars: `SUPABASE_URL`, `SUPABASE_KEY` (copy `.env.example` to `.env` for Node, or `.dev.vars` for Cloudflare local dev; `.dev.vars` is gitignored)
- Deploy: `npx wrangler deploy` (requires Cloudflare account + `wrangler` auth)
