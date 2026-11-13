# Contract: GitHub Actions CI & Deploy Pipelines

**Spec**: [spec.md](../spec.md) | **Plan**: [plan.md](../plan.md)

## Terms

- **Action SHA pinning**: Referencing every third-party GitHub Action by its full 40-character commit SHA (with a trailing `# vX.Y.Z` comment) so upstream tag mutations cannot inject code into CI or deploy runs; see [SHA pinning](../../docs/glossary.md#sha-pinning).
- **Environment-scoped secrets**: Storing deployment credentials and the read-write Nx Cloud token inside the `demo` GitHub Environment (restricted to the `main` branch) so pull request workflows cannot access them.
- **OIDC**: OpenID Connect; see [OIDC](../../docs/glossary.md#oidc-openid-connect).
- **SBOM**: Software Bill of Materials; see [SBOM](../../docs/glossary.md#sbom-software-bill-of-materials).
- **CWV**: Core Web Vitals; see [CWV](../../docs/glossary.md#cwv-core-web-vitals).
- **Commit status, required status check, ruleset, gitleaks allowlist, `workflow_dispatch`**: see [docs/glossary.md](../../docs/glossary.md) (CI and GitHub).
- **CI base**: The commit `nx affected` compares HEAD with (`NX_BASE`); everything changed since it is tested.
- **Task-level retry**: Running the same `nx affected` command once more after a failure; tasks that passed come back from the local Nx cache, so only failed tasks run again. A task that fails and then passes on the same commit is a **flaky task**.
- **Annotation**: A `::warning` or `::error` line in a step's output, shown on the run's page.
- **Job summary**: The Markdown a step appends to `$GITHUB_STEP_SUMMARY`, shown on the run's page.
- **Auto-merge**: A pull request marked to merge itself once every requirement passes (`gh pr merge --auto`).
- **Strict required checks**: The ruleset setting that also requires the branch to be up to date with `main`.
- **Pre-release snapshot**: Copies of the live `/registry.json` and `/capstone/index.html` that `release-s3` saves before it writes, so a rollback restores both.
- **Artifact attestation, deploy workflow, GitHub Environment, pointer rollback, smoke test, stack outputs**: see [docs/glossary.md](../../docs/glossary.md).
- **Normal path / rollback path**: In `deploy.yml`'s `deploy` job, the steps for a push to `main` (`ROLLBACK_REGISTRY` empty) and the steps for a `rollback_registry` dispatch (`ROLLBACK_REGISTRY` set).

---

## 1. Workflow Files & Triggers

### 1.1 `.github/workflows/ci.yml` (PR Gate)

- **Triggers**: `workflow_dispatch` only (Phase 3 plan A1). CI runs by hand, once per pull request when it is ready to merge: `/milestone verify <pr|branch>`, `gh workflow run ci.yml --ref <branch>`, or the owner's `/verify` comment through `ci-comment.yml` (1.3). Checks from `workflow_dispatch` jobs never count for a pull request (GitHub docs, "Troubleshooting required status checks"), so the result is reported as the `verify` commit status, which does.
  ```yaml
  on:
    workflow_dispatch:
      inputs:
        skip_nx_cloud:
          description: 'Run with NX_NO_CLOUD=true when Nx Cloud free-tier credits are exhausted'
          required: false
          default: false
          type: boolean
  ```
- **Concurrency**:
  ```yaml
  concurrency:
    group: ci-${{ github.ref }}
    cancel-in-progress: true
  ```
- **Top-Level Permissions** (no job widens them):
  ```yaml
  permissions:
    contents: read
    statuses: write   # the verify commit status
    actions: read     # gh run list for the CI base (Phase 4 plan P2)
  ```
  `nrwl/nx-set-shas` is not used, so the `actions: read` and `pull-requests: read` permissions that critique note R2-C1 added for it are gone (Phase 3 plan A1); `actions: read` is back from Phase 4 for the `ci-base` bin's `gh run list` only ("Permissions required for GitHub Apps", Actions; any permission left out of the block is `none`).
- **Job Configuration (`verify`)**:
  ```yaml
  timeout-minutes: 30
  env:
    CI: 'true'
    NX_CLOUD_ACCESS_TOKEN: ${{ secrets.NX_CLOUD_ACCESS_TOKEN_READ_ONLY }}
    NX_NO_CLOUD: ${{ inputs.skip_nx_cloud && 'true' || 'false' }}
    GITLEAKS_VERSION: 8.30.1
    GITLEAKS_SHA256: 551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
    GH_TOKEN: ${{ github.token }}
    RUN_URL: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}
  ```
- **Result**: the `verify` commit status on `$GITHUB_SHA`, set to `pending` by the first step and to the final state by the last step (`if: always()`; `success`, `failure`, or `error` when cancelled). Its creator is `github-actions[bot]`. After a pass on the retry (3.1 step 8) the description is `CI success after a retry`.

### 1.2 `.github/workflows/deploy.yml` (Main Deploy, Live Smoke Test, & Rollback)

- **Triggers**:
  - `push`: `branches: [main]`
  - `workflow_dispatch`:
    ```yaml
    inputs:
      rollback_registry:
        description: 'Optional space-separated <app-id>=<version> pairs (e.g. chat-app=0.0.1-git-0b7a98c) to roll back registry.json without rebuilding'
        required: false
        type: string
      skip_nx_cloud:
        description: 'Run with NX_NO_CLOUD=true when Nx Cloud free-tier credits are exhausted'
        required: false
        default: false
        type: boolean
    ```
    Pairs, not JSON: Nx drops the double quotes from a JSON argument it forwards after `--` (found in the T030 rollback run).
- **Concurrency**:
  ```yaml
  concurrency:
    group: deploy-demo
    cancel-in-progress: false
  ```
- **Top-Level Permissions**:
  ```yaml
  permissions:
    contents: read
  ```
- **Two jobs** (Phase 5 plan P2, owner Q1): `verify` runs every test and holds no `id-token`, so the job that runs the whole suite cannot sign in to AWS (critique R2-C19); `deploy` signs in and deploys only after `verify` passes, or with no `verify` on a rollback dispatch.
- **Job `verify`** (`environment: demo`: the read-write Nx Cloud token is a `demo` environment secret):
  ```yaml
  verify:
    if: inputs.rollback_registry == ''
    runs-on: ubuntu-latest
    timeout-minutes: 30
    environment: demo
    permissions:
      contents: read
      actions: read   # nrwl/nx-set-shas finds the last successful deploy run on main (critique R3-C3, R4-C2)
    env:
      CI: 'true'
      NX_CLOUD_ACCESS_TOKEN: ${{ secrets.NX_CLOUD_ACCESS_TOKEN_READ_WRITE }}
      NX_NO_CLOUD: ${{ inputs.skip_nx_cloud && 'true' || 'false' }}
  ```
  Push events have no inputs, so `rollback_registry` is empty and `verify` runs on every push to `main`.
- **Job `deploy`** (`environment: demo`):
  ```yaml
  deploy:
    needs: verify
    if: always() && (needs.verify.result == 'success' || needs.verify.result == 'skipped')
    runs-on: ubuntu-latest
    timeout-minutes: 60
    environment:
      name: demo
      url: ${{ steps.stack-outputs.outputs.cloudfront_url }}
    permissions:
      contents: read
      id-token: write
      attestations: write
    env:
      CI: 'true'
      NX_CLOUD_ACCESS_TOKEN: ${{ secrets.NX_CLOUD_ACCESS_TOKEN_READ_WRITE }}
      NX_NO_CLOUD: ${{ inputs.skip_nx_cloud && 'true' || 'false' }}
      AWS_REGION: us-east-1
      ROLLBACK_REGISTRY: ${{ inputs.rollback_registry }}
  ```
  `always()` lets `deploy` run when `verify` was skipped (a rollback dispatch); the result check keeps it from running after a failed or cancelled `verify`.
  - **Shell Injection Prevention (`R1-C37`)**: Every `workflow_dispatch` input (such as `inputs.rollback_registry`) MUST be bound through an `env:` variable (`ROLLBACK_REGISTRY`) and referenced as `"$ROLLBACK_REGISTRY"` in `run:` scripts. Direct `${{ inputs.* }}` interpolation inside `run:` blocks is forbidden and asserted by `tools/infra/src/tests/deploy-workflow.unit.ts`.

### 1.3 `.github/workflows/ci-comment.yml` (`/verify` comment dispatch)

- **Trigger**: `issue_comment` (`types: [created]`). Like `workflow_dispatch`, it runs only from the copy on the default branch, so issue #169 (branched from `main`, Phase 3 plan A3) put `ci.yml` and `ci-comment.yml` on `main`.
- **Permissions**: `actions: write`, `pull-requests: read`.
- **Job `dispatch`**: `if: github.event.issue.pull_request && github.event.comment.body == '/verify' && github.event.comment.author_association == 'OWNER'` (the owner's exact `/verify` comment on a pull request); reads the pull request's head branch (`gh pr view "$PR" --json headRefName`, `PR` bound through `env:`) and runs `gh workflow run ci.yml --ref "$head_ref"`. No comment text reaches a `run:` line. Asserted by `tools/infra/src/tests/ci-comment-workflow.unit.ts`.

---

## 2. Action SHA Pinning Policy

Every `uses:` step in `.github/workflows/*.yml` MUST use a 40-character commit SHA with a human-readable version tag comment:

- `actions/checkout` (with `fetch-depth: 0` so `nx affected` and `gitleaks` can inspect git history)
- `pnpm/action-setup` (reads `packageManager: "pnpm@12.10.1"` from root `package.json`)
- `actions/setup-node` (`node-version: 22`, `cache: 'pnpm'`)
- `nrwl/nx-set-shas` (`deploy.yml` only: resolves `NX_BASE` and `NX_HEAD` for `push` to `main` by locating the last successful commit on `main` via the GitHub API; it resolves no base for `workflow_dispatch`, so `ci.yml` uses the `ci-base` bin instead, 3.1 step 4)
- `aws-actions/configure-aws-credentials` (used in `deploy.yml` with `role-to-assume: arn:aws:iam::<aws-account-id>:role/capstone-demo-github-deploy`, `aws-region: us-east-1`)
- `actions/upload-artifact` (uploads `dist/reports/**` and `dist/reports/sbom.cdx.json`)
- `actions/attest-build-provenance` (attests `dist/reports/sbom.cdx.json` in `deploy.yml`'s `deploy` job on the normal path, only when the repository is public: artifact attestations need a public repository on this plan, critique R2-C20, R4-C24)

**Prohibited in workflows**:
- Never cache `.nx/cache` with `actions/cache` (per Nx documentation *"Do Not Manually Share Your Local Cache"* and ADR 0023).
- Never store or reference static `AWS_ACCESS_KEY_ID` or `AWS_SECRET_ACCESS_KEY` secrets.
- Never call `tools-infra:init-secrets` in CI or deploy workflows (`C7`); `capstone-demo-github-deploy` has zero `ssm:GetParameter` or `ssm:PutParameter` permissions.

---

## 3. Exact Step Sequence & Commands

### 3.1 `ci.yml` Job: `verify`

Runs on `ubuntu-latest` (which has Docker running by default for Testcontainers PostgreSQL). Every `nx affected` call passes `--base="$NX_BASE" --head="$NX_HEAD"`.

0. **Report `verify` as pending (`id: status-pending`)**:
   ```bash
   gh api "repos/$GITHUB_REPOSITORY/statuses/$GITHUB_SHA" \
     -f state=pending -f context=verify -f target_url="$RUN_URL" -f description='CI is running'
   ```
1. **Checkout repository (`fetch-depth: 0`)**
2. **Install `pnpm` (12.10.1) and Node.js 22 (with pnpm store cache)**
3. **Install workspace dependencies**:
   ```bash
   pnpm install --frozen-lockfile
   ```
4. **Set the CI base and head (`id: nx-base`, no `if`; `C6`, Phase 4 plan P2)**:
   ```bash
   base=$(pnpm --filter tools-infra exec ci-base --branch "$BRANCH")   # BRANCH: ${{ github.ref_name }} through env:
   echo "NX_BASE=$base" >> "$GITHUB_ENV"
   echo "NX_HEAD=$(git rev-parse HEAD)" >> "$GITHUB_ENV"
   ```
   - The `ci-base` bin in `tools-infra` (`tools/infra/src/ci-base.ts`, unit tested in `tools/infra/src/tests/ci-base.unit.ts`) runs `gh run list --workflow ci.yml --branch <b> --status success --limit 100 --json headSha` (runs come newest first) and returns the first `headSha` for which `git merge-base --is-ancestor <sha> HEAD` succeeds (a sha git does not know counts as not an ancestor); if there is none, `git merge-base origin/main HEAD`. It prints the sha on stdout and the reason (`last passing run <sha>` or `no passing run on <branch>: merge base with main`) on stderr.
   - Last passing, not last run: a base on a failed run would skip the failed project's tasks if it did not change, and the run would come back green without them ever passing. Each green run covers what changed since the previous green run, merging `main` into the branch brings `main`'s changes into the diff, and the strict ruleset (section 4) requires the branch to be up to date.
   - Until Phase 4 the step (`id: dispatch-shas`) set `NX_BASE` from `git merge-base origin/main HEAD` alone (critique R2-C23). `nrwl/nx-set-shas` is not used: it resolves bases only for `pull_request` and `push` runs.
5. **Install checksum-verified `gitleaks` v8.30.1 (`R1-C5`, `R1-C22`, `R1-C36`; Phase 3 plan P1) and scan the branch's commits (Phase 3 plan A2)**:
   ```bash
   archive="$RUNNER_TEMP/gitleaks.tar.gz"
   curl -sSfL "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz" -o "$archive"
   echo "$GITLEAKS_SHA256  $archive" | sha256sum -c -   # 551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
   mkdir -p "$RUNNER_TEMP/bin"
   tar -xzf "$archive" -C "$RUNNER_TEMP/bin" gitleaks
   echo "$RUNNER_TEMP/bin" >> "$GITHUB_PATH"
   gitleaks git --redact --verbose --log-opts="$NX_BASE..$NX_HEAD"
   ```
   - v8.30.1, not v8.24.0: the pre-commit hook names it, and the `[[allowlists]]` in `.gitleaks.toml` need 8.25.0 or later. The scan covers `$NX_BASE..$NX_HEAD`; earlier commits were scanned by the passing run the CI base comes from.
   - False positives are handled by `.gitleaks.toml` (default rules plus `[[allowlists]]` for content digests next to key-like names) and `.gitleaksignore` (one fingerprint of a fixed test value), both read from the checkout by default, not by the baseline in critique note R2-C35 (Phase 3 plan P2).
6. **Schema sync gate (`#108` / ADR 0046, `R1-C5`)**:
   ```bash
   pnpm nx affected -t schema-sync
   test -z "$(git status --porcelain -- ':(glob)**/migrations/**' ':(glob)**/erd.md')"
   ```
7. **Install Playwright Chromium browser (`tools-test-common`)**:
   ```bash
   pnpm nx run tools-test-common:install-browsers
   ```
8. **Lint, typecheck, unit, and functional tests, with one retry (`id: affected`, then `id: affected-retry`; Phase 4 plan P3)**:
   ```bash
   pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional
   ```
   - `affected` has `continue-on-error: true` and `shell: bash` (so `pipefail` applies), and writes its output with `tee` to `dist/reports/ci/affected-attempt-1.log` (uploaded with the reports).
   - `affected-retry` (`if: steps.affected.outcome == 'failure'`) runs the same command once. Every target in it is cached (`nx.json` targetDefaults), so tasks that passed come back from the local Nx cache and only failed tasks and their dependents run again. On success it prints `::warning title=Flaky task::The lint-to-functional step failed and passed when run again; the first attempt's log is dist/reports/ci/affected-attempt-1.log in the ci-reports artifact` and appends a `## Flaky tasks` section with the same text to `$GITHUB_STEP_SUMMARY`; the final status description becomes `CI success after a retry`. A second failure fails the job. The first attempt's Vitest `::error` annotations stay on the run, so every failure stays on record.
   - Vitest on CI (`tools/test/isolated/src/{unit,functional}/config.ts`): reporters `[...configDefaults.reporters, 'junit']` (a custom list replaces the defaults, which would drop the `github-actions` reporter), with the `github-actions` job summary titled `<project>:<target>` from Nx's `NX_TASK_TARGET_PROJECT` and `NX_TASK_TARGET_TARGET`; `retry: 1`; and for browser tests `browser.trace: { mode: 'retain-on-failure' }` under `dist/reports/<projectRoot>/functional/traces`.
9. **Impacted E2E suites (including `nx.implicitDependencies`, `#127`)**:
   ```bash
   pnpm nx affected -t typecheck-e2e e2e
   ```
   - Not retried: `e2e` is not cached, so a step retry would rerun every suite; Playwright already retries each failed test once on CI (`retries: isCI() ? 1 : 0`) and reports it as flaky.
10. **Core Web Vitals lab gate (Lighthouse CI via `tools-test-e2e`, `R1-C14` / `R1-C24` / `R1-C41`; Phase 3 plan A2)**:
    ```bash
    pnpm nx affected -t lhci
    ```
    - Runs `host-e2e:lhci` when it is affected (`host-e2e`'s `nx.implicitDependencies` include `platform-chat-app`, which `lhci` starts). Not retried (`cache: false`).
    - Builds and publishes `host-app`, `chat-app`, and `design-system-sample-app` to `dist/reports/apps/web/ui/host/e2e/cdn`, starts `serve-cdn` + `platform-chat-app`, runs 3 Lighthouse desktop-preset passes on `/capstone` and `/capstone/chat` with median aggregation, writes reports to `dist/reports/apps/web/ui/host/e2e/lhci/`, and enforces `error` on `categories:accessibility = 1.0` and `cumulative-layout-shift < 0.1` (`warn` on runner-sensitive `largest-contentful-paint < 2500ms` and `total-blocking-time < 200ms`). The `e2e-lhci` bin builds this config in code (`lhciConfig()` in `tools/test/e2e/src/lhci.ts`); there is no `lighthouserc.json` (Phase 3 plan P4).
11. **CycloneDX SBOM generation**:
    ```bash
    mkdir -p dist/reports
    pnpm sbom --sbom-format cyclonedx --prod --out dist/reports/sbom.cdx.json
    ```
12. **Docker-missing check (`#80`, `R1-C6`, runs after all Docker-dependent tests complete; Phase 3 plan A2)**:
    - Step `docker-scope` runs `pnpm nx show projects --affected --base "$NX_BASE" --head "$NX_HEAD" --projects 'tools-test-common,tools-test-isolated,platform-shared-postgres' --json` and sets `run=true` when the list is not empty; step `docker-missing` runs only `if: steps.docker-scope.outputs.run == 'true'`:
    ```bash
    sudo systemctl stop docker.socket docker
    systemctl status docker --no-pager || true
    set +e
    OUTPUT=$(pnpm nx run platform-shared-postgres:functional --skip-nx-cache 2>&1)
    STATUS=$?
    set -e
    echo "$OUTPUT"
    test $STATUS -ne 0
    case "$OUTPUT" in
      *"Docker is not running or not reachable: start Docker Desktop and run the tests again."*) ;;
      *) echo "Expected ensureDockerRunning() diagnostic not found"; exit 1 ;;
    esac
    ```
13. **Upload reports & SBOM (`if: always()`)**:
    - Artifact name: `ci-reports-${{ github.run_id }}`
    - Path: `dist/reports/**` (includes `dist/reports/tools/test/isolated/functional/junit.xml`, `dist/reports/tools/test/isolated/functional/junit-node.xml`, HTML reports, Lighthouse reports in `dist/reports/apps/web/ui/host/e2e/lhci/`, `dist/reports/ci/affected-attempt-1.log`, and `dist/reports/sbom.cdx.json`).
14. **Report the `verify` result (`id: status-final`, `if: always()`)**: the same `gh api .../statuses/$GITHUB_SHA` call with `state` from `job.status` (`success` -> `success`, `failure` -> `failure`, otherwise `error`), bound through `env:`; description `CI success after a retry` when `affected-retry` passed.

### 3.2 `deploy.yml` Jobs: `verify`, then `deploy` (`environment: demo`)

**Job `verify`** (skipped on a `rollback_registry` dispatch; no `id-token`, so it cannot reach AWS; critique R2-C19, Phase 5 plan P2):

1. **Setup**: checkout (`fetch-depth: 0`, since `nx affected` reads the history), `pnpm` (12.10.1), Node.js 22 (with pnpm store cache), `pnpm install --frozen-lockfile`, and `pnpm nx run tools-test-common:install-browsers`.
2. **Set the Nx base and head**: `nrwl/nx-set-shas` (40-char SHA pinned) makes `NX_BASE` the last commit whose `deploy.yml` run succeeded on `main` (`HEAD~1` before the first one) (`C6`); `actions: read` lets it find that run (critique R3-C3, R4-C2).
3. **Verification gate (`id: gate`)** with `NX_CLOUD_ACCESS_TOKEN_READ_WRITE` (`R1-C11`, `R1-C44`):
   ```bash
   pnpm nx affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional typecheck-e2e e2e --base="$NX_BASE" --head="$NX_HEAD"
   test -z "$(git status --porcelain -- ':(glob)**/migrations/**' ':(glob)**/erd.md')"
   ```
4. **Upload verify reports (`if: always()`)**: `dist/reports` as `deploy-verify-reports-${{ github.run_id }}`.

**Job `deploy`** (after a passing `verify`, or with `verify` skipped on a rollback dispatch). The normal path is a push to `main` (steps with `if: env.ROLLBACK_REGISTRY == ''`); the rollback path is a dispatch with `rollback_registry` (`if: env.ROLLBACK_REGISTRY != ''`). Steps run in this order:

1. **Setup (both paths, so `host-e2e:smoke` always has its dependencies, `R1-C12`)**: checkout, `pnpm` (12.10.1), Node.js 22 (with pnpm store cache), `pnpm install --frozen-lockfile`, `pnpm nx run tools-test-common:install-browsers`, and `SHORT_SHA=${GITHUB_SHA::7}` written to `$GITHUB_ENV` for the version suffix.
2. **CycloneDX SBOM (normal path)**:
   ```bash
   mkdir -p dist/reports
   pnpm sbom --sbom-format cyclonedx --prod --out dist/reports/sbom.cdx.json
   ```
3. **Attest the SBOM's provenance (normal path, and only `if: env.ROLLBACK_REGISTRY == '' && !github.event.repository.private`)**: `actions/attest-build-provenance` with `subject-path: dist/reports/sbom.cdx.json`. Artifact attestations need a public repository on this plan (critique R2-C20, R4-C24).
4. **Sign in to AWS through OIDC (both paths)**: `aws-actions/configure-aws-credentials` assumes `arn:aws:iam::<aws-account-id>:role/capstone-demo-github-deploy` (`aws-region: us-east-1`). On a normal deploy this runs only after the `verify` job passed (`R1-C11`).
5. **Guardrails (normal path)**: `pnpm nx run tools-infra:verify-guardrails` confirms a monthly `COST` budget of at most $20 and a cost anomaly monitor with an alert subscription at $5 or less in account `<aws-account-id>` ([aws-infra-and-cli.md](./aws-infra-and-cli.md) 1.2).
6. **Deploy `CapstoneDemoStack` (normal path)**: `pnpm nx run tools-infra:deploy` (`cdk deploy CapstoneDemoStack --require-approval never --no-version-reporting --no-notices --outputs-file ../../dist/tools/infra/cdk-outputs.json`). Its `dependsOn` builds `platform-db-migrate-app` and `platform-chat-app` first, and `tools-deploy:publish-s3`'s builds `host-app`, `chat-app` and `design-system-sample-app`, so there is no separate build step.
7. **Install and seed the demo tenant (normal path)**:
   ```bash
   pnpm nx run tools-infra:invoke-migrate -- --command install --tenant demo
   pnpm nx run tools-infra:invoke-migrate -- --command seed --tenant demo
   ```
   Each invokes the `capstone-demo-db-migrate` Lambda function and fails on a status other than `200` or on any `FunctionError`.
8. **Read the stack outputs (`id: stack-outputs`, no `if`; critique R3-C1, R3-C30, R4-C3, Phase 5 plan P1)**: it comes after seed, so it reads after `cdk deploy` on the normal path and before any write on the rollback path. `aws cloudformation describe-stacks --stack-name CapstoneDemoStack` (the deploy role's `cloudformation:DescribeStacks`, [aws-infra-and-cli.md](./aws-infra-and-cli.md) 1.1) sets the step outputs `bucket`, `distribution_id` and `cloudfront_url` from `CdnBucketName`, `DistributionId` and `CloudFrontUrl`, and fails when one is missing. The rollback path never runs `cdk deploy`, so these outputs, not `dist/tools/infra/cdk-outputs.json`, feed `publish-s3`, `release-s3` and the smoke test on both paths, each through step `env:` (`BUCKET`, `DISTRIBUTION_ID`, `CLOUDFRONT_URL`), never as `${{ }}` inside `run:`.
9. **Publish the web apps (normal path)**:
   ```bash
   pnpm nx run tools-deploy:publish-s3 -- --bucket "$BUCKET" --version-suffix "git-$SHORT_SHA"
   ```
   Uploads `host-app`, `chat-app` and `design-system-sample-app` (the `--project` flags in `tools-deploy`'s `publish-s3` script) to versioned keys only (`<app-id>/<version>-git-<sha>/`; the host's rendered page goes to `host-app/<version>-git-<sha>/index.html`) (`R1-C34`). It never writes `/capstone/index.html` or `/registry.json` (critique R2-C17).
10. **Release the web apps (normal path)**:
    ```bash
    pnpm nx run tools-deploy:release-s3 -- \
      --registry apps/web/ui/host/app/registry/local.json --version-suffix "git-$SHORT_SHA" \
      --bucket "$BUCKET" --distribution-id "$DISTRIBUTION_ID" --cloudfront-url "$CLOUDFRONT_URL"
    ```
    Saves the pre-release snapshot of the live `/registry.json` and `/capstone/index.html` into `dist/tools/deploy/previous/` (for the automatic restore on smoke failure, `R1-C12`), copies `host-app/<version>-git-<sha>/index.html` to `/capstone/index.html`, uploads `/registry.json`, invalidates `/registry.json` and `/capstone/index.html` on CloudFront, and polls until CloudFront serves the new `registry.json` (`R1-C43`). See [aws-infra-and-cli.md](./aws-infra-and-cli.md) section 6.
11. **Roll back `registry.json` by pointer (rollback path, `shell: bash`)**:
    ```bash
    read -ra pairs <<< "$ROLLBACK_REGISTRY"
    overrides=()
    for pair in "${pairs[@]}"; do overrides+=(--registry-override "$pair"); done
    pnpm nx run tools-deploy:release-s3 -- "${overrides[@]}" \
      --bucket "$BUCKET" --distribution-id "$DISTRIBUTION_ID" --cloudfront-url "$CLOUDFRONT_URL"
    ```
    `rollback_registry` is space-separated `<app-id>=<version>` pairs, split in bash into one quoted `--registry-override "$pair"` each, so a value never expands to file names or runs as a command (`R1-C37`). Pairs, not JSON: Nx drops the double quotes from a JSON argument it forwards after `--` (found in the T030 rollback run). `release-s3` still validates the pairs (app ids a-z, 0-9, -; versions 0-9, A-Z, a-z, . + -; an unknown app id is refused; `host-app` selects the host page), saves the pre-release snapshot, applies them to the live `registry.json`, verifies the target `<app-id>/<version>/mf-manifest.json` objects exist in S3, writes `registry.json` and, only when the pairs name `host-app`, that version's host page to `/capstone/index.html` (otherwise the live host page stays), invalidates `/registry.json` and `/capstone/index.html` on CloudFront, and polls until CloudFront serves the rolled-back `registry.json`.
12. **Smoke-test the live site (`id: smoke`, both paths)**:
    ```yaml
    env:
      CLOUDFRONT_URL: ${{ steps.stack-outputs.outputs.cloudfront_url }}
    run: pnpm nx run host-e2e:smoke --skip-nx-cache
    ```
    Verifies `/capstone`, `/capstone/chat`, `/registry.json`, `GET /api/chat/health`, and `POST /api/chat/traces` (including `x-amz-content-sha256`, `C2`) on the live CloudFront distribution. `CLOUDFRONT_URL` is bound through the step's `env:`, with no `${{ }}` in `run:`.
13. **Restore the pre-release snapshot** (`if: failure() && env.ROLLBACK_REGISTRY == '' && steps.smoke.outcome == 'failure' && hashFiles('dist/tools/deploy/previous/absent.json') != ''`): only after a failed smoke test on a normal deploy that saved a snapshot (`R1-C12`, critique R2-C17, R4-C3):
    ```bash
    pnpm nx run tools-deploy:release-s3 -- --restore dist/tools/deploy/previous \
      --bucket "$BUCKET" --distribution-id "$DISTRIBUTION_ID" --cloudfront-url "$CLOUDFRONT_URL"
    ```
    Puts back the snapshot's `registry.json` and `/capstone/index.html`, deletes the ones the snapshot recorded as absent (a first deploy), invalidates both paths and polls the edge before the run fails (replaces the earlier `--registry-file` and `previous-registry.json`).
14. **Upload deploy reports and SBOM (`if: always()`)**: `dist/reports` as `deploy-reports-${{ github.run_id }}`.

---

## 4. Required Status Checks for `main` Ruleset

Set at Phase 6, right before spec 013's merge, each step approved by the owner at that point (Phase 3 plan A4). Any earlier, the required status would block every pull request into `main` whose branch lacks spec 013's targets.

- A new ruleset `Require CI on main`: target `~DEFAULT_BRANCH`, enforcement `active`, **no bypass actors**, `required_status_checks` with the `verify` commit status (`context: verify`, from GitHub Actions: its creator is `github-actions[bot]`, integration id 15368) and the `Greptile Review` check (`context: Greptile Review`, from the `greptile-apps` app, integration id 867647; owner 2026-11-13: GitHub itself refuses a merge before Greptile has reviewed the head, while `pr-check` keeps enforcing that every finding is answered), and `strict_required_status_checks_policy: true` (strict: the branch must be up to date with `main`). A separate ruleset because a bypass actor skips every rule in its ruleset, and `Protect Main branch` has the Admin role as one.
- The Nx Cloud check is **not** required (critique R2-C22): requiring it would block every merge while `skip_nx_cloud` is in use.
- `allow_auto_merge` on, and `Protect Main branch` review count 0 (the pull request requirement stays).
- The milestone `merge` uses auto-merge, `gh pr merge <pr> --auto --squash --delete-branch --match-head-commit <sha>`, instead of `--admin`, so GitHub merges only once `verify` is green on that exact commit.
