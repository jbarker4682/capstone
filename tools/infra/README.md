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
    cmdTests["aws-check, ci-base, verified-pr,<br/>invoke-migrate,<br/>verify-guardrails .unit.ts"]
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
    demo["CapstoneDemoStack<br/>VPC, RDS with pgAudit log,<br/>locked backup vault,<br/>migrate Lambdas: routine + admin,<br/>chat + data-mcp Lambdas,<br/>Bedrock and X-Ray endpoints,<br/>Secrets Manager secrets,<br/>S3 + CloudFront, Cognito,<br/>nightly reset schedule (routine)"]
  end
  stackTests --> oidc
  stackTests --> demo
  cmdTests --> cmds["tools-infra/bin/*.js<br/>ci-base, verified-pr,<br/>invoke-migrate, stack-policy,<br/>verify-guardrails"]
  cmdTests -->|"fake probes"| awscheck["tools-infra/bin/aws-check.js<br/>(root: pnpm aws:check)"]
  demo -->|"code from"| builds["dist/apps/platform/db-migrate/app<br/>dist/apps/platform/chat/app<br/>dist/apps/platform/data-mcp/app"]
  app -->|"tools-infra:synth"| out["dist/tools/infra/cdk.out"]
  out -->|"tools-infra:deploy<br/>tools-infra:deploy-oidc (owner)"| aws["AWS us-east-1"]
  cmds -->|"Budgets, Cost Explorer,<br/>Lambda invoke: routine function,<br/>admin one with --admin (owner only)"| aws
  awscheck -->|"sts get-caller-identity --profile<br/>(after aws and uvx --version)"| aws
  awscheck -->|"uvx mcp-proxy-for-aws --read-only:<br/>connect, listTools"| awsmcp["aws-mcp server<br/>aws-mcp.us-east-1.api.aws"]
  djob -->|"normal path: verify-guardrails,<br/>tools-infra:deploy,<br/>invoke-migrate migrate, seed<br/>(never --admin)"| out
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
  contract's list (CDK bootstrap roles, `DescribeStacks`, the guardrail reads, invoking the routine migration
  function only, never the admin one, the CDN bucket, invalidations) and has no SSM action. Termination protection
  on; `tools-infra:deploy-oidc` applies the `Deny Update:*` stack policy (`GITHUB_OIDC_STACK_POLICY`, printed by the
  `stack-policy` bin) after deploying. Deployed only by the owner.
- **`CapstoneDemoStack`** (`src/demo-stack.ts`): a dual-stack VPC with no NAT gateway and no internet gateway (the
  egress-only gateway is the only way out, over IPv6); RDS PostgreSQL 17 on one private `db.t4g.micro` (TLS forced,
  no password statement in logs or `pg_stat_statements`, retained, deletion protected, master password from a Secrets
  Manager secret, pgAudit's DDL lines in its exported log, daily backups in a locked vault; see
  [Live tenant database protection](#live-tenant-database-protection)); the demo's secrets in AWS Secrets Manager (see
  [Secrets in AWS Secrets Manager](#secrets-in-aws-secrets-manager)); the migration job's two Lambda functions in the
  egress subnets, from one build and in one security group (the routine `lambda-handler.routineHandler` and the
  break-glass admin `lambda-handler.adminHandler`, IPv6 outbound allowed, no traces endpoint: the
  endpoint security group below admits only chat and data-mcp); the chat Lambda and the data-mcp Lambda in the same
  subnets behind the web adapter (`run.sh`), with interface endpoints for Bedrock Runtime and X-Ray (see
  [Chat in the VPC](#chat-in-the-vpc)); the CDN bucket and CloudFront (origin access control to S3 and to the chat
  function URL; `/capstone*` rewritten to the host page; `/api/chat/*` never cached), served on
  `<demo-domain>` with its own ACM certificate and alias records in the hand-made Route 53 zone; Cognito sign-in
  for the demo personas: Managed Login v2 on a prefix domain, password only, a pre-token trigger that removes the
  self-service scope, and an in-subnet probe for the owner's check (see [Demo sign-in](#demo-sign-in)); two-year log
  groups for every function and error alarms for all but the probe; and the nightly demo data reset (see
  [Nightly demo data reset](#nightly-demo-data-reset)). The three Lambda code folders are props
  (`migrateCodeDir`, `chatCodeDir`, `dataMcpCodeDir`), so tests synth with a temporary folder.

The CDK CLI's telemetry and usage reporting are off: `cdk.json` sets `"cli-telemetry": false`, and every `cdk`
script passes `--no-version-reporting --no-notices` (AWS CDK guide, "Configure AWS CDK CLI telemetry"), so a synth
sends nothing and deployed templates carry no `AWS::CDK::Metadata`.

**Workaround:** `tsconfig.json` and `tsconfig.unit.json` turn off `exactOptionalPropertyTypes` for this project
only. `aws-cdk-lib`'s own classes (`Vpc`, `Bucket`) do not satisfy their interfaces (`IVpc`, `IBucket`) under that
option, so every CDK use fails to compile; every other strict option stays on (spec 013 Phase 4, owner 2026-11-13).

### Nightly demo data reset

An EventBridge Scheduler schedule (`DemoResetSchedule`) invokes the routine migration function with
`{"command":"reset","tenant":"demo"}` (the tenant from `DEMO_TENANT` in `src/names.ts`) every day at 04:00
America/New_York, the flexible time window off, as the role CDK's `LambdaInvoke` makes for it, which may only invoke
that function. `reset` soft-deletes each persona's live expenses and adds the persona's sample set again, so the
visitors' changes are undone and the sample dates move up to the new day; the chat rows, and so the daily model-call
cap, are left alone ([ADR 0093](../../docs/adr/0093-daily-model-call-cap.md)).

- **04:00 New York:** the seed dates its rows by the UTC day, and at 04:00 in New York it is 08:00 or 09:00 UTC, the
  same calendar day, outside the 01:00 to 03:00 daylight-saving change.
- **One attempt, dropped after 30 minutes** (retry attempts 0, maximum event age 30 minutes): `reset` takes no lock,
  so two runs at once could each add a persona's sample set; a lock per persona is a Backlog issue (#356). Scheduler
  invokes Lambda asynchronously, and Lambda's own queue would otherwise retry a failed run twice and a throttled one
  for up to 6 hours, so `DEMO_RESET_DELIVERY` sets the same values on both Scheduler's retry policy and the migration
  function's async settings (`configureAsyncInvoke`). `invoke-migrate` calls synchronously, so it is unaffected; the
  queue can still, rarely, deliver an event twice, which only the lock rules out.
- **A missed night:** a failed run trips `MigrateErrorsAlarm`, and the next night's run puts the data back; the owner
  can still run `reset` by hand with `invoke-migrate` ([Commands](#commands)).
- **No drop:** the routine function (`capstone-demo-db-migrate`) holds no admin password and refuses the admin
  commands, so the schedule can never drop a database
  ([Live tenant database protection](#live-tenant-database-protection)).

### Live tenant database protection

**Status: synthesized and unit-tested on Batch E's branch (#367, Unit 9 of #198), not deployed.** Decision:
[ADR 0098](../../docs/adr/0098-protect-live-tenant-databases.md). The go-live record stops our own tooling from
dropping a live tenant ([Going live with the demo tenant](#going-live-with-the-demo-tenant)); these three controls
narrow who else can, and keep a copy and a record if someone does.

- **Two migration functions from one build.** Each job command's `uses`, the connection URL it reads, decides which
  function runs it, and each handler refuses the other's commands before any secret is read:
  - `capstone-demo-db-migrate`, the routine function (`lambda-handler.routineHandler`): `migrate`, `seed`, `reset`
    and `go-live`. It has `DATABASE_URL`, a base URL with no login, and only the migrator's and the fin writer's
    secrets (`MIGRATE_ROUTINE_SECRETS`). The nightly reset and the deploy call it; CI's role may invoke only it.
  - `capstone-demo-db-admin`, the break-glass admin function (`lambda-handler.adminHandler`): `bootstrap`,
    `install`, `recreate` and `drop-undeclared-groups`. It has `ADMIN_DATABASE_URL` and all seven secrets
    (`MIGRATE_ADMIN_SECRETS`), and is the only function that can read the admin password. Only the owner calls it,
    with `invoke-migrate --admin` ([Commands](#commands)). Output: `DbAdminFunctionName`.

  Both share `MigrateSecurityGroup` and the egress subnets, so database ingress stays three rules. Each has its own
  retained two-year log group and its own error alarm (five alarms in all).
- **Locked daily backups.** AWS Backup copies the database every day at 05:00 UTC into the retained vault
  `capstone-demo-rds-backups` (output `BackupVaultName`), each copy kept 7 days. The vault has a Compliance-mode lock
  (7 days least, 14 most) that locks 3 days after the deploy that creates it; from then on no one, the root user
  included, can delete a copy or shorten its retention before it expires. A locked vault cannot be deleted while it
  holds a copy: tearing the stack down means removing the backup plan, then waiting 7 days for the last copies to
  expire.
- **A drop audit (pgAudit).** The parameter group adds `shared_preload_libraries`
  `pg_stat_statements,pg_tle,pgaudit` (RDS's own postgres17 default plus pgAudit) and `pgaudit.log` `ddl`, and the
  instance exports its `postgresql` log to CloudWatch Logs, so each `DROP DATABASE` leaves a line there. The `ddl`
  class leaves out the `role` class, where statements that set a password fall, and the critique R2-C27 settings
  (`log_statement` `none`, `pg_stat_statements.track_utility` `0`, `log_min_error_statement` `panic`) stay as they
  were. The stack sets no retention on that log: CDK's `cloudwatchLogsRetention` does it through a helper function
  whose own logs would have no retention (critique R3-C17), so the owner sets two years once
  ([Going live with the demo tenant](#going-live-with-the-demo-tenant)).

What holds, and against whom: the nightly reset and CI's deploy can no longer read the admin password or run a
command that drops a database. In this one standalone account an IAM administrator can still invoke the admin
function, change its code, or turn pgAudit off for a user or a database first; the locked vault is the one control
that holds against them, or the root user. The admin function's log group keeps each run's command and output for two
years. Multi-account guardrails, AWS Organizations SCPs and a narrowed CDK execution policy, are a Backlog issue
(#376). Cost: $0.00 a month ([Budget ceiling](#budget-ceiling-50-a-month)).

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
  chat -->|"IPv6, GetSecretValue on its 5 secrets"| sm["AWS Secrets Manager<br/>dual-stack endpoint"]
  mcp -->|"IPv6, GetSecretValue on its 3 secrets"| sm
  chat -->|"IPv6, AI_PROVIDER=claude-api"| claude["Claude API<br/>claude-haiku-5-5"]
  br --> bedrock["Amazon Bedrock<br/>us.anthropic.claude-haiku-5-5"]
  xr --> xray["X-Ray, Transaction Search"]
```

What `src/demo-stack.ts` adds (names from `src/names.ts`):

- **Chat Lambda in the VPC** (`capstone-demo-chat-api`): the egress subnets, IPv6 for dual-stack, its own security
  group (IPv4 and IPv6 out). Timeout 150 s, past the turn's own deadline (`MODEL_TIMEOUT_MS=120000`), so the service
  ends and records a slow turn, not Lambda. Real settings replace spec 013's placeholders: `DATABASE_URL` (database
  `demo`, TLS `verify-full`, no login: each service puts its own in), `SECRET_SOURCE=aws-secrets-manager` and five
  secret-name settings (`CHAT_SECRETS` in `src/demo-stack.ts`): the passwords of `chat_wrtr_lgn`, `fin_rdr_lgn` and
  `chat_fin_orc_lgn` (`CHAT_FIN_ORCHESTRATOR_PASSWORD_SECRET`, the unit of work's login, through which
  `POST /actions` writes a Form's action since #222 T041; the fin writer's was dropped then),
  `INTERNAL_CONTEXT_CURRENT_SECRET` and `ANTHROPIC_API_KEY_SECRET`; `DATA_MCP_URL` (the data-mcp URL plus `mcp`),
  `DATA_MCP_AUTH=aws_iam`, `AI_PROVIDER=claude-api` and `AI_MODEL=claude-haiku-5-5` (the Claude API while Bedrock's
  quotas are zero, #272), and the X-Ray traces endpoint. Its own Function URL stays `AWS_IAM` with
  `RESPONSE_STREAM`, behind CloudFront's OAC. Live settings (#164,
  [ADR 0094](../../docs/adr/0094-live-settings-through-a-parameter-source.md)): `PARAMETER_SOURCE=aws-ssm-parameter-store`
  (`PARAMETER_SOURCE_KEY`) and `PARAMETER_PREFIX=/capstone/demo/chat/` (`CHAT_PARAMETER_PREFIX`), with
  `ssm:GetParameter` on `parameter/capstone/demo/chat/*` only; see [Live settings in Parameter Store](#live-settings-in-parameter-store).
- **Data-mcp Lambda** (`capstone-demo-data-mcp`): `run.sh` under the same web adapter layer, Node.js 22 on arm64,
  active tracing, in the egress subnets with its own security group, timeout 30 s (one MCP request is one database
  read). Its Function URL is `BUFFERED` with `AWS_IAM` auth, and only chat is granted it (`grantInvokeUrl`, which
  gives `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction`); chat signs each call with SigV4 for service
  `lambda`. Settings: `DATABASE_URL` as chat's, `SECRET_SOURCE=aws-secrets-manager` and three secret-name settings
  (`DATA_MCP_SECRETS`): `FIN_READER_PASSWORD_SECRET`, `INTERNAL_CONTEXT_CURRENT_SECRET` and
  `INTERNAL_CONTEXT_PREVIOUS_SECRET`; and the X-Ray traces endpoint. Its log group and error alarm come from the same
  helpers as the others. Output: `DataMcpFunctionName`.
- **Two interface endpoints** (`bedrock-runtime` and `xray`): private DNS on, in the egress subnet of `us-east-1a`
  only, behind an endpoint security group that takes 443 only from the chat and data-mcp groups (`open: false`).
  Private DNS makes the usual host names resolve to the endpoints, so the code keeps its usual endpoints. A zone
  outage in `us-east-1a` takes chat's model and trace calls with it, which the demo accepts.
- **Database ingress:** 5432 from the chat and data-mcp security groups, beside the migration job's rule.
- **Secrets by name:** each function's role may read exactly the Secrets Manager secrets it names, and no other; see
  [Secrets in AWS Secrets Manager](#secrets-in-aws-secrets-manager).
- **Bedrock behind a CDK context flag:** `bedrock:InvokeModel` on the inference profile
  `us.anthropic.claude-haiku-5-5` and the foundation model `anthropic.claude-haiku-5-5` in `us-east-1`, `us-east-2`
  and `us-west-2` is granted to chat only when the stack is synthesized with `-c bedrockEnabled=true`
  (`BEDROCK_ENABLED_CONTEXT`). The default is off. Nothing passes the flag today (`package.json` scripts, `cdk.json`
  and `deploy.yml` do not set it), so a deploy from `deploy.yml` has Bedrock off; the spend cap (#164) and login
  (#93) are built, and Bedrock on the demo waits on the account's access, after 12-1 (#261). Since #272 the chat function runs on the Claude API (`AI_PROVIDER=claude-api`) whatever the
  flag says, so a Bedrock turn needs the flag and `AI_PROVIDER=bedrock` too.

The only way out of the VPC is IPv6 through the egress-only gateway, so chat's calls to the data-mcp Function URL and
to the Claude API, and every function's Secrets Manager reads, go out over IPv6. The Claude API answered over IPv6 in
#272's probe. That Secrets Manager's dual-stack endpoint answers from these subnets is one of P6's checks, not yet
run (see [Owner steps](#owner-steps-before-spec-012-merges)). The X-Ray endpoint carrying OTLP traces (`/v1/traces`)
is checked live after the deploy: the CloudWatch OTLP page documents private connectivity for metrics only
(ADR 0068).

### Secrets in AWS Secrets Manager

**Status: synthesized and unit-tested on #272's branch, not deployed.** Decision:
[ADR 0089](../../docs/adr/0089-secrets-off-the-file-system.md) item 7. Each function reads its secrets at run time
through the secret source (`SECRET_SOURCE=aws-secrets-manager`, `SECRET_SOURCE_KEY`), which calls `GetSecretValue`
on the SDK's dual-stack endpoint and keeps each value in memory for up to 5 minutes. No secret value is in the
template, a setting or a file. The stack declares every secret, under `capstone/demo/` (`src/names.ts`):

| Secret | Value | Read by |
|---|---|---|
| `capstone/demo/postgres/admin` | generated | the break-glass admin migration function only (`ADMIN_PASSWORD_SECRET`, ADR 0098); RDS takes it as the master password |
| `capstone/demo/postgres/demo_<login>`, one for each of the six tenant logins (`db_mgrtr_lgn`, `audit_rdr_lgn`, `chat_wrtr_lgn`, `fin_rdr_lgn`, `fin_wrtr_lgn`, `chat_fin_orc_lgn`) | generated | the admin migration function, all six, since it sets every login's password (`MIGRATE_ADMIN_SECRETS`); the routine migration function, `db_mgrtr_lgn` and `fin_wrtr_lgn` (`MIGRATE_ROUTINE_SECRETS`); chat, its three logins; data-mcp, `fin_rdr_lgn` |
| `capstone/demo/context/current` | generated | chat (signs) and data-mcp (checks) |
| `capstone/demo/context/previous` | generated | data-mcp (still accepted while the key rotates) |
| `capstone/demo/anthropic-api-key` | created empty; the owner pastes the key in the Secrets Manager console | chat (`ANTHROPIC_API_KEY_SECRET`) |

- **Generated values:** Secrets Manager makes each one when the secret is created: 32 letters and digits. No
  punctuation, so a password needs no escaping in a URL or in SQL, and 32 characters meet the context key's 32-byte
  minimum.
- **The Claude key:** the stack sets no generated value on it (CDK would add one by default), so the secret starts
  empty and no later deploy replaces the key the owner pasted.
- **Kept:** every secret has `DeletionPolicy: Retain`, like the database the passwords open.
- **Grants:** CDK's `grantRead` on each secret, to the functions that name it and no other
  (`secretsmanager:GetSecretValue` and `DescribeSecret`). The settings and grants come from one table per function
  (`MIGRATE_ROUTINE_SECRETS`, `MIGRATE_ADMIN_SECRETS`, `CHAT_SECRETS`, `DATA_MCP_SECRETS`), which the tests read too.
- **The RDS master password:** `Credentials.fromPassword('postgres', <admin secret>.secretValue)`, which puts a
  dynamic reference (`{{resolve:secretsmanager:...}}`) in the template; CloudFormation reads the value at deploy
  time. The secret holds the password alone, not JSON, because the secret source returns a secret's whole text.
- **Gone:** the SSM parameters' settings (`SSM_SECRET_FILES`, `SSM_PARAMETER_PREFIX`), every `*_FILE` setting, the
  SSM grants, the files under `/tmp/secrets`, and `tools-infra:init-secrets`.
- **Cost:** 10 secrets at $0.40 a month ($4.00), plus $0.05 per 10,000 API calls
  ([pricing](https://aws.amazon.com/secrets-manager/pricing/)), to be confirmed before the first deploy (P6).

### Live settings in Parameter Store

**Status: synthesized and unit-tested (#164), not deployed.** Decision:
[ADR 0094](../../docs/adr/0094-live-settings-through-a-parameter-source.md). A live setting is read on each use, so
a new value takes effect without a deploy. The chat function reads its own through the parameter source
(`platform-shared-parameters`), which calls `GetParameter` for `/capstone/demo/chat/<setting>` on SSM's dual-stack
endpoint (`ssm.us-east-1.api.aws`, over the subnets' IPv6 egress, like Secrets Manager) and keeps each result a
minute per Lambda copy. SSM holds settings, never secrets: secrets stay in Secrets Manager (ADR 0089).

| Parameter | Unset means | Read by |
|---|---|---|
| `/capstone/demo/chat/MODEL_CALLS_PER_DAY` | 200, the code's default | chat, on each turn: the daily model-call cap per signed-in user ([ADR 0093](../../docs/adr/0093-daily-model-call-cap.md)) |

- **The stack writes no value:** it creates no parameter and grants only `ssm:GetParameter` under the prefix, so no
  deploy changes or resets a value the owner set.
- **Changing it (owner):** Systems Manager, Parameter Store, create or edit `/capstone/demo/chat/MODEL_CALLS_PER_DAY`
  (Standard tier, type String, a whole number), or
  `aws ssm put-parameter --name /capstone/demo/chat/MODEL_CALLS_PER_DAY --type String --value 200 --overwrite`. Every
  chat copy uses it within a minute. An invalid value or a failed read gives 200 and a `setting unreadable` warn line.
- **Cost:** standard parameters at standard throughput are free (up to 40 reads a second per account and Region,
  shared by `GetParameter`, `GetParameters` and `GetParametersByPath`; AWS General Reference, "AWS Systems Manager
  endpoints and quotas"); the cache keeps the demo to about one read a minute per copy.

### Budget ceiling: $50 a month

`verify-guardrails` checks for a monthly COST budget of at most `BUDGET_CEILING_USD` (50, `src/verify-guardrails.ts`;
spec 013 used 20); the account's monthly budget is $50. Fixed cost is about $28.42: $13.82 for the spec 013
skeleton plus 2 x $7.30 for the two endpoints in one zone. That leaves about $21.58 for usage, mostly model tokens.
With Bedrock on and no spend cap, the worst case is about $92.66 a day, which is why the flag above stays off. #272's
ten Secrets Manager secrets add about $4.00 a month plus calls (above), about $32.42 fixed, to be confirmed before the
first deploy with them. Spec 014's sign-in adds cents at most: Cognito Essentials is free for the first 10,000
monthly active users, the certificate and alias queries to CloudFront are free, SNI has no charge, and the pre-token
trigger and the probe are small functions that run once per sign-in and by hand (two more log groups, one more alarm)
([ADR 0091](../../docs/adr/0091-demo-domain-and-cognito-sign-in.md)).
#367's protection adds $0.00 a month, so the fixed cost above stays: an idle Lambda has no fixed charge, the fifth
alarm stays inside CloudWatch's 10 free alarm metrics, the locked backups fit in RDS's free backup allowance (equal to
the provisioned 20 GiB) and Vault Lock costs nothing, and the exported database log stays inside CloudWatch Logs' 5 GB
a month free tier ([ADR 0098](../../docs/adr/0098-protect-live-tenant-databases.md), Consequences).
Arithmetic and sources: [ADR 0068](../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) item 7
and Consequences.

### Owner steps before spec 012 merges

None of these runs in Phase 7 or from an agent; the owner runs them by hand. Steps 1, 2 and 6 come with #272's
Secrets Manager change; nothing in them has run live yet.

1. Before the first deploy with #272's change, P6's checks:
   1. Secrets Manager's dual-stack endpoint answers from the IPv6-only egress subnets. Without it every function
      fails at its first secret read.
   2. The price: 10 secrets at $0.40 a month ($4.00), plus $0.05 per 10,000 API calls
      ([pricing](https://aws.amazon.com/secrets-manager/pricing/)).
   3. The template: run `pnpm nx run tools-infra:synth` and check that the template in `dist/tools/infra/cdk.out`
      holds no secret value.
2. After that first deploy:
   1. Paste the Claude API key into `capstone/demo/anthropic-api-key` in the Secrets Manager console. Until then a
      chat turn fails at its first model call; no later deploy replaces the key.
   2. The RDS master password is now the value of `capstone/demo/postgres/admin`: CloudFormation updates it in place
      on that deploy.
   3. The existing logins keep their old passwords from SSM, since bootstrap never changes an existing login's
      password (`libs/platform/shared/postgres/src/bootstrap.ts:229`). Step 3's `recreate` drops and re-creates
      them with the new secrets' values; until then the services cannot sign in.
3. Recreate the demo tenant's database with spec 012's login names and migrations (#254). The first deploy after
   the merge deploys the migration functions, then stops at "Migrate the demo tenant's database": the database still
   holds the old logins and the old migration history. Then, only while the tenant is not live:
   1. `pnpm aws:check`
   2. `pnpm nx run tools-infra:invoke-migrate -- --admin --command recreate --tenant demo`: drops the `demo` database
      and every login allowed to connect to it, then installs it again; it prints each login dropped, each migration
      applied and the run's trace id, and logs the drop to CloudWatch.
   3. `gh run rerun <that deploy run's id> --failed`: migrate finds nothing to apply, then seed, publish, release and
      the smoke test run. Re-running an earlier run would deploy its own Lambda code, which has no `recreate`.

   The job refuses `recreate` for a tenant marked live (its go-live record,
   [ADR 0095](../../docs/adr/0095-per-tenant-go-live-flag.md); a go-live date did this until #366), `deploy.yml`
   never calls it (ADR 0064 item 6), and only the break-glass admin function runs it
   ([ADR 0098](../../docs/adr/0098-protect-live-tenant-databases.md)). `recreate` leaves the four pre-012 group roles
   (`db_migrator`, `audit_reader`, `fin_reader`, `fin_writer`) on the server, holding no rights; the job's
   `drop-undeclared-groups` drops them (#256, [Going live with the demo tenant](#going-live-with-the-demo-tenant)
   step 1).
4. Enable Bedrock model access for Claude Haiku 5.5 (the Anthropic first-use form) once AWS finishes verifying the
   account, and make the first call, which also creates the Marketplace subscription.
5. After the merge deploys, check one turn's trace in CloudWatch Transaction Search, which also shows whether the
   X-Ray endpoint carries `/v1/traces`.
6. Once the logins match (step 3), the owner may delete the old SSM parameters under `/capstone/demo/secrets` and
   `/capstone/demo/context`; nothing reads them any more.

The $50 monthly budget is already in place (owner, 2026-11-15).

### Going live with the demo tenant

Go-live is per tenant, not a date: the owner marks a tenant live with the migration job's `go-live`, which writes its
go-live record, and from then on `recreate` refuses that tenant
([ADR 0095](../../docs/adr/0095-per-tenant-go-live-flag.md)). No deploy writes the record: `deploy.yml` runs only
`migrate` and `seed`, never `--admin` (`deploy-workflow.unit.ts`). The first deploy with #366 gives the demo tenant an
empty `sys.go_live` table through `migrate`, and `recreate` works on the demo again (the date check refused it from
2026-12-01 00:00 UTC). The owner runs these from their own terminal; each `invoke-migrate` runs one command on the
deployed routine migration function, or with `--admin` on the break-glass admin function, and prints its output and
trace id ([Commands](#commands)).

After the deploy that carries #367 ([Live tenant database protection](#live-tenant-database-protection)), the owner,
never an agent, runs two steps signed in with the `capstone-demo` profile, after step 1 below (`pnpm aws:check`) and
before step 2:

- **Restart check:** `shared_preload_libraries` is a static parameter, applied only when the database restarts. The
  deploy may already restart it for a minute or two, since `ApplyImmediately` defaults to true. Check the status:
  `aws rds describe-db-instances --query 'DBInstances[].[DBInstanceIdentifier,DBParameterGroups[].ParameterApplyStatus]' --output text`
  prints the instance's identifier (`<id>` below) and its parameter group's status. Only if it shows
  `pending-reboot`, run `aws rds reboot-db-instance --db-instance-identifier <id>`.
- **Log retention, once:**
  `aws logs put-retention-policy --log-group-name /aws/rds/instance/<id>/postgresql --retention-in-days 731` keeps
  the exported database log two years. RDS creates that log group outside CloudFormation, so this causes no drift.

The steps with `--admin` run on the break-glass admin function. After 14 days with no call, its first call may fail
while Lambda readies its network interface (the function is `Inactive`); run the same command again a few minutes
later.

Batch E (#198) ships as one deploy, carrying #366, #367 and the pre-live baselines, each domain's migrations written
again from its current schema ([ADR 0100](../../docs/adr/0100-pre-live-baseline-migrations.md)). The baselines
replace the migrations the demo recorded, so that deploy updates the stack and then stops at "Migrate the demo
tenant's database" with `0000_<name>.sql changed after it was applied`: `migrate()` refuses a history that no longer
matches its folder. Seed, publish, release and the smoke test do not run. This is expected; the owner then starts the
demo clean, so it holds no answers older than #359, and marks it live:

1. `pnpm aws:check`: checks the `capstone-demo` profile is signed in to the demo account ([Commands](#commands)).
2. `pnpm nx run tools-infra:invoke-migrate -- --admin --command recreate --tenant demo`: drops the `demo` database
   and its logins, then installs it again, empty, with the baseline migrations.
3. `pnpm nx run tools-infra:invoke-migrate -- --admin --command drop-undeclared-groups --tenant demo`: drops the
   server's undeclared group roles, the group roles no registered domain or orchestrator declares, all or none, and
   logs them to CloudWatch. It acts on the whole server: the event needs `--tenant`, but the command does not read it.
   On the demo it is expected to print the four pre-012 names,
   `dropped 4 undeclared group roles: audit_reader, db_migrator, fin_reader, fin_writer`; a second run prints
   `no undeclared group roles to drop`. It refuses, dropping none, while any of them still has a member or is a
   member, and PostgreSQL refuses one that still holds a right (#256).
4. Rerun the stopped deploy job: "Re-run failed jobs" on the deploy run in GitHub Actions, or
   `gh run rerun <run id> --failed`. Its `migrate` finds nothing to apply, its `seed` adds each persona's sample set,
   and it publishes, releases and smoke-tests the site.
5. A manual snapshot of the demo's RDS instance, the first restore point: in the RDS console, Snapshots, then Take
   snapshot, choosing the demo's instance and a snapshot name, or `aws rds create-db-snapshot` with
   `--db-instance-identifier` and `--db-snapshot-identifier`
   ([RDS User Guide: Creating a DB snapshot](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_CreateSnapshot.html)).
   Unlike the automated backups, kept 7 days (`backupRetention` in `src/demo-stack.ts`), a manual snapshot never
   expires: it stays until someone deletes it.
6. `pnpm nx run tools-infra:invoke-migrate -- --command go-live --tenant demo`: writes the go-live record and prints
   `demo marked live at <iso>`; a second run writes nothing and prints `demo already live since <iso>`. No command
   undoes it.

A local database migrated before the baselines stops the same way; `platform-db-migrate-app:db-recreate`, the
developer's to run, starts it again from the baselines
([db-migrate README](../../apps/platform/db-migrate/app/README.md)).

From then on a schema change is a new migration. The record guards against our own tooling's accidents only: whoever
owns the database, or a superuser, can still drop it, and anyone the account allows `rds:DeleteDBSnapshot`, an
administrator included, can delete a manual snapshot
([RDS User Guide: Deleting a DB snapshot](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_DeleteSnapshot.html)).
"Protect live tenant databases from deliberate drops" (#367) narrows who can drop it: only the owner's break-glass
admin function can read the admin password, the daily backups sit in a locked vault no one can empty early, and
pgAudit logs each `DROP DATABASE` ([Live tenant database protection](#live-tenant-database-protection)).

### Rotating the context secret

The chat service signs each MCP call's context with the secret `capstone/demo/context/current`; the data-mcp
service accepts a signature made with `current` or `previous`. Both read the keys through the secret source, which
keeps a value for up to 5 minutes; a configuration update makes Lambda start new instances, which read them again. No
command does this; the owner runs these steps:

1. Put a new key into `previous`: 32 letters and digits, as the stack generates them. Chat still signs with the old
   `current`, so nothing changes yet.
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
p=capstone/demo/context
put() { aws secretsmanager put-secret-value --secret-id "$p/$1" --secret-string "$2" > /dev/null; }
old="$(aws secretsmanager get-secret-value --secret-id "$p/current" --query SecretString --output text)"
new="$(aws secretsmanager get-random-password --password-length 32 --exclude-punctuation --query RandomPassword --output text)"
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

## Demo sign-in

**Status: synthesized and unit-tested, not deployed.** Spec 014's Cognito infrastructure step (after Phase 2, before
Phase 3) changed `src/demo-stack.ts`; it deploys in the owner's live check below (T008a). Decision:
[ADR 0091](../../docs/adr/0091-demo-domain-and-cognito-sign-in.md).

Plain-words primer (how the pieces fit, one-time setup versus every deploy, where to see each in the console):
[Demo sign-in](../../docs/architecture/demo-sign-in.md).

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/a4cf7f7d-7dce-4756-98f7-fc99b351af73/version/v0.1/edit)

```mermaid
---
title: "[Cloud - Identity] Demo sign-in infrastructure · spec-014"
---
flowchart LR
  user["Visitor browser"]
  subgraph dns["Route 53 zone <demo-root-domain> (made by hand)"]
    alias["demo A and AAAA alias records"]
  end
  subgraph edge["CloudFront distribution"]
    cf["<demo-domain><br/>ACM certificate, DNS validated"]
  end
  s3["S3 host page /capstone"]
  subgraph cognito["Cognito user pool capstone-demo-users, Essentials"]
    ml["Managed Login v2<br/>capstone-demo-users.auth.us-east-1.amazoncognito.com"]
    client["web client: ALLOW_USER_AUTH and refresh,<br/>password only, scope openid,<br/>return URL <demo-domain>/capstone"]
    trig["pre-token trigger V2_0<br/>removes aws.cognito.signin.user.admin"]
    idp["cognito-idp.us-east-1.amazonaws.com<br/>JWKS"]
  end
  subgraph vpc["VPC egress subnets, IPv6 out only"]
    chat["chat function<br/>AUTH_MODE=cognito"]
    probe["probe function<br/>own group, same egress"]
  end
  user -->|"1. open the site"| alias
  alias --> cf
  cf -->|"/capstone*"| s3
  user -->|"2. authorize with PKCE"| ml
  ml --> client
  client -->|"every token"| trig
  ml -->|"3. back to /capstone with a code"| user
  cf -->|"4. /api/chat/session via OAC"| chat
  chat -->|"5. IPv6: /oauth2/token (Phase 3)"| ml
  chat -->|"6. IPv6: signing keys (Phase 3)"| idp
  probe -.->|"T008a"| ml
  probe -.->|"T008a"| idp
```

What `src/demo-stack.ts` adds (names from `src/names.ts`):

- **The demo domain:** `https://<demo-domain>` (`DEMO_URL`). The Route 53 zone `<demo-root-domain>`
  (`DEMO_ZONE_ID`) was made by hand on 2026-11-24, outside CDK, so it outlives the stack; the stack only looks it up
  by id and name (`HostedZone.fromHostedZoneAttributes`), which needs no AWS call at synth. One ACM certificate for
  `<demo-domain>`, DNS-validated in that zone; the distribution answers on that name with it (SNI); A and AAAA
  alias records point the name at the distribution. `CloudFrontUrl` is now `https://<demo-domain>`, so
  `deploy.yml` and `tools-deploy` use it unchanged; the `*.cloudfront.net` address still serves the site.
- **The user pool** (`capstone-demo-users`, kept): admin-only creation, account recovery `admin_only` (no
  forgot-password), feature plan Essentials, password as the only first factor. The sign-in attributes keep their
  live value (username, with email as an alias), so the Cognito username stays the persona's login.
- **The pre-token trigger** (`capstone-demo-cognito-pre-token`, `src/pre-token-handler.ts`): inline code, Node.js 22
  on arm64, 128 MB, 5 s, outside the VPC, no settings, no grant, no logging of the event. With event version `V2_0`
  it removes `aws.cognito.signin.user.admin` from every access token, so no signed-in user can change a password or
  an attribute with their own token. If it fails, Cognito issues no token (fail closed); its error alarm says so.
- **The web client** (`capstone-demo-web-client`, kept): `ALLOW_USER_AUTH` (choice-based sign-in) and
  `ALLOW_REFRESH_TOKEN_AUTH`, the code flow, scope `openid` only, no secret, user-existence errors hidden, access and
  ID tokens 60 minutes (`ACCESS_TOKEN_MINUTES`), and one return URL for sign-in and sign-out,
  `https://<demo-domain>/capstone` (`SIGN_IN_RETURN_URL`). A fixed address keeps the client off the
  distribution, so the template has no cycle (a unit test checks).
- **Managed Login v2** on the prefix domain `capstone-demo-users` (`COGNITO_DOMAIN_PREFIX`), with a branding style
  for the web client in Cognito's own look.
- **The chat function's sign-in settings:** `AUTH_MODE=cognito` (`DEMO_AUTH_KIND`), `COGNITO_USER_POOL_ID`,
  `COGNITO_CLIENT_ID`, `COGNITO_REGION`, `COGNITO_DOMAIN` and `COGNITO_REDIRECT_URI`. The chat code reads them from
  Phase 3.
- **Outputs:** `CognitoUserPoolDomain` (the Managed Login base URL) and `HostAuth`, the registry's `auth` value
  (`{ kind: "cognito", settings: { domain, clientId, redirectUri, logoutUri } }`), which `release-s3` copies into
  `registry.json` from Phase 4.
- **The probe** (`capstone-demo-cognito-probe`, `src/cognito-probe-handler.ts`): inline code in the chat function's
  egress subnets with IPv6 out, its own security group (the chat group's way out, no way in), no secret, no grant,
  no alarm. It requests the Managed Login token endpoint (`POST`, empty body), the pool's JWKS and Secrets Manager's
  endpoint (`PROBE_TARGETS`, built by the stack) and returns, for each, the addresses DNS gave, the HTTP status or the
  error code, and the time. It never throws. It stays as a diagnostic for later VPC changes; idle, it costs nothing.
- **Personas:** `provision-demo-users` (see [Commands](#commands)) creates `avery.collins`, `jordan.patel` and
  `riley.morgan` (`DEMO_PERSONA_LOGINS`) with permanent random passwords, printed once to the owner's terminal and
  stored by the owner in a password manager; no file, setting or template holds them (ADR 0089).

### Owner check before Phase 3 (T008a)

Passed on 2026-11-25 against `b2b2fab`:
[results on #307](https://github.com/jbarker4682/capstone/issues/307#issuecomment-7173956402).

Run from the repo root in your own terminal, signed in with the `capstone-demo` profile. Paste every output marked
"paste" into the chat; Claude writes the #265 comment from it. Never paste a password or a token. If a check fails,
stop: nothing else is enabled, and Phase 3 waits for your decision.

1. Sign-in and delegation:
   ```bash
   export AWS_PROFILE=capstone-demo AWS_REGION=us-east-1
   pnpm aws:check
   dig +short NS <demo-root-domain>
   ```
   Pass: `aws-check` passes, and `dig` prints the four name servers `ns-1351.awsdns-40.org`,
   `ns-1005.awsdns-61.net`, `ns-177.awsdns-22.com`, `ns-1980.awsdns-55.co.uk`. Without them the certificate never
   validates; fix them at the registrar (Porkbun) first.
2. Only if you answered yes to the plan's Q1: [Owner steps](#owner-steps-before-spec-012-merges) step 1 (#272's checks
   1.2 and 1.3 before the deploy; 1.1 is the probe's Secrets Manager line in step 6).
3. Look at the change before deploying:
   ```bash
   pnpm nx run tools-infra:synth --skip-nx-cache
   (cd tools/infra && pnpm exec cdk diff CapstoneDemoStack --no-version-reporting --no-notices)
   ```
   Pass: the diff replaces neither `UserPool` nor `UserPool/WebClient`, and adds the domain, branding, trigger,
   certificate, records and probe.
4. Deploy (15 to 40 minutes; the certificate and the distribution update take longest):
   ```bash
   pnpm nx run tools-infra:deploy
   ```
5. Read the outputs and check the site:
   ```bash
   out() { aws cloudformation describe-stacks --stack-name CapstoneDemoStack --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
   POOL=$(out CognitoUserPoolId); CLIENT=$(out CognitoUserPoolClientId); DOMAIN=$(out CognitoUserPoolDomain)
   REDIRECT=https://<demo-domain>/capstone
   echo "$POOL $CLIENT $DOMAIN"; out CloudFrontUrl; out HostAuth
   curl -sS -o /dev/null -w '%{http_code}\n' "$REDIRECT"
   ```
   Paste. Pass: `CloudFrontUrl` is `https://<demo-domain>` and the page answers 200.
6. Probe from the chat subnets:
   ```bash
   aws lambda invoke --function-name capstone-demo-cognito-probe --cli-read-timeout 60 /dev/stdout
   ```
   Paste. Pass: all three targets show a `status` (the token endpoint a 4xx, the JWKS 200, Secrets Manager any
   status), and the `addresses` include IPv6 ones. An `error` (a timeout or a DNS error) on the token endpoint or the
   JWKS fails T008a; one on Secrets Manager fails Q1's #272 check only.
7. Only if you answered yes to Q1: [Owner steps](#owner-steps-before-spec-012-merges) step 3 (`recreate`), then step 6
   (the old SSM parameters) when you choose. Leave `capstone/demo/anthropic-api-key` empty (Q1).
8. Create the personas. Each password appears once; store it in your password manager, then clear the terminal:
   ```bash
   pnpm nx run tools-infra:provision-demo-users -- --user-pool-id "$POOL"
   clear
   ```
   Each line reads `created <login> <password>` or `kept <login>`. Paste only the login names with `created` or
   `kept`, never a password.
9. Sign in on Managed Login as each persona (repeat for `avery.collins`, `jordan.patel`, `riley.morgan`):
   ```bash
   VERIFIER=$(openssl rand -hex 32)
   CHALLENGE=$(printf %s "$VERIFIER" | openssl dgst -sha256 -binary | openssl base64 -A | tr '+/' '-_' | tr -d '=')
   echo "$DOMAIN/oauth2/authorize?response_type=code&client_id=$CLIENT&redirect_uri=$REDIRECT&scope=openid&code_challenge_method=S256&code_challenge=$CHALLENGE&state=t008a"
   ```
   Open the printed address. Check that the page has no "Sign up" link and no "Forgot your password?" link, then sign
   in. The browser lands on `https://<demo-domain>/capstone?code=...&state=t008a`. Copy the `code` value, then
   paste the code into this line and run it with the `curl` block within a few minutes: a code works once and expires
   soon after sign-in.
   ```bash
   CODE='<paste the code value here>'
   curl -sS -X POST "$DOMAIN/oauth2/token" -H 'Content-Type: application/x-www-form-urlencoded' \
     --data-urlencode grant_type=authorization_code --data-urlencode "client_id=$CLIENT" --data-urlencode "code=$CODE" \
     --data-urlencode "redirect_uri=$REDIRECT" --data-urlencode "code_verifier=$VERIFIER" \
   | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const t=JSON.parse(s);if(!t.access_token){console.log(t);return;}const c=JSON.parse(Buffer.from(t.access_token.split(".")[1],"base64url"));console.log({username:c.username,scope:c.scope,token_use:c.token_use,client_id:c.client_id,minutes:(c.exp-c.iat)/60})})'
   ```
   Paste. Pass: `username` is the persona's login, `scope` is `openid` with no `aws.cognito.signin.user.admin`,
   `token_use` is `access`, `client_id` is `$CLIENT`, `minutes` is 60. Then open
   `$DOMAIN/logout?client_id=$CLIENT&logout_uri=$REDIRECT` to end the Managed Login session before the next persona.
10. Password change refused, on a throwaway user (its password is random and never shown):
    ```bash
    PW="$(openssl rand -base64 18)Aa1!"
    aws cognito-idp admin-create-user --user-pool-id "$POOL" --username t008a.probe --message-action SUPPRESS > /dev/null
    aws cognito-idp admin-set-user-password --user-pool-id "$POOL" --username t008a.probe --password "$PW" --permanent
    TOKEN=$(aws cognito-idp initiate-auth --client-id "$CLIENT" --auth-flow USER_AUTH \
      --auth-parameters "USERNAME=t008a.probe,PREFERRED_CHALLENGE=PASSWORD,PASSWORD=$PW" \
      --query AuthenticationResult.AccessToken --output text)
    node -e 'const c=JSON.parse(Buffer.from(process.argv[1].split(".")[1],"base64url"));console.log({username:c.username,scope:c.scope})' "$TOKEN"
    aws cognito-idp change-password --access-token "$TOKEN" --previous-password "$PW" --proposed-password "${PW}9"
    aws cognito-idp get-user --access-token "$TOKEN" --query Username
    ```
    Paste (never `$PW` or `$TOKEN`). Pass: the token has no `scope` claim at all (the pre-token trigger removes
    `aws.cognito.signin.user.admin`, the only scope an SDK sign-in gets), and both `change-password` and `get-user`
    fail with `NotAuthorizedException` ("Invalid Access Token"). If `initiate-auth` prints `None` (Cognito answered with a challenge instead of tokens), run it again with
    `--query ChallengeName`, paste that, and Claude gives the matching `respond-to-auth-challenge` command.
11. Sign-up and forgot-password refused:
    ```bash
    aws cognito-idp sign-up --client-id "$CLIENT" --username t008a.signup --password "$PW"
    aws cognito-idp forgot-password --client-id "$CLIENT" --username t008a.probe
    aws cognito-idp list-users --user-pool-id "$POOL" --query 'Users[].Username'
    ```
    Paste. Pass: both commands fail, and the list holds the three personas and `t008a.probe` only.
12. Clean up:
    ```bash
    aws cognito-idp admin-delete-user --user-pool-id "$POOL" --username t008a.probe
    unset PW TOKEN CODE VERIFIER CHALLENGE
    ```

The 5-attempt lockout check stays in T021, on a throwaway user.

## Commands

| Target | What it does | Who runs it |
|---|---|---|
| `synth` | builds the three Lambda apps (migration job, chat, data-mcp), then `cdk synth` (no AWS call) | anyone |
| `bootstrap` | `cdk bootstrap aws://<aws-account-id>/us-east-1` | owner, once |
| `deploy-oidc` | deploys `CapstoneGithubOidcStack`, then sets its stack policy | owner, once |
| `verify-guardrails` | checks a monthly COST budget of at most $50 and an anomaly alert of at most $5 on a monitor exist; creates nothing | owner, deploy workflow |
| `deploy` | builds the three Lambda apps, then `cdk deploy CapstoneDemoStack`, outputs to `dist/tools/infra/cdk-outputs.json` | deploy workflow |
| `invoke-migrate -- [--admin] --command <c> --tenant <t>` | runs one migration command on the deployed routine migration function, or with `--admin` on the break-glass admin function ([Live tenant database protection](#live-tenant-database-protection)); fails on a function error. It checks only the command name's form (lowercase letters, digits and hyphens) and holds no list of the job's commands: each function's handler refuses a name the job's command registry does not hold, and every command that belongs to the other function (ADR 0095, ADR 0098). After 14 idle days the admin function's first call may fail while Lambda readies it; run it again a few minutes later | deploy workflow (`migrate`, `seed`; never `--admin`); owner (`reset`, which the [nightly schedule](#nightly-demo-data-reset) also runs; `go-live`; with `--admin`: `bootstrap`, `install`, `recreate`, refused for a live tenant, and `drop-undeclared-groups`, server-wide, the `--tenant` it needs not read; see [Going live with the demo tenant](#going-live-with-the-demo-tenant)) |
| `provision-demo-users -- --user-pool-id <id> [--rotate]` | creates each missing demo persona in the Cognito pool (`AdminCreateUser`, no invitation) with a permanent random password (24 characters, upper and lower case, a digit and one of `-_.!`), printed once (`created <login> <password>`); keeps one that exists (`kept <login>`) unless `--rotate` sets a new password (`rotated <login> <password>`); writes no file | owner (T008a step 8) |
| `aws-check [--profile <p>]` (root: `pnpm aws:check`) | checks, one line each, that the AWS CLI and `uvx` are installed, that the profile (default `capstone-demo`) is signed in to account `<aws-account-id>`, and that the `aws-mcp` server answers through its proxy started `--read-only`; each failure names its fix (for example `aws login --profile <p>`); reads only | owner, agents, before AWS work |

`aws-check` (`src/aws-check.ts`, wired in `src/cli.ts`, spec 012 Phase 7 P0) prints four lines in order and exits 0
only when all four pass; the sign-in check is reported as skipped when the AWS CLI is missing, and the aws-mcp check
when `uvx` is missing. The handshake waits up to 120 s, since the proxy's first run downloads it through `uvx`, and
its line names the server, the tool count and the wait. A pass proves that an agent's `aws-mcp` tools and the CLI
both work with that profile in the demo account. It runs the AWS CLI on purpose: the MCP proxy signs with the same profile and credential files as the CLI,
so a CLI sign-in that works means the proxy's does too. It passes `--profile` to the proxy because the MCP SDK's stdio
transport hands a child process only a few default variables, so a developer's `AWS_MCP_PROXY_PROFILES` does not reach
it.

`provision-demo-users` (`src/provision-demo-users.ts`, wired in `src/cli.ts`) checks `--user-pool-id` before any AWS
call, lists the pool's users once (`ListUsers`), and touches only the logins in `DEMO_PERSONA_LOGINS`. The probe has
no target: the owner invokes it with the AWS CLI,
`aws lambda invoke --function-name capstone-demo-cognito-probe --cli-read-timeout 60 /dev/stdout` (T008a step 6).

No command creates a secret: the demo stack declares every one, and Secrets Manager generates the values
([Secrets in AWS Secrets Manager](#secrets-in-aws-secrets-manager)). `init-secrets`, which put them in SSM, was
removed in #272.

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
requests GitHub associates with the commit, the trees of the commit and of the merged pull request's head (each from
its commit object, `git/commits/<sha>`, which has no file diffs), and the head's combined status; `githubReads` in `src/verified-pr.ts` parses those replies, and `cli.ts` only passes it `gh api`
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
| Migrate and seed the demo tenant | yes | no | `tools-infra:invoke-migrate` (`migrate`, then `seed`, on the routine migration function; never `--admin`) |
| Read the stack outputs | yes | yes | `aws cloudformation describe-stacks`: `CdnBucketName`, `DistributionId`, `CloudFrontUrl` |
| Publish the web apps | yes | no | `tools-deploy:publish-s3 --version-suffix git-<short SHA>` |
| Release | `release-s3 --registry apps/web/ui/host/app/registry/local.json` | `release-s3 --registry-override <app>=<version>` per pair (pointer rollback) | `tools-deploy:release-s3` |
| Smoke test | yes | yes | `host-e2e:smoke` with `CLOUDFRONT_URL` from the stack outputs |
| Restore the snapshot | only after a failed smoke test, when a snapshot was saved | no | `release-s3 --restore dist/tools/deploy/previous` |
| Upload reports and SBOM | always | always | `actions/upload-artifact` |

The deploy's `migrate` cannot create a database, group role or login: only the admin's `bootstrap`, which `install`
runs, does. So a release that declares a new group role or login, or a new tenant, fails at "Migrate the demo
tenant's database" until the owner runs
`pnpm nx run tools-infra:invoke-migrate -- --admin --command install --tenant demo` and reruns the job
([ADR 0098](../../docs/adr/0098-protect-live-tenant-databases.md)).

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
  groups; three database ingress rules; the Bedrock grant absent by default and, with `bedrockEnabled`, on chat only
  for the profile and model ARNs; the `DataMcpFunctionName` output. For #272, derived from the stack's own tables
  (`MIGRATE_ROUTINE_SECRETS`, `MIGRATE_ADMIN_SECRETS`, `CHAT_SECRETS`, `DATA_MCP_SECRETS`): exactly the secrets the
  functions name are declared, each retained; no secret has a `SecretString`; each generated one has the
  32-character rule and the Claude key has
  none; each function's `GetSecretValue` grant covers exactly its own secrets, and its settings name them with
  `SECRET_SOURCE=aws-secrets-manager`; no SSM grant but chat's `ssm:GetParameter` on its live-settings prefix (#164),
  and no `*_FILE` or `SSM_*` setting; chat's `PARAMETER_SOURCE` and `PARAMETER_PREFIX`; chat's `AI_PROVIDER` and
  `AI_MODEL`; the master password as a Secrets Manager dynamic reference. For spec 014's sign-in (ADR 0091; expected
  values from `src/names.ts` and the stack's exported constants): the pool's admin-only creation, `admin_only`
  recovery, Essentials plan, password as the only first factor, unchanged sign-in attributes, and the `V2_0` trigger
  with a Cognito-only invoke permission from this pool; the trigger's inline code, outside the VPC, with no settings
  or grant; the client's flows (exactly `ALLOW_USER_AUTH` and `ALLOW_REFRESH_TOKEN_AUTH`), scope, return URLs and token
  lifetimes; the v2 prefix domain and the client's branding style; the certificate, the distribution's alias and SNI,
  the A and AAAA alias records, and no hosted zone created; the chat function's `AUTH_MODE` and Cognito settings, and
  no `COGNITO_ISSUER`; `HostAuth`'s `kind` equal to `AUTH_MODE`; the probe's subnets, own security group with chat's
  egress and no ingress, no grant, and its three targets; no CloudFormation cycle among `Ref`, `Fn::GetAtt` and
  `DependsOn`; `CloudFrontUrl` equal to the demo URL. For the nightly reset (#351, ADR 0093): one schedule, at
  `cron(0 4 * * ? *)` in `America/New_York` with the flexible window off; its target the migration function, its input
  exactly the JSON of `{ command: 'reset', tenant }` with the tenant from `DEMO_TENANT`; no retry and a 1800-second
  maximum age, both from `DEMO_RESET_DELIVERY`, in the schedule's retry policy and in the migration function's
  `AWS::Lambda::EventInvokeConfig`; and a role whose only grant is `lambda:InvokeFunction` on the migration function.
  For #367 (ADR 0098): the routine and admin migration functions, each on its own handler, in the same security group
  and subnets; the routine one with only `DATABASE_URL` (no login) and `MIGRATE_ROUTINE_SECRETS`, the admin one with
  `ADMIN_DATABASE_URL` and `MIGRATE_ADMIN_SECRETS`; only the admin function may read the admin password; the
  parameter group's `shared_preload_libraries` and `pgaudit.log` `ddl`, and the `postgresql` log export; the retained
  vault with its Compliance-mode lock (7 to 14 days, 3-day grace); the daily 05:00 UTC plan into it, each backup kept
  7 days, selecting the database; and the `DbAdminFunctionName` and `BackupVaultName` outputs.
- **`pre-token-handler.unit.ts`, `cognito-probe-handler.unit.ts`:** each handler's inline source run in `node:vm` with
  only the globals it needs. The trigger, for each user trigger source and generated values, removes only the
  self-service scope and changes nothing else in the event; the probe, with stub DNS and `fetch`, reports a target's
  addresses and status, a failed request's error code, a failed lookup's code without a request, and one line per
  target in order, never throwing.
- **`provision-demo-users.unit.ts`:** with an in-memory pool: each missing persona is created with a permanent
  password printed once; an existing one is kept and its password never touched; `--rotate` sets a new one without
  creating it again; the pool is listed once, first; each generated password has the length and the four classes, and
  no two are equal; a missing `--user-pool-id` fails before any call.
- **`aws-check.unit.ts`:** with fake probes: all four pass; a profile that is not signed in gets the
  `aws login --profile <p>` fix; another account names the expected one; a failed handshake shows its error and wait;
  a missing tool skips its check without calling the probe.
- **`verify-guardrails.unit.ts`, `invoke-migrate.unit.ts`, `ci-base.unit.ts`:** the commands with their AWS, git and
  GitHub calls replaced by fakes; the budget amounts come from `BUDGET_CEILING_USD`; `invoke-migrate` passes any
  well-formed command name on and refuses an empty, upper-case or malformed one before anything is invoked; it
  invokes the break-glass admin function only with `--admin`, else the routine one.
- **`verified-pr.unit.ts`:** with fake GitHub reads: verified, naming the run, only when a merged pull request into
  `main` has a head with the same tree and a passing `verify` that points at a workflow run; not verified without
  such a pull request, with another tree (the status is then never read), with a pending, failed, errored or missing
  `verify`, or with a status that points elsewhere. `githubReads`, on replies shaped like GitHub's: each pull
  request's number, head, base and merge, dropping entries without them; a non-list reply fails; the commit's tree
  from its commit object, failing without one; the `verify` entry among other status contexts, none when it is missing, failing without a
  statuses list; and the whole check through `verifiedPr`, asking only for the pulls, both commit objects and the status.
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
  path-specific step; the SBOM attested only on a normal deploy of a public repository; deploy, migrate and seed only
  on the normal path, and `invoke-migrate` only for migrate and seed, never with `--admin`; the stack outputs read on
  both paths, after `cdk deploy` and before any release; publish and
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
whole system); diagrams in this README: the [overview diagram](#how-it-fits-together), the [chat in the VPC diagram](#chat-in-the-vpc) and the [demo sign-in diagram](#demo-sign-in); decisions: ADRs
[0062](../../docs/adr/0062-aws-demo-hosting.md), [0064](../../docs/adr/0064-deploy-role-and-oidc-stack-protection.md),
[0065](../../docs/adr/0065-github-actions-ci-and-cd.md),
[0068](../../docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md),
[0084](../../docs/adr/0084-split-ci-sonar-gate-and-verified-merges.md),
[0085](../../docs/adr/0085-coverage-counts-code-with-logic.md),
[0089](../../docs/adr/0089-secrets-off-the-file-system.md),
[0091](../../docs/adr/0091-demo-domain-and-cognito-sign-in.md),
[0093](../../docs/adr/0093-daily-model-call-cap.md),
[0094](../../docs/adr/0094-live-settings-through-a-parameter-source.md),
[0095](../../docs/adr/0095-per-tenant-go-live-flag.md) and
[0098](../../docs/adr/0098-protect-live-tenant-databases.md).

- Implemented:
  - `invoke-migrate` without its own list of the migration job's commands: it checks a name's form, and the Lambda's
    handler checks the job's command registry; plus the owner's go-live runbook
    ([Going live with the demo tenant](#going-live-with-the-demo-tenant)): Built (#366; its `drop-undeclared-groups`
    step, #256, on the Batch E branch, #198) ([overview
    diagram](#how-it-fits-together); rows "Migration job with run history" and "A live tenant is never dropped by our
    tooling" in [4. Data](../../docs/competencies.md#4-data), Built).
  - The nightly demo data reset: an EventBridge Scheduler schedule that invokes the migration Lambda with `reset`
    for the demo tenant at 04:00 New York time, one attempt dropped after 30 minutes, through an invoke-only role:
    synthesized and unit-tested (#351), not deployed ([overview diagram](#how-it-fits-together); row "Scheduled demo
    data reset" in [4. Data](../../docs/competencies.md#4-data)).
  - Live tenant databases protected from deliberate drops: a break-glass admin function, locked backups and a drop
    audit (the routine and admin migration functions with `invoke-migrate --admin`, daily backups in a
    Compliance-mode locked vault, pgAudit's `ddl` class in the exported PostgreSQL log): synthesized and unit-tested
    (#367, Unit 9 of Batch E, #198, on its branch), not deployed ([overview diagram](#how-it-fits-together);
    [Live tenant database protection](#live-tenant-database-protection); row of the same name in
    [8. Security](../../docs/competencies.md#8-security), Built).
  - The chat function's live settings from Parameter Store: its `PARAMETER_SOURCE` and `PARAMETER_PREFIX`, and
    `ssm:GetParameter` on its own prefix only, no parameter written by the stack: synthesized and unit-tested (#164),
    not deployed ([chat in the VPC diagram](#chat-in-the-vpc); row "Live settings through a parameter source
    (Parameter Store on AWS)" in [3. Backend and API](../../docs/competencies.md#3-backend-and-api), Built).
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
  - Every demo secret in AWS Secrets Manager, generated by Secrets Manager (the Claude key pasted by the owner) and
    retained; each function reads only its own secrets, by name, through the secret source; the RDS master password
    as a dynamic reference; the context key has two slots with a written rotation procedure; the chat function on
    the Claude API: synthesized and unit-tested on #272's branch (commit 6), not deployed
    ([chat in the VPC diagram](#chat-in-the-vpc); rows "Secrets read by name on AWS, so each service's role names
    exactly its own secrets", "Secrets read through one injected secret source: Bitwarden locally, AWS Secrets
    Manager on AWS, generated in memory for tests" and "Signed internal context; prompt-injection threat model", all
    12-1 in [8. Security](../../docs/competencies.md#8-security); "One AI library: provider adapters declare their
    models, chosen provider first; the Claude API as the demo's provider" in
    [11. AI systems](../../docs/competencies.md#11-ai-systems), 12-1; and the Chat in the VPC row above).
  - The chat function's secret for the chat and fin orchestrator's login (`chat_fin_orc_lgn`): synthesized and
    unit-tested, not deployed; the stack generates it with the others ([chat in the VPC diagram](#chat-in-the-vpc);
    row "Atomic writes across domains, each under its own domain's writer group (unit of work)" in
    [4. Data](../../docs/competencies.md#4-data), Built). Since #222 the chat function gets no fin writer secret:
    `POST /actions` writes only through the orchestrator.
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
  - Demo sign-in infrastructure: the demo on `<demo-domain>` (ACM certificate, alias records in the hand-made
    zone), Managed Login v2 on the prefix domain with a branding style, password-only choice-based sign-in, a `V2_0`
    pre-token trigger that removes the self-service scope from every access token, `admin_only` recovery, the chat
    function's `AUTH_MODE=cognito` and Cognito settings, the `HostAuth` output, `provision-demo-users` and the
    in-subnet probe: synthesized and unit-tested (spec 014, the Cognito infrastructure step after Phase 2), deployed
    and checked live by the owner (T008a, 2026-11-25: deploy, probe, personas, sign-in for each, password change,
    sign-up and forgot-password refused) ([demo sign-in diagram](#demo-sign-in); row "Login as a predefined demo user
    (Amazon Cognito)" in [8. Security](../../docs/competencies.md#8-security), 12-1).
  - The chat service's sign-in on these settings (`AUTH_MODE=cognito`: the code exchange at the token endpoint, the
    session cookie, deny by default, `GET /me`): Built (spec 014 Phase 3) ([demo sign-in diagram](#demo-sign-in); row
    "Login as a predefined demo user (Amazon Cognito)" in [8. Security](../../docs/competencies.md#8-security), 12-1).
- Planned:
  - The host's sign-in (Phase 4): 12-1 ([demo sign-in diagram](#demo-sign-in); row "Login as a predefined demo user
    (Amazon Cognito)" in [8. Security](../../docs/competencies.md#8-security), 12-1).
  - Deploy #272's Secrets Manager change: P6's checks first, then the owner pastes the Claude key and runs
    `recreate`, so the logins take the new passwords: 12-1 ([chat in the VPC diagram](#chat-in-the-vpc); row
    "Secrets read by name on AWS, so each service's role names exactly its own secrets" in
    [8. Security](../../docs/competencies.md#8-security), 12-1).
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
  - Multi-account guardrails (AWS Organizations SCPs and a narrowed CDK execution policy): Later (#376)
    ([overview diagram](#how-it-fits-together); row "Live tenant databases protected from deliberate drops: a
    break-glass admin function, locked backups and a drop audit" in
    [8. Security](../../docs/competencies.md#8-security)).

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
  Interface VPC endpoint, Amazon Bedrock, Inference profile, X-Ray, Transaction Search, OTLP, MCP
  (Model Context Protocol), Signed internal context, CloudFormation:** see [docs/glossary.md](../../docs/glossary.md).
- **Login, tenant login, tenant, orchestrator, unit of work:** see [docs/glossary.md](../../docs/glossary.md).
- **Live setting, parameter source, daily model-call cap:** see [docs/glossary.md](../../docs/glossary.md).
- **AWS Secrets Manager, dynamic reference, dual-stack endpoint, secret source, secret-name setting, Claude API, AI
  library (`AI_PROVIDER`, `AI_MODEL`):** see [docs/glossary.md](../../docs/glossary.md).
- **P6's checks:** the live checks #272's plan sets before the first deploy with Secrets Manager: the dual-stack
  endpoint from the subnets, the price, and a template with no secret value.
- **`grantRead` (CDK):** the CDK call that lets one function's role read one secret.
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
- **Verified merge, tree hash, commit object, Sonar baseline, owner Sonar skip (`sonar_skip_reason`):** see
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
- **Go-live record, command registry, baseline migration (squash), RDS snapshot (manual), undeclared group role:** see
  [docs/glossary.md](../../docs/glossary.md).
- **Superuser:** a PostgreSQL role that passes every permission check. **IAM administrator:** an AWS user or role
  with full rights in the account.
- **Managed Login v2, branding style, pre-token-generation trigger, trigger source, self-service scope
  (`aws.cognito.signin.user.admin`), choice-based sign-in (`ALLOW_USER_AUTH`), feature plan, PKCE, JWKS, prefix
  domain, hosted zone, alias record, alternate domain name, ACM, DNS validation, SNI, persona:** see
  [docs/glossary.md](../../docs/glossary.md).
- **Probe function:** a small Lambda function in the chat function's subnets that only requests a list of URLs and
  reports what answered, for checking the VPC's way out.
- **Throwaway user:** a Cognito user made only for a check and deleted after it.
- **`HostAuth`:** the stack output holding the registry's `auth` value (`{ kind, settings }`). **`AUTH_MODE`:** the
  chat service's setting that picks its sign-in option by registry key.
- **CloudFormation cycle:** two resources that each need the other's value, so the template cannot deploy.
- **Fail closed:** when a check itself fails, the request is refused rather than let through.
- **Token endpoint, session cookie, deny by default:** see [docs/glossary.md](../../docs/glossary.md). **Code
  exchange:** the chat service trading the sign-in code from Managed Login for tokens at the token endpoint.
- **EventBridge Scheduler, cron expression, flexible time window, retry policy, maximum event age, daylight-saving
  change, UTC day:** defined in [ADR 0093's Terms](../../docs/adr/0093-daily-model-call-cap.md#terms). **Soft
  delete:** see [docs/glossary.md](../../docs/glossary.md).
- **Break-glass function, routine function (migration job), Compliance-mode vault lock (AWS Backup), pgAudit,
  Hyperplane ENI, inactive function:** see [docs/glossary.md](../../docs/glossary.md).
- **AWS Backup, backup vault, backup plan, Vault Lock:** AWS's service that copies a resource, such as the database,
  on a schedule; the vault holds the copies, the plan says when to copy and how long to keep each copy, and Vault
  Lock is the vault's lock.
- **DDL:** statements that create, change or drop database objects (`CREATE`, `ALTER`, `DROP`); `DROP DATABASE` is
  one.
- **Parameter group, static parameter:** the PostgreSQL settings an RDS instance runs with; a static one takes effect
  only after the database restarts. **`ApplyImmediately` (RDS):** whether a change to the instance is made at once
  rather than in its next maintenance window.
- **Root user:** the AWS account's original sign-in, which holds every right in the account.
- **SCP (service control policy), AWS Organizations:** a policy that caps what the accounts in an AWS organization
  may do; it needs an organization and never limits its management account. **CDK execution policy:** the rights
  CloudFormation's role has when CDK deploys a stack.
- **Critique R2-C27, R3-C17:** critique findings the stack keeps: no statement that sets a password reaches a log or
  `pg_stat_statements`; every function's logs are kept two years in their own retained log group.
