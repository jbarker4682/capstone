# tools-infra

Repo infrastructure (spec 013, extended in spec 012): the AWS CDK app for the demo (two stacks), the commands the
deploy needs, a check that AWS access works, the CI base, and tests that keep the pre-commit hook and the GitHub
workflows safe. Like every tools project, none of its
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
    deployTest["deploy-workflow.unit.ts<br/>sonar-main-workflow.unit.ts"]
    stackTests["github-oidc-stack.unit.ts<br/>demo-stack.unit.ts<br/>(Template.fromStack)"]
    cmdTests["aws-check, ci-base, verified-pr,<br/>init-secrets, invoke-migrate,<br/>verify-guardrails .unit.ts"]
  end
  hookTest -->|"temp git repo,<br/>stub gitleaks and pnpm"| hook[".githooks/pre-commit<br/>.gitleaks.toml"]
  ciTest -->|"readWorkflow()<br/>(src/workflow.ts)"| ci[".github/workflows/ci.yml<br/>job checks, then e2e and sonar"]
  ci -->|"node tools/infra/bin/ci-base.js"| base["CI base: last passing<br/>commit in history,<br/>else merge base"]
  ci -->|"job verify-status:<br/>every job's result"| status["commit status verify<br/>+ Flaky task warning"]
  ci -->|"open PR into main:<br/>every project's LCOV"| csonar["ci.yml job sonar<br/>id-token, no project code"]
  csonar -->|"OIDC sign-in, baseline wait,<br/>PR scan, gate decides verify"| sq["SonarQube Cloud"]
  deployTest -->|"readWorkflow()"| dverified
  subgraph deployYml[".github/workflows/deploy.yml (push to main, dispatch)"]
    dverified["job verified<br/>verified-pr: same tree as<br/>a PR head that passed verify"]
    dchecks["jobs checks, e2e<br/>no id-token<br/>only when not verified"]
    djob["job deploy<br/>OIDC sign-in, deploy role"]
    dsonar["job sonar<br/>id-token for Sonar only"]
    dverified -->|"verified"| djob
    dverified -->|"not verified"| dchecks
    dchecks -->|"needs"| djob
    dchecks -->|"needs"| dsonar
    dsonar -->|"gate passed"| djob
  end
  dsonar -->|"OIDC sign-in, main scan,<br/>gate decides the deploy"| sq
  deployTest -->|"readWorkflow()"| smain[".github/workflows/sonar-main.yml<br/>after a verified merge:<br/>main scan from the PR run's LCOV"]
  smain -->|"OIDC sign-in, main scan<br/>(the next PR's baseline)"| sq
  subgraph app[tools-infra/src/cdk-app.ts]
    oidc["CapstoneGithubOidcStack<br/>OIDC provider, deploy role,<br/>stack policy"]
    demo["CapstoneDemoStack<br/>VPC, RDS, migrate + chat + data-mcp Lambdas,<br/>Bedrock and X-Ray endpoints,<br/>S3 + CloudFront, Cognito"]
  end
  stackTests --> oidc
  stackTests --> demo
  cmdTests --> cmds["tools-infra/bin/*.js<br/>ci-base, verified-pr, init-secrets,<br/>invoke-migrate, stack-policy,<br/>verify-guardrails"]
  cmdTests -->|"fake probes"| awscheck["tools-infra/bin/aws-check.js<br/>(root: pnpm aws:check)"]
  demo -->|"code from"| builds["dist/apps/platform/db-migrate/app<br/>dist/apps/platform/chat/app<br/>dist/apps/platform/data-mcp/app"]
  app -->|"tools-infra:synth"| out["dist/tools/infra/cdk.out"]
  out -->|"tools-infra:deploy<br/>tools-infra:deploy-oidc (owner)"| aws["AWS us-east-1"]
  cmds -->|"SSM, Budgets, Cost Explorer,<br/>Lambda invoke"| aws
  awscheck -->|"sts get-caller-identity --profile<br/>(after aws and uvx --version)"| aws
  awscheck -->|"uvx mcp-proxy-for-aws --read-only:<br/>connect, listTools"| awsmcp["aws-mcp server<br/>aws-mcp.us-east-1.api.aws"]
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
  migration Lambda in the egress subnets (`lambda-handler.handler`, IPv6 outbound allowed, no traces endpoint: the
  endpoint security group below admits only chat and data-mcp); the chat Lambda and the data-mcp Lambda in the same
  subnets behind the web adapter (`run.sh`), with interface endpoints for Bedrock Runtime and X-Ray (see
  [Chat in the VPC](#chat-in-the-vpc)); the CDN bucket and CloudFront (origin access control to S3 and to the chat
  function URL; `/capstone*` rewritten to the host page; `/api/chat/*` never cached); two-year log groups and error
  alarms for all three functions; a Cognito pool for later. The three Lambda code folders are props
  (`migrateCodeDir`, `chatCodeDir`, `dataMcpCodeDir`), so tests synth with a temporary folder.

The CDK CLI's telemetry and usage reporting are off: `cdk.json` sets `"cli-telemetry": false`, and every `cdk`
script passes `--no-version-reporting --no-notices` (AWS CDK guide, "Configure AWS CDK CLI telemetry"), so a synth
sends nothing and deployed templates carry no `AWS::CDK::Metadata`.

**Workaround:** `tsconfig.json` and `tsconfig.unit.json` turn off `exactOptionalPropertyTypes` for this project
only. `aws-cdk-lib`'s own classes (`Vpc`, `Bucket`) do not satisfy their interfaces (`IVpc`, `IBucket`) under that
option, so every CDK use fails to compile; every other strict option stays on (spec 013 Phase 4, owner 2026-11-13).

## Chat in the VPC

**Status: synthesized and unit-tested, not deployed.** Spec 012 Phase 7 (#221, plan P5) changed
`src/demo-stack.ts`; the stack running in AWS is still spec 013's, with the chat Lambda outside the VPC. The change
deploys through `deploy.yml` after spec 012 merges to `main`. Decision and costs:
[ADR 0068](../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md), which supersedes ADR 0062 items
6 and 7.

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/621f6f0c-5f3c-4c49-ad2a-10a22603c5f8/diagrams/0f0681f2-249e-4eb8-bff4-024e42c59102/version/v0.1/edit)

```mermaid
flowchart LR
  cf["CloudFront /api/chat/* (OAC)"] -->|"SigV4, RESPONSE_STREAM URL"| chat
  subgraph vpc["VPC: dual-stack, no NAT, IPv6 out through the egress-only gateway"]
    subgraph egress["egress subnets"]
      chat["capstone-demo-chat-api<br/>150 s, chat security group"]
      mcp["capstone-demo-data-mcp<br/>30 s, data-mcp security group"]
      subgraph az1["us-east-1a only"]
        br["interface endpoint<br/>bedrock-runtime, private DNS<br/>443 from chat, data-mcp"]
        xr["interface endpoint<br/>xray, private DNS<br/>443 from chat, data-mcp"]
      end
    end
    db[("RDS PostgreSQL 17<br/>isolated subnets")]
  end
  chat -->|"SigV4, service lambda"| url["data-mcp Function URL<br/>AWS_IAM, BUFFERED<br/>only chat granted"]
  url --> mcp
  chat -->|"5432"| db
  mcp -->|"5432"| db
  chat -->|"443; InvokeModel granted only<br/>with -c bedrockEnabled=true"| br
  chat -->|"443, OTLP traces"| xr
  mcp -->|"443, OTLP traces"| xr
  chat -->|"IPv6, GetParameters on its 4 names"| ssm["SSM Parameter Store<br/>dual-stack endpoint"]
  mcp -->|"IPv6, GetParameters on its 3 names"| ssm
  br --> bedrock["Amazon Bedrock<br/>us.anthropic.claude-haiku-5-5"]
  xr --> xray["X-Ray, Transaction Search"]
```

What `src/demo-stack.ts` adds (names from `src/names.ts`):

- **Chat Lambda in the VPC** (`capstone-demo-chat-api`): the egress subnets, IPv6 for dual-stack, its own security
  group (IPv4 and IPv6 out). Timeout 150 s, past the turn's own deadline (`MODEL_TIMEOUT_MS=120000`), so the service
  ends and records a slow turn, not Lambda. Real settings replace spec 013's placeholders: `DATABASE_URL` (database
  `demo`, TLS `verify-full`, no login: each service puts its own in), the password files for `chat_wrtr_lgn`,
  `fin_rdr_lgn` and `chat_fin_orc_lgn` (`CHAT_FIN_ORCHESTRATOR_PASSWORD_FILE`, the unit of work's login, through which
  `POST /actions` writes a Form's action since #222 T041; the fin writer's file was dropped then),
  `INTERNAL_CONTEXT_SECRET_FILE`, `DATA_MCP_URL` (the data-mcp URL plus `mcp`),
  `DATA_MCP_AUTH=aws_iam`, `MODEL_PROVIDER=bedrock`, `BEDROCK_MODEL_ID=us.anthropic.claude-haiku-5-5`, the X-Ray
  traces endpoint and `SSM_SECRET_FILES`. Its own Function URL stays `AWS_IAM` with `RESPONSE_STREAM`, behind
  CloudFront's OAC.
- **Data-mcp Lambda** (`capstone-demo-data-mcp`): `run.sh` under the same web adapter layer, Node.js 22 on arm64,
  active tracing, in the egress subnets with its own security group, timeout 30 s (one MCP request is one database
  read). Its Function URL is `BUFFERED` with `AWS_IAM` auth, and only chat is granted it (`grantInvokeUrl`, which
  gives `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction`); chat signs each call with SigV4 for service
  `lambda`. Settings: `DATABASE_URL` as chat's, `FIN_READER_PASSWORD_FILE`, `INTERNAL_CONTEXT_SECRET_FILE`,
  `INTERNAL_CONTEXT_PREVIOUS_SECRET_FILE`, the X-Ray traces endpoint and `SSM_SECRET_FILES`. Its log group and error
  alarm come from the same helpers as the others. Output: `DataMcpFunctionName`.
- **Two interface endpoints** (`bedrock-runtime` and `xray`): private DNS on, in the egress subnet of `us-east-1a`
  only, behind an endpoint security group that takes 443 only from the chat and data-mcp groups (`open: false`).
  Private DNS makes the usual host names resolve to the endpoints, so the code keeps its usual endpoints. A zone
  outage in `us-east-1a` takes chat's model and trace calls with it, which the demo accepts.
- **Database ingress:** 5432 from the chat and data-mcp security groups, beside the migration job's rule.
- **Secrets by name:** each function's role may `ssm:GetParameters` on exactly the parameters it reads, and no
  path. Chat: `/capstone/demo/secrets/demo/{chat_wrtr_lgn,fin_rdr_lgn,chat_fin_orc_lgn}` and
  `/capstone/demo/context/current`. Data-mcp: `/capstone/demo/secrets/demo/fin_rdr_lgn` and
  `/capstone/demo/context/{current,previous}`. Each login's parameter is named by the login without its tenant.
  `SSM_SECRET_FILES` is a JSON map from each of those names to its file under `/tmp/secrets` (for example
  `/capstone/demo/context/current` to `/tmp/secrets/context/current`); `materializeSsmFiles()` in
  `platform-shared-postgres` fetches them in one call at cold start. A path grant is left out because
  `GetParametersByPath` is not authorized against the parameters it returns, and the path also holds the admin and
  migrator passwords. The migration job keeps its path grant.
- **Bedrock behind a CDK context flag:** `bedrock:InvokeModel` on the inference profile
  `us.anthropic.claude-haiku-5-5` and the foundation model `anthropic.claude-haiku-5-5` in `us-east-1`, `us-east-2`
  and `us-west-2` is granted to chat only when the stack is synthesized with `-c bedrockEnabled=true`
  (`BEDROCK_ENABLED_CONTEXT`). The default is off: the service still starts and `/health` passes, and a turn fails
  as `model_error` at its first model call. Nothing passes the flag today (`package.json` scripts, `cdk.json` and
  `deploy.yml` do not set it), so a deploy from `deploy.yml` has Bedrock off until the spend cap (#164) and login
  (#93) land.

The only way out of the VPC is IPv6 through the egress-only gateway, so chat's call to the data-mcp Function URL and
both functions' SSM reads go out over IPv6, as the migration job's SSM reads do today. The X-Ray endpoint carrying
OTLP traces (`/v1/traces`) is checked live after the deploy: the CloudWatch OTLP page documents private
connectivity for metrics only (ADR 0068).

### Budget ceiling: $50 a month

`verify-guardrails` checks for a monthly COST budget of at most `BUDGET_CEILING_USD` (50, `src/verify-guardrails.ts`;
spec 013 used 20); the account's monthly budget is $50. Fixed cost is about $28.42: $13.82 for the spec 013
skeleton plus 2 x $7.30 for the two endpoints in one zone. That leaves about $21.58 for usage, mostly model tokens.
With Bedrock on and no spend cap, the worst case is about $92.66 a day, which is why the flag above stays off.
Arithmetic and sources: [ADR 0068](../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) item 7
and Consequences.

### Owner steps before spec 012 merges

None of these runs in Phase 7; the owner runs them by hand.

1. Run `pnpm nx run tools-infra:init-secrets` to create `/capstone/demo/context/current` and
   `/capstone/demo/context/previous`. Without them both functions fail at cold start, and the post-deploy smoke test
   fails on `/api/chat/health`.
2. Recreate the demo tenant's database with spec 012's login names and migrations (#254). The first deploy after
   the merge deploys the migration Lambda, then stops at "Install the demo tenant's database": the database still
   holds the old logins and the old migration history. Then, before go-live (2026-12-01) only:
   1. `pnpm aws:check`
   2. `pnpm nx run tools-infra:invoke-migrate -- --command recreate --tenant demo`: drops the `demo` database and
      every login allowed to connect to it, then installs it again; it prints each login dropped, each migration
      applied and the run's trace id, and logs the drop to CloudWatch.
   3. `gh run rerun <that deploy run's id> --failed`: install finds `exists`, then seed, publish, release and the
      smoke test run. Re-running an earlier run would deploy its own Lambda code, which has no `recreate`.

   The job refuses `recreate` from go-live (`GO_LIVE_DATE`), and `deploy.yml` never calls it (ADR 0064 item 6). The
   four pre-012 group roles (`db_migrator`, `audit_reader`, `fin_reader`, `fin_writer`) stay on the server, holding
   no rights, until #256.
3. Enable Bedrock model access for Claude Haiku 5.5 (the Anthropic first-use form) once AWS finishes verifying the
   account, and make the first call, which also creates the Marketplace subscription.
4. After the merge deploys, check one turn's trace in CloudWatch Transaction Search, which also shows whether the
   X-Ray endpoint carries `/v1/traces`.

The $50 monthly budget is already in place (owner, 2026-11-15).

### Rotating the context secret

The chat service signs each MCP call's context with `/capstone/demo/context/current`; the data-mcp service accepts
a signature made with `current` or `previous`. Both read the files only at cold start, and a configuration update
makes Lambda start new instances, which fetch them again. No command does this; the owner runs these steps:

1. Put a new key into `previous`: 32 random bytes in base64url, as `init-secrets` makes them. Chat still signs with
   the old `current`, so nothing changes yet.
2. Update the data-mcp function's configuration (`capstone-demo-data-mcp`) and wait for the update to finish. Every
   data-mcp instance now accepts the old key and the new one.
3. Swap the slots: the new key into `current`, the old key into `previous`. A chat instance that starts cold from
   here signs with the new key, which every data-mcp instance already accepts; a data-mcp instance that starts cold
   accepts both.
4. Update the chat function's configuration (`capstone-demo-chat-api`) and wait. Every chat instance now signs with
   the new key; the old key stays accepted in `previous` until the next rotation.

The order puts each key where data-mcp accepts it before any chat instance can sign with it, so no call is refused at
any step.

Example AWS CLI commands for these steps (examples only, not a tested script; no value is printed, the shell
variables only pass it on):

```bash
p=/capstone/demo/context
put() { aws ssm put-parameter --name "$p/$1" --type SecureString --key-id alias/aws/ssm --overwrite --value "$2" > /dev/null; }
old="$(aws ssm get-parameter --name "$p/current" --with-decryption --query Parameter.Value --output text)"
new="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))")"
# 1. The new key into previous
put previous "$new"
# 2. data-mcp accepts both: any configuration change starts new instances
aws lambda update-function-configuration --function-name capstone-demo-data-mcp --description "context key rotated" > /dev/null
aws lambda wait function-updated --function-name capstone-demo-data-mcp
# 3. Swap the slots
put current "$new"
put previous "$old"
unset old new
# 4. chat signs with the new key
aws lambda update-function-configuration --function-name capstone-demo-chat-api --description "context key rotated" > /dev/null
aws lambda wait function-updated --function-name capstone-demo-chat-api
```

The stack sets no description on either function, so the one these commands set is harmless drift: CloudFormation
compares against its own last template, and leaves it until a later deploy changes that function.

## Commands

| Target | What it does | Who runs it |
|---|---|---|
| `synth` | builds the three Lambda apps (migration job, chat, data-mcp), then `cdk synth` (no AWS call) | anyone |
| `bootstrap` | `cdk bootstrap aws://<aws-account-id>/us-east-1` | owner, once |
| `deploy-oidc` | deploys `CapstoneGithubOidcStack`, then sets its stack policy | owner, once |
| `init-secrets` | builds the migration job, runs its `secrets-init --tenant demo` into a mode-0700 temp folder, puts each file in SSM (`SecureString`, never overwriting), then puts the context secret's two slots `/capstone/demo/context/current` and `/previous` (32 random bytes each, base64url); prints names and created/kept only, never a value | owner, once (again before spec 012's deploy, for the context slots) |
| `verify-guardrails` | checks a monthly COST budget of at most $50 and an anomaly alert of at most $5 on a monitor exist; creates nothing | owner, deploy workflow |
| `deploy` | builds the three Lambda apps, then `cdk deploy CapstoneDemoStack`, outputs to `dist/tools/infra/cdk-outputs.json` | deploy workflow |
| `invoke-migrate -- --command <c> --tenant <t>` | runs one migration command on the deployed Lambda; fails on a function error | deploy workflow (`install`, `seed`); owner (`reset`, and `recreate` before go-live) |
| `aws-check [--profile <p>]` (root: `pnpm aws:check`) | checks, one line each, that the AWS CLI and `uvx` are installed, that the profile (default `capstone-demo`) is signed in to account `<aws-account-id>`, and that the `aws-mcp` server answers through its proxy started `--read-only`; each failure names its fix (for example `aws login --profile <p>`); reads only | owner, agents, before AWS work |

`aws-check` (`src/aws-check.ts`, wired in `src/cli.ts`, spec 012 Phase 7 P0) prints four lines in order and exits 0
only when all four pass; the sign-in check is reported as skipped when the AWS CLI is missing, and the aws-mcp check
when `uvx` is missing. The handshake waits up to 120 s, since the proxy's first run downloads it through `uvx`, and
its line names the server, the tool count and the wait. A pass proves that an agent's `aws-mcp` tools and the CLI
both work with that profile in the demo account. It runs the AWS CLI on purpose: the MCP proxy signs with the same profile and credential files as the CLI,
so a CLI sign-in that works means the proxy's does too. It passes `--profile` to the proxy because the MCP SDK's stdio
transport hands a child process only a few default variables, so a developer's `AWS_MCP_PROXY_PROFILES` does not reach
it.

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

`verified-pr --sha <commit>` (`src/verified-pr.ts`) decides whether a push to `main` needs new checks
([ADR 0084](../../docs/adr/0084-split-ci-sonar-gate-and-verified-merges.md)). It reads, through `gh api`, the pull
requests GitHub associates with the commit, the commit's and the merged pull request head's trees, and the head's
combined status; `githubReads` in `src/verified-pr.ts` parses those replies, and `cli.ts` only passes it `gh api`
([ADR 0085](../../docs/adr/0085-coverage-counts-code-with-logic.md)). It prints `verified=true` and the `run-id` of the `ci.yml` run that set the passing `verify` status
when a merged pull request into `main` has a head with the same tree and that status passed; otherwise
`verified=false` and the reason on stderr. `deploy.yml` (job `verified`) and `sonar-main.yml` (job
`coverage-source`) write its output to `$GITHUB_OUTPUT`.

## Deploy workflow (`deploy.yml`)

`.github/workflows/deploy.yml` deploys the demo (spec 013 Phase 5, `contracts/ci-pipeline.md`). It runs on a push to
`main`, or by hand (`workflow_dispatch`) with three optional inputs: `rollback_registry`, space-separated
`<app-id>=<version>` pairs (each passed to `release-s3` as one `--registry-override`; not JSON, since Nx drops the
double quotes from a JSON argument it forwards after `--`, found in T030); `skip_nx_cloud`, which sets `NX_NO_CLOUD=true` when the Nx Cloud free-tier credits run out; and `sonar_skip_reason`, the owner's
reason to deploy although the `sonar` job failed (agents are denied any command naming it), recorded in the deploy
job's summary. One deploy runs at a time (`concurrency: deploy-demo`), and a running one is never cancelled. Every
action is pinned to a commit SHA, and inputs reach scripts only through `env:`.

It has five jobs ([ADR 0084](../../docs/adr/0084-split-ci-sonar-gate-and-verified-merges.md)):

- **`verified`** (push only; 10 minutes; `contents: read`, `pull-requests: read`, `statuses: read`): runs
  `verified-pr` (above). A squash merge of an up-to-date pull request has its head's tree, which `verify` already
  tested, Sonar's gate included, so `verified=true` sends the push straight to `deploy`.
- **`checks`** (30 minutes; `contents: read`, `actions: read`; skipped on a rollback and after a verified head):
  `nrwl/nx-set-shas` sets the base to the last commit whose deploy run passed on `main`, then `pnpm nx affected -t
  schema-sync lint typecheck typecheck-unit unit typecheck-functional functional` runs, a check fails the job if
  schema sync changed a migration or `erd.md`, and every project's coverage is gathered for Sonar. It uses the `demo`
  environment only for the read-write Nx Cloud token. It has no `id-token` permission, so the jobs that run the test
  suite, and every dependency the suite loads, can never get AWS credentials (critique R2-C19).
- **`e2e`** (30 minutes; `contents: read`): `typecheck-e2e` and `e2e` through `nx affected`, on `checks`'s base and
  head, after a passing `checks`, even when `verified` was skipped or failed; uploads its reports.
- **`sonar`** (after a passing `checks`; `contents: read`, `id-token: write`, no environment): the main branch scan,
  waiting for its quality gate; described under "What the tests check".
- **`deploy`** (60 minutes; `contents: read`, `id-token: write`, `attestations: write`): runs on a rollback, after a
  verified head, or when `checks`, `e2e` and `sonar` all passed (`sonar` only by the owner's skip); never after a
  failed or cancelled check. Its `demo` environment shows the live URL, read from the stack outputs. It signs in
  through OIDC to the role `capstone-demo-github-deploy`; no AWS key is stored.

`.github/workflows/sonar-main.yml` scans `main` after a verified merge, since every pull request analysis is compared
with `main`'s latest one. Its own queue (`concurrency: sonar-main`, never cancelled) means a deploy never waits for
it, scans never overlap, and only the newest waiting push is scanned. Its `coverage-source` job runs `verified-pr`,
and its `sonar` job downloads that pull request run's `ci-checks-reports-<run>` artifact, so no test runs again.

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
  the role's trust and exact actions, no SSM action; no AWS lookup at synth; the VPC, database, the three
  functions, logs, alarms, CDN behaviors, Cognito, outputs and no em dash, as contract AWS 1.1 lists them. For spec
  012 (expected values from `src/names.ts`): chat and data-mcp in the VPC with their timeouts (150 s, 30 s) and
  settings key by key; none of spec 013's placeholder settings left; the data-mcp URL `AWS_IAM` and `BUFFERED`, with
  chat its only caller; two interface endpoints in one zone with private DNS, reachable only from the two service
  groups; three database ingress rules; each function's SSM grant exactly its own parameter names; the Bedrock
  grant absent by default and, with `bedrockEnabled`, on chat only for the profile and model ARNs; the
  `DataMcpFunctionName` output.
- **`aws-check.unit.ts`:** with fake probes: all four pass; a profile that is not signed in gets the
  `aws login --profile <p>` fix; another account names the expected one; a failed handshake shows its error and wait;
  a missing tool skips its check without calling the probe.
- **`init-secrets.unit.ts`, `verify-guardrails.unit.ts`, `invoke-migrate.unit.ts`, `ci-base.unit.ts`:** the
  commands with their AWS, git and GitHub calls replaced by fakes; `init-secrets` puts the two context slots last as
  random base64url values and never prints one, and the budget amounts come from `BUDGET_CEILING_USD`.
- **`verified-pr.unit.ts`:** with fake GitHub reads: verified, naming the run, only when a merged pull request into
  `main` has a head with the same tree and a passing `verify` that points at a workflow run; not verified without
  such a pull request, with another tree (the status is then never read), with a pending, failed, errored or missing
  `verify`, or with a status that points elsewhere. `githubReads`, on replies shaped like GitHub's: each pull
  request's number, head, base and merge, dropping entries without them; a non-list reply fails; the commit's tree,
  failing without one; the `verify` entry among other status contexts, none when it is missing, failing without a
  statuses list; and the whole check through `verifiedPr`, asking only for the pulls, both commits and the status.
- **`ci-workflow.unit.ts`:** `ci.yml` runs only when dispatched, with `skip_nx_cloud` and the owner-only
  `sonar_skip_reason`; jobs `checks`, then `e2e` and `sonar` after it, then `verify-status` after all three whatever
  happened ([ADR 0084](../../docs/adr/0084-split-ci-sonar-gate-and-verified-merges.md)); permissions are
  `contents: read`, `statuses: write`, `actions: read` and `pull-requests: read`; the read-only Nx Cloud token, never the read-write one; no expression inside a `run:` script;
  30-minute timeouts for `checks` and `e2e`; every action pinned to a 40-character SHA; full-history checkout; the base from `ci-base`, not
  `nrwl/nx-set-shas` (it only knows `pull_request` and `push` runs), handed to `e2e`; the one recorded retry; no `actions/cache` on `.nx/cache`; a gitleaks pin of 8.25.0 or later
  with its SHA-256; `verify` reported pending first and its result in `verify-status`; lint to functional in
  `checks`, e2e and Lighthouse in `e2e`, through `nx affected`; knip over the whole workspace after them
  (`tools-lint:knip`, [ADR 0080](../../docs/adr/0080-code-analysis-next-to-greptile.md)); the checks' reports
  uploaded last in `checks`; the Docker-missing check after every Docker-dependent step of `e2e`, only when its
  projects are affected, with `NX_NO_CLOUD=true` and without `GITHUB_STEP_SUMMARY`, writing its own verdict to the
  summary. SonarQube Cloud: `checks` looks for the branch's open pull request
  into `main` and only then gathers every project's coverage; the `sonar` job, the only one with `id-token` (and
  `contents: read`), runs no project code (its one `pnpm` command is `pnpm install --frozen-lockfile
  --ignore-scripts --config.node-linker=hoisted`), gives one token to the baseline wait and another to the scan,
  waits for a `main` analysis that contains the base before scanning, passes the pull request parameters,
  `sonar.scm.revision` and `sonar.qualitygate.wait=true`, and has no soft-failing step. `verify-status` reads every
  job's result, the retry and the owner's skip through `env:`, and names the failed jobs and steps from the run.
- **`ci-comment-workflow.unit.ts`:** only the owner's exact `/verify` comment on a pull request dispatches `ci.yml`,
  with `actions: write` and `pull-requests: read` only, and the pull request number passed through `env:`.
- **`deploy-workflow.unit.ts`:** `deploy.yml` runs on a push to `main` and by hand with only `rollback_registry`,
  `skip_nx_cloud` and `sonar_skip_reason`; one deploy at a time, never cancelled; `contents: read` at the top; jobs
  `verified` (push only, the `verified-pr` bin, reading only contents, pull requests and statuses), `checks` (skipped
  on a rollback and after a verified head), `e2e` and `sonar` after a passing `checks` whatever `verified` did, then `deploy`; `e2e` uploads its reports; `checks` and `e2e` have
  no `id-token`; `checks` runs the gate after `nrwl/nx-set-shas` on a full history, then the migrations check, then
  every project's coverage, softly, before its upload; `e2e` uses `checks`'s base and head; `deploy` runs on a
  rollback, after a verified head, or after `checks`, `e2e` and `sonar` all passed (`sonar` only by the owner's skip,
  which a step records in the summary), signs in through OIDC to the deploy role on both paths, and holds no static
  AWS key; every expression goes through `env:`; every action pinned to a SHA, no `actions/cache`; setup before any
  path-specific step; the SBOM attested only on a normal deploy of a public repository; deploy, install and seed only
  on the normal path; the stack outputs read on both paths, after `cdk deploy` and before any release; publish and
  release on the normal path, `--registry-override` pairs on the rollback path; the smoke test on both paths; the
  restore only after a failed smoke test on a normal deploy that saved a snapshot. The `sonar` job has `id-token` for
  Sonar only (no AWS role, no environment), no project code (the hoisted install), the token for the scan alone, no
  branch or pull request parameter, `sonar.qualitygate.wait=true` and no soft-failing step. `src/workflow.ts` reads
  each job's `needs` and `environment` and the workflow's `concurrency` for these checks.
- **`sonar-main-workflow.unit.ts`:** `sonar-main.yml` runs on a push to `main` in its own never-cancelled queue;
  `coverage-source` runs `verified-pr` reading only contents, pull requests and statuses; `sonar` runs only when it
  found a verified head, downloads that run's `ci-checks-reports-<run>` with this run's token, holds the only
  `id-token`, runs no project code, hands the token to the scan alone, scans `main` waiting for the gate; every action
  pinned, every expression through `env:`, no soft-failing step.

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

Rows in [docs/competencies.md](../../docs/competencies.md) (each item below names its row and section; the register's overview diagram covers the
whole system); diagrams in this README: the [overview diagram](#how-it-fits-together) and the [chat in the VPC diagram](#chat-in-the-vpc); decisions: ADRs
[0062](../../docs/adr/0062-aws-demo-hosting.md), [0064](../../docs/adr/0064-deploy-role-and-oidc-stack-protection.md),
[0065](../../docs/adr/0065-github-actions-ci-and-cd.md),
[0068](../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md),
[0084](../../docs/adr/0084-split-ci-sonar-gate-and-verified-merges.md) and
[0085](../../docs/adr/0085-coverage-counts-code-with-logic.md).

- Implemented:
  - Tests for the pre-commit hook (in a temporary git repo) and the CI workflows (parsed YAML): Built
    ([overview diagram](#how-it-fits-together); the row of the same name in
    [10. Testing](../../docs/competencies.md#10-testing), Built).
  - Secret scanning before commit (gitleaks, staged changes) with an allowlist for content digests: Built
    ([overview diagram](#how-it-fits-together); the row of the same name in
    [8. Security](../../docs/competencies.md#8-security), Built).
  - Infrastructure as code: the two CDK stacks in TypeScript, tested by synthesized-template assertions: Built
    (spec 013 Phase 4); deployed to `us-east-1` in T030 (2026-11-13), the OIDC stack with termination protection and
    its `Deny Update:*` policy ([overview diagram](#how-it-fits-together); row "Infrastructure as code: AWS CDK stacks
    in TypeScript, checked by synthesized-template assertions, synth with no AWS access" in
    [5. Cloud, CI and CD](../../docs/competencies.md#5-cloud-ci-and-cd), Built).
  - CI base from the last passing run, and one recorded retry of a flaky task: Built (spec 013 Phase 4); the PR
    gate's proving run 43370705839 passed ([overview diagram](#how-it-fits-together); rows "CI base from the branch's
    last passing run, else the merge base with main" in
    [5. Cloud, CI and CD](../../docs/competencies.md#5-cloud-ci-and-cd) and "A flaky task retried once on CI and
    recorded (annotation, job summary, `verify` text, Vitest flaky list, browser traces)" in
    [6. Reliability (SRE)](../../docs/competencies.md#6-reliability-sre), both Built).
  - The deploy workflow (`deploy.yml`) written, with its safety properties tested on the parsed YAML: Built (spec 013
    Phase 5); every step it runs was run by hand against AWS in T030 ([overview diagram](#how-it-fits-together); row
    "Deploy the CDK stacks from GitHub Actions through OIDC" in
    [5. Cloud, CI and CD](../../docs/competencies.md#5-cloud-ci-and-cd), Built).
  - PR gate on GitHub, started by hand, reported as a required `verify` commit status: Built (spec 013); required by
    the `Require CI on main` ruleset since spec 013's merge ([overview diagram](#how-it-fits-together); row "PR gate:
    affected lint, typecheck, unit, functional, e2e and Lighthouse, started by hand, reported as a required `verify`
    commit status" in [5. Cloud, CI and CD](../../docs/competencies.md#5-cloud-ci-and-cd), Built).
  - Least-privilege CI token, pinned actions (asserted by these tests): Built (spec 013); in use since deploy run
    43466627004 ([overview diagram](#how-it-fits-together); row "Least-privilege CI token, pinned actions (asserted
    by tests)" in [8. Security](../../docs/competencies.md#8-security), Built).
  - Deploy from GitHub Actions through OIDC (`deploy.yml`), with its smoke test and automatic restore: Built (spec
    013); runs 43466627004 (attempt 3) and 43477875504 passed, smoke test included; the restore has not had to run
    yet ([overview diagram](#how-it-fits-together); row "Deploy the CDK stacks from GitHub Actions through OIDC" in
    [5. Cloud, CI and CD](../../docs/competencies.md#5-cloud-ci-and-cd), Built).
  - One command that shows whether an agent or the owner can work on AWS (`aws-check`: CLI, `uvx`, sign-in and
    account, the `aws-mcp` handshake): Built (spec 012 Phase 7, #221) ([overview diagram](#how-it-fits-together); row
    "One command shows whether a person or an agent can work on AWS (CLI, sign-in and account, the `aws-mcp`
    handshake)" in [12. Leadership and process](../../docs/competencies.md#12-leadership-and-process), Built).
  - The chat and data-mcp Lambdas in the VPC with Bedrock Runtime and X-Ray interface endpoints, the data-mcp
    Function URL callable only by chat (SigV4), and database ingress for both: synthesized and unit-tested on the
    spec 012 branch (Phase 7, #221), not deployed; deploys after spec 012 merges ([chat in the VPC diagram](#chat-in-the-vpc); rows
    "Chat in the VPC with Bedrock and X-Ray interface endpoints, a data-mcp Lambda only chat may call, secrets by name
    and a rotatable context key" in [5. Cloud, CI and CD](../../docs/competencies.md#5-cloud-ci-and-cd), "Agent host
    with MCP tools over deterministic operations" in
    [1. System design and architecture](../../docs/competencies.md#1-system-design-and-architecture), "OpenTelemetry
    traces from browser to chat API to model and SQL, in X-Ray/CloudWatch" in
    [7. Observability](../../docs/competencies.md#7-observability) and "Amazon Bedrock as a second model provider
    behind ModelClient; Ollama stays for local runs" in [11. AI systems](../../docs/competencies.md#11-ai-systems), all
    12-1).
  - Each function reads only its own SSM parameters, by name (`SSM_SECRET_FILES`), and the context secret has two
    slots with a written rotation procedure: synthesized and unit-tested, not deployed ([chat in the VPC diagram](#chat-in-the-vpc);
    rows "SSM SecureStrings materialized as password files at cold start" (Built) and "Signed internal context;
    prompt-injection threat model" (12-1), both in [8. Security](../../docs/competencies.md#8-security), and the
    Chat in the VPC row above).
  - The chat function's parameter and password file for the chat and fin orchestrator (`chat_fin_orc_lgn`):
    synthesized and unit-tested, not deployed; `init-secrets` puts it with the others ([chat in the VPC diagram](#chat-in-the-vpc);
    row "Atomic writes across domains, each under its own domain's writer group (unit of work)" in
    [4. Data](../../docs/competencies.md#4-data), Built). Since #222 the chat function
    gets no fin writer parameter or file: `POST /actions` writes only through the orchestrator.
  - AWS cost ceiling of $50 a month checked by `verify-guardrails`, with the fixed-cost arithmetic in ADR 0068: Built
    (spec 012 Phase 7, #221); the account's budget is already $50 ([overview diagram](#how-it-fits-together); row "AWS
    cost ceiling (about $50 a month) with a Budgets alarm" in
    [9. Performance and cost](../../docs/competencies.md#9-performance-and-cost), Built).
  - SonarQube Cloud on every pull request into `main` and every push to `main`, signed in through GitHub's OIDC
    token in a job that runs no project code: Built (#255 commit 4); its quality gate decides `verify` and deploys
    since #284, with an owner-only skip ([overview diagram](#how-it-fits-together); row "SonarQube
    Cloud analysis with every project's coverage, secretless (GitHub OIDC)" in
    [5. Cloud, CI and CD](../../docs/competencies.md#5-cloud-ci-and-cd), Built).
  - Split CI jobs with one `verify` status, Sonar's gate deciding merges and deploys, and deploys that skip
    already-verified files: Built (#284; first runs with this branch's pull request and merge)
    ([overview diagram](#how-it-fits-together); row "One `verify` status from split CI jobs, SonarQube Cloud's gate
    deciding merges and deploys, deploys that skip already-verified files" in
    [5. Cloud, CI and CD](../../docs/competencies.md#5-cloud-ci-and-cd), Built).
- Planned:
  - Deploy the spec 012 stack changes: after spec 012 merges, through `deploy.yml`, then the trace check in
    Transaction Search: 12-1 ([chat in the VPC diagram](#chat-in-the-vpc); rows "Chat in the VPC with Bedrock and
    X-Ray interface endpoints, a data-mcp Lambda only chat may call, secrets by name and a rotatable context key" in
    [5. Cloud, CI and CD](../../docs/competencies.md#5-cloud-ci-and-cd) and "OpenTelemetry traces from browser to chat
    API to model and SQL, in X-Ray/CloudWatch" in [7. Observability](../../docs/competencies.md#7-observability), both
    12-1).
  - Turn Bedrock on in the deployed demo (`-c bedrockEnabled=true`) once the model spend cap (#164) and login (#93)
    land: 12-1 ([chat in the VPC diagram](#chat-in-the-vpc); rows "Model cost cap for the public demo" in
    [9. Performance and cost](../../docs/competencies.md#9-performance-and-cost), "Login as a predefined demo user
    (Amazon Cognito)" in [8. Security](../../docs/competencies.md#8-security) and "Amazon Bedrock as a second model
    provider behind ModelClient; Ollama stays for local runs" in
    [11. AI systems](../../docs/competencies.md#11-ai-systems), all 12-1).
  - A `deploy-oidc` check that the role's trusted subject still matches what GitHub sends: Backlog (#186)
    ([overview diagram](#how-it-fits-together); row "Deploy the CDK stacks from GitHub Actions through OIDC" in
    [5. Cloud, CI and CD](../../docs/competencies.md#5-cloud-ci-and-cd)).
  - Skip the deploy on documentation-only pushes: Backlog (#190) ([overview diagram](#how-it-fits-together); row
    "Deploy the CDK stacks from GitHub Actions through OIDC" in
    [5. Cloud, CI and CD](../../docs/competencies.md#5-cloud-ci-and-cd)).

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
- **MCP server, MCP proxy, SigV4, `uvx`:** see [docs/glossary.md](../../docs/glossary.md).
- **VPC, Lambda, Lambda Function URL, Lambda layer, RDS, Dual-stack, NAT gateway, Availability Zone, Cold start,
  Interface VPC endpoint, SecureString, Amazon Bedrock, Inference profile, X-Ray, Transaction Search, OTLP, MCP
  (Model Context Protocol), Signed internal context, CloudFormation:** see [docs/glossary.md](../../docs/glossary.md).
- **Login, tenant login, tenant, orchestrator, unit of work:** see [docs/glossary.md](../../docs/glossary.md).
- **Security group:** a firewall attached to a resource in a VPC, listing which traffic may come in and go out; a
  rule can name another security group as the allowed source.
- **Private DNS (on an interface endpoint):** the service's usual host name (`bedrock-runtime.us-east-1.amazonaws.com`)
  resolves inside the VPC to the endpoint's private address, so code keeps its usual endpoint.
- **`AWS_IAM` auth (Function URL):** every call must be SigV4-signed by a principal allowed `lambda:InvokeFunctionUrl`
  and `lambda:InvokeFunction`; any other call is refused before the function runs.
- **`BUFFERED` / `RESPONSE_STREAM`:** a Function URL returns the whole response at once, or streams it as it is
  written (the chat turn's server-sent events).
- **CDK context flag:** a value passed to `cdk synth` or `cdk deploy` (`-c name=value`) that the stack code reads.
- **Context secret, key rotation:** the key the chat service signs each MCP call's context with (HMAC, a keyed
  hash) and the data-mcp service checks; rotation replaces it without downtime while the old key is still accepted.
- **Configuration update (Lambda):** any change to a function's settings; Lambda then serves new requests from new
  instances, which run their cold start again.
- **Fixed cost:** what the demo costs each month with no traffic (database, endpoints by the hour), before usage
  such as model tokens.
- **Deploy workflow, GitHub Environment, artifact attestation, SBOM, `nrwl/nx-set-shas`, stack outputs, smoke test,
  pre-release snapshot, pointer rollback:** see [docs/glossary.md](../../docs/glossary.md).
- **Lighthouse CI, OpenTelemetry, Cognito (Amazon Cognito), writer group, indirect prompt injection:** see
  [docs/glossary.md](../../docs/glossary.md).
- **SonarQube Cloud, quality gate, secretless analysis, LCOV, knip:** see [docs/glossary.md](../../docs/glossary.md).
- **Coverage exclusion, wiring:** see [docs/glossary.md](../../docs/glossary.md).
- **Verified merge, tree hash, Sonar baseline, owner Sonar skip (`sonar_skip_reason`):** see
  [docs/glossary.md](../../docs/glossary.md).
- **Hoisted install:** `pnpm install --config.node-linker=hoisted`, which puts every package in the root
  `node_modules` instead of linking each project's packages from pnpm's store.
- **E2e (end-to-end) test:** a test that runs the built apps and services and drives them from outside, as a user
  does. **Vitest:** the test runner the unit and functional tests use.
- **Merge base:** the newest commit that a branch and `main` both contain.
- **Budgets alarm:** an AWS Budgets email when spending passes a set amount. **CloudWatch:** AWS's logs, metrics and
  alarms; Transaction Search is part of it.
- **Agent host:** the service that runs the model's loop and calls its tools (`platform-chat-app`). **Deterministic
  operation:** code whose result depends only on its input, never on the model.
- **`ModelClient`:** the provider-neutral model interface the chat service calls, which the Bedrock and Ollama
  adapters implement. **Ollama:** runs AI models on the developer's own machine.
- **Prompt-injection threat model:** spec 012's list of ways text the model reads could try to steer it, with the
  check for each.
- **Model spend cap:** a limit on what the public demo's model calls may cost (#164).
- **Go-live, CONNECT grant, group role, migration job, trace ID:** see [docs/glossary.md](../../docs/glossary.md).
