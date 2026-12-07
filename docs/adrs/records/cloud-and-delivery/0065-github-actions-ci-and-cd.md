# 0065. CI and CD on GitHub Actions: a hand-started PR gate, a required `verify` status, and a two-job deploy

- Status: Accepted; amended by [0084](0084-split-ci-sonar-gate-and-verified-merges.md) (job split, verified merges,
  sonar-main.yml) and [0102](../ai-assisted-workflow/0102-greptile-five-summary-counts-as-answered.md) (a 5/5 summary counts as answered)
- Date: 2026-11-11
- Source: spec 013 (`contracts/ci-pipeline.md`, research R7); contention `C6` in
  `specs/013-ci-deploy/reviews/round-1-revision-contentions-gemini.md` (private `capstone-governance-logs` archive);
  critique `R2-C22`; spec 013 phase plans: Phase 3 A1 and A4 (2026-11-11), Phase 4 P2 and P3 (2026-11-12), Phase 5
  P2 and Q1 (2026-11-13), Phase 6 P8 (2026-11-13); built in spec 013 Phases 3-5

## Terms

- **PR gate, Commit status, Required status check, Ruleset, `workflow_dispatch`, CI base, Flaky task, Task-level
  retry, Deploy workflow, GitHub Environment, Smoke test, Pointer rollback, SHA pinning, SBOM, Artifact attestation,
  Auto-merge, Affected, Nx Cloud remote cache, OIDC, `nrwl/nx-set-shas`, Last-push approval:** see the
  [glossary](../../../glossary.md).
- **No-bypass ruleset:** a ruleset with no bypass actor, so not even a repository admin can merge around it.
- **Admin bypass (`gh pr merge --admin`):** merging with the Admin role's right to skip the branch rules.
- **Harness:** a hosted CI/CD platform, evaluated as an alternative to GitHub Actions.

## Context

Every change must pass the same checks before it reaches `main`, and every push to `main` deploys the demo. Minutes
(GitHub Actions) and credits (Nx Cloud's free plan) are limited, the owner merges their own pull requests with no
second reviewer, and a run must never hold AWS credentials while it runs code it has not yet verified.

## Decision

1. **The PR gate (`ci.yml`) is started on purpose**, by `/milestone verify` (`gh workflow run`) or a `/verify`
   comment on the pull request (`ci-comment.yml`), not on every push. It scans the branch's commits with gitleaks,
   checks that `schema-sync` leaves no unstaged migration or ERD, runs the affected
   `lint typecheck typecheck-unit unit typecheck-functional functional` tasks, then the affected e2e suites and the
   Lighthouse gate, and reports the result as the `verify` commit status on the commit it tested.
2. **The affected base is the last commit that passed**: in `ci.yml` the `ci-base` bin (the branch's last commit with
   a green `verify` that is still in its history, else the merge base with `main`), since `nrwl/nx-set-shas` does not
   resolve dispatched runs; in `deploy.yml`, `nrwl/nx-set-shas` (the last successful run on `main`).
3. **One recorded retry**: Vitest retries a failed test once on CI, and the failed lint-to-functional Nx tasks rerun
   once; a pass on the rerun is reported as a flaky task (annotation, job summary, `verify` text, the Vitest flaky list, browser traces),
   never hidden.
4. **The deploy (`deploy.yml`) has two jobs** on a push to `main`: `verify` (every test, no `id-token`) and then
   `deploy` (OIDC sign-in, `verify-guardrails`, the CDK deploy, `install` and `seed`, publish and release, the live
   smoke test). A failed smoke test restores the pre-release snapshot (`release-s3 --restore`). A dispatch with
   `rollback_registry` (`app=version` pairs) skips `verify` and only repoints the registry. Runs never overlap
   (`concurrency: deploy-demo`, no cancel). Since #255, a third job, `sonar`, runs beside `deploy` after `verify`:
   SonarQube Cloud's analysis of `main`, with `id-token` for Sonar only and no AWS role; nothing waits for it
   ([0080](../testing-and-quality/0080-code-analysis-next-to-greptile.md) item 8). `ci.yml` has a `sonar` job of the same kind for pull
   requests into `main`.
5. **Nx Cloud**: `ci.yml` reads the cache with the read-only token; only `deploy.yml`, in the `demo` environment on
   `main`, writes with the read-write token. `skip_nx_cloud` turns it off for a run. `.nx/cache` is never stored with
   `actions/cache` ([0023](../tooling-and-build/0023-nx-cloud-remote-cache.md)).
6. **Least privilege in the workflows**: top-level `contents: read`; every action pinned by commit SHA; no `${{ }}`
   expression inside a `run:` script (values pass through `env:`); the SBOM is attested only once the repository is
   public, the only case where the plan allows attestations.
7. **Merging waits for `verify` and Greptile's review**: right before spec 013 merges, the owner turns on
   auto-merge, sets the `Protect Main` ruleset's review count to 0, turns off its last-push approval (GitHub's docs
   do not say whether that setting still asks someone other than the last pusher to approve when no approval is
   required, which would block the only contributor; both come back on together once collaborators review), and adds
   a no-bypass ruleset `Require CI on main` that requires, on an up-to-date branch, the `verify` status from GitHub
   Actions and the `Greptile Review` check from Greptile's app (owner, 2026-11-13: GitHub itself refuses a merge
   before Greptile has reviewed the head; the
   milestone `pr-check` still makes every finding get an answer). The milestone `merge` step then merges without
   `--admin`: it waits for the required checks, uses `--auto` only while they are pending, and merges directly once
   they are green ([0021](../ai-assisted-workflow/0021-milestone-workflow.md)).

## Consequences

- The gate's proving run (43370705839, spec 013 Phase 4) passed; the first `deploy.yml` run is the push of spec 013's
  merge to `main`, which also first applies the required `verify` check.
- A pull request can sit untested until someone starts the gate; the milestone workflow starts it before review.
- After the ruleset, nobody merges to `main` without a green `verify` and a finished Greptile review on the exact
  head commit, the owner included.
- Merges wait while Greptile is slow or down, and a new head that Greptile has not reviewed blocks until its review
  is triggered again.
- A pointer rollback found in T030 that Nx drops the double quotes from a JSON argument it forwards after `--`, so the
  rollback input is `app=version` pairs, not JSON.
- The Docker-missing check by step (#80) is built for local runs; its proof is still open in #80 (Backlog): on
  2026-11-13 the quickstart's `DOCKER_HOST` test did not show it failing.

## Alternatives considered

- **`HEAD~1` as the base** (`C6`): after a failed run on `main`, the next push compares only with its parent, so the
  failed commit's projects are never checked again before a deploy; Nx recommends the last successful commit.
- **CI on every push and pull request event** (Phase 3 plan A1): spends minutes and credits on every work-in-progress
  push; the gate runs when a change is ready.
- **Harness** (research R7, owner 2026-11-11): its retry is a whole-step retry like GitHub's; flaky-test detection
  needs a feature flag enabled by Harness Support; Vitest is not supported directly (only a JUnit upload); and its
  free cloud builds need card validation and block Gmail-domain accounts.
- **One deploy job** (contract 1.2, Phase 5 Q1): simpler, but the job holding `id-token` would also run every test.
- **The Nx Cloud check as a required check** (`R2-C22`): a third-party status that the free plan's credit limit can
  block; `verify` already covers the same tasks.
- **A Greptile confidence score of 5/5 as the gate**: the score is not a list of open findings; `pr-check` already
  requires an answer to each one, and the `Greptile Review` check passes on any finished review.
- **Keep merging with `--admin`**: the admin bypass skipped the review rule the owner cannot satisfy alone, but it
  skips every other rule too, so nothing forced CI to pass.
