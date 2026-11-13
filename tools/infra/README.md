# tools-infra

Repo infrastructure (spec 013): the AWS CDK app for the demo (two stacks), the commands the deploy needs, the CI
base, and tests that keep the pre-commit hook and the GitHub workflows safe. Like every tools project, none of its
code ships in an app: the Lambda functions run the apps' own build output, which the stacks only point at.

The tests read the files they check from the workspace root: `.githooks/pre-commit`, `.github/workflows/*.yml`,
`.gitleaks.toml` and `.gitleaksignore`. Those paths are inputs of its `unit` target, so a change to any of them
reruns the tests under `nx affected`.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/621f6f0c-5f3c-4c49-ad2a-10a22603c5f8/diagrams/8a5122bf-2338-44fb-85c4-87c34e865335/version/v0.1/edit)

```mermaid
flowchart LR
  subgraph checks[tools-infra:unit]
    hookTest["pre-commit.unit.ts"]
    ciTest["ci-workflow.unit.ts<br/>ci-comment-workflow.unit.ts"]
    deployTest["deploy-workflow.unit.ts"]
    stackTests["github-oidc-stack.unit.ts<br/>demo-stack.unit.ts<br/>(Template.fromStack)"]
    cmdTests["ci-base, init-secrets,<br/>invoke-migrate,<br/>verify-guardrails .unit.ts"]
  end
  hookTest -->|"temp git repo,<br/>stub gitleaks and pnpm"| hook[".githooks/pre-commit<br/>.gitleaks.toml"]
  ciTest -->|"readWorkflow()<br/>(src/workflow.ts)"| ci[".github/workflows/ci.yml<br/>job verify"]
  ci -->|"node tools/infra/bin/ci-base.js"| base["CI base: last passing<br/>commit in history,<br/>else merge base"]
  ci -->|"affected, then one<br/>retry of failed tasks"| status["commit status verify<br/>+ Flaky task warning"]
  deployTest -->|"readWorkflow()"| dverify
  subgraph deployYml[".github/workflows/deploy.yml (push to main, dispatch)"]
    dverify["job verify<br/>no id-token<br/>affected schema-sync to e2e"]
    djob["job deploy<br/>OIDC sign-in, deploy role"]
    dverify -->|"needs"| djob
  end
  subgraph app[tools-infra/src/cdk-app.ts]
    oidc["CapstoneGithubOidcStack<br/>OIDC provider, deploy role,<br/>stack policy"]
    demo["CapstoneDemoStack<br/>VPC, RDS, migrate + chat Lambdas,<br/>S3 + CloudFront, Cognito"]
  end
  stackTests --> oidc
  stackTests --> demo
  cmdTests --> cmds["tools-infra/bin/*.js<br/>ci-base, init-secrets, invoke-migrate,<br/>stack-policy, verify-guardrails"]
  demo -->|"code from"| builds["dist/apps/platform/db-migrate/app<br/>dist/apps/platform/chat/app"]
  app -->|"tools-infra:synth"| out["dist/tools/infra/cdk.out"]
  out -->|"tools-infra:deploy<br/>tools-infra:deploy-oidc (owner)"| aws["AWS us-east-1"]
  cmds -->|"SSM, Budgets, Cost Explorer,<br/>Lambda invoke"| aws
  djob -->|"normal path: verify-guardrails,<br/>tools-infra:deploy, invoke-migrate"| out
  djob -->|"normal: publish-s3, release-s3<br/>rollback: release-s3 --registry-override"| cdn["S3 + CloudFront<br/>(tools-deploy)"]
  djob -->|"host-e2e:smoke on CLOUDFRONT_URL;<br/>failed: release-s3 --restore"| cdn
```

## Stacks

`src/cdk-app.ts` is the CDK app (`cdk.json` `"app": "node src/cdk-app.ts"`, output `dist/tools/infra/cdk.out`).
Both stacks are fixed to account `<aws-account-id>` in `us-east-1` (`src/names.ts`); the demo stack names its two
zones (`us-east-1a`, `us-east-1b`) by overriding the stack's `availabilityZones`, so synth and the unit tests need no
AWS lookup or credentials (CDK guide, "Troubleshooting": override `availabilityZones` to name the zones; synth
warns W3010 "Avoid hardcoding availability zones" for this).

- **`CapstoneGithubOidcStack`** (`src/github-oidc-stack.ts`): the GitHub OIDC provider and the role
  `capstone-demo-github-deploy`, trusted only for `repo:jbarker4682@187717606/capstone@885139004:environment:demo`. Its policy is the
  contract's list (CDK bootstrap roles, `DescribeStacks`, the guardrail reads, invoking the migration function, the
  CDN bucket, invalidations) and has no SSM action. Termination protection on; `tools-infra:deploy-oidc` applies the
  `Deny Update:*` stack policy (`GITHUB_OIDC_STACK_POLICY`, printed by the `stack-policy` bin) after deploying.
  Deployed only by the owner.
- **`CapstoneDemoStack`** (`src/demo-stack.ts`): a dual-stack VPC with no NAT gateway and no internet gateway (the
  egress-only gateway is the only way out, over IPv6); RDS PostgreSQL 17 on one private `db.t4g.micro` (TLS forced,
  no password statement in logs or `pg_stat_statements`, retained, deletion protected, password from SSM); the
  migration Lambda in the egress subnets (`lambda-handler.handler`, IPv6 outbound allowed, no traces endpoint
  because X-Ray has no IPv6 address); the chat Lambda outside the VPC behind the web adapter (`run.sh`) with an
  IAM-authenticated streaming URL; the CDN bucket and CloudFront (origin access control to S3 and to the function
  URL; `/capstone*` rewritten to the host page; `/api/chat/*` never cached); two-year log groups and error alarms;
  a Cognito pool for later. The Lambda code folders are props, so tests synth with a temporary folder.

The CDK CLI's telemetry and usage reporting are off: `cdk.json` sets `"cli-telemetry": false`, and every `cdk`
script passes `--no-version-reporting --no-notices` (AWS CDK guide, "Configure AWS CDK CLI telemetry"), so a synth
sends nothing and deployed templates carry no `AWS::CDK::Metadata`.

**Workaround:** `tsconfig.json` and `tsconfig.unit.json` turn off `exactOptionalPropertyTypes` for this project
only. `aws-cdk-lib`'s own classes (`Vpc`, `Bucket`) do not satisfy their interfaces (`IVpc`, `IBucket`) under that
option, so every CDK use fails to compile; every other strict option stays on (spec 013 Phase 4, owner 2026-11-13).

## Commands

| Target | What it does | Who runs it |
|---|---|---|
| `synth` | builds both Lambda apps, then `cdk synth` (no AWS call) | anyone |
| `bootstrap` | `cdk bootstrap aws://<aws-account-id>/us-east-1` | owner, once |
| `deploy-oidc` | deploys `CapstoneGithubOidcStack`, then sets its stack policy | owner, once |
| `init-secrets` | builds the migration job, runs its `secrets-init --tenant demo` into a mode-0700 temp folder, puts each file in SSM (`SecureString`, never overwriting), prints names and created/kept only | owner, once |
| `verify-guardrails` | checks a monthly COST budget of at most $20 and an anomaly alert of at most $5 on a monitor exist; creates nothing | owner, deploy workflow |
| `deploy` | builds both Lambda apps, then `cdk deploy CapstoneDemoStack`, outputs to `dist/tools/infra/cdk-outputs.json` | deploy workflow |
| `invoke-migrate -- --command <c> --tenant <t>` | runs one migration command on the deployed Lambda; fails on a function error | deploy workflow |

`init-secrets` reports a failed put by the error's name only: AWS's message is dropped, since nothing documents that
it never repeats the value sent.

## CI base and flaky tasks

`ci.yml` compares HEAD with the newest commit on the branch whose `ci.yml` run passed and which HEAD contains, else
the merge base with `main` (`src/ci-base.ts`, bin `ci-base --branch <name>`; `gh run list`, so the workflow has
`actions: read`). Last passing, not last run: a base on a failed run would skip the failed project's tasks.

A failed lint-to-functional step runs once more (`affected-retry`); tasks that passed come back from the local Nx
cache. A pass on the retry writes a `Flaky task` warning, a `## Flaky tasks` job summary and the `verify` text
"CI success after a retry", and the first attempt's log stays in the reports artifact
(`dist/reports/ci/affected-attempt-1.log`).

## Deploy workflow (`deploy.yml`)

`.github/workflows/deploy.yml` deploys the demo (spec 013 Phase 5, `contracts/ci-pipeline.md`). It runs on a push to
`main`, or by hand (`workflow_dispatch`) with two optional inputs: `rollback_registry`, space-separated
`<app-id>=<version>` pairs (each passed to `release-s3` as one `--registry-override`; not JSON, since Nx drops the
double quotes from a JSON argument it forwards after `--`, found in T030), and `skip_nx_cloud`, which sets `NX_NO_CLOUD=true` when the Nx Cloud free-tier credits run out. One deploy
runs at a time (`concurrency: deploy-demo`), and a running one is never cancelled. Every action is pinned to a
commit SHA, and inputs reach scripts only through `env:`.

It has two jobs:

- **`verify`** (30 minutes; permissions `contents: read`, `actions: read`): `nrwl/nx-set-shas` sets the base to the
  last commit whose deploy run passed on `main`, then `pnpm nx affected -t schema-sync lint typecheck typecheck-unit
  unit typecheck-functional functional typecheck-e2e e2e` runs, and a check fails the job if schema sync changed a
  migration or `erd.md`. It uses the `demo` environment only for the read-write Nx Cloud token. It has no `id-token`
  permission, so the job that runs the whole test suite, and every dependency the suite loads, can never get AWS
  credentials (critique R2-C19). A rollback dispatch skips it.
- **`deploy`** (60 minutes; `contents: read`, `id-token: write`, `attestations: write`): runs after a passing
  `verify`, or a skipped one on a rollback, never after a failed one. Its `demo` environment shows the live URL, read
  from the stack outputs. It signs in through OIDC to the role `capstone-demo-github-deploy`; no AWS key is stored.

The deploy job takes one of two paths:

| Step | Normal path (push, or dispatch with no `rollback_registry`) | Rollback path (`rollback_registry` set) | Uses |
|---|---|---|---|
| Setup | yes | yes | checkout, pnpm, Node.js 22, `pnpm install`, the Playwright browser |
| SBOM | yes | no | `pnpm sbom` (CycloneDX) to `dist/reports/sbom.cdx.json` |
| Attest the SBOM | only when the repo is public | no | `actions/attest-build-provenance` |
| Sign in to AWS | yes | yes | `aws-actions/configure-aws-credentials` (OIDC) |
| Guardrails | yes | no | `tools-infra:verify-guardrails` |
| Deploy the stack | yes | no | `tools-infra:deploy` (`CapstoneDemoStack`) |
| Install and seed the demo tenant | yes | no | `tools-infra:invoke-migrate` (`install`, then `seed`) |
| Read the stack outputs | yes | yes | `aws cloudformation describe-stacks`: `CdnBucketName`, `DistributionId`, `CloudFrontUrl` |
| Publish the web apps | yes | no | `tools-deploy:publish-s3 --version-suffix git-<short SHA>` |
| Release | `release-s3 --registry apps/web/ui/host/app/registry/local.json` | `release-s3 --registry-override <app>=<version>` per pair (pointer rollback) | `tools-deploy:release-s3` |
| Smoke test | yes | yes | `host-e2e:smoke` with `CLOUDFRONT_URL` from the stack outputs |
| Restore the snapshot | only after a failed smoke test, when a snapshot was saved | no | `release-s3 --restore dist/tools/deploy/previous` |
| Upload reports and SBOM | always | always | `actions/upload-artifact` |

Why some steps run on both paths: setup does, so the smoke test always has its dependencies; the stack outputs step
does, since it reads after `cdk deploy` on the normal path and before any write on a rollback. The restore runs only
when `absent.json` exists, which `release-s3` writes with every snapshot, so it never restores a snapshot that was
not taken. The attestation needs a public repository on this GitHub plan.

The `demo` environment allows only `main`, and the deploy role trusts only that environment, so `deploy.yml` runs
only from `main`, on a push or by hand for a pointer rollback; its first deploys passed in runs 43466627004 (attempt
3) and 43477875504. Before that the stacks were deployed by hand in T030 (2026-11-13, quickstart 3): the owner bootstrapped CDK, deployed both stacks,
installed and seeded the `demo` tenant and released two
versions; the live smoke test passed 5 of 5 on each, and a pointer rollback was served by the edge in 1.19 s.
Decisions: [ADR 0062](../../docs/adr/0062-aws-demo-hosting.md) (hosting),
[ADR 0064](../../docs/adr/0064-deploy-role-and-oidc-stack-protection.md) (deploy role and stack protection),
[ADR 0065](../../docs/adr/0065-github-actions-ci-and-cd.md) (CI and the deploy workflow).

## What the tests check

- **`pre-commit.unit.ts`:** runs the real hook in a temporary git repo with stub `gitleaks` and `pnpm` scripts that
  record their arguments. A missing `gitleaks` fails the commit; a finding stops it before schema sync; an unstaged
  migration or an untracked `erd.md` fails it and is named; a staged one passes. One test runs the real `gitleaks`
  (skipped when it is not installed) on a staged fake AWS key, to prove `.gitleaks.toml` keeps the default rules.
- **`github-oidc-stack.unit.ts`, `demo-stack.unit.ts`:** the synthesized templates (assertions, nothing deployed):
  the role's trust and exact actions, no SSM action; no AWS lookup at synth; the VPC, database, both functions,
  logs, alarms, CDN behaviors, Cognito, outputs and no em dash, as contract AWS 1.1 lists them.
- **`init-secrets.unit.ts`, `verify-guardrails.unit.ts`, `invoke-migrate.unit.ts`, `ci-base.unit.ts`:** the
  commands with their AWS, git and GitHub calls replaced by fakes.
- **`ci-workflow.unit.ts`:** `ci.yml` runs only when dispatched; permissions are `contents: read`,
  `statuses: write` and `actions: read`; the read-only Nx Cloud token, never the read-write one; no expression inside a `run:` script;
  30-minute timeout; every action pinned to a 40-character SHA; full-history checkout; the base from `ci-base`, not
  `nrwl/nx-set-shas` (it only knows `pull_request` and `push` runs); the one recorded retry; no `actions/cache` on `.nx/cache`; a gitleaks pin of 8.25.0 or later
  with its SHA-256; `verify` reported pending first and its result last; lint to functional, e2e and Lighthouse
  through `nx affected`; the Docker-missing check after every Docker-dependent step, only when its projects are
  affected.
- **`ci-comment-workflow.unit.ts`:** only the owner's exact `/verify` comment on a pull request dispatches `ci.yml`,
  with `actions: write` and `pull-requests: read` only, and the pull request number passed through `env:`.
- **`deploy-workflow.unit.ts`:** `deploy.yml` runs on a push to `main` and by hand with only `rollback_registry` and
  `skip_nx_cloud`; one deploy at a time, never cancelled; `contents: read` at the top; `verify` has no `id-token` and
  runs the whole gate after `nrwl/nx-set-shas` on a full history, then the migrations check; `deploy` needs `verify`,
  signs in through OIDC to the deploy role on both paths, and holds no static AWS key; every expression goes through
  `env:`; every action pinned to a SHA, no `actions/cache`; setup before any path-specific step; the SBOM attested
  only on a normal deploy of a public repository; deploy, install and seed only on the normal path; the stack outputs
  read on both paths, after `cdk deploy` and before any release; publish and release on the normal path,
  `--registry-override` pairs on the rollback path; the smoke test on both paths; the restore only after a failed smoke
  test on a normal deploy that saved a snapshot. `src/workflow.ts` reads each job's `needs` and `environment` and the
  workflow's `concurrency` for these checks.

They check structure, read with a YAML parser; whether the shell steps work is shown by a real run.

## Running CI on GitHub

CI never starts on its own. `/milestone verify <pr|branch>` (`gh workflow run ci.yml --ref <branch>`) or a
`/verify` comment from the owner on the pull request starts it; the run sets the `verify` commit status on the
commit it tested. From spec 013's merge on, the no-bypass ruleset `Require CI on main` requires it and Greptile's
`Greptile Review` check, so nothing merges without both ([ADR 0065](../../docs/adr/0065-github-actions-ci-and-cd.md); spec 013 Phase 3 plan, `06-claude.md`
A1 and A4).

## Tests

```bash
pnpm nx run tools-infra:lint
pnpm nx run tools-infra:typecheck
pnpm nx run tools-infra:unit
pnpm nx run tools-infra:synth
```

## Competencies

Rows in [docs/competencies.md](../../docs/competencies.md); diagrams: the one above and the overview in that file;
decisions: ADRs [0062](../../docs/adr/0062-aws-demo-hosting.md),
[0064](../../docs/adr/0064-deploy-role-and-oidc-stack-protection.md) and
[0065](../../docs/adr/0065-github-actions-ci-and-cd.md).

- Implemented:
  - Tests for the pre-commit hook (in a temporary git repo) and the CI workflows (parsed YAML): Built.
  - Secret scanning before commit (gitleaks, staged changes) with an allowlist for content digests: Built.
  - Infrastructure as code: the two CDK stacks in TypeScript, tested by synthesized-template assertions: Built
    (spec 013 Phase 4); deployed to `us-east-1` in T030 (2026-11-13), the OIDC stack with termination protection and
    its `Deny Update:*` policy.
  - CI base from the last passing run, and one recorded retry of a flaky task: Built (spec 013 Phase 4); the PR
    gate's proving run 43370705839 passed.
  - The deploy workflow (`deploy.yml`) written, with its safety properties tested on the parsed YAML: Built (spec 013
    Phase 5); every step it runs was run by hand against AWS in T030.
  - PR gate on GitHub, started by hand, reported as a required `verify` commit status: Built (spec 013); required by
    the `Require CI on main` ruleset since spec 013's merge.
  - Least-privilege CI token, pinned actions (asserted by these tests): Built (spec 013); in use since deploy run
    43466627004.
  - Deploy from GitHub Actions through OIDC (`deploy.yml`), with its smoke test and automatic restore: Built (spec
    013); runs 43466627004 (attempt 3) and 43477875504 passed, smoke test included; the restore has not had to run
    yet.
- Planned:
  - A `deploy-oidc` check that the role's trusted subject still matches what GitHub sends: Backlog (#186).
  - Skip the deploy on documentation-only pushes: Backlog (#190).

## Terms

- **Stub:** a stand-in script for a real command that records how it was called and exits with a set code.
- **Synth:** CDK turning the TypeScript stacks into CloudFormation templates and code zips, without deploying.
- **Assertions test:** a unit test that synthesizes a stack and checks the template (`aws-cdk-lib/assertions`).
- **Stack policy:** a CloudFormation document saying which updates a stack's resources may receive.
- **Egress-only internet gateway:** a VPC gateway that lets IPv6 traffic out and none in, at no hourly charge.
- **CI base:** the commit `nx affected` compares HEAD with; everything changed since it is tested.
- **Flaky task:** a task that fails and then passes on the same commit.
- **Job summary, annotation:** Markdown a step adds to the run's page, and a warning or error line shown there.
- **Path (deploy job):** the set of steps one run takes: the normal path deploys and releases, the rollback path only
  repoints `registry.json`.
- **Tools project, gitleaks, gitleaks allowlist, commit status, PR gate, required status check, ruleset, SHA pinning,
  `workflow_dispatch`, affected, CDK, OIDC, OAC, LWA, EGW, SSM Parameter Store, termination protection:** see [docs/glossary.md](../../docs/glossary.md).
- **Deploy workflow, GitHub Environment, artifact attestation, SBOM, `nrwl/nx-set-shas`, stack outputs, smoke test,
  pre-release snapshot, pointer rollback:** see [docs/glossary.md](../../docs/glossary.md).
