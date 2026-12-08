---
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
---

## Why this stack

A solo developer is building a web app for dozens of users, working after hours with a January 10 deadline. The project needs a TypeScript-first starter that includes auth, a PostgreSQL database, and deployment from the start. The 10x Astro Starter (Astro + React + TypeScript + Supabase + Cloudflare Pages) is the registry default for JavaScript web apps and passes all four agent-friendly quality gates. Supabase covers the project's main technical needs: Postgres stores assessments, SMART goals, rankings, and comments (matching the stated Postgres preference). Supabase Auth handles the manager and team roles along with joining by access link. Supabase Realtime keeps collaborative editing of level definitions live for everyone. AI goal suggestions and MCP data pulls are deferred to v2, and no payments or background jobs are in scope. CI runs on GitHub Actions and deploys to Cloudflare Pages automatically after each merge to main. Scaffolding confidence is first-class, so expect occasional manual steps during setup. Configure Supabase row-level security early so access gaps don't creep in.
