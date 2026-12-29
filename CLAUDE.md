# Rules for AI

This file holds architecture and environment detail. Rules, commands, and conventions live in @AGENTS.md.

## Extra commands

- `npm run preview`: preview the production build.
- `npm run format`: Prettier (with prettier-plugin-astro and prettier-plugin-tailwindcss).
- `npm run smoke`: runs `scripts/smoke.mjs` against `BASE_URL` (default `http://localhost:4321`). Run it after dependency upgrades; CI runs it against the production preview with a local Supabase. `SMOKE_MODE=production` (with `SMOKE_MANAGER_EMAIL`, `SMOKE_MANAGER_PASSWORD`, `SMOKE_PROJECT_ID`) signs in a confirmed test manager and runs the flow inside that one dedicated test project, without locking, deleting its goals afterwards, and adds a Realtime step: manager and member sockets (via `SMOKE_SUPABASE_URL` and `SMOKE_SUPABASE_ANON_KEY`, skipped with a warning when absent) must receive each other's definition edit and comment; never point it at a real team's project.

## Architecture

**Astro 7 SSR app** with React 19 islands, Tailwind 4, Supabase auth, and shadcn/ui components. Deployed to Cloudflare Workers.

### Rendering mode

Full server-side rendering (`output: "server"` in astro.config.mjs). All pages are server-rendered by default. API routes must export `const prerender = false`.

### Auth flow

- `src/lib/supabase.ts` — creates a typed (`Database`) Supabase SSR client using `@supabase/ssr` with cookie-based sessions. Uses `astro:env/server` for `SUPABASE_URL` and `SUPABASE_KEY` (server-only secrets declared in astro.config.mjs `env.schema`).
- `src/lib/supabase-browser.ts` — browser client used only for Realtime; reads `PUBLIC_SUPABASE_URL`/`PUBLIC_SUPABASE_ANON_KEY` from `astro:env/client` and shares the cookie session, so subscriptions are RLS-scoped.
- `src/middleware.ts` — runs on every request, resolves the current user, attaches to `context.locals.user`. Redirects unauthenticated users away from routes listed in `PROTECTED_ROUTES`.
- Managers use email auth (`src/pages/api/auth/{signin,signup,signout}.ts`). Team members join through their personal link `/join/[code]` → `POST /api/join`, which calls `signInAnonymously()` when there is no session and then `claim_member(code)`; reopening the link on another device moves the roster entry to the new login (one device at a time) and keeps the old login in `previous_user_ids` for history names. The manager manages the roster (`add_members`, `rename_member`, `remove_member`, `reset_member_link`) via `/api/projects/[projectId]/members`. `create_project` rejects anonymous users.
- Auth pages: `src/pages/auth/{signin,signup,confirm-email}.astro`

### Data model

Migrations live in `supabase/migrations/`. Tables: `projects`, `project_members` (roster entries with their own `id`; `user_id` is null until someone joins, after a link reset and after soft removal), `member_invites` (personal link codes, manager-only, not in Realtime), `level_definitions` (+ trigger-written `level_definition_versions`), `assessments` (draft/locked with `definitions_snapshot`) + `assessment_entries`, `goals` (owner is `owner_member_id`, a roster entry), `goal_progress_updates` (append-only, must carry a number), `goal_comments` (one reply level). Locking an assessment freezes it and opens a new draft copied from it.

### Error capture

- Server errors are logged as one `app_error` object per failure (`console.error`, so Workers Logs indexes the fields): `errorId`, `source` (`api`, `page` or `browser`), `route`, `method`, `projectId`, `userId`, `role`, `requestId` (`cf-ray`), `status`, `name`, `message`, `stack`, cause code/message, and for browser reports `clientPath` and `clientSource`. Never log request bodies, headers, cookies or emails; the fields are copied one by one in `src/lib/error-log.ts`.
- `handler()` (`src/lib/api.ts`) logs every 5xx and returns its `errorId`; `src/middleware.ts` logs page errors and renders the 500 page with the same id. A 5xx message in the UI ends with "(reference: <id>)".
- Browser errors (`error`, `unhandledrejection`, island hydration failures) are sent by `src/lib/client-error-reporter.ts`, installed in `Layout.astro`, to `POST /api/client-errors` (at most 5 per page load, join codes masked). Reports come only from signed-in pages; an anonymous member must belong to the reported project, otherwise nothing is logged.
- Errors thrown while a streamed page renders (after the response has started) appear only as Astro's plain error line, without an `errorId`.
- Workers Logs keeps entries for at most 7 days. To look up a reference, filter on `errorId` in the Cloudflare dashboard (Workers Logs, Query Builder); `npx wrangler tail` only streams live output and cannot find a past line.

### shadcn/ui

"new-york" style variant. Install new components with `npx shadcn@latest add [name]`.

### Environment

- Node.js v26.13.0 (see `.nvmrc`)
- Env vars: `SUPABASE_URL`, `SUPABASE_KEY`, optional `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY` (Realtime; without them islands poll). Copy `.env.example` to `.env` for Node, or `.dev.vars` for Cloudflare local dev; `.dev.vars` is gitignored.
- Migrations are not applied by CI: apply new files in `supabase/migrations/` to the hosted project by hand (SQL editor or `npx supabase db push`) right before merging the code that needs them, after taking a backup point.
- Deploy: `npm run deploy` (build + `wrangler deploy`); CI auto-deploys `master` when the `CLOUDFLARE_API_TOKEN` secret is set. Live URL: https://braveapp.teamgoals.workers.dev
- Post-deploy check: after each deploy CI runs `SMOKE_MODE=production npm run smoke` against the live URL; if it fails twice it runs `wrangler rollback` and the run goes red. It is skipped with a warning unless the GitHub secrets `SMOKE_MANAGER_EMAIL`, `SMOKE_MANAGER_PASSWORD` (a manager account with confirmed email) and `SMOKE_PROJECT_ID` (a project that account manages, used only for this check) are set. The same step also proves live delivery over Realtime and gets `SMOKE_SUPABASE_URL` and `SMOKE_SUPABASE_ANON_KEY` from the existing `SUPABASE_URL`/`SUPABASE_KEY` secrets (skipped with a warning when absent); a Realtime socket that cannot authenticate or subscribe exits 2 (no rollback), a missing event exits 1.
<!-- BEGIN @przeprogramowani/10x-cli -->

## Zestaw narzędzi AI 10xDevs — Moduł 2, Lekcja 1

Przejdź od konfiguracji sprintu zerowego do orkiestracji projektu za pomocą **łańcucha roadmapy**:

```
(Module 1 foundation docs) -> /10x-roadmap -> backlog-ready roadmap items
```

`/10x-roadmap` jest tematem lekcji. `/10x-new` zostaje celowo wprowadzone w Module 2, Lesson 2, gdy wybrany element roadmapy staje się folderem zmiany implementacyjnej.

### Router zadań — od czego zacząć

| Skill | Użyj, gdy |
| --- | --- |
| **Roadmap (temat lekcji)** | |
| `/10x-roadmap` | Masz `context/foundation/prd.md` oraz przygotowaną bazę projektu i potrzebujesz roadmapy MVP o priorytecie pionowych przekrojów. Skill odczytuje PRD, analizuje bazę kodu, wykorzystuje dostępne dokumenty podstawowe, takie jak `tech-stack.md`, `infrastructure.md` i `deploy-plan.md`, a następnie zapisuje `context/foundation/roadmap.md`. Użyj go PRZED utworzeniem folderów dla poszczególnych zmian lub planów implementacji. |
| **W razie potrzeby uruchom ponownie etap wcześniejszy** | |
| `/10x-shape` / `/10x-prd` / `/10x-tech-stack-selector` / `/10x-bootstrapper` / `/10x-agents-md` / `/10x-infra-research` | Zestawione z Module 1, aby kontrakty podstawowe można było poprawić przed ustaleniem kolejności roadmapy. Jeśli generowanie roadmapy ujawni lukę w PRD, popraw PRD, zanim uznasz backlog za gotowy. |

### Jak łańcuch przekazuje pracę dalej

- `/10x-roadmap` łączy produkt z implementacją. Nie wybiera frameworków, nie projektuje schematów ani nie tworzy planu implementacji dla pojedynczej zmiany.
- Wynikiem jest `context/foundation/roadmap.md`: uporządkowane kamienie milowe, pionowe przekroje, ograniczone fundamenty, zależności, niewiadome, ryzyka oraz pola przekazania do backlogu.
- Elementy roadmapy powinny otrzymywać stabilne, czytelne dla ludzi identyfikatory w narzędziach backlogu. Rzeczywisty folder `context/changes/<change-id>/` zostanie utworzony w Lekcji 2 za pomocą `/10x-new`.

### Granice roadmapy

- Domyślnie stosuj pionowe przekroje: widoczne dla użytkownika rezultaty obejmujące UI, dane, logikę biznesową i integracje.
- Praca horyzontalna jest dozwolona tylko jako ograniczony element umożliwiający realizację, który wskazuje docelowy pionowy kamień milowy, jaki odblokowuje.
- Unikaj osieroconej pracy horyzontalnej, takiej jak „zbuduj całą bazę danych”, „zbuduj wszystkie endpointy API” lub „zaprojektuj cały UI” przed pierwszym przepływem widocznym dla użytkownika.
- Roadmapa nie jest estymacją kalendarzową. Nie wymyślaj dat, punktów historyjek ani prędkości sprintu, chyba że użytkownik wyraźnie poprosi o osobny artefakt planowania.

### Ścieżki podstawowe używane przez tę lekcję

- `context/foundation/prd.md` — dane wejściowe
- `context/foundation/tech-stack.md` — opcjonalne dane wejściowe
- `context/foundation/infrastructure.md` — opcjonalne dane wejściowe
- `context/deployment/deploy-plan.md` — opcjonalne dane wejściowe
- `context/foundation/roadmap.md` — dane wyjściowe
- `context/foundation/lessons.md` — powtarzające się reguły i pułapki
- `docs/reference/contract-surfaces.md` — rejestr nazw krytycznych dla działania

Skills nie mogą zapisywać do `context/archive/`. Zarchiwizowane zmiany są niezmienne; jeśli rozwiązana ścieżka docelowa zaczyna się od `context/archive/`, przerwij z komunikatem: „This change is archived. Open a new change with `/10x-new` instead.”

<!-- END @przeprogramowani/10x-cli -->
