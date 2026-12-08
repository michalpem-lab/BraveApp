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
- `npm run build`: SSR production build.
- `npm run lint` / `npm run lint:fix`: ESLint with `strictTypeChecked` rules (@eslint.config.js).
- `npx astro check`: type check. CI runs it before the build.
- `npm test`: watch mode; `npm run test:run`: single run; `npm run test:ui`: open Vitest UI. See @vitest.config.mjs.
- `npm run smoke`: auth smoke test against a running server.
- `npx supabase start`: local Supabase (requires Docker).

## Project Structure

- `src/pages/` → pages; `src/pages/api/` → routes (export `GET`/`POST`).
- `src/components/` → Astro static + React islands; `src/components/ui/` → shadcn/ui; `src/components/hooks/` → hooks.
- `src/lib/` → Supabase client & helpers; `src/lib/services/` → business logic; `src/types.ts` → shared types.
- `src/middleware.ts` → resolves `locals.user`; add new protected routes to `PROTECTED_ROUTES`.

## Coding Conventions

- Import via the `@/*` alias, not deep relative paths.
- Merge Tailwind classes with `cn()` from `@/lib/utils`; never concatenate class strings.
- No Next.js directives (`"use client"`).
- The pre-commit hook runs `eslint --fix` and Prettier via lint-staged.

## Testing

Vitest (@vitest.config.mjs) is the test runner; tests live alongside source (`*.test.ts`). Run `npm test` (watch) or `npm run test:run` (single pass). `npm run test:ui` opens the UI dashboard. CI runs `npm run test:run`.

## Commits & CI

Observed convention: prefix with `Security:`, `Fix:`, `docs:`, or feature name. Include `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>` trailer for AI-assisted commits. @.github/workflows/ci.yml runs on pushes and PRs to `master` with `SUPABASE_URL` and `SUPABASE_KEY` secrets. Run `npm audit` before pushing; use Curation registry (@.npmrc) for all dependencies. Never commit `.env`, `.dev.vars`, or tokens.

Architecture detail: @CLAUDE.md.
