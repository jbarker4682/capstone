# Quickstart: GitHub Actions CI & AWS Demo Deployment

**Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

## Terms

- **One-time human AWS bootstrap**: The initial `tools-infra:init-secrets`, `cdk bootstrap`, and `CapstoneGithubOidcStack` deployment run locally by the owner using `aws login` (`capstone-demo` profile, `josh-admin` with MFA), plus the first `CapstoneDemoStack` create (the owner's local `tools-infra:deploy` in T030). `deploy.yml` first runs on the push of spec 013's merge commit to `main` (it triggers on `main` only, and the `demo` environment allows only `main`); from then on GitHub Actions deploys `CapstoneDemoStack` via OIDC.
- **IAM change approval**: The prompt `cdk deploy` shows before deploying changes that widen IAM permissions, waiting for the person at the terminal to answer `y`. `tools-infra:deploy-oidc` keeps it (no `--require-approval never`).
- **Agent `!` shell**: A command an AI agent runs for you (for example Claude Code's `!` prefix) has no terminal to type into, so it cannot answer a prompt such as the IAM change approval.
- **AWS MCP server**: The MCP server ([docs/glossary.md](../../docs/glossary.md)) that gives an agent AWS API calls; in T030 the agent used it for read-only checks.
- **Revert commit**: A new commit on `main` that undoes an earlier one; merging it redeploys the stack and apps without that change.
- **Internet gateway**: The VPC part that lets traffic in from and out to the public internet; the demo VPC has none.
- **Smoke test, egress-only internet gateway, dual-stack**: see [docs/glossary.md](../../docs/glossary.md).
- **Registry pointer rollback**: Updating `registry.json` in S3 and invalidating `/registry.json` and `/capstone/index.html` on CloudFront to switch the live web application to a previously published bundle version without rebuilding.
- **OIDC**: OpenID Connect; see [OIDC](../../docs/glossary.md#oidc-openid-connect).
- **OAC**: Origin Access Control; see [OAC](../../docs/glossary.md#oac-origin-access-control).
- **OTLP**: OpenTelemetry Protocol; see [OTLP](../../docs/glossary.md#otlp-opentelemetry-protocol).
- **Transaction Search**: CloudWatch Logs / X-Ray OTLP ingestion destination; see [Transaction Search](../../docs/glossary.md#transaction-search).
- **Commit status, ruleset**: see [docs/glossary.md](../../docs/glossary.md) (CI and GitHub).
- **Pre-release snapshot**: Copies of the live `/registry.json` and `/capstone/index.html` that `release-s3` saves before it writes, so `release-s3 --restore` can put back both.
- **Auto-merge**: A pull request marked to merge itself once every requirement passes (`gh pr merge --auto`).

---

## 1. Verify the Pre-Commit Hook Locally (`#108` & `gitleaks`)

1. Ensure the Git hooks path is configured (set automatically by `pnpm install`):
   ```bash
   pnpm run prepare
   git config --get core.hooksPath
   # Expected: .githooks
   ```
2. **Verify secret detection**:
   - Create a temporary file containing a fake private key header, stage it (`git add`), and run `git commit -m "test"`.
   - Expected: `gitleaks` blocks the commit with a redacted finding and non-zero exit code. Unstage and delete the temporary file.
3. **Verify `schema-sync` unstaged check (`#108`, `R1-C21`, `R1-C38`)**:
   - Make a real column or table change in `libs/platform/shared/fin-data/src/schema/expenses.ts` (for example, temporarily adding a column definition) without running `schema-sync`, stage only `libs/platform/shared/fin-data/src/schema/expenses.ts`, and run `git commit -m "test"`.
   - Expected: `.githooks/pre-commit` first runs `gitleaks git --pre-commit --staged --redact --verbose` (and exits `1` with an install hint for v8.30.1 if `gitleaks` is missing), then `pnpm nx affected -t schema-sync --uncommitted`, which regenerates `libs/platform/shared/fin-data/migrations/**` and `libs/platform/shared/fin-data/erd.md` in the working tree; the hook lists every generated file under `':(glob)**/migrations/**' ':(glob)**/erd.md'` that is unstaged (`git diff --name-only`) or untracked (`git ls-files --others --exclude-standard`), prints `pre-commit: generated schema files are not staged:` followed by their paths and `Stage them, run the tests again, and commit again.`, and exits `1`. Staged generated files pass. Restore the working tree (`git checkout -- . && git clean -fd libs/platform/shared/fin-data/migrations`).

---

## 2. Verify `#80` (Docker-Missing Check) & `#127` (E2E `implicitDependencies`)

1. **Verify `nx affected` selects e2e suites when an app changes (`#127`, `R1-C16`)**:
   ```bash
   pnpm nx show projects --affected -t e2e --files=apps/platform/chat/app/src/server.ts
   # Expected output includes: platform-chat-e2e and chat-e2e
   pnpm nx show projects --affected -t e2e --files=apps/web/ui/chat/app/src/bootstrap.tsx
   # Expected output includes: chat-e2e and host-e2e
   ```
2. **Verify `tools-test-isolated` writes separate browser and Node JUnit files (`#18` comment 2)**:
   ```bash
   CI=true pnpm nx run tools-test-isolated:functional --skip-nx-cache
   ls -la dist/reports/tools/test/isolated/functional/
   # Expected: both junit.xml and junit-node.xml exist
   ```
3. **Verify Docker-missing detection by step (`#80`)**:
   ```bash
   DOCKER_HOST=unix:///nonexistent/docker.sock pnpm nx run platform-shared-postgres:functional --skip-nx-cache
   # Expected: fails at ensureDockerRunning() / getContainerRuntimeClient() with:
   # "Docker is not running or not reachable: start Docker Desktop and run the tests again."
   ```

---

## 3. One-Time Human AWS & GitHub Environment Bootstrap (Owner Only)

> **Security & Credential Partitioning (`handoff.md`)**:
> - **Bitwarden** is for the owner's local developer tokens and break-glass items only; no application, CI workflow, or CDK code reads Bitwarden.
> - **AWS SSM Parameter Store** (`/capstone/demo/secrets/*`) holds all runtime secrets.
> - **GitHub Secrets** holds CI tokens (`NX_CLOUD_ACCESS_TOKEN_READ_ONLY` at repo level; `NX_CLOUD_ACCESS_TOKEN_READ_WRITE` in the `demo` Environment).
> - `josh-admin` (`capstone-demo` profile) is for local human bootstrap only. CI never uses `josh-admin`.

Who ran what in T030: the owner ran `aws login` (step 1), the Transaction Search check `aws xray get-trace-segment-destination` (step 2), `init-secrets` (step 3), `verify-guardrails` (step 4), `bootstrap` and `deploy-oidc` (step 5, in their own terminal), the first `tools-infra:deploy` (step 7), `install` and `seed` (step 8), and `publish-s3` and `release-s3` for versions A and B and the rollback (steps 9 to 11). The agent ran read-only AWS checks through the AWS MCP server (the OIDC stack's status, termination protection and stack policy), the smoke runs, the trace lookups in CloudWatch Logs and Transaction Search, and the edge timing of the rollback (step 11).

1. **Sign in to AWS CLI in `us-east-1`**:
   ```bash
   aws login --profile capstone-demo
   AWS_PROFILE=capstone-demo aws sts get-caller-identity
   # Expected: Account <aws-account-id>
   ```
2. **Enable CloudWatch Transaction Search (one-time account prerequisite for OTLP `/v1/traces`, `C3`)**:
   ```bash
   AWS_PROFILE=capstone-demo aws logs put-resource-policy \
     --policy-name TransactionSearchXRayAccess \
     --policy-document '{"Version":"2012-10-17","Statement":[{"Sid":"TransactionSearchXRayAccess","Effect":"Allow","Principal":{"Service":"xray.amazonaws.com"},"Action":"logs:PutLogEvents","Resource":["arn:aws:logs:us-east-1:<aws-account-id>:log-group:aws/spans:*","arn:aws:logs:us-east-1:<aws-account-id>:log-group:/aws/application-signals/data:*"],"Condition":{"ArnLike":{"aws:SourceArn":"arn:aws:xray:us-east-1:<aws-account-id>:*"},"StringEquals":{"aws:SourceAccount":"<aws-account-id>"}}}]}'
   AWS_PROFILE=capstone-demo aws xray update-trace-segment-destination --destination CloudWatchLogs
   AWS_PROFILE=capstone-demo aws xray update-indexing-rule --name "Default" --rule '{"Probabilistic": {"DesiredSamplingPercentage": 1}}'
   # Read-only check before T030's deploy: the destination is CloudWatchLogs, status ACTIVE
   AWS_PROFILE=capstone-demo aws xray get-trace-segment-destination
   ```
3. **Initialize SSM `SecureString` parameters (`tools-infra:init-secrets`, `C7` / `D4` / ADR 0057)**:
   ```bash
   AWS_PROFILE=capstone-demo pnpm nx run tools-infra:init-secrets
   # Creates /capstone/demo/secrets/admin and /capstone/demo/secrets/demo/{migrator,audit_reader,fin_reader,fin_writer}
   ```
4. **Verify the $20 AWS Budget and $5 Cost Anomaly Detection monitor**:
   ```bash
   AWS_PROFILE=capstone-demo pnpm nx run tools-infra:verify-guardrails
   ```
5. **Bootstrap AWS CDK in `<aws-account-id>/us-east-1`, deploy the GitHub OIDC stack (`terminationProtection: true`), and apply the CloudFormation stack policy (`Deny Update:*`, `C5` / `D3`)**:
   ```bash
   AWS_PROFILE=capstone-demo pnpm nx run tools-infra:bootstrap
   AWS_PROFILE=capstone-demo pnpm nx run tools-infra:deploy-oidc
   # Runs: cdk deploy CapstoneGithubOidcStack (it asks to approve the IAM changes: answer y)
   # Followed by: aws cloudformation set-stack-policy --stack-name CapstoneGithubOidcStack \
   #   --stack-policy-body "$(node bin/stack-policy.js)"
   AWS_PROFILE=capstone-demo aws cloudformation get-stack-policy --stack-name CapstoneGithubOidcStack
   ```
   - Run `deploy-oidc` in your own terminal: it asks for IAM change approval (no `--require-approval never`), and an agent's `!` shell cannot answer the prompt. The policy body (`Deny Update:*` on `Principal: "*"`, `Resource: "*"`) comes from the `stack-policy` bin (`tools/infra/bin/stack-policy.js`), so it has one source.
6. **Configure the `demo` GitHub Environment on `jbarker4682/capstone` (`R1-C13`)**:
   - Create GitHub Environment `demo`, restricted to deployment branch `main`.
   - Move `NX_CLOUD_ACCESS_TOKEN_READ_WRITE` into the `demo` Environment secrets (leaving `NX_CLOUD_ACCESS_TOKEN_READ_ONLY` at repository level for pull requests).
   - The `main` ruleset is set at Phase 6, right before spec 013's merge ([contracts/ci-pipeline.md](./contracts/ci-pipeline.md) section 4): a no-bypass `Require CI on main` ruleset requiring the `verify` commit status and the `Greptile Review` check (strict), with auto-merge on. The Nx Cloud check is not required (critique R2-C22).
7. **Create `CapstoneDemoStack` locally** (the first create; `deploy.yml` runs only from `main`). It writes `dist/tools/infra/cdk-outputs.json`, from which `publish-s3` and `release-s3` below read the bucket, distribution id and CloudFront URL:
   ```bash
   AWS_PROFILE=capstone-demo pnpm nx run tools-infra:deploy
   ```
8. **Install and seed the `demo` tenant**:
   ```bash
   AWS_PROFILE=capstone-demo pnpm nx run tools-infra:invoke-migrate -- --command install --tenant demo
   AWS_PROFILE=capstone-demo pnpm nx run tools-infra:invoke-migrate -- --command seed --tenant demo
   ```
   - A successful `install` is the IPv6 egress check: it reads its secrets from SSM (dual-stack `ssm.us-east-1.api.aws`), and the migration Lambda's only way out is the egress-only gateway over IPv6 (the VPC has no internet gateway and no NAT gateway).
9. **Release version A and smoke-test it** (`<A sha7>` is the first 7 characters of that commit's id; versions are `0.0.1-git-<sha7>`):
   ```bash
   AWS_PROFILE=capstone-demo pnpm nx run tools-deploy:publish-s3 -- --version-suffix git-<A sha7>
   AWS_PROFILE=capstone-demo pnpm nx run tools-deploy:release-s3 -- --registry apps/web/ui/host/app/registry/local.json --version-suffix git-<A sha7>
   CLOUDFRONT_URL=<url> pnpm nx run host-e2e:smoke
   ```
10. **Release version B the same way and smoke-test it** (the same three commands with `git-<B sha7>`).
11. **Roll back by pointer to version A and smoke-test it in a fresh browser** (Playwright opens a new browser context for each test, so no browser cache carries over from version B):
    ```bash
    AWS_PROFILE=capstone-demo pnpm nx run tools-deploy:release-s3 -- --registry-override chat-app=0.0.1-git-<A sha7>
    CLOUDFRONT_URL=<url> pnpm nx run host-e2e:smoke
    ```

---

## 4. Verify Repeatable Demo `seed` and `reset`

1. **Local Docker PostgreSQL**:
   ```bash
   pnpm nx run platform-db-migrate-app:db-up
   pnpm nx run platform-db-migrate-app:db-seed
   # Expected first run: "seeded 60"
   pnpm nx run platform-db-migrate-app:db-seed
   # Expected second run: "already seeded (60 active rows)" (zero duplicate rows)
   pnpm nx run platform-db-migrate-app:db-reset
   # Expected: "reset 60 (soft-deleted 60)"
   ```
2. **Hosted AWS RDS PostgreSQL 17 (via Lambda invoke)**:
   ```bash
   AWS_PROFILE=capstone-demo pnpm nx run tools-infra:invoke-migrate -- --command seed --tenant demo
   # Or the raw call:
   AWS_PROFILE=capstone-demo aws lambda invoke \
     --function-name capstone-demo-db-migrate \
     --payload '{"command":"seed","tenant":"demo"}' \
     --cli-binary-format raw-in-base64-out \
     /tmp/migrate-out.json && cat /tmp/migrate-out.json
   ```

---

## 5. Verify Live AWS Deployment, Trace Correlation, & Pointer Rollback

1. **Smoke test the live CloudFront distribution**:
   ```bash
   CLOUDFRONT_URL="https://<distribution-domain>" pnpm nx run host-e2e:smoke --skip-nx-cache
   ```
2. **Verify W3C `traceId` propagation (`GET /api/chat/health` and `POST /api/chat/traces` with `x-amz-content-sha256`, `C2` / `C3` / `C4`)**:
   ```bash
   TRACE_ID="4bf92f3577b34da6a3ce929d0e0e4736"
   curl -i -H "traceparent: 00-${TRACE_ID}-00f067aa0ba902b7-01" \
     "https://<distribution-domain>/api/chat/health"

   # Span times are decimal strings, not JSON numbers (contracts/aws-infra-and-cli.md 4.3)
   BODY="{\"spans\":[{\"traceId\":\"${TRACE_ID}\",\"spanId\":\"1111222233334444\",\"name\":\"browser.navigation\",\"startTimeUnixNano\":\"1762800000000000000\",\"endTimeUnixNano\":\"1762800000100000000\"}]}"
   BODY_SHA256=$(printf '%s' "$BODY" | sha256sum | cut -d' ' -f1)
   curl -i -X POST \
     -H "Content-Type: application/json" \
     -H "x-amz-content-sha256: ${BODY_SHA256}" \
     -d "$BODY" \
     "https://<distribution-domain>/api/chat/traces"
   # Expected: HTTP/2 202 {"status":"accepted","relayed":1}
   ```
   - Confirm CloudWatch Logs for `/aws/lambda/capstone-demo-chat-api` contains a JSON log line with `"traceId":"<TRACE_ID>"` and CloudWatch Transaction Search (`aws/spans`) / X-Ray records the matching trace with `"capstone.source":"browser-untrusted"` on the relayed browser span.
3. **Verify 1-minute registry pointer rollback**:
   - Trigger `.github/workflows/deploy.yml` via `workflow_dispatch` with `rollback_registry: chat-app=0.0.1-git-0b7a98c` (space-separated `<app-id>=<version>` pairs; the workflow passes each as one `--registry-override`), or run `pnpm nx run tools-deploy:release-s3 -- --registry-override chat-app=0.0.1-git-0b7a98c`. Pairs, not JSON: Nx drops the double quotes from a JSON argument it forwards after `--` (found in the T030 rollback run). `release-s3 --restore dist/tools/deploy/previous` instead puts back the last pre-release snapshot of `registry.json` and `/capstone/index.html`.
   - Either way only the web pointers move (`registry.json` and `/capstone/index.html`): the chat API Lambda, the migration Lambda and database changes stay as deployed; undoing those needs a revert commit on `main`, which redeploys (critique R3-C31).
   - Fetch `https://<distribution-domain>/registry.json` and confirm the `chat` entry's `location` is `/chat-app/0.0.1-git-0b7a98c/` (the host loads `<location>mf-manifest.json`), without rebuilding any bundle.

---

## 6. Go-Public Checklist (Before 2026-12-01 Public Demo)

- When switching `jbarker4682/capstone` from private to public on GitHub:
  1. Enable **GitHub Secret Scanning** and **Push Protection** at the repository level in GitHub Settings -> Code security.
  2. Confirm the `Require CI on main` ruleset requires the `verify` commit status (`ci.yml`) and the `Greptile Review` check with no bypass actors.
