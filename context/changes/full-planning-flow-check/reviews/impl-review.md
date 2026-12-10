<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Full Planning Flow Check

- **Plan**: context/changes/full-planning-flow-check/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-10
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | WARNING |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | WARNING |

## Findings

### F1 — Broken smoke credentials roll back good deploys

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: .github/workflows/ci.yml ("Verify production (rollback on failure)" step)
- **Detail**: Any check failure triggers `wrangler rollback`, including failures of the check's own setup (smoke password changed, test project deleted or not visible). This already happened once (run #23): a wrong `SMOKE_PROJECT_ID` rolled back a healthy deploy. The UUID guard catches only that one mistake.
- **Fix A ⭐ Recommended**: Distinguish setup failures from app failures — the script exits with code 2 when sign-in or access to the test project fails; the workflow rolls back only on exit code 1 and otherwise just fails red.
  - Strength: Rollback stays reserved for real regressions; a misconfigured secret can't undo a good release.
  - Tradeoff: A real sign-in regression would also look like "setup failure" and skip the rollback (run still red).
  - Confidence: MED — the boundary between "check misconfigured" and "auth broken" is inherently fuzzy.
  - Blind spot: Haven't checked how often secrets/accounts change in practice.
- **Fix B**: Keep rollback on any failure and document that broken smoke secrets roll back deploys.
  - Strength: Simplest; users never stay on a version the check couldn't verify.
  - Tradeoff: Good deploys get undone whenever the smoke account or project is misconfigured.
  - Confidence: HIGH — current behaviour, proven in run #23.
  - Blind spot: None significant.
- **Decision**: FIXED (Fix A) - setup failures exit 2 and skip rollback; verified live (bad password -> 2, valid -> 0)

### F2 — Test project invite code printed in CI logs

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/smoke.mjs ("manager sees invite code" step)
- **Detail**: The step logs the first 200 characters of `GET /api/projects`, which includes the test project's `invite_code` and `manager_id` (visible in the run #23 deploy log). Anyone who can read the Actions logs can join "Smoke Test Project". Low stakes because it is a dedicated test project, but it is an access credential.
- **Fix**: Return a summary from that step (e.g. "invite code found") instead of the raw response body.
- **Decision**: FIXED - step now logs only 'invite code found/missing'

### F3 — Unplanned guard commit pushed straight to master

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: scripts/smoke.mjs (SMOKE_PROJECT_ID UUID check, commit 730a6e6)
- **Detail**: The UUID guard is not in the plan and was committed directly to `master` without a PR. It is small, tested and justified by the run #23 failure, but the plan does not mention it.
- **Fix**: Add a short addendum to Phase 2 of the plan describing the guard and why it was added.
- **Decision**: FIXED - addendum added to plan.md (guard, F1, F2)

### F4 — Two manual criteria closed without the planned evidence

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: plan.md Progress 3.3, 3.4
- **Detail**: 3.4 (rollback proven with a deliberately wrong `SMOKE_PROJECT_ID`) was satisfied by an accidental misconfiguration in run #23, not a deliberate test — equivalent evidence. 3.3 (skip warning when secrets are missing) was accepted on review without being observed.
- **Fix**: Add a note under Phase 3 recording run #23 as the 3.4 evidence and 3.3 as accepted on review.
- **Decision**: FIXED - evidence recorded in plan addendum

### F5 — "Wrong password" step is rejected by length validation, not by auth

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: scripts/smoke.mjs ("signin rejects wrong password" step)
- **Detail**: The test password `"wrong"` is 5 characters, so the request fails the 6-character minimum ("Password must be at least 6 characters") and never reaches Supabase. The step does not prove that a wrong password is rejected. Pre-existing, not introduced by this change.
- **Fix**: Use a wrong password of 6+ characters (e.g. "wrong-password") so the step exercises Supabase's credential check.
- **Decision**: FIXED - wrong password is now 'wrong-password'
