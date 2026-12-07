# 0084. Split CI jobs, SonarQube Cloud's gate in verify, and deploys that skip already-verified files

- Status: Accepted
- Date: 2026-11-22
- Source: #284 (with #285 folded in); the decisions in #284's body (owner, 2026-11-22: parallel jobs and one combined
  status; deploys wait for Sonar; no repeat run after a merge; deploys follow the pull request's Sonar result; one
  `main` scan per merge in its own workflow; a pull request scan waits for a current baseline); amends
  [ADR 0080](../testing-and-quality/0080-code-analysis-next-to-greptile.md) item 8 and [ADR 0065](0065-github-actions-ci-and-cd.md)

## Terms

- **Quality gate, verified merge, Sonar baseline, owner Sonar skip, tree hash, combined `verify` status:** see the
  [glossary](../../../glossary.md).
- **Strict policy:** the `Require CI on main` ruleset's "branches must be up to date" setting
  (`strict_required_status_checks_policy: true`).

## Context

- `ci.yml` ran everything in one `verify` job, so `sonar` waited for e2e and Lighthouse although its coverage was
  ready minutes earlier (run 45065656940). The Docker-missing check's intended failure showed in Nx Cloud, and in the job
  summary's Nx Run Report, as a failed run.
- Sonar was optional (ADR 0080 item 8: sign-in and scan `continue-on-error`).
- `deploy.yml` re-ran what the pull request run had passed. The merge commit `3628522` and pull request #287's head
  `37b7a39` have the same tree, because the strict policy makes a pull request up to date before it merges, and the
  read-only Nx Cloud token keeps the pull request's results out of `main`'s cache.
- Sonar's docs: a pull request analysis "compares the result with the most recent scan of T", and "an up-to-date
  analysis of T is required"; `sonar.qualitygate.wait` "will fail the pipeline if the quality gate fails"
  (docs.sonarsource.com, pull-request-analysis and parameters-not-settable-in-ui).
- The scanner spent 228 s of a 5 min 41 s analysis listing 4,872,819 ignored files: it followed each project's pnpm
  `node_modules` links into the package store (a symlink-following walk of `apps libs packages tools` finds 5,074,709
  files, a plain one 2,635).

## Decision

1. **`ci.yml`: `checks`, then `e2e` and `sonar` side by side, then `verify-status`.** `checks` holds gitleaks, schema
   sync, lint to functional (with its one retry), knip and every project's coverage, and uploads its reports at once.
   `e2e` holds e2e, Lighthouse, the SBOM and the Docker-missing check, whose command runs with `NX_NO_CLOUD=true` and without `GITHUB_STEP_SUMMARY`, so
   neither Nx Cloud nor Nx's job summary report its intended failure; the step writes its own verdict to the summary.
   `verify-status` runs last, whatever happened, and sets the one `verify` status: success only when every job passed,
   or `sonar` failed and the owner gave a reason; pending, saying so, when there is no pull request into `main` yet;
   failure otherwise, naming each failed job and step (read from the run's jobs API), also in the job summary.
2. **Sonar's quality gate decides `verify`.** The scan runs with `sonar.qualitygate.wait=true`; nothing in the Sonar
   job is `continue-on-error`, so an outage fails closed. `verify` already is the ruleset's required status, so the
   ruleset does not change, and Sonar's own `SonarCloud Code Analysis` check stays informational.
3. **The owner's skip.** A `sonar_skip_reason` input on `ci.yml` and `deploy.yml`, recorded in the status or the
   deploy summary. Agents are denied any command naming it (`.agents/hooks/deny-commands.sh`,
   `.claude/settings.json`), as for `critique-skip` and `pr-skip`.
4. **A pull request scan waits for a current baseline.** Before scanning, the `sonar` job reads `main`'s last
   analysed commit (`api/project_branches/list`, `commit.sha`) and waits, up to 20 minutes, until it contains the pull
   request's merge base; on timeout it fails.
5. **Deploys skip files that a passing verify already covered.** `deploy.yml`'s first job runs `tools-infra`'s
   `verified-pr` bin: the merged pull request into `main` that introduced the push has a head with the same tree, and
   that head's `verify` status passed. Then `checks`, `e2e` and `sonar` are skipped and `deploy` runs at once,
   following the pull request's Sonar result. Otherwise (a dispatch, or any doubt) `checks`, then `e2e` and `sonar` run,
   and `deploy` needs all three, Sonar included (the owner's skip aside); a rollback dispatch still deploys without
   them.
6. **`main` is scanned after every verified merge, in `sonar-main.yml`.** Its own concurrency group
   (`cancel-in-progress: false`): a deploy never waits for it, scans never overlap, and only the newest waiting push
   runs. It takes the coverage from the pull request run's `ci-checks-reports-<run>` artifact, so no test runs again.
7. **The Sonar jobs install with `--config.node-linker=hoisted`,** so packages sit in the root `node_modules`, outside
   `sonar.sources`, and projects hold no links into the store (#285). LCOV reports leave out `**/*.d.ts` (#285).

## Consequences

- After a merge, the deploy starts after one short job instead of the whole suite (11 min 35 s of `verify` and
  6 min 31 s of `sonar` on deploy run 45067816721).
- A pull request cannot merge without a passing Sonar gate on its head, unless the owner records a reason.
- A Sonar outage blocks merges and full-path deploys until it ends or the owner skips it.
- A failed `sonar-main.yml` run leaves the baseline behind, so the next pull request's `sonar` job waits and then
  fails; the run's summary says so.
- `ci.yml` on a branch with no pull request into `main` ends in a pending `verify`; `/verify` after opening the pull
  request completes it.
- `deploy.yml` and `sonar-main.yml` first run on the merge that brings them in; until then their tests check only
  their structure.
- The docs-only skip (#281) must still post a `verify` status that respects item 1 when it is built.

## Alternatives considered

- **Requiring Sonar's own check in the ruleset** (Sonar's docs, GitHub integration): no skip path for an outage,
  since the ruleset has no bypass actor (ADR 0065), and a ruleset change is the owner's.
- **Scanning `main` every 6 hours when 2 or more pull requests merged:** one merge on a quiet day would leave the
  baseline stale indefinitely.
- **Letting pull request runs write the shared Nx Cloud cache:** Nx recommends read-write tokens only on protected
  branches (Nx docs, Cache Security).
- **GitHub's merge queue:** the strict policy already gives its guarantee; its availability for a private repository
  on a personal account was not confirmed.
- **Narrowing `sonar.exclusions`:** Sonar's docs do not say whether exclusions stop the walk; `sonar.sources` is
  already narrow.
