# Research: GitHub Actions CI and AWS Demo Deployment

Decisions and dependency/service synopses for [plan.md](./plan.md). Official documentation consulted on 2026-11-10
(untrusted web data, used only as technical reference): AWS CloudFront, AWS Lambda, Amazon RDS for PostgreSQL 17,
Amazon VPC (Dual-Stack & Egress-Only Internet Gateways), AWS Systems Manager Parameter Store, AWS X-Ray, Amazon
CloudWatch Transaction Search, Amazon Cognito, AWS CDK v2, Nx (`nrwl/nx-set-shas` and Nx Cloud), GitHub Actions,
Gitleaks, OpenTelemetry JS, and Lighthouse CI. Contention proofs and outcomes (`C0`–`C8`, `D1`–`D6`) are recorded in
[reviews/round-1-revision-contentions-gemini.md](./reviews/round-1-revision-contentions-gemini.md).

## Terms

See [docs/glossary.md](../../docs/glossary.md) for repo-wide definitions (`ADR`, `Affected`, `AWS_LAMBDA_EXEC_WRAPPER`,
`Bitwarden / bws`, `Break-glass item`, `CDK`, `CDK bootstrap roles`, `CloudFront`, `Dynamic reference`, `Dual-stack`,
`Egress-only internet gateway`, `Interface VPC endpoint`, `Lambda`, `Lambda Function URL`, `Lambda Web Adapter (LWA)`,
`NAT gateway`, `nrwl/nx-set-shas`, `Nx Cloud remote cache`, `OAC (Origin Access Control)`, `OIDC (OpenID Connect)`,
`OpenTelemetry (OTel)`, `OTLP`, `RDS`, `Reserved concurrency`, `RLS`, `SecureString`, `SSM Parameter Store`,
`Stack policy`, `Termination protection`, `Trace / Span / Trace ID`, `Transaction Search`, `VPC`, `X-Ray`).
Document-specific terms:

- **Response streaming (`RESPONSE_STREAM`)**: Lambda Function URL invocation mode that streams HTTP chunks progressively
  to the caller (required for SSE in Spec 012) instead of buffering the entire payload in memory.
- **`rds_superuser`**: The administrative role granted to the master user on Amazon RDS for PostgreSQL (`rolsuper =
  false`, `rolcreatedb = true`, `rolcreaterole = true`, `rolbypassrls = true`).
- **`createrole_self_grant`**: PostgreSQL 16+ setting controlling whether a role with `CREATEROLE` automatically receives
  `SET` and/or `INHERIT` membership in roles it creates (defaults to `''` empty in PostgreSQL 16 and 17).
- **`x-amz-content-sha256`**: The SHA-256 hex digest header of the HTTP request body that CloudFront OAC requires viewers
  to send on `POST`/`PUT` requests to an `AWS_IAM`-authenticated Lambda Function URL origin.
- **CI base**: The commit `nx affected` compares HEAD with (`NX_BASE`); everything changed since it is tested.
- **Task-level retry / flaky task**: Running the same `nx affected` command once more after a failure (tasks that passed
  come back from the local Nx cache, so only failed tasks run again); a task that fails and then passes on the same
  commit is flaky.
- **Commit status, gitleaks allowlist, `workflow_dispatch`**: see [docs/glossary.md](../../docs/glossary.md) (CI and
  GitHub).
- **Pre-release snapshot**: Copies of the live `/registry.json` and `/capstone/index.html` that `release-s3` saves before
  it writes, so a rollback restores both.
- **Harness**: A hosted CI/CD platform (developer.harness.io), evaluated in R7 and rejected.
- **Internet gateway**: The VPC part that lets traffic in from and out to the public internet. The demo VPC has none;
  its egress-only internet gateway lets IPv6 traffic out and nothing in.
- **Artifact attestation, GitHub Environment**: see [docs/glossary.md](../../docs/glossary.md).

---

## R1. Web CDN and Same-Origin API Gateway on AWS (`CloudFront + S3 + OAC`)

- **Decision**: Publish web bundles (`host-app`, `chat-app`, `design-system-sample-app`, each versioned per deploy on
  `main` with `--version-suffix git-<sha>`; the host's page at `host-app/<version>-git-<sha>/index.html`), then
  `/capstone/index.html` and `registry.json` at release, to a private **Amazon S3** bucket served through **Amazon
  CloudFront** using Origin Access Control (OAC). Route `/api/chat/*` on the **same CloudFront distribution** to the
  `platform-chat-app` Lambda Function URL (`AuthType: AWS_IAM`) using CloudFront OAC; LWA strips the `/api/chat`
  prefix (`AWS_LWA_REMOVE_BASE_PATH=/api/chat`: `/api/chat/health` -> `/health`, `/api/chat/turns` -> `/turns`,
  `/api/chat/traces` -> `/traces`). OAC signs the original `/api/chat/...` path, and the LWA README (v1.1.0) says the
  setting "strips exactly one leading occurrence on a segment boundary", so no CloudFront Function is needed on
  `/api/chat/*` (Phase 4 plan P9).
- **CloudFront OAC with `POST` requests to Lambda Function URL (`C2` Option (a))**:
  - Per the AWS CloudFront Developer Guide (*"Restrict access to an AWS Lambda function URL origin"*, section *"Use PUT
    or POST methods with a Lambda function URL"*):
    > *"If you use the PUT or POST method with a Lambda function URL Origin Access Control (OAC), the client must
    > include the payload hash in the `x-amz-content-sha256` header."*
  - Why Option (a) was chosen over a custom `x-origin-verify` header (`C2`):
    - CloudFormation `{{resolve:ssm-secure:...}}` dynamic references are not supported on `AWS::CloudFront::Distribution`
      origin custom headers (`C2` proof `SS`).
    - Keeping `FunctionUrlAuthType.AWS_IAM` with CloudFront OAC means AWS rejects any direct unsigned flood traffic at
      the Function URL edge **before** any Lambda invocation starts or is billed, solving `C1`'s flood risk without
      needing `reservedConcurrentExecutions` (which fails on this account's concurrency limit of 10, `C1` proof `GA`/`LC`)
      or a $0.40/mo Secrets Manager secret.
    - Because `navigator.sendBeacon` cannot set custom request headers, browser `POST` calls (`/api/chat/traces` and
      Spec 012 `/api/chat/turns`) compute the SHA-256 hex digest via `crypto.subtle.digest('SHA-256', bodyBytes)` and
      send `fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-amz-content-sha256': sha256Hex }, body, keepalive: true })`.
- **Cache-Control & 60-second rollback (`R1-C7`, `R1-C34`, `R1-C43`)**:
  - Versioned bundle assets (`/<app-id>/<version>/**`): `Cache-Control: public, max-age=31536000, immutable` with
    CloudFront `CachingPolicy.CACHING_OPTIMIZED`.
  - Mutable entry points (`/registry.json` and `/capstone/index.html`): `Cache-Control: public, max-age=0, must-revalidate`.
    Only `release-s3` writes them (critique R2-C17): it first saves both into a pre-release snapshot, copies
    `host-app/<version>/index.html` to `/capstone/index.html`, uploads `/registry.json`, invalidates both paths on
    CloudFront and polls until the new `registry.json` is served at the edge (< 60s). `publish-s3` writes versioned keys
    only. A rollback puts the snapshot back (`release-s3 --restore`).
- **How chosen & Top alternatives**:

  | Option | Monthly Cost (Demo scale) | Pros | Cons |
  |---|---|---|---|
  | **1. AWS CloudFront + S3 + CloudFront Functions + OAC (`AWS_IAM` + viewer `x-amz-content-sha256`)** *(Chosen)* | **$0.00/mo** (CloudFront Always Free: 1 TB egress, 10M HTTP requests, 2M CloudFront Function invocations, 1,000 invalidation paths/mo) | Native AWS P0 signal; OAC keeps S3 bucket and Lambda Function URL completely private; unsigned direct calls rejected before billed invocation (`C1`, `C2`); zero secrets needed for origin auth | Browser `fetch` POSTs must compute and attach `x-amz-content-sha256` |
  | **2. CloudFront custom header `x-origin-verify` from SSM `SecureString`** *(Rejected — `C2`)* | N/A | None | CloudFormation does not support `{{resolve:ssm-secure:...}}` on `AWS::CloudFront::Distribution`, and `FunctionUrlAuthType.NONE` bills Lambda invocations on direct floods |
  | **3. Cloudflare R2 + Cloudflare Worker** | **$0.00/mo** | Zero egress fees; fast edge worker | Outside AWS (misses the `S1` P0 AWS hiring signal); requires managing a second cloud provider |
  | **4. AWS Amplify Hosting** | **$0.00-$1.00/mo** | Managed SPA hosting | Treats deployments as atomic zip snapshots rather than independent per-micro-frontend version prefixes in S3 + `registry.json` pointer rollback |

---

## R2. Running `platform-chat-app` on AWS Lambda with SSE Response Streaming (`C1`, `C3`)

- **Decision**: Run `platform-chat-app` on **AWS Lambda (`nodejs22.x`, `arm64` Graviton2)** **outside the VPC in Spec
  013** (since `platform-chat-app` serves `GET /health` and `POST /traces` in Spec 013 and neither connects to RDS nor
  reads SSM secrets until Spec 012), behind a **Lambda Function URL (`InvokeMode: RESPONSE_STREAM`, `AuthType:
  AWS_IAM`)**, using the **AWS Lambda Web Adapter (LWA)** layer
  (`arn:aws:lambda:us-east-1:753240598075:layer:LambdaAdapterLayerArm64:30`, from the LWA v1.1.0 README,
  `AWS_LAMBDA_EXEC_WRAPPER=/opt/bootstrap`, `Handler: 'run.sh'`, `PORT=3000`, `AWS_LWA_PORT=3000`,
  `AWS_LWA_INVOKE_MODE=response_stream`, `AWS_LWA_READINESS_CHECK_PATH=/health`, `AWS_LWA_REMOVE_BASE_PATH=/api/chat`).
- **Placeholder `DATABASE_URL` and `OLLAMA_HOST` (documented workaround, Phase 4 plan P9)**: the chat app's config
  requires both, and in Spec 013 the Lambda serves only `/health` and `POST /traces`, which connect to neither. The
  stack sets `DATABASE_URL=postgres://unused@127.0.0.1:1/unused` and `OLLAMA_HOST=http://127.0.0.1:1`; Spec 012
  replaces them when `/turns` runs on AWS.
- **`run.sh`**: `apps/platform/chat/app/run.sh` at the project root (`#!/bin/sh` and `exec node main.js`, git mode
  `100755`), copied into the build output by `build.config.ts` `files: ['run.sh']`; a `tools-build` unit test checks
  that a copied file keeps mode `0755` (critique R2-C12, R2-C29).
- **Why `AWS_LAMBDA_EXEC_WRAPPER=/opt/bootstrap` + `Handler: 'run.sh'` (`R1-C3`, `R1-C18`, `R1-C29`, `C3`)**:
  - On managed Node.js runtimes (`nodejs22.x`), LWA starts only when `AWS_LAMBDA_EXEC_WRAPPER=/opt/bootstrap` is set, and
    `/opt/bootstrap` executes the script named in `Handler` (`run.sh`: `#!/bin/sh\nexec node main.js`). Nothing else sets
    `AWS_LAMBDA_EXEC_WRAPPER`, avoiding any wrapper collision (`C3`).
- **Why `reservedConcurrentExecutions` is omitted (`C1`)**:
  - Account `<aws-account-id>` has `"ConcurrentExecutions": 10, "UnreservedConcurrentExecutions": 10` (`C1` proof `GA`), and
    Lambda allows reserving only up to `UnreservedConcurrentExecutions - 100` (`C1` proof `LC`). Setting
    `reservedConcurrentExecutions: 5` would fail `cdk deploy`. The account limit of 10 caps total concurrency, CloudFront
    OAC (`AWS_IAM`) blocks direct unsigned calls at the edge (`C2`), and `platform-chat-app` enforces an in-process
    token-bucket rate limiter (`60 req/min` -> `429`) on `POST /traces`.

---

## R3. RDS PostgreSQL 17, `rds_superuser`, TLS, & Parameter Group (`R1-C4`, `R1-C10`, `R1-C27`, `R1-C33`)

- **Decision**:
  1. Provision **Amazon RDS for PostgreSQL 17** (`db.t4g.micro`, `multiAz: false` Single-AZ, 20 GB `gp3` storage,
     `storageEncrypted: true`, `publiclyAccessible: false`, `deletionProtection: true`, `removalPolicy:
     RemovalPolicy.RETAIN`, `backupRetention: Duration.days(7)`) in the VPC's 2-AZ `PRIVATE_ISOLATED` subnet group.
  2. Attach a custom RDS `ParameterGroup` (`postgres17`) setting `rds.force_ssl = '1'`, `log_statement = 'none'`,
     `pg_stat_statements.track_utility = '0'` and `log_min_error_statement = 'panic'` (so `CREATE ROLE ... PASSWORD`
     statements are never written to RDS logs or `pg_stat_statements`, nor echoed with an error, even though
     `rds_superuser` cannot `SET LOCAL log_statement`; critique R2-C27), and wire the master password via `Credentials.fromPassword('postgres',
     SecretValue.ssmSecure('/capstone/demo/secrets/admin'))` (supported on `AWS::RDS::DBInstance.MasterUserPassword` per
     `C2` proof `SS`).
  3. In `libs/platform/shared/postgres`, keep the connection URL's query, so the admin URL on Lambda carries
     `?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert.pem`, which `pg` reads to verify the RDS TLS certificate
     chain, while local Docker PostgreSQL URLs (no query) are unchanged. There is no `PGSSLROOTCERT` environment variable
     (Phase 2 plan P4). The AWS Lambda Node.js guide ("CA certificate loading"): "The Node.js 20 runtime contains a
     certificate file with all Amazon CA certificates located at `/var/runtime/ca-cert.pem`", and later runtimes keep it.
  4. In `libs/platform/shared/postgres/src/bootstrap.ts`, execute `GRANT ${quoteIdent(migrator)} TO current_user WITH
     INHERIT FALSE, SET TRUE` before `CREATE SCHEMA sys AUTHORIZATION ${quoteIdent(migrator)}`.
- **Statement-by-statement verification under RDS's `rds_superuser` (`rolsuper = false`, `createrole_self_grant = ''`)**:

  | # | SQL Statement (`bootstrap.ts` / `migrate.ts`) | Caller Role | RDS PostgreSQL 17 Behavior | Result |
  |---|---|---|---|---|
  | 1–8 | Advisory lock, `CREATE ROLE <group> NOLOGIN`, `CREATE DATABASE <tenant>`, `REVOKE`, `CREATE ROLE <tenant>_<login> ... IN ROLE <group>`, `GRANT CONNECT`, `REVOKE CREATE ON SCHEMA public` | `admin` (`rds_superuser`) | Allowed via `CREATEROLE`, `CREATEDB`, and database ownership; `log_statement = 'none'` is enforced at the RDS `ParameterGroup` level | Works as-is |
  | 9 | **`CREATE SCHEMA sys AUTHORIZATION <tenant>_migrator`** (`bootstrap.ts:123`) | `admin` (`rds_superuser`) | PostgreSQL 17 requires `SET ROLE` privilege on the target owner (`demo_migrator`). Because `createrole_self_grant = ''`, `admin` holds `ADMIN OPTION` on `demo_migrator`, not `SET`. Executing `GRANT ${quoteIdent(migrator)} TO current_user WITH INHERIT FALSE, SET TRUE` first satisfies PG 17's check without inheriting `demo_migrator`'s privileges. | **Fixed in Phase 2 (`T008`/`T009`)** |
  | 10–12 | `GRANT CREATE ON DATABASE`, `CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA sys`, `ENABLE/FORCE ROW LEVEL SECURITY` | `admin` / `<tenant>_migrator` | `pg_trgm` is a trusted extension on RDS PG 17; tenant roles have `rolbypassrls = false` | Works as-is |

---

## R4. 2-AZ Dual-Stack VPC & Network Cost Optimization (`R1-C2`, `R1-C25`, `R1-C30`, `C3`, `D5`)

- **Problem**:
  1. Amazon RDS requires a `DBSubnetGroup` spanning **at least two Availability Zones** (`R1-C25`), even for a Single-AZ
     (`multiAz: false`) `db.t4g.micro` instance.
  2. A Lambda function inside a VPC (`CapstoneMigrateLambda`, which connects to private RDS) cannot reach AWS public APIs
     over IPv4 without a paid **NAT Gateway (~$32.40/mo)** or **Interface VPC Endpoints (~$7.20/mo per endpoint per AZ)**.
- **Decision**:
  1. Provision `ec2.Vpc` with **`maxAzs: 2`, `natGateways: 0`**, an Amazon-provided IPv6 `/56` CIDR block, 2 AZs of
     `PRIVATE_ISOLATED` subnets (for the RDS `DBSubnetGroup`, $0/mo), and 2 AZs of dual-stack `PRIVATE_WITH_EGRESS`
     subnets with a default IPv6 route (`::/0`) to a free **Egress-Only Internet Gateway (EGW, $0/mo)**, and no
     internet gateway (`createInternetGateway: false`, no public subnet), so the EGW is the VPC's only way out.
  2. Keep **`CapstoneChatLambda` outside the VPC in Spec 013** (`C3`): `platform-chat-app` serves `GET /health` and
     `POST /traces` in Spec 013 and uses neither RDS nor SSM until Spec 012. Outside the VPC, `CapstoneChatLambda` has
     native public egress to `https://xray.us-east-1.amazonaws.com/v1/traces` at $0/mo with zero VPC cold-start latency.
  3. Place **`CapstoneMigrateLambda` inside the Dual-Stack VPC**:
     - Reaches private RDS over IPv4 TCP 5432 inside the VPC.
     - Reaches **AWS Systems Manager Parameter Store** over the free IPv6 EGW using `new SSMClient({
       useDualstackEndpoint: true })`, which resolves to **`ssm.us-east-1.api.aws`** (`AAAA:
       2600:1f70:8000:a1:9202:8cab:a7d6:172a`, verified in live DNS).
     - **No AWS X-Ray OTLP export from `CapstoneMigrateLambda` (`D5`, Phase 4 plan P4, both agents chose option
       (a))**: `xray.us-east-1.amazonaws.com` is IPv4-only (`AAAA: ENODATA`), and the AWS General Reference "AWS X-Ray
       endpoints and quotas" (`https://docs.aws.amazon.com/general/latest/gr/xray.html`) lists only
       `xray.us-east-1.amazonaws.com` and `xray-fips.us-east-1.amazonaws.com` for `us-east-1`: X-Ray has no dual-stack
       endpoint, so the earlier `xray.us-east-1.api.aws` candidate is not used. The migration Lambda's subnets route only
       `::/0` to the EGW, so it sets no `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` (`startTracing` then makes spans without
       sending them). Lambda active tracing still records each invocation in X-Ray, and the run's trace id is in every
       log line and in `ctx.trace_id` on every row and change row ($0/mo). This was the D5 fallback; it is now the
       decision. Rejected: an X-Ray interface VPC endpoint in one AZ (about $7.30/mo plus data, to revisit when Spec 012
       moves the chat Lambda into the VPC) and a NAT gateway (about $32/mo). `CapstoneChatLambda` (outside the VPC)
       exports full OTLP traces to `https://xray.us-east-1.amazonaws.com/v1/traces`. Task `T030` tests
       `CapstoneMigrateLambda` IPv6 egress to `ssm.us-east-1.api.aws` only.
     - **Documented in-budget fallback (`R1-C2`, `R1-C30`)**:
       - If `ssm.us-east-1.api.aws` were ever unreachable over IPv6 from the VPC, adding a 1-AZ `com.amazonaws.us-east-1.ssm`
         Interface VPC Endpoint costs ~$7.20/mo (~$21.02/mo total with RDS, within the ~$20/mo ceiling and $0/mo during
         the $100 starting credits).

---

## R5. Secrets Boundary, ADR 0057 Layout, & `materializeSsmSecrets()` in `platform-shared-postgres` (`C7`, `C8`, `D4`)

- **Owner Secrets Boundary (`specs/013-ci-deploy/handoff.md`)**:
  - **Bitwarden (`bws`)**: Holds the owner's local developer tokens and break-glass items only. Zero repository code
    reads Bitwarden.
  - **GitHub Secrets**: Hold CI tokens (`NX_CLOUD_ACCESS_TOKEN_READ_ONLY` at repo level; `NX_CLOUD_ACCESS_TOKEN_READ_WRITE`
    in the `demo` GitHub Environment).
  - **AWS SSM Parameter Store (`SecureString`, KMS `alias/aws/ssm`, $0/mo)**: Holds runtime RDS PostgreSQL passwords
    following **ADR 0057**'s exact layout (`<prefix>/admin` and `<prefix>/<tenant>/<login>`, where `<login>` is derived
    from `orderDomains([iamDomain, finDomain])` in `apps/platform/db-migrate/app/src/commands.ts:12-18`: `migrator` plus
    `groupsOf(REGISTERED_DOMAINS)` = `audit_reader`, `fin_reader`, `fin_writer`, `D4`):
    - `/capstone/demo/secrets/admin`
    - `/capstone/demo/secrets/demo/migrator`
    - `/capstone/demo/secrets/demo/audit_reader`
    - `/capstone/demo/secrets/demo/fin_reader`
    - `/capstone/demo/secrets/demo/fin_writer`
- **One-time secret initialization (`tools-infra:init-secrets`, `C7`, `D4`)**:
  - Because CloudFormation cannot create `SSM::Parameter` resources of type `SecureString` (`R1-C17`, `R1-C27`), the
    owner runs `AWS_PROFILE=capstone-demo pnpm nx run tools-infra:init-secrets` **once locally** during initial human
    bootstrap before the first `cdk deploy`.
  - `init-secrets` runs the built job's `secrets-init --tenant demo` (`node dist/apps/platform/db-migrate/app/main.js`)
    with `SECRETS_DIR` set to a new mode-`0700` temporary folder; the job derives the login list from
    `orderDomains([iamDomain, finDomain])` (`['migrator', ...groupsOf(domains)]`) and writes a 32-random-byte `base64url`
    password for `admin` and each `demo/<login>`. `init-secrets` then calls `PutParameterCommand({ Name:
    '/capstone/demo/secrets/<path>', Type: 'SecureString', KeyId: 'alias/aws/ssm', Overwrite: false })` for each file
    (keeping the stored value on `ParameterAlreadyExists`, so re-runs are idempotent no-ops), prints names and
    created/kept only, and removes the folder. Why the job's command (Phase 4 plan P8): the boundary rules let
    `type:tool` depend only on `type:tool`, `type:contracts`, `type:util` and `type:package` projects, so `tools-infra`
    cannot import the job's login list, and one place then decides the logins and the password format.
  - Per `C7`, `init-secrets` is **not** run in `deploy.yml`, and `capstone-demo-github-deploy` has **zero**
    `ssm:GetParameter` or `ssm:PutParameter` permissions on `/capstone/demo/secrets/*` (CloudFormation resolves
    `SecretValue.ssmSecure('/capstone/demo/secrets/admin')` internally during `cdk deploy`).
- **Why `materializeSsmSecrets()` lives in `libs/platform/shared/postgres/src/materialize-ssm-secrets.ts` (`R1-C1`, `R1-C18`, `R1-C28`, `C8`)**:
  - Constitution Principle II forbids shipping any code from `tools/*` in application runtime output.
  - With `C2` resolved to Option (a) (`origin_verify` eliminated), 100% of secrets materialized by
    `materializeSsmSecrets()` are PostgreSQL role passwords in ADR 0057's `SECRETS_DIR` layout (`<dir>/admin` and
    `<dir>/<tenant>/<login>`). Placing `materializeSsmSecrets()` in `libs/platform/shared/postgres/src/materialize-ssm-secrets.ts`
    keeps all PostgreSQL secret-file handling (`passwordFile` in `config.ts` and SSM-to-`SECRETS_DIR` materialization on
    Lambda) in one library.
- **Dependency Synopsis for `@aws-sdk/client-ssm` in `platform-shared-postgres` (`C8`)**:
  - **What**: Official AWS SDK v3 modular client for AWS Systems Manager Parameter Store (`GetParametersByPathCommand`,
    `GetParametersCommand`).
  - **Why**: Materializes KMS-encrypted `SecureString` PostgreSQL passwords from `/capstone/demo/secrets/` into
    `/tmp/secrets` (`0700` dir, `0600` files) on Lambda cold start over the Dual-Stack VPC's IPv6 EGW
    (`useDualstackEndpoint: true`).
  - **How chosen & Top 3 alternatives**:
    1. **`@aws-sdk/client-ssm` (AWS SDK v3 modular client)** *(Chosen)*: First-party modular package; supports
       `useDualstackEndpoint: true` out of the box; tree-shakes cleanly into `main.js` when bundled by `tools-build`.
    2. **AWS Parameters and Secrets Lambda Extension layer**: Adds an external Lambda layer and local HTTP proxy daemon,
       still requires code to write `/tmp/secrets/<tenant>/<login>` files for ADR 0043/0057, and needs VPC egress.
    3. **CloudFormation `resolve:ssm-secure` into Lambda `Environment.Variables`**: Violates ADR 0043 (which forbids
       passwords in environment variables) and is not supported by CloudFormation on `AWS::Lambda::Function` environment
       variables (`C2` proof `SS`).
    4. **Roll our own SigV4 HTTPS client to `ssm.us-east-1.api.aws`**: Re-implements AWS SDK v3 retry, pagination, and
       dual-stack endpoint resolution logic with no benefit.

---

## R6. Infrastructure as Code Dependency Synopsis (`aws-cdk-lib`, `constructs`, `aws-cdk`) & Deploy Role Boundary (`C5`, `D3`)

- **Decision**: Add `tools/infra` (`tools-infra`, tags `scope:tooling type:tool runtime:node`) with `aws-cdk-lib`
  2.276.0, `constructs` 10.8.1, `aws-cdk` CLI 2.1148.1, `@aws-sdk/client-ssm`, `@aws-sdk/client-budgets`,
  `@aws-sdk/client-cost-explorer`, and `@aws-sdk/client-lambda` (3.1166.0, the catalog's `client-ssm` version, so one
  `@smithy` set is installed; Phase 4 plan P11).
- **Deploy Role Security Boundary, Stack Policy, & Termination Protection (`C5`, `C7`, `D3`)**:
  - `cdk deploy` from GitHub Actions assumes `arn:aws:iam::<aws-account-id>:role/capstone-demo-github-deploy`, which assumes
    the CDK bootstrap roles (`cdk-hnb659fds-deploy-role-*`, `cdk-hnb659fds-file-publishing-role-*`,
    `cdk-hnb659fds-image-publishing-role-*`, `cdk-hnb659fds-lookup-role-*`), and CloudFormation executes stack changes as
    `cdk-hnb659fds-cfn-exec-role-*` (`CloudFormationExecutionRole`, lines 749–768 of the `aws-cdk@2.1148.1` bootstrap
    template), which carries `AdministratorAccess` by default
    (`https://docs.aws.amazon.com/cdk/v2/guide/bootstrapping-env.html` and `C5` proof `CB`).
  - Therefore, an IAM `Deny` statement on `capstone-demo-github-deploy` alone would **not** stop
    `cdk-hnb659fds-cfn-exec-role-*` from modifying `CapstoneGithubOidcStack` (`C5`).
  - Instead, we apply three layered controls and state their exact mechanics and remaining risk (`D3`):
    1. **GitHub OIDC Trust Condition (Primary Boundary)**: `capstone-demo-github-deploy` trusts only
       `repo:jbarker4682/capstone:environment:demo` (restricted to the protected `main` branch), and `tools-infra:deploy`
       deploys only `CapstoneDemoStack`.
    2. **CloudFormation Stack Policy (`aws cloudformation set-stack-policy` on `CapstoneGithubOidcStack`)**:
       - Per the `aws-cdk-lib` `StackProps` API reference (`https://constructs.dev/packages/aws-cdk-lib/v/2.275.0/api/StackProps`)
         and `DeployStackOptions` in `aws-cdk@2.1003.0` (`lib/api/deployments/deploy-stack.d.ts:11-145`, read when the
         plan was written), CDK `StackProps`
         exposes `terminationProtection: boolean` (`"Whether to enable termination protection for this stack."`) but has
         **no `stackPolicy` property**.
       - Therefore, immediately after `cdk deploy CapstoneGithubOidcStack` during the one-time human bootstrap
         (`AWS_PROFILE=capstone-demo pnpm nx run tools-infra:deploy-oidc`), the owner (`josh-admin`) applies a
         CloudFormation stack policy via `aws cloudformation set-stack-policy --stack-name CapstoneGithubOidcStack
         --stack-policy-body '{"Statement":[{"Effect":"Deny","Principal":"*","Action":"Update:*","Resource":"*"}]}'`
         (`https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/protect-stack-resources.html`: *"Use the `aws
         cloudformation set-stack-policy` command to associate a stack policy with a stack."*).
       - Per the bootstrap template shipped in our pinned `aws-cdk@2.1148.1` (`lib/api/bootstrap/bootstrap-template.yaml`,
         template version 33: `CdkBootstrapVersion` Value `'33'`; account `<aws-account-id>` currently has 0 stacks and will
         be bootstrapped with this template in `T030`), `DeploymentActionRole` (`cdk-hnb659fds-deploy-role-*`, lines
         601–748) grants, in its `DeployPermissions` statement (lines 653–663),
         `cloudformation:{CreateChangeSet,DeleteChangeSet,ExecuteChangeSet,CreateStack,UpdateStack,RollbackStack,ContinueUpdateRollback}`,
         and in its `CliPermissions` statement (lines 701–711) `cloudformation:{DeleteStack,UpdateTerminationProtection}`
         and `sts:GetCallerIdentity`; it also carries the managed policy `AWSCloudFormationReadOnlyAccess` (line 738). **No
         statement grants `cloudformation:SetStackPolicy`**. (This replaces the earlier citation of template version 27
         in `aws-cdk@2.1003.0`; the conclusions are unchanged.) Consequently, a caller assuming
         `cdk-hnb659fds-deploy-role-*` cannot modify or lift the stack policy to update `CapstoneGithubOidcStack` or
         escalate privileges on `capstone-demo-github-deploy`.
    3. **Termination Protection (`terminationProtection: true` in `CapstoneGithubOidcStack` `StackProps`) & Remaining
       Risk**: `terminationProtection: true` blocks `DeleteStack` (`cdk destroy`) until `UpdateTerminationProtection`
       disables it (`https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-cfn-protect-stacks.html`).
       **Remaining risk**: Because `DeploymentActionRole` (`CliPermissions`, `bootstrap-template.yaml:701-711` in
       `aws-cdk@2.1148.1`) keeps `cloudformation:UpdateTerminationProtection` and `cloudformation:DeleteStack` for CLI
       `cdk destroy` support, `terminationProtection: true` prevents **accidental** deletion, **not** a compromised `main` CI
       pipeline (which could disable termination protection and delete `CapstoneGithubOidcStack`, causing
       denial-of-service, though it still cannot update the role's IAM permissions without `SetStackPolicy`).

---

## R7. Affected Commit Range (CI base, `nrwl/nx-set-shas`, `C6`), Flaky Tasks, & Nx Cloud Remote Cache (`nx.json`, `R1-C11`, `R1-C40`, `R1-C44`)

- **Decision**:
  1. Compare against the last **passing** run, not `git rev-parse HEAD~1` (`C6` proof `NX`), so a run after a failed
     one never skips verification of the failed commit's changes:
     - `deploy.yml` (pushes to `main`) uses **`nrwl/nx-set-shas`** (pinned to a 40-character commit SHA), which finds the
       last successful `main` commit.
     - `ci.yml` runs only on `workflow_dispatch` (Phase 3 plan A1), for which `nrwl/nx-set-shas` resolves no base (it
       resolves bases only for `pull_request` and `push` runs; its README: `last-successful-event` defaults to `push`, and
       with no successful run found it uses `HEAD~1`), so `ci.yml` does not use it, and the `actions: read` and `pull-requests: read` permissions that
       critique note R2-C1 added for it are gone. Instead the `ci-base` bin in `tools-infra` picks the newest commit on
       the branch whose `ci.yml` run passed and which is an ancestor of HEAD (`gh run list --workflow ci.yml --branch
       <b> --status success --limit 100 --json headSha`, then `git merge-base --is-ancestor <sha> HEAD`), else `git
       merge-base origin/main HEAD` (Phase 4 plan P2). Last passing, not last run: a base on a failed run would skip
       the failed project's tasks if it did not change, and the run would come back green without them ever passing.
       Each green run covers what changed since the previous green run, merging `main` into the branch brings `main`'s
       changes into the diff, and the Phase 6 strict ruleset requires the branch to be up to date. `ci.yml` needs
       `actions: read` for `gh run list` (GitHub "Permissions required for GitHub Apps", Actions). Why it matters: CI runs
       use the read-only Nx Cloud token, so the cache never fills from them and each run would otherwise pay for the
       whole branch (the first proving run: 137 tasks, all cache misses). The bin is unit tested because a wrong pick
       silently skips tasks and stays green.
  2. In `deploy.yml` (on `main` inside the `demo` GitHub Environment), the `verify` job runs `pnpm nx affected -t
     schema-sync lint typecheck typecheck-unit unit typecheck-functional functional typecheck-e2e e2e
     --base="$NX_BASE" --head="$NX_HEAD"` (bases from `nrwl/nx-set-shas`) with `NX_CLOUD_ACCESS_TOKEN_READ_WRITE` and no
     `id-token`; the `deploy` job, the only one that assumes the AWS OIDC role, runs after it passes (`R1-C11`,
     `R1-C44`, critique R2-C19), so `main` populates the remote cache for subsequent pull requests (`ci.yml` uses
     `NX_CLOUD_ACCESS_TOKEN_READ_ONLY`).
  3. Set `timeout-minutes: 30` on `ci.yml`'s job and `deploy.yml`'s `verify` job and `timeout-minutes: 60` on
     `deploy.yml`'s `deploy` job, and provide a `skip_nx_cloud` (`NX_NO_CLOUD=true`)
     `workflow_dispatch` input as the documented fallback if Nx Cloud is unreachable or out of monthly Hobby credits
     (`R1-C40`). Never cache `.nx/cache` with `actions/cache`.
  4. **Flaky tasks (Phase 4 plan P3)**: GitHub Actions has no retry key on steps or jobs, and Nx has no retry flag on
     `affected`, `run-many` or `run`. The lint-to-functional `affected` step in `ci.yml` has `continue-on-error: true`
     and writes its log to `dist/reports/ci/affected-attempt-1.log`; a step `affected-retry` runs the same command once
     if it failed. Every target in that step is cached, so passed tasks come back from the local Nx cache and only failed
     tasks (and their dependents) run again. A pass on the retry writes a `::warning title=Flaky task::` annotation and
     a `## Flaky tasks` job-summary section, and the `verify` description says `CI success after a retry`; a second
     failure fails the job. Every failure stays on record. `e2e` and `lhci` are not retried: they are not cached, so a
     retry would rerun every suite, and Playwright already retries each failed test once on CI. Vitest on CI uses
     reporters `[...configDefaults.reporters, 'junit']` (a custom list replaces the defaults and would drop the
     `github-actions` reporter, whose job summary highlights flaky tests), with the `github-actions` summary titled
     `<project>:<target>` from Nx's `NX_TASK_TARGET_PROJECT` and `NX_TASK_TARGET_TARGET`, `retry: 1`, and for browser
     tests `browser.trace` `retain-on-failure` under `dist/reports/<projectRoot>/functional/traces`.
  5. **Harness rejected (owner, 2026-11-11)**: Harness was evaluated as the CI platform for flaky-test handling and
     rejected, from developer.harness.io: its Retry Step is a whole-step retry like the native one; Flaky Test
     Detection, Quarantine and Policies require feature flag `TI_POLICY_EVALUATION_ENABLED`, enabled by Harness Support;
     Vitest is not named (only a JUnit upload route); free Harness Cloud requires credit card validation and "limits the
     use of the Harness Cloud build infrastructure to business domains and block general-use domains, like Gmail"; and
     "Failed pipelines do not inherently block PR merges". Spec 013 stays on GitHub Actions.

---

## R8. Pre-Commit Hook (`#108`, `R1-C21`, `R1-C38`) & Secret Scanning (`gitleaks`, `R1-C5`, `R1-C22`)

- **Decision**:
  1. Commit `.githooks/pre-commit` (POSIX `sh`) and set `"prepare": "git config core.hooksPath .githooks || true"` in
     root `package.json` (zero root npm dependencies, Principle II).
  2. `.githooks/pre-commit` fails closed if `gitleaks` is not installed (install hint naming v8.30.1), runs `gitleaks git
     --pre-commit --staged --redact --verbose` and then `pnpm nx affected -t schema-sync --uncommitted`; if `git diff
     --name-only` (unstaged changes) or `git ls-files --others --exclude-standard` (untracked files) over
     `':(glob)**/migrations/**' ':(glob)**/erd.md'` lists **any** file (with no exemption for pre-existing unstaged
     files, `R1-C21`, `R1-C38`), it blocks the commit, lists the files and prints instructions; staged ones pass.
  3. In `ci.yml`, download the official `gitleaks` v8.30.1 `linux_x64` release archive
     (`gitleaks_8.30.1_linux_x64.tar.gz`, SHA-256 `551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb`
     from `gitleaks_8.30.1_checksums.txt`), verify the checksum (`sha256sum -c`), and run `gitleaks git --redact
     --verbose --log-opts="$NX_BASE..$NX_HEAD"` over the branch's own commits (earlier commits were scanned by the
     passing run the CI base comes from) (`R1-C5`, `R1-C22`; Phase 3 plan P1, A2). v8.30.1, not v8.24.0: the hook
     already names it, and `[[allowlists]]` (with `targetRules`) needs 8.25.0 or later.
  4. False positives (content digests next to key-like names in recorded model runs and review files, and one fixed
     test value) are handled by `.gitleaks.toml` (default rules plus `[[allowlists]]` matching the whole finding, so a
     hex value under any other name is still reported) and one `.gitleaksignore` fingerprint, which both the hook and
     CI read by default; not by the baseline in critique note R2-C35, which hides only findings already in a report and
     would fail again on the next recorded run (Phase 3 plan P2).
  5. Test `.githooks/pre-commit`, `ci.yml`, `ci-comment.yml` and `deploy.yml` in
     `tools/infra/src/tests/{pre-commit,ci-workflow,ci-comment-workflow,deploy-workflow}.unit.ts` with
     `{workspaceRoot}/.githooks/**`, `{workspaceRoot}/.github/workflows/**`, `{workspaceRoot}/.gitleaks.toml` and
     `{workspaceRoot}/.gitleaksignore` declared in `tools-infra`'s `unit` target inputs (`R1-C38`, `R1-C39`).

---

## R9. Direct Dependency Synopsis: `testcontainers` for `#80` (`R1-C6`)

- **Decision**: Add `testcontainers: 12.2.1` (the version `@testcontainers/postgresql` depends on, so one copy is
  installed) to `pnpm-workspace.yaml` catalog and `tools/test/common/package.json`, and
  export `ensureDockerRunning()` from `tools/test/common/src/docker.ts` calling `getContainerRuntimeClient()`.
- **How `platform-shared-postgres:functional` invokes `ensureDockerRunning()` (`R1-C6`)**:
  - `libs/platform/shared/postgres/package.json`'s `functional` script runs Vitest with
    `tools/test/isolated/vitest.functional.node.config.ts`, whose `globalSetup` is
    `tools/test/isolated/src/postgres/global-setup.ts`.
  - `global-setup.ts` calls `await ensureDockerRunning()` (from `tools-test-common/docker`) before
    `new PostgreSqlContainer(...).start()`.
  - Therefore, stopping Docker in `ci.yml` (`sudo systemctl stop docker.socket docker`) and running `pnpm nx run
    platform-shared-postgres:functional --skip-nx-cache` directly exercises `global-setup.ts` ->
    `ensureDockerRunning()` -> `getContainerRuntimeClient()` and prints `Docker is not running or not reachable: start
    Docker Desktop and run the tests again.` (#80).

---

## R10. OpenTelemetry Manual Spans, Log Correlation, & Programmatic SigV4 OTLP Export (`C3`, `C4`, `D2`, `D5`)

- **Why the AWS Managed ADOT Lambda Layer and Collector-less ADOT JS Are Ruled Out (`C3`, `D2`)**:
  1. **ADOT Managed Lambda Layer (`AWS_LAMBDA_EXEC_WRAPPER` collision with LWA)**:
     - AWS Lambda allows only a single executable path in `AWS_LAMBDA_EXEC_WRAPPER`
       (`https://docs.aws.amazon.com/lambda/latest/dg/runtimes-modify.html`: *"Use the `AWS_LAMBDA_EXEC_WRAPPER`
       environment variable to point to an executable binary or script that exists in your function's deployment package
       or a layer."*).
     - On `CapstoneChatLambda` (`nodejs22.x` zip deployment), the AWS Lambda Web Adapter (LWA) requires
       `AWS_LAMBDA_EXEC_WRAPPER=/opt/bootstrap`
       (`https://github.com/awslabs/aws-lambda-web-adapter#lambda-functions-packaged-as-zip-package-for-aws-managed-runtimes`:
       *"Set environment variable `AWS_LAMBDA_EXEC_WRAPPER` to `/opt/bootstrap`."*), whereas the ADOT JavaScript Lambda
       layer requires `AWS_LAMBDA_EXEC_WRAPPER=/opt/otel-handler`
       (`https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Application-Signals-Enable-LambdaMain.html`:
       *"# Attach the ADOT JavaScript Lambda layer, then set the exec wrapper: `AWS_LAMBDA_EXEC_WRAPPER=/opt/otel-handler`"*).
  2. **Collector-less ADOT JS (`@aws/aws-distro-opentelemetry-node-autoinstrumentation`)**:
     - *Note on `@opentelemetry/api` global registration (`D2`)*: `@opentelemetry/api` registers its global
       `TracerProvider` under `globalThis[Symbol.for('opentelemetry.js.api.1')]`
       (`@opentelemetry/api/build/esm/internal/global-utils.js:6`), so bundling `@opentelemetry/api` into `main.js` does
       not by itself stop manual `trace.getTracer()` calls from finding an externally registered `TracerProvider`.
     - However, `@aws/aws-distro-opentelemetry-node-autoinstrumentation` (`0.13.0`) is ruled out for three concrete
       reasons proven from the AWS docs and its published npm package:
       - **ESM auto-instrumentation hooks do not intercept bundled `pg` or `ollama`**: Per
         `https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Application-Signals-SupportMatrix.html`
         (*"ESM is supported from ADOT Node.js SDK v0.6.0 and later by setting `NODE_OPTIONS=\"--import
         @aws/aws-distro-opentelemetry-node-autoinstrumentation/register
         --experimental-loader=@opentelemetry/instrumentation/hook.mjs\"` along with adding
         `@opentelemetry/instrumentation` as a dependency to the application"*), ESM auto-instrumentation relies on
         Node's runtime module loader hooks (`import-in-the-middle`). Because `apps/platform/chat/app/build.config.ts:5`
         and `apps/platform/db-migrate/app/build.config.ts:7` set `bundleDependencies: true`
         (`tools/build/src/plugins/deps.ts:119`), `esbuild` inlines `pg` and `ollama` directly into `dist/.../main.js`
         (with no `node_modules/` in `dist/`), so Node never resolves `import 'pg'` at runtime (and ADOT JS has no
         instrumentation for `ollama` at all; `build/src/register.js:216-218` only instruments LangChain, OpenAI Agents,
         and Vercel AI).
       - **`register.js` cannot be bundled into `main.js` (`format: 'esm'`)**:
         `@aws/aws-distro-opentelemetry-node-autoinstrumentation@0.13.0/build/src/register.js:11` contains a top-level
         `return;` statement (`// @ts-expect-error: top-level return is valid in CommonJS`), which is invalid in an ESM
         bundle, and pulls in 32 runtime dependencies (including `@aws-sdk/client-cloudwatch-logs`,
         `@opentelemetry/auto-instrumentations-node`, `acorn`, `pirates`, gRPC, Zipkin, and worker-thread Dynamic
         Instrumentation).
       - **ADOT JS's internal `OTLPAwsSpanExporter` is not exported and omits its own SigV4 dependencies from
         `dependencies`**: Inspection of `@aws/aws-distro-opentelemetry-node-autoinstrumentation@0.13.0` shows that
         `build/src/exporter/otlp/aws/traces/otlp-aws-span-exporter.js:21-30` defines `OTLPAwsSpanExporter` (using
         `OTLPAwsBaseExporter` at `build/src/exporter/otlp/aws/common/otlp-aws-base-exporter.js:13-98` and
         `AwsAuthenticator` at `build/src/exporter/otlp/aws/common/aws-authenticator.js:33-88`), **but**:
         1. `package.json:19-22` defines `"exports": { "./register": "./build/src/register.js", "./lite":
            "./build/src/opentelemetry-lite-sdk.js" }` (`./lite` only exports `UdpSpanExporter`,
            `opentelemetry-lite-sdk.d.ts:118`). `OTLPAwsSpanExporter` is not exported, so importing it fails with
            `ERR_PACKAGE_PATH_NOT_EXPORTED` (and violates `AGENTS.md` §6).
         2. `aws-authenticator.js:14-18` calls `require('@aws-sdk/credential-provider-node')`,
            `require('@aws-crypto/sha256-js')`, `require('@smithy/signature-v4')`, and
            `require('@smithy/protocol-http')`, yet `package.json:127-128` places `@smithy/protocol-http` and
            `@smithy/signature-v4` in `devDependencies` rather than `dependencies`.
         3. Internally, `otlp-aws-span-exporter.js:8,24` and `otlp-aws-base-exporter.js:55,79,88` simply call
            `ProtobufTraceSerializer.serializeRequest(items)` from `@opentelemetry/otlp-transformer` and sign headers via
            `SignatureV4` (`@smithy/signature-v4`), and then mutate private `_delegate._transport._transport._parameters`
            fields on `@opentelemetry/exporter-trace-otlp-proto`.
- **Decision: Manual Spans at Single-Chokepoint Wrappers + Programmatic SigV4 OTLP `http/protobuf` Exporter (`D2`)**:
  - Every boundary promised in `docs/competencies.md:169` (*"OpenTelemetry traces from browser to chat API to model and
    SQL, in X-Ray/CloudWatch"*) already passes through one repo-owned function:
    1. **HTTP server**: `createAppServer()` in `apps/platform/chat/app/src/server.ts` (extracts W3C `traceparent` via
       `W3CTraceContextPropagator`, starts an `http.server` span with OTel's default `RandomIdGenerator` per `C4`, and
       passes `traceId` to `withRequestContext`).
    2. **SQL queries & transactions**: `bind()` and `transaction()` in `libs/platform/shared/postgres/src/database.ts`
       and `runBootstrap()` / `runMigrate()` / `runSeed()` / `runReset()` in
       `apps/platform/db-migrate/app/src/commands.ts` (wraps each query, transaction, and migration command in an active
       `@opentelemetry/api` span and binds `traceId` to `ctx.trace_id`).
    3. **Model calls**: `createModelClient().chat()` in `libs/ollama/src/client.ts` (and the Bedrock `ModelClient` in
       Spec 012) (wraps each model call in a `gen_ai.chat` span).
    4. **Browser spans**: `POST /traces` in `platform-chat-app` validates and relays browser spans (stamped with
       `capstone.source = "browser-untrusted"`, `R1-C15`, `R1-C31`).
  - Spans are made through `platform-shared-tracing` (`inSpan`), the repo's one entry point to `@opentelemetry/api`,
    and exported by `platform-shared-telemetry` (Phase 2 plan P1, amendments A1 and A4): `startTracing` registers the
    `AsyncLocalStorage` context manager, the W3C propagator and a `TracerProvider` (`@opentelemetry/sdk-trace`) whose
    `SimpleSpanProcessor` sends each ended span at once (no batch timer a frozen Lambda could miss, critique R2-C26).
    Our `SigV4OtlpTraceExporter` implements `SpanExporter` (`@opentelemetry/sdk-trace`), serializes `ReadableSpan[]` with
    `ProtobufTraceSerializer.serializeRequest(spans)` (`@opentelemetry/otlp-transformer`), signs the `POST /v1/traces`
    request (`Content-Type: application/x-protobuf`) with `SignatureV4` (`@smithy/signature-v4` + `@smithy/core`'s
    `HttpRequest` and `Hash` + `@aws-sdk/credential-provider-node`, service `'xray'`), and sends it via Node 22's
    built-in `fetch()` to `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` (`https://xray.us-east-1.amazonaws.com/v1/traces` on
    `CapstoneChatLambda`; unset on `CapstoneMigrateLambda`, which then makes spans without sending them, R4).
- **Dependency Synopses for Retained OpenTelemetry & SigV4 Packages (`D2.3`)**:
  1. **`@opentelemetry/api` (`1.10.0`, a dependency of `platform-shared-tracing` only)**:
     - **What**: Official OpenTelemetry JavaScript API (`trace`, `context`, `propagation`, `SpanKind`, `SpanStatusCode`).
     - **Why**: Creates manual spans at our HTTP, SQL, migration, and model chokepoints and exposes the active span's
       `traceId`/`spanId` to `platform-shared-logging`.
     - **How chosen & Top 3 alternatives**:
       1. `@opentelemetry/api` *(Chosen)*: Zero-dependency W3C/CNCF standard API; safe no-op when no SDK is registered.
       2. `aws-xray-sdk-core`: Entered maintenance mode on 2026-02-25 (`C3` proof `XL`); non-standard API.
       3. `@aws-lambda-powertools/tracer`: Wraps `aws-xray-sdk-core` (maintenance mode).
       4. *Roll our own*: Would not interoperate with `@opentelemetry/sdk-trace` or `ProtobufTraceSerializer`.
  2. **`@opentelemetry/core` (`3.1.1`)**:
     - **What**: Core OpenTelemetry utilities (`W3CTraceContextPropagator`, `ExportResultCode`, `hrTime`).
     - **Why**: Parses and formats W3C `traceparent`/`tracestate` headers and provides `ExportResultCode` for
       `SpanExporter`.
     - **How chosen & Top 3 alternatives**:
       1. `@opentelemetry/core` *(Chosen)*: First-party OTel package already required by `@opentelemetry/sdk-trace`
          and `@opentelemetry/otlp-transformer`.
       2. `@opentelemetry/propagator-aws-xray`: Only needed for legacy `X-Amzn-Trace-Id` propagation; our browser and
          services use standard W3C `traceparent`.
       3. Third-party `traceparent` npm package: Unmaintained and lacks `ExportResultCode` / `hrTime`.
       4. *Roll our own regex parser*: Violates our native-tooling and no-regex-parsing rules when `@opentelemetry/core`
          is already in the OTel dependency tree.
  3. **`@opentelemetry/sdk-trace` (`3.1.1`; with `@opentelemetry/resources` and `@opentelemetry/context-async-hooks`
     `3.1.1`)**:
     - **What**: Official platform-agnostic OpenTelemetry trace SDK (`TracerProvider`, `SimpleSpanProcessor`, random W3C
       ids, `ReadableSpan`, `SpanExporter`). It replaces the deprecated `@opentelemetry/sdk-trace-base`, whose last
       version refuses `@opentelemetry/api` 1.10 (Phase 2 plan P1).
     - **Why**: Manages span lifecycle, parent-child context propagation (`AsyncLocalStorage`), random ids (`C4`), and
       span export without pulling in Node monkey-patchers.
     - **How chosen & Top 3 alternatives**:
       1. `@opentelemetry/sdk-trace` *(Chosen)*: Lightweight, pure-JS trace engine that bundles cleanly into
          `main.js`.
       2. `@opentelemetry/sdk-node`: Pulls in `@opentelemetry/auto-instrumentations-node`, gRPC, metrics, and log SDKs we
          do not use.
       3. `@aws/aws-distro-opentelemetry-node-autoinstrumentation`: Pulls in 32 dependencies and cannot be bundled into
          ESM (`register.js:11`).
       4. *Roll our own `TracerProvider`*: Re-implementing `ReadableSpan` and `BatchSpanProcessor` would duplicate
           hundreds of lines of spec-compliant OTel state management required by `ProtobufTraceSerializer`.
  4. **`@opentelemetry/otlp-transformer` (`0.301.1`)**:
     - **What**: Official OpenTelemetry serializer (`ProtobufTraceSerializer`) that encodes `ReadableSpan[]` into OTLP
       `ExportTraceServiceRequest` `application/x-protobuf` binary wire format.
     - **Why**: AWS X-Ray's OTLP endpoint (`https://xray.us-east-1.amazonaws.com/v1/traces`) requires OTLP
       `application/x-protobuf` payloads (`https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-OTLPEndpoint.html`),
       and `OTLPAwsSpanExporter` (`otlp-aws-span-exporter.js:8,24`) uses `ProtobufTraceSerializer` from this exact
       package.
     - **How chosen & Top 3 alternatives**:
       1. `@opentelemetry/otlp-transformer` *(Chosen)*: Official OTel protobuf encoder used by `OTLPAwsSpanExporter`
          itself, without the HTTP transport wrapper of `@opentelemetry/exporter-trace-otlp-proto`.
       2. `@opentelemetry/exporter-trace-otlp-proto`: Wraps `@opentelemetry/otlp-transformer` in a private
          `_delegate._transport` class that does not support per-request body-dependent SigV4 headers without mutating
          private fields (`otlp-aws-base-exporter.js:88`).
       3. `protobufjs` + raw `.proto` files: Requires shipping and compiling OTel `.proto` schemas ourselves.
       4. *Roll our own protobuf wire encoder*: Error-prone binary wire encoding for nested OTel `ResourceSpans` /
          `ScopeSpans` / `Span` messages.
  5. **`@smithy/signature-v4` (`5.7.5`), `@smithy/core` (`3.40.0`, `HttpRequest` from `/protocols` and `Hash` from
     `/serde`), and `@aws-sdk/credential-provider-node` (`3.972.96`)**:
     - **What**: The official AWS SDK v3 / Smithy SigV4 request signer (`SignatureV4`), HTTP request struct
       (`HttpRequest`), SHA-256 hash (`Hash`), and Lambda/Node credential chain (`defaultProvider`), already present in
       `pnpm-lock.yaml` as transitive dependencies of `@aws-sdk/client-ssm`. `@smithy/core` replaces the deprecated
       `@smithy/protocol-http` and `@aws-crypto/sha256-js` that
       `@aws/aws-distro-opentelemetry-node-autoinstrumentation`'s own `aws-authenticator.js:14-18` uses (Phase 2 plan
       P1).
     - **Why**: Signs each `POST /v1/traces` protobuf payload with AWS SigV4 (`service: 'xray'`, `region: 'us-east-1'`)
       using the Lambda execution role's credentials (including automatic `x-amz-security-token` and
       `x-amz-content-sha256` headers).
     - **How chosen & Top 3 alternatives**:
       1. `@smithy/signature-v4` + `@smithy/core` + `@aws-sdk/credential-provider-node` *(Chosen)*: Official AWS SDK v3
          modular packages (already in the workspace lockfile via `@aws-sdk/*`; the same signing `aws-authenticator.js:14-18`
          does, without its deprecated packages).
       2. `aws4` npm package: Third-party CJS library (last published 2023) that does not use the AWS SDK v3 credential
          provider chain.
       3. `@aws-sdk/client-xray` (`PutTraceSegmentsCommand`): Uses the legacy X-Ray segment JSON format (entering
          maintenance mode per `C3` proof `XL`) rather than standard OpenTelemetry OTLP `/v1/traces`.
       4. *Roll our own SigV4 canonical request & HMAC-SHA256 signer with `node:crypto`*: Re-implementing AWS SigV4
          canonical header sorting, URI encoding, credential-scope derivation, and credential rotation from scratch
          violates `[Prefer native tooling]` when AWS's own `@smithy/signature-v4` is already in `pnpm-lock.yaml`.

---

## R11. Core Web Vitals Lab Gate (`@lhci/cli`, `R1-C14`, `R1-C24`, `R1-C41`) & SBOM (`pnpm sbom`)

- **Lighthouse CI (`e2e-lhci` in `tools-test-e2e`)**:
  - CI runs `pnpm nx affected -t lhci` (Phase 3 plan A2), which runs `host-e2e:lhci` when it is affected (its
    `nx.implicitDependencies` include `platform-chat-app`, which `lhci` starts). The target invokes `e2e-lhci`, which
    builds the Lighthouse CI config in code (`lhciConfig()` in `tools/test/e2e/src/lhci.ts`; there is no
    `lighthouserc.json`, Phase 3 plan P4), builds and publishes `host-app`, `chat-app`, and
    `design-system-sample-app` to `dist/reports/apps/web/ui/host/e2e/cdn`, starts `serve-cdn` and `platform-chat-app`,
    runs 3 desktop-preset Lighthouse runs (`numberOfRuns: 3`, median aggregation) against `/capstone` and
    `/capstone/chat` using Playwright's `chromium.executablePath()`, writes reports to
    `dist/reports/apps/web/ui/host/e2e/lhci/`, and asserts `categories:accessibility = 1.0` (`error`) and
    `cumulative-layout-shift < 0.1` (`error`), with `warn` on shared-runner-sensitive `largest-contentful-paint < 2500`
    and `total-blocking-time < 200` (`R1-C14`, `R1-C24`, `R1-C41`).
- **SBOM (`pnpm sbom`)**:
  - Uses native `pnpm sbom --sbom-format cyclonedx --prod --out dist/reports/sbom.cdx.json` (built into `pnpm 12.10.1`),
    generated in `deploy.yml` on the normal path only (not on a `rollback_registry` dispatch), before its provenance
    attestation, which runs only when the repository is public: artifact attestations need a public repository on this
    plan (`R1-C12`, critique R2-C20, R4-C24).
