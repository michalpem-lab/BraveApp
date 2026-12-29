---
project: Team Goals Management Platform 2027
researched_at: 2026-12-29
recommended_platform: Cloudflare Workers + Pages
runner_up: Fly.io
context_type: mvp
tech_stack:
  language: TypeScript
  framework: Astro 7 SSR + React 19
  runtime: Cloudflare Workers (Node.js compat via workerd)
  database: Supabase (Postgres, external)
  realtime: Supabase Realtime
  auth: Supabase Auth
  ci_cd: GitHub Actions
---

## Recommendation

**Deploy on Cloudflare Workers + Pages.**

Cloudflare Workers + Pages is the right choice for this Astro 7 SSR + React 19 stack because:
1. **Cost-optimized**: Free tier covers up to 100k requests/day; pay-as-you-go beyond. Perfect for 6–12 user MVP with low request volume.
2. **Familiar to your team**: You have hands-on Cloudflare experience, reducing onboarding friction.
3. **Request/response workload**: Your app has no persistent WebSocket or background job requirements—pure serverless SSR is ideal.
4. **Global CDN included**: Even if you serve primarily one region, edge caching reduces latency at no extra cost.
5. **Supabase integration**: External DB is fully supported; no lock-in to Cloudflare-managed services.
6. **GitHub Actions native**: Deploy directly from git; no vendor-specific CI/CD learning curve.

## Platform Comparison

| Dimension | Cloudflare | Vercel | Netlify | Fly.io | Railway |
|---|---|---|---|---|---|
| **CLI-first deployment** | ✓ Excellent (wrangler) | ✓ Vercel CLI | ✓ Netlify CLI | ✓ Flyctl | ✓ Railway CLI |
| **Managed/Serverless** | ✓ Full serverless | ✓ Full serverless | ✓ Full serverless | ◐ Container PaaS | ◐ Container PaaS |
| **Agent-readable docs** | ✓ GitHub markdown available | ✓ Rich docs | ✓ Rich docs | ✓ Clear docs | ◐ Adequate |
| **Stable deploy API** | ✓ GA | ✓ GA | ✓ GA | ✓ GA | ✓ GA |
| **MCP / AI integration** | ◐ Limited | ◐ Limited | ◐ Limited | ✗ None | ✗ None |
| **Free tier for MVP** | ✓ 100k req/day | ◐ Limited preview | ◐ Limited preview | ✗ $5/mo minimum | ✗ $5/mo minimum |
| **Supabase + external services** | ✓ Seamless | ✓ Seamless | ✓ Seamless | ✓ Seamless | ✓ Seamless |
| **Astro 7 SSR support** | ✓ GA via adapter | ✓ Full support | ✓ Full support | ✓ Full support | ✓ Full support |

### Shortlisted Platforms

#### 1. Cloudflare Workers + Pages (Recommended)

**Why it won**: Lowest cost at MVP scale (free tier alone covers 6–12 user workload), you already know the platform, and Astro has a mature `@astrojs/cloudflare` adapter. Zero persistent connection requirements make serverless ideal. GitHub Actions integration is straightforward via Wrangler.

#### 2. Fly.io (Runner-up)

**Why it placed second**: Full container PaaS with great DX and competitive pricing ($5/mo for a basic app). Would be better if you needed persistent background workers or multi-region failover. For MVP, the extra operational overhead (container builds, health checks) isn't justified by your request/response workload.

#### 3. Vercel

**Why it placed third**: Excellent for Next.js; Astro support is solid, but Vercel's pricing model ($20/mo for hobby plan at scale) is higher than Cloudflare's free + pay-as-you-go. No strong advantage over Cloudflare for this team size.

---

## Operational Story

### Preview Deploys

**How branch builds become preview URLs**: 
- Push to any branch → GitHub Actions runs `wrangler publish` with a branch-specific namespace.
- Preview URL: `https://<branch>.<project>.pages.dev`
- **Protection**: By default, all preview URLs are public. Restrict with Cloudflare Access (requires Enterprise plan) or IP allowlists via GitHub environment secrets.
- **Fork PR protection**: Fork PRs do NOT receive GitHub org secrets automatically. Set up a separate branch-specific test project or manually whitelist fork CI jobs.

### Secrets

**Where secrets live**:
- **Supabase credentials** (`SUPABASE_URL`, `SUPABASE_KEY`): Stored as GitHub Secrets (repo-level). CI/CD decrypts and passes to `wrangler` via environment variables.
- **Cloudflare API token** (`CLOUDFLARE_API_TOKEN`): GitHub Secret. Wrangler reads it for authentication; never commit to code.
- **Worker Secrets** (at runtime): Use `wrangler secret put` or Cloudflare Dashboard to store sensitive data readable only within the Worker environment (e.g., external service API keys).

**Who can read**:
- GitHub Secrets: visible to repo admins and CI/CD contexts; redacted in logs.
- Cloudflare Worker Secrets: only readable inside the Worker execution environment; never logged or exposed to client.

**Rotation**:
1. Update the secret in GitHub or Cloudflare Dashboard.
2. Re-run the deployment workflow (or manually trigger `wrangler publish`).
3. The new value is live immediately after the publish.

### Rollback

**How to revert**:
- **Command**: `wrangler rollback` (interactive menu to pick a previous deployment from the last 10 hours).
- **Time to revert**: ~30 seconds.
- **Data caveats**: Rollback reverts the Worker code only. If you deployed a Supabase migration in the same push, you must manually rollback the database schema separately (Supabase Dashboard → Migrations, or `supabase db push` with an earlier migration file).

### Approval

**Manual gates**:
- Publish to production: Defined in `.github/workflows/ci.yml` as `needs: [ci, smoke]` before `deploy` job. Requires both test suite and smoke test to pass.
- Rotate Cloudflare API token: Manual step (GitHub org admin).
- Drop a Supabase table: Manual step (requires direct Supabase access or manual SQL execution).
- Merge to `master` branch: Code review gate (GitHub branch protection).

**Agent-permitted actions**:
- Run test suite (CI).
- Build and preview (pull requests).
- Deploy to production (after all gates pass and human merges to master).

### Logs

**Pipeline logs** (CI/CD):
```bash
# View workflow run logs in GitHub Actions UI
gh run view <run-id> --log
```

**Runtime logs** (Worker execution):
```bash
# Tail real-time logs from the deployed Worker
wrangler tail

# Filter by status or message
wrangler tail --status error
wrangler tail --format json > logs.jsonl
```

**Supabase logs**:
- Dashboard: Supabase → Project → Logs (requires login).
- Or query: `select * from postgres_logs limit 100;` via SQL Editor.

**Build logs** (Wrangler):
```bash
wrangler publish --verbose
```

---

## Risk Register

| Risk | Source | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| **Free tier request limit hit unexpectedly** | Research finding | M | M | Monitor `wrangler tail` for 429s. Set up Cloudflare alert for near-limit. Have upgrade path ready ($0.50 per 10M additional requests). |
| **Supabase credentials leaked in git history** | Pre-mortem | M | H | Use GitHub Secrets exclusively. Run `git-secrets` as pre-commit hook. Rotate keys immediately if exposed. |
| **Deployment-to-production gate misconfigured** | Unknown unknowns | L | H | Review `.github/workflows/ci.yml` before first deploy. Require PR review gate + test pass before merge to master. Test rollback in staging first. |
| **Wrangler version drift between local dev and CI** | Unknown unknowns | M | M | Pin `wrangler` version in `package.json`. CI and local dev use identical version. Run `npm ci` (not `npm install`) in CI to enforce lockfile. |
| **Supabase schema changes don't roll back automatically** | Pre-mortem | M | M | Before schema changes, take Supabase backup point. Document migration file naming. Test migration rollback locally before pushing to production. Keep migration files immutable once deployed. |
| **Fork PRs fail to access secrets for smoke test** | Pre-mortem | M | L | Fork PRs skip Supabase-dependent smoke tests (use branch protection to require only linting + unit tests for forks). Manual smoke test for untrusted contributors. |
| **Cloudflare API token rotation breaks CI** | Unknown unknowns | L | M | Store token in GitHub org Secrets (not repo). Rotate via org settings without touching individual repos. Test CI in a staging repo before rotating in production. |
| **Realtime Supabase socket fails under load** | Research finding | L | M | Supabase Realtime is managed; Motorola Moto has SLA. Monitor `useLiveResource` polling fallback; alert if polling is active > 5 min. |

---

## Getting Started

### Prerequisites
- Node.js 26.13.0 (see `.nvmrc`)
- `npm` with Curation registry configured (`.npmrc` already set)
- Supabase project (hosted or local)
- Cloudflare account with API token
- GitHub repository with Actions enabled

### Local Development

1. **Install dependencies**:
   ```bash
   npm ci
   ```

2. **Set up local secrets**:
   ```bash
   cp .env.example .dev.vars
   # Edit .dev.vars with your Supabase credentials (local or hosted)
   ```

3. **Run the dev server**:
   ```bash
   npm run dev
   ```
   
   Astro + Wrangler will start a local preview on `http://localhost:3000`. Hot reload enabled.

### Deploy to Staging (Branch Preview)

1. **Push to a feature branch**:
   ```bash
   git checkout -b my-feature
   git push origin my-feature
   ```

2. **GitHub Actions runs**:
   - Linting, type check, tests.
   - Builds with Wrangler.
   - Publishes to `https://<my-feature>.<project>.pages.dev` (if workflow succeeds).

3. **Review the preview**, then open a PR.

### Deploy to Production

1. **Merge PR to master**:
   ```bash
   git checkout master
   git pull origin master
   ```
   GitHub Actions automatically:
   - Runs full CI (lint, type check, unit tests).
   - Runs smoke test against production preview.
   - Deploys to `https://braveapp.teamgoals.workers.dev` if all gates pass.

2. **Monitor the deployment**:
   ```bash
   wrangler tail
   ```

3. **If rollback is needed**:
   ```bash
   wrangler rollback
   # Select the previous deployment from the interactive menu.
   ```

### Database Migrations

1. **Create a new migration**:
   ```bash
   cd supabase
   supabase migration new <description>
   # Edit the new file in supabase/migrations/YYYYMMDDHHMMSS_*.sql
   ```

2. **Test locally** (if running `supabase start`):
   ```bash
   supabase db push
   ```

3. **Apply to hosted Supabase**:
   - Merge PR to master (triggers CI).
   - After Workers deploy succeeds, manually apply migration via Supabase Dashboard (SQL Editor) or `npx supabase db push` with the hosted URL.
   - **Important**: Never auto-apply migrations in CI—apply by hand after verifying the code is live.

4. **Rollback a migration** (if needed):
   - Manually execute `DROP TABLE` or `ALTER TABLE` in Supabase SQL Editor.
   - Create a new migration file documenting the rollback.
   - Deploy the rollback migration via the same manual process.

### Environment Variables

**Server-side secrets** (available in Worker):
- `SUPABASE_URL` — Supabase project URL
- `SUPABASE_KEY` — Supabase service role key

Declared in `astro.config.mjs` under `env.schema`. Loaded via `astro:env/server`.

**Client-side secrets** (baked into the bundle):
- `PUBLIC_SUPABASE_URL` — Supabase project URL (public, baked into client)
- `PUBLIC_SUPABASE_ANON_KEY` — Supabase anon key (public, RLS guards it)

Loaded via `astro:env/client`.

**Local development**: Copy `.env.example` to `.dev.vars` and populate with local/hosted credentials.

**Production**: Store in GitHub Secrets and pass via GitHub Actions to `wrangler`. Never commit `.env` or `.dev.vars`.

---

## Out of Scope

The following were NOT evaluated in this research:
- Multi-region failover or disaster recovery (MVP serves one region).
- Production-scale SLA (Cloudflare has SLAs; Supabase has managed SLAs; both are outside MVP scope).
- Docker image optimization or container build performance.
- Advanced Cloudflare features (Durable Objects, Workers Analytics Engine, Hyperdrive).
