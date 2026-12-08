# Team Goals Management Platform

Annual team self-assessment and SMART-goal tracking. A manager runs a planning session, the team agrees on what each capability level means for six categories, assesses current and target state, creates ranked SMART goals, and tracks objective progress all year. Product scope: [context/foundation/prd.md](./context/foundation/prd.md).

Built on the 10x Astro Starter.

## Tech Stack

- [Astro](https://astro.build/) v7 - Modern web framework with server-first rendering
- [React](https://react.dev/) v19 - UI library for interactive components
- [TypeScript](https://www.typescriptlang.org/) v6 - Type-safe JavaScript
- [Tailwind CSS](https://tailwindcss.com/) v4 - Utility-first CSS framework
- [Supabase](https://supabase.com/) - Authentication and backend-as-a-service
- [Cloudflare Workers](https://workers.cloudflare.com/) - Edge deployment runtime

## Prerequisites

- Node.js v26.13.0 (as specified in `.nvmrc`)
- npm (comes with Node.js)

## Getting Started

1. Clone the repository:

```bash
git clone https://github.com/przeprogramowani/10x-astro-starter.git
cd 10x-astro-starter
```

2. Install dependencies:

```bash
npm install
```

3. Set up Supabase and configure environment variables — see [Supabase Configuration](#supabase-configuration) below.

4. Create a `.dev.vars` file for local Cloudflare dev secrets:

```bash
cp .env.example .dev.vars
```

5. Run the development server:

```bash
npm run dev
```

## Available Scripts

- `npm run dev` - Start development server (Cloudflare workerd runtime)
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint with type-checked rules
- `npm run lint:fix` - Auto-fix ESLint issues
- `npm run format` - Run Prettier
- `npm run test:run` - Unit tests plus database tests (migrations, RLS and manager-only rules run in-process with PGlite; no Docker needed)
- `npm run smoke` - Smoke test auth and the planning flow against a running server (`BASE_URL`, defaults to `http://localhost:4321`)

## Project Structure

```md
.
├── src/
│ ├── layouts/ # Layout.astro (base) and AppLayout.astro (project shell)
│ ├── pages/ # /dashboard, /projects/new, /join/[code], /p/[projectId]/...
│ │ └── api/ # JSON API (zod-validated), see src/pages/api/projects
│ ├── components/project/ # React islands (assessment, goals, goal detail)
│ ├── components/hooks/ # useLiveResource (Realtime-driven refetch)
│ ├── lib/services/ # Supabase queries per domain
│ └── db/ # database.types.ts + PGlite schema tests
├── supabase/migrations/ # Schema, RLS, triggers, RPCs
├── public/ # Public assets
├── wrangler.jsonc # Cloudflare Workers config
```

## How access works

- **Managers** sign up with email and create projects (`/projects/new`).
- **Team members** open the invite link (`/join/<code>`), enter a name, and get an anonymous Supabase session. No password needed. Their access lives in that browser's cookies; if they clear the cookies they can rejoin with the link, but they come back as a new member.
- Goal status, goal ranking, locking an assessment and rotating the invite link are **manager-only**. The rule is enforced by database triggers/RPCs and checked again in the API routes.

## Supabase Configuration

This project uses [Supabase](https://supabase.com/) for authentication. Environment variables are declared via Astro's `astro:env` schema and are treated as **server-only secrets** — they are never exposed to the client.

### First-time setup (local, no cloud project needed)

Requires [Docker](https://www.docker.com/) and ~7 GB RAM.

1. Create your `.env` file:

```bash
cp .env.example .env
```

2. Initialize the local Supabase project (creates a `supabase/` config folder):

```bash
npx supabase init
```

3. Start the local stack (downloads Docker images on first run):

```bash
npx supabase start
```

4. Copy the credentials printed by the CLI into your `.env` and `.dev.vars`:

```
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_KEY=<anon key from CLI output>
PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
PUBLIC_SUPABASE_ANON_KEY=<anon key from CLI output>
```

The `PUBLIC_*` pair powers live updates in the browser (Supabase Realtime, scoped by RLS). Without them the app falls back to polling every 15 seconds.

5. To stop the stack when done:

```bash
npx supabase stop
```

The local Studio UI is available at `http://localhost:54323`.

`npx supabase start` applies the migrations in `supabase/migrations/`. After you add a migration, run `npx supabase db reset`. Then regenerate the types with `npx supabase gen types typescript --local > src/db/database.types.ts` and keep the convenience aliases at the bottom of the file. Anonymous sign-ins are enabled in `supabase/config.toml`.

### Using a cloud Supabase project instead

If you prefer to use a hosted Supabase project, add these variables to your `.env` and `.dev.vars` files:

| Variable                   | Description                                                |
| -------------------------- | ---------------------------------------------------------- |
| `SUPABASE_URL`             | Project URL from Supabase dashboard → Settings → API       |
| `SUPABASE_KEY`             | `anon` public key from Supabase dashboard → Settings → API |
| `PUBLIC_SUPABASE_URL`      | Same project URL, exposed to the browser for Realtime      |
| `PUBLIC_SUPABASE_ANON_KEY` | Same `anon` key, exposed to the browser for Realtime       |

```
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_KEY=<anon-key>
```

For a hosted project you also need to:

1. Apply the migrations: `npx supabase link --project-ref <ref>`, then `npx supabase db push`.
2. Enable **Authentication → Sign In / Providers → Allow anonymous sign-ins**.
3. Turn on CAPTCHA or rate limits for anonymous sign-ins.

### Email confirmation in local development

By default Supabase requires email confirmation before a user can sign in. To skip this during local development:

1. Open the Supabase dashboard for your project
2. Go to **Authentication → Email → Confirm email**
3. Toggle it **off**

Users can then sign in immediately after sign-up without clicking a confirmation link.

### Auth routes

| Route                 | Description                                                          |
| --------------------- | -------------------------------------------------------------------- |
| `/auth/signin`        | Email/password sign-in form (managers)                               |
| `/auth/signup`        | Email/password sign-up form (managers)                               |
| `/auth/confirm-email` | Post-signup "check your inbox" page                                  |
| `/join/[code]`        | Team member joins via invite link (anonymous session)                |
| `/dashboard`          | Projects you manage or joined                                        |
| `/p/[projectId]`      | Summary; sub-pages `assessment`, `goals`, `goals/[goalId]`, `report` |

Route protection is handled in `src/middleware.ts`. Add paths to the `PROTECTED_ROUTES` array there to require authentication.

## Deployment

This project deploys to [Cloudflare Workers](https://workers.cloudflare.com/).

The app is live at https://braveapp.teamgoals.workers.dev.

- **Automatic:** every push to `master` that passes the `ci` and `smoke` jobs is deployed by the `deploy` job in `.github/workflows/ci.yml`. It needs a `CLOUDFLARE_API_TOKEN` repository secret (Cloudflare → My Profile → API Tokens → "Edit Cloudflare Workers" template). Without it the job logs a warning and skips the deploy.
- **Manual:** `npm run deploy` (runs `astro build` then `wrangler deploy`). It needs `npx wrangler login` and the `PUBLIC_SUPABASE_*` values in `.env`.

`SUPABASE_URL` and `SUPABASE_KEY` are Worker secrets (`npx wrangler secret put <NAME>`). `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_ANON_KEY` are inlined into the client bundle at build time; CI reuses the `SUPABASE_URL`/`SUPABASE_KEY` repository secrets for them. In Supabase, the Site URL and the redirect allow-list point at the workers.dev URL.

## Smoke test

`scripts/smoke.mjs` is a dependency-free Node script that walks the auth flow (sign-up, sign-in, protected page, sign-out) and the core planning flow over HTTP. The planning flow covers creating a project, an anonymous member joining, creating a goal, and checking that only the manager can change its status. Run it against the dev server or the production preview after dependency upgrades:

```bash
npm run dev            # or: npm run build && npm run preview
BASE_URL=http://localhost:4321 npm run smoke
```

It needs a reachable Supabase instance (local or cloud) with the migrations applied, email confirmation disabled and anonymous sign-ins enabled.

> **Note:** this script exists primarily to guard the development of the starter itself — it is a fast sanity check that dependency upgrades did not break the build, the Cloudflare adapter or the Supabase auth flow. It is **not** a substitute for a real test suite. Once you build your own product on top of this starter, add proper tests (unit, integration, end-to-end) suited to your application.

## CI

GitHub Actions runs two jobs on every push and PR to `master`:

- **ci** — lint, `astro check`, `npm run test:run` (including PGlite database tests) and build. Configure `SUPABASE_URL` and `SUPABASE_KEY` as repository secrets for the build step.
- **smoke** — starts a local Supabase via the Supabase CLI, builds, serves the production preview on the Cloudflare runtime and runs `npm run smoke` against it. No secrets required.

## License

MIT
