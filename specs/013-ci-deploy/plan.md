# Implementation Plan: GitHub Actions CI and AWS Demo Deployment

**Branch**: `013-ci-deploy` | **Date**: 2026-11-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/013-ci-deploy/spec.md`, research decisions and contention proofs in `/specs/013-ci-deploy/research.md` and `/specs/013-ci-deploy/reviews/round-1-revision-contentions-gemini.md`, and GitHub issues #18, #80, #108, #115, #150.

## Terms

See [docs/glossary.md](../../docs/glossary.md) for repo-wide definitions (`ADR`, `Affected`, `AWS_LAMBDA_EXEC_WRAPPER`, `Bitwarden / bws`, `Break-glass item`, `CDK`, `CDK bootstrap roles`, `CloudFront`, `Dynamic reference`, `Dual-stack`, `Egress-only internet gateway`, `Interface VPC endpoint`, `Lambda`, `Lambda Function URL`, `Lambda Web Adapter (LWA)`, `NAT gateway`, `nrwl/nx-set-shas`, `Nx Cloud remote cache`, `OAC (Origin Access Control)`, `OIDC (OpenID Connect)`, `OpenTelemetry (OTel)`, `OTLP`, `RDS`, `Registry (registry.json)`, `Reserved concurrency`, `RLS`, `schema-sync`, `SecureString`, `SSM Parameter Store`, `Stack policy`, `Termination protection`, `Trace / Span / Trace ID`, `Transaction Search`, `VPC`, `X-Ray`, `Commit status`, `Required status check`, `Ruleset`, `gitleaks allowlist`, `workflow_dispatch`, `Artifact attestation`, `GitHub Environment`, `Pointer rollback`, `Smoke test`, `Stack outputs`). Plan-specific terms:

- **PR gate (`ci.yml`)**: The GitHub Actions workflow run by hand (`workflow_dispatch`: `/milestone verify` or the owner's `/verify` pull request comment through `ci-comment.yml`) once a pull request into `main` is ready to merge. With a read-only Nx Cloud token it picks the CI base, then runs secret scanning (`gitleaks` over the branch's commits), `schema-sync`, lint, typecheck, unit, functional (retried once on failure), impacted e2e, Lighthouse CI, CycloneDX SBOM generation, and the Docker-stopped `#80` check when it applies, and reports the `verify` commit status.
- **CI base**: The commit `nx affected` compares HEAD with (`NX_BASE`), picked by the `ci-base` bin in `tools-infra`: the newest commit on the branch whose `ci.yml` run passed and which is an ancestor of HEAD, else `git merge-base origin/main HEAD`.
- **Task-level retry**: Running the same `nx affected` command once more after a failure; tasks that passed come back from the local Nx cache, so only failed tasks run again. A task that fails and then passes on the same commit is a **flaky task**.
- **Pre-release snapshot**: Copies of the live `/registry.json` and `/capstone/index.html` that `release-s3` saves before it writes, so a rollback (`release-s3 --restore`) puts back both.
- **Harness**: A hosted CI/CD platform (developer.harness.io) evaluated as an alternative to GitHub Actions for flaky-test handling and rejected ([research.md](./research.md) R7).
- **Deploy workflow (`deploy.yml`)**: The GitHub Actions workflow that runs on pushes to `main` (and `workflow_dispatch` for rollback) inside the `demo` GitHub Environment, in two jobs: `verify` runs `pnpm nx affected` verification with the read-write Nx Cloud token and holds no `id-token`; `deploy` then assumes the AWS OIDC role to deploy `CapstoneDemoStack` (`tools-infra`), invoke `platform-db-migrate-app` (`install` and `seed`), publish and release immutable web bundles (`tools-deploy`) to S3/CloudFront, and run a live Playwright smoke test, restoring the pre-release snapshot on failure. A restore or pointer rollback moves only the web pointers (`registry.json` and `/capstone/index.html`); the chat API Lambda, the migration Lambda and database changes stay, and undoing them needs a revert commit on `main`, which redeploys (critique R3-C31).
- **Internet gateway**: The VPC part that lets traffic in from and out to the public internet. The demo VPC has none (`createInternetGateway: false`); its egress-only internet gateway lets IPv6 traffic out and nothing in.
- **Revert commit**: A new commit on `main` that undoes an earlier one; merging it redeploys the stack and apps without that change.
- **CDK telemetry**: Usage data the CDK CLI sends to AWS (`"cli-telemetry": false` in `cdk.json` turns it off) and the library version record CDK adds to each template (`--no-version-reporting`); `--no-notices` stops the CLI from fetching and printing AWS notices.
- **CDK context file (`cdk.context.json`)**: The file where the CDK CLI keeps values it looked up in the account (such as zone names); the CDK guide says to commit it so every synth uses the same values.
- **`exactOptionalPropertyTypes`**: A TypeScript compiler option, not part of `strict`, that refuses `undefined` as an explicit value for an optional property.
- **Same-origin CloudFront gateway**: A single Amazon CloudFront distribution that serves the web host (`/capstone/*`), immutable remote micro-frontend bundles (`/<app-id>/<version>/*`), `/registry.json`, and the chat API (`/api/chat/*` -> `platform-chat-app` Lambda Function URL via CloudFront OAC with `/api/chat` stripped by LWA (`AWS_LWA_REMOVE_BASE_PATH=/api/chat`, Phase 4 plan P9) and `x-amz-content-sha256` sent on browser `POST` requests).
- **Cold-start secret materialization (`materializeSsmSecrets`)**: The helper in `libs/platform/shared/postgres/src/materialize-ssm-secrets.ts` that fetches the function's role-allowed `SecureString` parameters from AWS Systems Manager Parameter Store (`/capstone/demo/secrets/admin` and `/capstone/demo/secrets/demo/<login>` per ADR 0057) over dual-stack IPv6 (`useDualstackEndpoint: true`), writes them to `/tmp/secrets` (directory mode `0700`, file mode `0600`), and sets `SECRETS_DIR=/tmp/secrets` (ADR 0043, Principle II).

## Summary

Deliver the automated GitHub Actions verification pipeline (`ci.yml`), pre-commit hook (`.githooks/pre-commit` for `gitleaks` and `#108` `schema-sync`), and AWS live demo deployment (`deploy.yml` + `tools-infra` CDK stacks) for the Capstone v1 walking skeleton (`commit -> verify -> publish -> running app`):

1. **Pre-commit & Test Tooling Foundations**:
   - Configure `.githooks/pre-commit` via `"prepare": "git config core.hooksPath .githooks || true"` in the root `package.json` to block commits with staged secrets (`gitleaks`) or any unstaged/untracked `schema-sync` artifacts (`#108`).
   - Replace fragile error-text matching with `getContainerRuntimeClient()` from `testcontainers` in `tools-test-common/src/docker.ts` (`#80`), stop overwriting `tools-test-isolated`'s browser `junit.xml` by writing Node functional results to `junit-node.xml` (`#18` comment 2), and wire `nx.implicitDependencies` into all e2e projects (including `chat-app` in `host-e2e`) and workspace generator templates (`#127`).
2. **Database, Secrets Materialization, & Observability Foundations**:
   - Fix `bootstrapTenant` (`libs/platform/shared/postgres/src/bootstrap.ts`) to run `GRANT <tenant>_migrator TO current_user WITH INHERIT FALSE, SET TRUE` before `CREATE SCHEMA sys AUTHORIZATION <tenant>_migrator` so tenant creation succeeds under Amazon RDS's non-superuser `rds_superuser` on PostgreSQL 17, keep the connection URL's query in `libs/platform/shared/postgres` so RDS TLS is set in the URL (`?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert.pem`, read by `pg`; no `PGSSLROOTCERT` variable, Phase 2 plan P4), and implement `materializeSsmSecrets()` in `libs/platform/shared/postgres/src/materialize-ssm-secrets.ts` (zero code from `tools/*` in runtime bundles).
   - Add repeatable `seed` and `reset` commands to `platform-db-migrate-app` (shared by local `db.sh` and AWS Lambda `lambda-handler.ts`) so sample expenses are seeded idempotently with full audit context (`Principle VI`).
   - Add manual OpenTelemetry spans through `platform-shared-tracing` (`inSpan`, the one entry point to `@opentelemetry/api`) across `platform-shared-logging` (`traceId` and `spanId` on every JSON log line), `platform-shared-postgres` (`db.query`, `db.transaction`), `ollama-lib` (`gen_ai.chat`), `platform-db-migrate-app`, and `platform-chat-app` (`http.server` + `POST /traces` same-origin browser span relay with 60 req/min rate limit and `capstone.source = "browser-untrusted"`), exported by `platform-shared-telemetry` (`startTracing`, `SigV4OtlpTraceExporter`) as OTLP `http/protobuf` signed with SigV4 to AWS X-Ray / CloudWatch Transaction Search from the chat API; the migration Lambda sets no traces endpoint (Phase 4 plan P4).
3. **GitHub Actions CI & AWS CDK Deployment**:
   - Build `tools/infra` (`tools-infra`) in TypeScript with AWS CDK v2 targeting account `<aws-account-id>` (`us-east-1`): `CapstoneGithubOidcStack` (GitHub OIDC provider and `capstone-demo-github-deploy` role, protected by `terminationProtection: true` in CDK `StackProps` and a CloudFormation stack policy denying `Update:*` applied by the owner via `aws cloudformation set-stack-policy` in `tools-infra:deploy-oidc`), local-only `tools-infra:init-secrets` (creating `/capstone/demo/secrets/admin` and `/capstone/demo/secrets/demo/<login>` derived from `orderDomains([iamDomain, finDomain])` per ADR 0057), and `CapstoneDemoStack` (2-AZ Dual-Stack VPC with free IPv6 EGW, private Single-AZ RDS PostgreSQL 17 `db.t4g.micro`, `CapstoneMigrateLambda` inside the VPC, `CapstoneChatLambda` outside the VPC in Spec 013 with Function URL `RESPONSE_STREAM` + `AWS_IAM` + LWA `AWS_LAMBDA_EXEC_WRAPPER=/opt/bootstrap` + `AWS_LWA_REMOVE_BASE_PATH=/api/chat`, private S3 + CloudFront OAC + the `/capstone*` rewrite CloudFront Function, Cognito demo User Pool, 2-year CloudWatch Log Groups, and Lambda error alarms).
   - Extend `tools-deploy` (`publish-s3` uploading only versioned keys `<app-id>/<version>-<suffix>/`, the host's page included, and `release-s3` saving the pre-release snapshot, copying the host page to `/capstone/index.html`, uploading `/registry.json`, invalidating both and polling; `--restore` puts a snapshot back) and `.github/workflows/deploy.yml` to verify on `main`, deploy via OIDC, run `host-e2e:smoke`, and restore the snapshot on smoke failure (critique R2-C17).
   - In `ci.yml` (owner-added, #173): the CI base from the last passing run on the branch (`ci-base` bin in `tools-infra`, Phase 4 plan P2) and a task-level retry of the lint-to-functional step that records flaky tasks (Phase 4 plan P3).

## Technical Context

**Language/Version**: TypeScript 5.9 (ESM, strict), Node 22 (`nodejs22.x` on AWS Lambda `arm64`), pnpm 12.10.1 (`packageManager` in root `package.json`), POSIX `sh` (`.githooks/pre-commit`, `apps/platform/chat/app/run.sh`).

**Primary Dependencies**:
- Infrastructure (`tools-infra`): `aws-cdk-lib` 2.276.0, `constructs` 10.8.1, `aws-cdk` 2.1148.1, `@aws-sdk/client-ssm`, `@aws-sdk/client-budgets`, `@aws-sdk/client-cost-explorer`, `@aws-sdk/client-lambda` (3.1166.0), `yaml` (workflow tests)
- Deploy (`tools-deploy`): `@aws-sdk/client-s3`, `@aws-sdk/client-cloudfront` (3.1166.0)
- Postgres SSM materialization (`platform-shared-postgres`): `@aws-sdk/client-ssm` 3.1166.0
- Testing & Vitals (`tools-test-common`, `tools-test-e2e`): `testcontainers` (`12.2.1`), `@lhci/cli` (`0.16.0`)
- Observability: `platform-shared-tracing` (`@opentelemetry/api` 1.10.0) for spans in `platform-shared-logging`, `platform-shared-postgres`, `ollama-lib`, `platform-chat-app` and `platform-db-migrate-app`; `platform-shared-telemetry` (`@opentelemetry/sdk-trace`, `@opentelemetry/core`, `@opentelemetry/resources`, `@opentelemetry/context-async-hooks` 3.1.1, `@opentelemetry/otlp-transformer` 0.301.1, `@smithy/signature-v4` 5.7.5, `@smithy/core` 3.40.0, `@aws-sdk/credential-provider-node` 3.972.96) for export, used by the two apps

**Storage**: Amazon RDS for PostgreSQL 17 (`db.t4g.micro`, Single-AZ `multiAz: false`, 20 GB `gp3`, encrypted at rest, 2-AZ `PRIVATE_ISOLATED` subnet group, `deletionProtection: true`, `RemovalPolicy.RETAIN`, 7-day backups) for tenant data; private Amazon S3 bucket behind CloudFront OAC for immutable web bundles and `registry.json`; AWS Systems Manager Parameter Store (`SecureString`) materialized into `/tmp/secrets` on Lambda cold start; Bitwarden (`bws`) for local developer tokens and break-glass items only (zero repo code reads Bitwarden).

**Testing**: Vitest (`tools-test-isolated` unit and functional suites, including `aws-cdk-lib/assertions` and workflow/hook tests in `tools-infra`, plus non-superuser `bootstrapTenant` functional tests against Testcontainers PostgreSQL 17), Node built-in test runner (`node --test` for `tools-test-common`), Playwright + axe-core + Lighthouse CI (`tools-test-e2e` for local e2e and live post-deploy smoke verification).

**Target Platform**: GitHub Actions (`ubuntu-latest` for CI and deploy runners) and Amazon Web Services (`us-east-1`, account `<aws-account-id>`).

**Project Type**: Nx monorepo tooling (`tools/infra`, `tools/deploy`, `tools/test/*`, `tools/workspace-generators`), shared platform/model libraries (`libs/platform/shared/{postgres,logging,tracing,telemetry}`, `libs/ollama`), platform applications (`apps/platform/{db-migrate,chat}/app`), and GitHub Actions workflows (`.github/workflows/{ci,deploy}.yml`).

**Performance Goals**:
- Core Web Vitals lab gate (Lighthouse CI on `/capstone` and `/capstone/chat`, 3 desktop runs median): Accessibility score `= 1.0` (`error`), CLS `< 0.1` (`error`), LCP `< 2500 ms` (`warn`), TBT `< 200 ms` (`warn`).
- Registry pointer rollback on CloudFront + S3 completes and serves the target bundle version within 60 seconds (`Cache-Control: public, max-age=0, must-revalidate` + CloudFront invalidation polling).

**Constraints**:
- Fixed AWS monthly cost within ~$20/month ceiling (~$13.82/mo list price in Spec 013, $0.00/mo during the $100 starting credits; zero NAT Gateway via 2-AZ Dual-Stack IPv6 EGW and `CapstoneChatLambda` outside VPC in Spec 013).
- Zero long-lived AWS credentials in GitHub (OIDC role assumption only, scoped to `repo:jbarker4682/capstone:environment:demo`).
- No AWS resource names or descriptions may contain em dashes; use hyphens (`-`) only.
- Secrets read exclusively from files under `SECRETS_DIR` (`0600`) at runtime (ADR 0043, ADR 0057); zero runtime code from `tools/*` (Principle II).

**Scale/Scope**: 1 new tooling project (`tools-infra`), 2 GitHub Actions workflows (`ci.yml`, `deploy.yml`), 1 Git hook (`.githooks/pre-commit`), 2 new shared libraries (`platform-shared-tracing`, `platform-shared-telemetry`), targeted enhancements across 11 existing projects (`tools-build`, `tools-deploy`, `tools-test-common`, `tools-test-isolated`, `tools-test-e2e`, `tools-workspace-generators`, `platform-shared-postgres`, `platform-shared-logging`, `ollama-lib`, `platform-db-migrate-app`, `platform-chat-app`), 4 e2e `package.json` implicit dependency declarations, and ADRs `0062`–`0065` (after PR #157's ADRs `0058`–`0059`, #161's `0060` and #174's `0061`, plus updates to `0023`, `0043`, `0057`).

## Constitution Check

*GATE: Verified against Capstone Constitution v2.7.0 (ratified 2026-10-14, amended 2026-11-10).*

- **Principle I (Monorepo Discipline)**: PASS.
  - `tools/infra` (`tools-infra`) lives under `tools/*` with tags `scope:tooling`, `type:tool`, `runtime:node`.
  - All targets are inferred from `package.json` scripts; zero Nx plugins or executors are used in CI or local scripts.
  - Adding `nx.implicitDependencies` to e2e projects keeps the project graph and `nx affected` accurate (#127).
- **Principle II (Tooling Through Tool Projects)**: PASS.
  - Root `package.json` keeps only `nx` and `typescript` as dependencies; `.githooks/pre-commit` uses native Git `core.hooksPath` in `"prepare"` with zero root packages.
  - Cold-start secret materialization (`materializeSsmSecrets()`) lives in `libs/platform/shared/postgres/src/materialize-ssm-secrets.ts`, **not** in `tools/infra`, so zero code from `tools/*` ships in application runtime bundles (`R1-C1`, `R1-C18`, `R1-C28`).
  - All test, Lighthouse, and SBOM reports write to `dist/reports/…`.
- **Principle III (Test-Backed Changes)**: PASS.
  - `tools-infra` CDK stacks, `.github/workflows/{ci,deploy}.yml`, and `.githooks/pre-commit` are verified with unit/functional tests in `tools/infra/src/tests/`.
  - `bootstrapTenant` non-superuser `SET` grant is verified with a functional test connecting as a `NOSUPERUSER CREATEDB CREATEROLE` role on PostgreSQL 17.
  - `platform-db-migrate-app` `seed` and `reset` are verified with functional tests asserting idempotency and `fin.expense_changes` audit records.
  - Manual OTel spans, `platform-shared-logging` `traceId`/`spanId` enrichment, and `platform-chat-app` `POST /traces` relay are verified with unit and e2e tests.
  - Docker-missing check (`#80`) is tested both in unit tests and in a real Docker-stopped CI step.
- **Principle IV (Strict, Minimal TypeScript)**: PASS.
  - All new tooling and application code uses strict TypeScript, ESM, named exports, and `zod` narrowing at boundaries.
- **Principle V (Accessible UI & Bounded AI Integration)**: PASS.
  - Constitution v2.7.0 explicitly permits sending task hashes/artifacts to Nx Cloud (`nx.json`) and deploying infrastructure, bundles, schemas, demo data, logs, and traces to the owner's AWS account (`<aws-account-id>`).
  - Browser `/api/chat/traces` relay is protected by CloudFront OAC (`AWS_IAM` + `x-amz-content-sha256`), a 60 req/min rate limiter, a 64 KB size cap, a strict `zod` schema, and `capstone.source = "browser-untrusted"` attribution.
- **Principle VI (Auditable by Default)**: PASS.
  - `seed` and `reset` in `platform-db-migrate-app` never hard-delete or truncate; `reset` soft-deletes existing rows (`UPDATE fin.expenses SET deleted_at = ...`) inside a transaction with `ctx.user_id`, `ctx.app_id`, `ctx.app_version`, and `ctx.trace_id`, writing append-only change records in `fin.expense_changes`.
  - CloudWatch Log Groups use `RetentionDays.TWO_YEARS` (731 days) with `RemovalPolicy.RETAIN`, and RDS uses `deletionProtection: true`, `RemovalPolicy.RETAIN`, and 7-day backups (`R1-C10`, `R1-C33`).
  - `platform-shared-logging` includes the request's 32-hex W3C `traceId` on every JSON log line so CloudWatch logs, X-Ray traces, and PostgreSQL `ctx.trace_id` rows join directly.

## Approval items (ask-first, AGENTS.md §4)

Implementing Phases 1–5 touches the following ask-first surfaces (synopses in [research.md](./research.md) R5–R11; owner approval of this plan authorizes them for the milestone phases):

1. **`pnpm-workspace.yaml` catalog additions & `package.json` dependencies**:
   - `aws-cdk-lib: 2.276.0`, `constructs: 10.8.1`, `aws-cdk: 2.1148.1`, `@aws-sdk/client-ssm: 3.1166.0`, `@aws-sdk/client-budgets: 3.1166.0`, `@aws-sdk/client-cost-explorer: 3.1166.0`, `@aws-sdk/client-lambda: 3.1166.0` (in `tools/infra/package.json`, Phase 4 plan P11; the clients match the catalog's `client-ssm`, so one `@smithy` set is installed)
   - `@aws-sdk/client-ssm: 3.1166.0` (in `libs/platform/shared/postgres/package.json` for `materializeSsmSecrets()`, `C8`)
   - `@aws-sdk/client-s3: 3.1166.0`, `@aws-sdk/client-cloudfront: 3.1166.0` (in `tools/deploy/package.json`)
   - `testcontainers: 12.2.1` (the version `@testcontainers/postgresql` depends on, so one copy is installed; in the catalog and `tools/test/common/package.json` for `#80`)
   - `@lhci/cli: 0.16.0` (in `tools/test/e2e/package.json`)
   - `@opentelemetry/api: 1.10.0` (in `libs/platform/shared/tracing/package.json` only; `platform-shared-logging`, `platform-shared-postgres`, `ollama-lib`, `platform-chat-app` and `platform-db-migrate-app` make spans through `platform-shared-tracing`)
   - `@opentelemetry/sdk-trace: 3.1.1`, `@opentelemetry/core: 3.1.1`, `@opentelemetry/resources: 3.1.1`, `@opentelemetry/context-async-hooks: 3.1.1`, `@opentelemetry/otlp-transformer: 0.301.1`, `@smithy/signature-v4: 5.7.5`, `@smithy/core: 3.40.0` (`HttpRequest`, `Hash`), `@aws-sdk/credential-provider-node: 3.972.96` (in `libs/platform/shared/telemetry/package.json` for programmatic SigV4 OTLP `http/protobuf` export to X-Ray, bundled into each app's `main.js` per `D2`; `sdk-trace` replaces the deprecated `sdk-trace-base`, and `@smithy/core` replaces the deprecated `@smithy/protocol-http` and `@aws-crypto/sha256-js`, Phase 2 plan P1)
2. **New tooling project**: `tools/infra` (`tools-infra`, generated via `tools-workspace-generators:create-tooling-project`).
3. **CI & Git hook files**: `.github/workflows/ci.yml`, `.github/workflows/ci-comment.yml`, `.github/workflows/deploy.yml`, `.githooks/pre-commit`, `.gitleaks.toml`, `.gitleaksignore`, and adding `"prepare": "git config core.hooksPath .githooks || true"` to root `package.json` scripts (no root dependencies added).
4. **Tooling & library public interfaces**:
   - `tools-test-common/docker`: export `ensureDockerRunning()` calling `getContainerRuntimeClient()` (#80).
   - `tools-test-isolated`: change `vitest.functional.node.config.ts` JUnit output to `junit-node.xml` (#18 comment 2).
   - `tools-test-e2e`: export `e2e-lhci` bin for Lighthouse CI Core Web Vitals assertions; `createE2EConfig` gains `target?: 'e2e' | 'smoke'` (reports under `dist/reports/<projectRoot>/smoke`) and `baseURL?: string` on the form with no web server or CDN (Phase 5 plan P6).
   - `tools-test-common/reports`: `TestTarget` gains `'smoke'` (Phase 5 plan P6).
   - `tools-deploy`: add S3 + CloudFront bins (`publish-s3`, `release-s3`) alongside local filesystem `publish` and `release`.
   - `tools-build`: a node `entries` option (`Record<string, string>`, output `<name>.js`), so `platform-db-migrate-app` builds `main.js` and `lambda-handler.js` (Phase 4 plan P6).
   - `tools-infra`: bins `ci-base`, `init-secrets`, `verify-guardrails`, `invoke-migrate`, `stack-policy` (prints the OIDC stack policy `deploy-oidc` applies) and targets `synth`, `deploy`, `deploy-oidc`, `bootstrap`, `init-secrets`, `verify-guardrails`, `invoke-migrate`.
   - `platform-shared-postgres`: export `materializeSsmSecrets()` and keep the connection URL's query (`sslmode`, `sslrootcert`) for RDS TLS verification.
   - `platform-shared-logging`: automatically include `traceId` (and `spanId` when an OTel span is active) from `platform-shared-tracing` (`activeTraceIds()`) / `withRequestContext`.
5. **Project graph `nx.implicitDependencies`**: add `implicitDependencies` to `apps/web/ui/host/e2e/package.json` (`["host-app", "chat-app", "design-system-sample-app", "platform-chat-app"]`; `platform-chat-app` added in Phase 3 because `lhci` starts it, Phase 3 plan A2), `apps/web/ui/chat/e2e/package.json` (`["chat-app", "host-app", "platform-chat-app"]`), `apps/platform/chat/e2e/package.json` (`["platform-chat-app"]`), `apps/platform/db-migrate/e2e/package.json` (`["platform-db-migrate-app"]`), and the `create-web-app` / `create-platform-app` generator templates in `tools-workspace-generators`.

*Note on `nx.json`*: `nxCloudId: "6ad66a1b5f254f390fe68b15"` in `nx.json` already matches the claimed `"capstone"` Nx Cloud workspace, so `nx.json` requires **no edits**.

## Architecture & Pipeline Diagrams

### 1. Pre-Commit, CI PR Gate (`ci.yml`), and OIDC Deploy (`deploy.yml`) Flow

```mermaid
flowchart TD
  subgraph Local["Developer Workstation"]
    Commit["git commit"] --> Hook[".githooks/pre-commit"]
    Hook --> GitleaksLocal["gitleaks git --pre-commit --staged --redact"]
    Hook --> SchemaSyncLocal["pnpm nx affected -t schema-sync --uncommitted<br/>(iam-data, fin-data -> fail on any unstaged/untracked migrations/** or erd.md)"]
  end

  subgraph PRGate["GitHub Actions: ci.yml (workflow_dispatch: /milestone verify or an owner's /verify comment via ci-comment.yml)"]
    PR["Pull Request ready to merge"] --> Pending["verify commit status: pending"]
    Pending --> CIBase["tools-infra ci-base<br/>(NX_BASE: newest passing ci.yml run on the branch that is an ancestor of HEAD,<br/>else merge base with main)"]
    CIBase --> GitleaksCI["Checksum-verified gitleaks v8.30.1<br/>gitleaks git --redact --verbose over NX_BASE..NX_HEAD"]
    GitleaksCI --> Verify["Nx affected (NX_CLOUD_ACCESS_TOKEN_READ_ONLY)<br/>schema-sync, lint, typecheck, unit, functional<br/>(one retry on failure; a pass on retry is a flaky task)"]
    Verify --> E2E["Impacted e2e & nx affected -t lhci<br/>(tools-test-e2e: build/serve test CDN + 3x Lighthouse CI)"]
    E2E --> SBOM["pnpm sbom --sbom-format cyclonedx --prod<br/>-> dist/reports/sbom.cdx.json"]
    SBOM --> DockerStop["When Docker-backed projects are affected:<br/>stop Docker -> platform-shared-postgres:functional<br/>Assert DOCKER_MISSING (#80, tools-test-common)"]
    DockerStop --> Artifacts["Upload dist/reports/**<br/>(junit.xml, junit-node.xml, html, lhci, sbom.cdx.json)"]
    Artifacts --> Final["verify commit status: final state"]
  end

  subgraph Deploy["GitHub Actions: deploy.yml (push -> main, env: demo)"]
    Merge["Merge to main"] --> VerifyJob["verify job (no id-token, no AWS)<br/>nrwl/nx-set-shas + nx affected gate<br/>(NX_CLOUD_ACCESS_TOKEN_READ_WRITE)"]
    VerifyJob --> SBOMAttest["deploy job: CycloneDX SBOM<br/>+ provenance attestation (public repo only)"]
    SBOMAttest --> OIDC["Assume capstone-demo-github-deploy via GitHub OIDC"]
    OIDC --> Guardrails["tools-infra:verify-guardrails<br/>($20 budget, $5 anomaly alert subscription)"]
    Guardrails --> CDK["tools-infra:deploy<br/>(cdk deploy CapstoneDemoStack)"]
    CDK --> Migrate["tools-infra:invoke-migrate<br/>(install + repeatable seed on RDS PG 17)"]
    Migrate --> Outputs["Read stack outputs<br/>(bucket, distribution id, CloudFront URL)"]
    Outputs --> PublishS3["tools-deploy:publish-s3 & release-s3<br/>(versioned S3 keys; release: snapshot,<br/>/capstone/index.html + /registry.json, invalidation)"]
    PublishS3 --> Smoke["host-e2e:smoke<br/>(/capstone, /capstone/chat, /api/chat/health, POST /api/chat/traces)"]
    Smoke -->|"On failure, only with a snapshot"| AutoRollback["release-s3 --restore of the pre-release snapshot<br/>(web pointers only; Lambdas and database stay)"]
    Rollback["workflow_dispatch: rollback_registry<br/>(verify job skipped)"] --> RollbackOIDC["Assume the deploy role via GitHub OIDC"]
    RollbackOIDC --> RollbackOutputs["Read stack outputs"]
    RollbackOutputs --> ReleasePrev["tools-deploy:release-s3 --registry-override app=version<br/>(registry.json pointer + invalidation)"]
    ReleasePrev --> Smoke
  end
```

### 2. AWS Live Demo Runtime & Network Architecture (`<aws-account-id>`, `us-east-1`)

```mermaid
flowchart LR
  Visitor["Browser Visitor<br/>(fetch keepalive + x-amz-content-sha256)"]

  subgraph Edge["Amazon CloudFront (Same-Origin Gateway)"]
    CF["CloudFront Distribution<br/>(HTTPS, OAC)"]
    CFFnSPA["CloudFront Function (viewer-request)<br/>Rewrite /capstone/* -> /capstone/index.html"]
  end

  subgraph Static["Amazon S3 (Private, OAC)"]
    S3["S3 Bucket: capstone-demo-cdn<br/>/capstone/index.html (max-age=0, must-revalidate; copied by release-s3)<br/>/registry.json (max-age=0, must-revalidate)<br/>/<app-id>/<version>-git-<sha>/* (immutable; host page at host-app/<version>-git-<sha>/index.html)"]
  end

  subgraph Auth["Amazon Cognito"]
    Cognito["Cognito User Pool & Client<br/>(Demo Users for #122)"]
  end

  subgraph PublicLambda["AWS Lambda (Outside VPC in Spec 013)"]
    ChatLambda["CapstoneChatLambda: platform-chat-app<br/>(nodejs22.x arm64, Function URL RESPONSE_STREAM + AWS_IAM)<br/>LWA :30 (/opt/bootstrap -> run.sh -> node main.js;<br/>AWS_LWA_REMOVE_BASE_PATH=/api/chat)"]
  end

  subgraph VPC["2-AZ Dual-Stack VPC (maxAzs: 2, natGateways: 0, no internet gateway, IPv4 + IPv6)"]
    subgraph PrivSub["Private Dual-Stack Subnets (::/0 -> Free EGW)"]
      MigrateLambda["CapstoneMigrateLambda: platform-db-migrate-app<br/>(nodejs22.x arm64, lambda-handler.js)<br/>materializeSsmSecrets() -> /tmp/secrets<br/>(install, seed, reset)"]
    end
    subgraph IsoSub["2-AZ Isolated Subnets (RDS DBSubnetGroup, No Internet Route)"]
      RDS[("Amazon RDS PostgreSQL 17<br/>(db.t4g.micro Single-AZ, 20 GB gp3, force_ssl=1)<br/>rds_superuser -> demo tenant + RLS")]
    end
    EGW["Egress-Only Internet Gateway<br/>(IPv6 Outbound, $0/mo)"]
  end

  subgraph AWSServices["AWS Public Control Plane"]
    SSM["SSM Parameter Store (SecureString)<br/>/capstone/demo/secrets/admin<br/>/capstone/demo/secrets/demo/<login><br/>(ssm.us-east-1.api.aws Dual-Stack)"]
    Obs["AWS X-Ray OTLP & CloudWatch Transaction Search<br/>(aws/spans + 2-year Log Groups)"]
  end

  Visitor -->|"GET /capstone/*, /registry.json, /<app>/<ver>/*"| CF
  Visitor -->|"GET/POST /api/chat/* (+ x-amz-content-sha256)"| CF
  CF --> CFFnSPA --> S3
  CF -->|"/api/chat/*: SigV4 OAC (AWS_IAM, RESPONSE_STREAM)"| ChatLambda
  MigrateLambda -->|"TCP 5432 TLS (admin / demo_migrator / demo_fin_writer)"| RDS
  MigrateLambda -->|"IPv6 via EGW (useDualstackEndpoint)"| EGW --> SSM
  ChatLambda -->|"SigV4 OTLP/protobuf HTTPS & JSON logs"| Obs
  MigrateLambda -->|"Structured JSON logs with traceId + Lambda active tracing<br/>(no OTLP export: X-Ray has no dual-stack endpoint)"| Obs
```

## Project Structure

### Documentation (this feature)

```text
specs/013-ci-deploy/
├── handoff.md                     # Session hand-off and owner decisions
├── spec.md                        # Feature specification (US1-US3, FR-001 to FR-019, SC-001 to SC-007)
├── research.md                    # Research & dependency synopses (R1-R11)
├── plan.md                        # This file (/speckit-plan output)
├── quickstart.md                  # End-to-end verification & bootstrap guide
├── reviews/
│   └── round-1-revision-contentions-gemini.md # Contention proofs & outcomes (C0-C8, D1-D6)
├── contracts/
│   ├── ci-pipeline.md             # GitHub Actions workflows, secrets, tokens, artifacts, ruleset checks
│   └── aws-infra-and-cli.md       # CDK resources, S3/CF gateway, /tmp/secrets, seed/reset CLI, OTel & /traces
└── tasks.md                       # Ordered implementation tasks (/speckit-tasks output)
```

### Source Code (repository root)

```text
.github/
└── workflows/
    ├── ci.yml                                             # PR gate workflow, dispatched by hand (US1)
    ├── ci-comment.yml                                     # Owner's /verify pull request comment dispatches ci.yml (US1)
    └── deploy.yml                                         # Main OIDC deploy, smoke test, & rollback workflow (US2, US3)

.githooks/
└── pre-commit                                             # gitleaks staged scan + nx affected -t schema-sync (#108)

.gitleaks.toml                                             # Default rules + [[allowlists]] for digests (Phase 3 plan P2)
.gitleaksignore                                            # One fingerprint: a fixed test value

tools/
├── infra/                                                 # NEW project: tools-infra (scope:tooling type:tool runtime:node)
│   ├── package.json                                       # cdk scripts pass --no-version-reporting --no-notices (CDK telemetry off)
│   ├── tsconfig.json                                      # exactOptionalPropertyTypes off here only: aws-cdk-lib's classes fail it; not part of strict, so Principle IV holds
│   ├── tsconfig.unit.json
│   ├── eslint.config.ts
│   ├── vitest.config.ts
│   ├── cdk.json                                           # "app": "node src/cdk-app.ts", context "cli-telemetry": false
│   ├── cdk.context.json                                   # committed so lookups stay the same (CDK guide); empty, no lookup runs
│   ├── README.md
│   ├── bin/                                               # ci-base.js, init-secrets.js, verify-guardrails.js, invoke-migrate.js, stack-policy.js (through src/cli.ts)
│   └── src/
│       ├── index.ts
│       ├── cli.ts                                         # Bin entry: parses flags, calls the commands below
│       ├── cdk-app.ts                                     # CDK app entry point (both stacks)
│       ├── github-oidc-stack.ts                           # GitHub OIDC provider, deploy role, terminationProtection: true
│       ├── demo-stack.ts                                  # 2-AZ Dual-Stack VPC+EGW, RDS PG 17, Lambdas, S3+CF+OAC, Cognito, Alarms
│       ├── init-secrets.ts                                # Local owner bootstrap: the job's secrets-init into SSM SecureStrings per ADR 0057
│       ├── invoke-migrate.ts                              # Invokes capstone-demo-db-migrate Lambda and checks result
│       ├── verify-guardrails.ts                           # Verifies $20 Budget & $5 Anomaly Monitor exist in <aws-account-id>
│       ├── ci-base.ts                                     # CI base: last passing ci.yml run on the branch, else merge base
│       ├── workflow.ts                                    # reads and parses .github/workflows/*.yml for the workflow tests
│       └── tests/
│           ├── github-oidc-stack.unit.ts
│           ├── demo-stack.unit.ts
│           ├── init-secrets.unit.ts
│           ├── verify-guardrails.unit.ts
│           ├── invoke-migrate.unit.ts
│           ├── ci-base.unit.ts
│           ├── pre-commit.unit.ts                         # Temporary-repo functional test of .githooks/pre-commit (R1-C38)
│           ├── ci-workflow.unit.ts                        # Validates .github/workflows/ci.yml (R1-C39)
│           ├── ci-comment-workflow.unit.ts                # Validates .github/workflows/ci-comment.yml
│           └── deploy-workflow.unit.ts                    # Validates .github/workflows/deploy.yml (R1-C39)
├── build/
│   └── src/
│       ├── config.ts                                      # node `entries` option: several entry files, output <name>.js
│       └── node.ts
├── deploy/
│   ├── bin/                                               # publish-s3.js, release-s3.js (through src/cli.ts)
│   └── src/
│       ├── publish-s3.ts                                  # S3 upload of versioned keys only (host page under host-app/<version>/)
│       ├── release-s3.ts                                  # Snapshot, /capstone/index.html + /registry.json, invalidation, polling, --restore
│       └── tests/
│           ├── publish-s3.unit.ts
│           └── release-s3.unit.ts
├── test/
│   ├── common/
│   │   └── src/
│   │       ├── docker.ts                                  # ensureDockerRunning() via getContainerRuntimeClient() (#80)
│   │       ├── reports.ts                                 # TestTarget gains 'smoke' (Phase 5 plan P6)
│   │       └── tests/
│   │           └── docker.unit.ts
│   ├── isolated/
│   │   ├── vitest.functional.node.config.ts               # outputFile.junit -> junit-node.xml (#18 comment 2)
│   │   └── src/postgres/global-setup.ts                   # calls ensureDockerRunning() before PostgreSqlContainer.start()
│   └── e2e/
│       └── src/
│           ├── config.ts                                  # createE2EConfig: target 'e2e' | 'smoke', baseURL on the no-server form (Phase 5 plan P6)
│           ├── with-postgres.ts                           # calls ensureDockerRunning() before PostgreSqlContainer.start()
│           ├── lhci.ts                                    # e2e-lhci bin building/serving test CDN + running Lighthouse CI
│           └── tests/
│               └── lhci.unit.ts
└── workspace-generators/
    └── src/
        ├── create-web-app/templates/e2e/package.json.template       # adds nx.implicitDependencies
        └── create-platform-app/templates/e2e/package.json.template  # adds nx.implicitDependencies

libs/
├── ollama/
│   └── src/
│       └── client.ts                                      # wraps chat() in a manual gen_ai.chat span (platform-shared-tracing)
└── platform/
    └── shared/
        ├── tracing/                                       # NEW library: platform-shared-tracing (scope:shared type:util runtime:node)
        │   └── src/
        │       ├── index.ts                               # the one entry point to @opentelemetry/api for runtime code
        │       ├── in-span.ts                             # inSpan, activeTraceIds
        │       ├── global-tracing.ts                      # registerGlobalTracing, disableGlobalTracing
        │       └── tests/
        ├── telemetry/                                     # NEW library: platform-shared-telemetry (scope:shared type:adapters runtime:node)
        │   └── src/
        │       ├── index.ts
        │       ├── start-tracing.ts                       # startTracing: TracerProvider + SimpleSpanProcessor, context manager, W3C propagator
        │       ├── sigv4-otlp-trace-exporter.ts           # SigV4OtlpTraceExporter: OTLP http/protobuf to X-Ray
        │       ├── relayed-span.ts                        # relayedSpan, relayResource: browser spans relayed by POST /traces
        │       └── tests/
        │           ├── start-tracing.unit.ts
        │           ├── sigv4-otlp-trace-exporter.unit.ts
        │           └── relayed-span.unit.ts
        ├── postgres/
        │   ├── src/
        │   │   ├── bootstrap.ts                           # GRANT <migrator> TO current_user WITH INHERIT FALSE, SET TRUE
        │   │   ├── config.ts                              # keeps the URL query (sslmode, sslrootcert) that pg reads for RDS TLS
        │   │   ├── database.ts                            # wraps query/execute/transaction in manual spans (platform-shared-tracing)
        │   │   ├── materialize-ssm-secrets.ts             # materializeSsmSecrets() via @aws-sdk/client-ssm (Principle II, C8)
        │   │   └── tests/
        │   │       └── materialize-ssm-secrets.unit.ts
        │   └── tests/functional/bootstrap.test.ts         # non-superuser rds_superuser simulation test
        └── logging/
            └── src/
                ├── logger.ts                              # reads active OTel span traceId/spanId or requestContext
                └── tests/
                    └── logger.unit.ts

apps/
├── platform/
│   ├── db-migrate/
│   │   ├── app/
│   │   │   ├── build.config.ts                            # entries: main.js and lambda-handler.js
│   │   │   ├── dev/db.sh                                  # delegates db-seed/db-reset to node main.js seed/reset
│   │   │   ├── src/
│   │   │   │   ├── commands.ts                            # adds seed/reset commands and manual OTel spans
│   │   │   │   ├── seed.ts                                # idempotent 60-expense sample seed & soft-delete reset
│   │   │   │   ├── lambda-handler.ts                      # standalone Lambda entry point calling materializeSsmSecrets()
│   │   │   │   └── tests/
│   │   │   │       ├── seed.unit.ts
│   │   │   │       └── lambda-handler.unit.ts
│   │   │   └── tests/functional/
│   │   │       └── seed.test.ts
│   │   └── e2e/package.json                               # nx.implicitDependencies: ["platform-db-migrate-app"]
│   └── chat/
│       ├── app/
│       │   ├── run.sh                                     # LWA startup script: #!/bin/sh -> exec node main.js (mode 0755, build.config files: ['run.sh'])
│       │   └── src/
│       │       ├── api/
│       │       │   ├── traces.ts                          # POST /traces: zod checks, capstone.* dropped, relay through the exporter
│       │       │   ├── rate-limit.ts                      # token bucket, 60 req/min -> 429
│       │       │   ├── body.ts                            # JSON body read with the 64 KB cap (413)
│       │       │   ├── router.ts                          # routes
│       │       │   ├── owner.ts                           # a request's owner from the OWNER_ID setting
│       │       │   └── tests/
│       │       │       ├── traces.unit.ts
│       │       │       ├── rate-limit.unit.ts
│       │       │       ├── body.unit.ts
│       │       │       └── router.unit.ts
│       │       ├── cli.ts                                 # startTracing (platform-shared-telemetry) and the traces route wiring
│       │       ├── server.ts                              # server spans (platform-shared-tracing) and the POST /traces route
│       │       └── tests/
│       │           └── server.unit.ts
│       └── e2e/
│           ├── package.json                               # nx.implicitDependencies: ["platform-chat-app"]
│           └── tests/e2e/service.spec.ts                  # adds POST /traces and traceparent propagation e2e check
└── web/
    └── ui/
        ├── host/e2e/
        │   ├── package.json                               # nx.implicitDependencies: ["host-app", "chat-app", "design-system-sample-app", "platform-chat-app"]; lhci, smoke, smoke-local and smoke-deploy targets
        │   ├── playwright.smoke.config.ts                 # live site with CLOUDFRONT_URL, else the local test CDN with the chat API on port 4372
        │   └── smoke/live.spec.ts                         # live post-deploy CloudFront smoke test (incl. POST /api/chat/traces)
        └── chat/e2e/
            └── package.json                               # nx.implicitDependencies: ["chat-app", "host-app", "platform-chat-app"]
```

**Structure Decision**: Keep all infrastructure-as-code and workflow/hook tests in `tools/infra` (`tools-infra`) per Principle II, keep S3/CloudFront artifact publishing in `tools/deploy` (`tools-deploy`), place runtime SSM secret materialization in `libs/platform/shared/postgres/src/materialize-ssm-secrets.ts` so zero code from `tools/*` enters runtime bundles, and run the exact same `platform-db-migrate-app` and `platform-chat-app` bundles locally and in AWS Lambda.

## ADRs to write (Fed by `C1`–`C8` and `D2`–`D5`)

Each ADR includes a `## Terms` section and lists the rejected options with their contention IDs (`C1`–`C8`, `D2`–`D5`) and proof links in `## Alternatives considered` (numbered `0062`–`0065` after PR #157's `0058` and `0059`, #161's `0060` and #174's `0061`):

1. **ADR 0062 — AWS Demo Architecture, CloudFront-to-Lambda OAC Authentication, and Chat API Abuse Limits (`C1`, `C2`, `D4`, `C8`)**:
   - Records the AWS hosting layout (`CloudFront + S3 + OAC`, `Lambda Function URL RESPONSE_STREAM + AWS_IAM + LWA`, 2-AZ Dual-Stack VPC with free IPv6 EGW, private Single-AZ RDS PostgreSQL 17 `db.t4g.micro`, `CapstoneChatLambda` outside the VPC in Spec 013, Cognito User Pool), why CloudFront OAC with `AuthType: AWS_IAM` and viewer `x-amz-content-sha256` was chosen over `x-origin-verify` from SSM `SecureString` (`C2` proof `SS`) or Secrets Manager, why `reservedConcurrentExecutions` is omitted on account `<aws-account-id>` (`C1` proof `GA`/`LC`), and how `materializeSsmSecrets()` in `libs/platform/shared/postgres/src/materialize-ssm-secrets.ts` materializes ADR 0057's `<dir>/admin` and `<dir>/<tenant>/<login>` layout on Lambda cold start (`C8`, `D4`).
   - Updates `docs/adrs/records/security-and-auth/0043-secrets-injected-as-files.md` and `docs/adrs/records/data-platform-and-schema/0057-migration-job-history-and-secrets-layout.md` with links to ADR 0062.
2. **ADR 0063 — OpenTelemetry Manual Spans, Log Correlation, SigV4 OTLP Export to X-Ray, and Same-Origin Browser Relay (`C3`, `C4`, `D2`, `D5`)**:
   - Records why manual spans at repo chokepoints (`createAppServer`, `createDatabase`, `runMigrate`, `createModelClient`) through `platform-shared-tracing` + programmatic SigV4 OTLP `http/protobuf` export from `platform-shared-telemetry` to `https://xray.us-east-1.amazonaws.com/v1/traces` with CloudWatch Transaction Search (1% free indexing) were chosen over the ADOT Lambda layer (`AWS_LAMBDA_EXEC_WRAPPER` collision with LWA `/opt/bootstrap` vs `/opt/otel-handler`, `C3` / `D2`), collector-less ADOT JS (`@aws/aws-distro-opentelemetry-node-autoinstrumentation`, whose ESM loader hooks cannot patch `bundleDependencies: true` inlined modules, whose `register.js` uses top-level CJS `return;`, and whose `OTLPAwsSpanExporter` is not exported in `package.json` `"exports"`, `D2`), the local X-Ray UDP daemon (maintenance mode and unverified VPC control-plane routing, `C3`), and a custom epoch trace-ID generator (`C4` proof `PT`), plus why the IPv6-only migration Lambda exports no OTLP spans (X-Ray has no dual-stack endpoint in `us-east-1`; Lambda active tracing, log lines and `ctx.trace_id` carry the run's trace instead; an X-Ray interface endpoint at about $7.30 a month and a NAT gateway at about $32 a month rejected on cost; `D5`, Phase 4 plan P4).
3. **ADR 0064 — GitHub OIDC Deploy Role Boundary, Stack Policy, and Termination Protection (`C5`, `C7`, `D3`)**:
   - Records the exact security boundary of `capstone-demo-github-deploy` and CDK's bootstrap roles (`cdk-hnb659fds-cfn-exec-role-*` has `AdministratorAccess` per `C5` proof `CB`; in the `aws-cdk@2.1148.1` bootstrap template, `CdkBootstrapVersion` `'33'`, `cdk-hnb659fds-deploy-role-*` lacks `cloudformation:SetStackPolicy` while retaining `UpdateTerminationProtection` and `DeleteStack`, `D3`), why an IAM `Deny` on `capstone-demo-github-deploy` was rejected (`C5`), why `CapstoneGithubOidcStack` sets `terminationProtection: true` in CDK `StackProps` (stopping accidental deletion, not a compromised CI pipeline) while the owner (`josh-admin`) applies the CloudFormation stack policy (`Deny Update:*` on `Resource: "*"`) via `aws cloudformation set-stack-policy` in `tools-infra:deploy-oidc` (`D3`), and why `init-secrets` is local-only with zero SSM secret grants on the CI deploy role (`C7`).
4. **ADR 0065 (and ADR 0023 Update) — GitHub Actions CI/CD, the CI Base, and Nx Cloud Cache Isolation (`C6`)**:
   - Records the CI/CD pipeline design (`ci.yml` PR gate run by hand and reported as the `verify` commit status, Phase 3 plan A1; `deploy.yml` with automatic smoke-failure rollback), why the base is the last passing run rather than `git rev-parse HEAD~1` (`C6` proof `NX`): `nrwl/nx-set-shas` for `deploy.yml`'s pushes to `main`, and the `ci-base` bin for the dispatched `ci.yml`, which `nrwl/nx-set-shas` does not resolve (Phase 4 plan P2); the task-level retry and flaky-task record (Phase 4 plan P3) and why Harness was rejected; and updates `docs/adrs/records/tooling-and-build/0023-nx-cloud-remote-cache.md` (`READ_ONLY` on PRs vs `READ_WRITE` on `main`, and never caching `.nx/cache` via `actions/cache`).

## Risks & Mitigations

1. **New AWS Account Region Lock / Service Hold**: If `cdk bootstrap` or `cdk deploy` encounters an account-verification hold on RDS, Lambda, or CloudFront in `us-east-1`, execution halts immediately per `AGENTS.md` §0.2 so the owner can open an AWS Support case.
2. **No X-Ray Route from the IPv6-Only Migration Lambda (`D5`, Phase 4 plan P4)**: `CapstoneChatLambda` is outside the VPC and uses the documented `https://xray.us-east-1.amazonaws.com/v1/traces`. X-Ray has no dual-stack endpoint in `us-east-1` (AWS General Reference "AWS X-Ray endpoints and quotas" lists only `xray.us-east-1.amazonaws.com` and its FIPS name), so `CapstoneMigrateLambda` (inside the VPC, IPv6 egress only) sets no `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`: Lambda active tracing records each invocation, and the run's trace id is in every log line and `ctx.trace_id` row ($0; both agents chose option (a)). An X-Ray interface VPC endpoint (about $7.30 a month) is the option to revisit when Spec 012 moves the chat Lambda into the VPC. `T030`'s IPv6 check covers SSM only.
3. **Nx Cloud Monthly Hobby Credit Exhaustion (50,000 credits)**: Mitigated by running tasks directly on the GitHub Actions runner (`pnpm nx affected ...`), setting `timeout-minutes` (30 on `ci.yml` and `deploy.yml`'s `verify` job, 60 on `deploy.yml`'s `deploy` job), restricting cache writes to `main`, and supporting `skip_nx_cloud: true` (`NX_NO_CLOUD=true`).

## Complexity Tracking

| Exception | Why it is needed | Simpler alternative rejected because |
|---|---|---|
| Lighthouse reports in `dist/reports/apps/web/ui/host/e2e/lhci/` and the SBOM at `dist/reports/sbom.cdx.json`, outside Principle II's `{unit\|functional\|e2e}` and `cdn` report folders (critique R2-C10, R2-C33) | Playwright empties its `e2e/` report folder when it starts, so Lighthouse output inside it would be lost; the SBOM covers the whole workspace, not one project | Writing into `e2e/` would require Lighthouse to always run after Playwright in the same job, which the CI contract does not guarantee |
| Smoke test reports in `dist/reports/<projectRoot>/smoke/` (`createE2EConfig({ target: 'smoke' })`), outside Principle II's `{unit\|functional\|e2e}` report folders (Phase 5 plan P6, owner Q4) | `host-e2e:smoke` is a second Playwright run from the same e2e project; in its `e2e/` folder a smoke run would overwrite the e2e run's reports | Reusing the `e2e` folder: whichever run came last would replace the other's reports |
| One automatic retry of a failed lint-to-functional CI step, and Vitest `retry: 1` on CI, against the constitution's "failures MUST NOT be retried blindly"; the first attempt's log at `dist/reports/ci/affected-attempt-1.log`, outside Principle II's report folders (critique R3-C21, R3-C26, R3-C41) | Owner decision: a flaky task is retried once, and only after its failure is recorded. The CI step retry writes a `Flaky task` warning, a `## Flaky tasks` job summary and the `verify` text "CI success after a retry"; Vitest's GitHub Actions reporter job summary "highlights flaky tests that required retries" (Vitest Reporters guide); Playwright's report marks retried tests flaky. The attempt log is CI-wide, not one project's | No retry: one flaky test blocks every merge until someone reruns it by hand. A retry without a record would hide flakiness, which the constitution forbids |
