# Repository Guidelines

Team Goals Management Platform: annual team self-assessment and SMART-goal tracking. It runs on Astro 7 SSR with React 19 islands, Tailwind 4, Supabase, and Cloudflare Workers. Product scope lives in @context/foundation/prd.md.

## Hard Rules

- Enable RLS on every new Supabase table, with one policy per operation and role. Add migrations to `supabase/migrations/` named `YYYYMMDDHHmmss_short_description.sql`.
- Only the manager may set a goal's final status (completed, postponed, not applicable, stopped, not completed). Enforce this in RLS and the API route, not only in the UI.
- Validate every API route's input with zod (`import { z } from "astro/zod"`). The starter's auth routes skip validation; do not copy them.
- Read secrets only through `astro:env/server` (declared in @astro.config.mjs). Never commit `.env`, `.dev.vars`, or registry tokens.
- Install packages through the Curation registry set in @.npmrc. Never change it or put a token there.
- Never edit `context/archive/`.

## Commands

- `npm run dev`: dev server (workerd runtime).
- `npm run lint` / `npm run lint:fix`: ESLint with `strictTypeChecked` rules (@eslint.config.js).
- `npx astro check`: type check. CI runs it before the build.
- `npm run build`: SSR production build.
- `npm run smoke`: auth smoke test against a running server.
- `npx supabase start`: local Supabase (requires Docker).

## Project Structure

- `src/pages/` holds pages, and `src/pages/api/` holds API routes (export uppercase `GET`/`POST`).
- `src/components/` holds Astro components for static markup and React components only where interactivity is needed. shadcn/ui components go in `src/components/ui/`, and hooks in `src/components/hooks/`.
- `src/lib/` holds the Supabase client and helpers; put business logic in `src/lib/services/`. Shared entity and DTO types go in `src/types.ts`.
- `src/middleware.ts` resolves `locals.user`. Add new auth-only paths to `PROTECTED_ROUTES` there.

## Coding Conventions

- Import via the `@/*` alias, not deep relative paths.
- Merge Tailwind classes with `cn()` from `@/lib/utils`; never concatenate class strings.
- No Next.js directives (`"use client"`).
- The pre-commit hook runs `eslint --fix` and Prettier via lint-staged.

## Testing

There is no unit or e2e test runner yet. The gate is lint, `astro check`, build, and the smoke test. Document any test runner you add here.

## Commits & CI

There is no git history yet, so the commit convention is still to be decided. @.github/workflows/ci.yml runs on pushes and PRs to `master` and needs the `SUPABASE_URL` and `SUPABASE_KEY` secrets plus Curation registry access for `npm ci`.

Architecture detail: @CLAUDE.md.