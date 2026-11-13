# Contract: AWS Infrastructure, CLI Commands, Pre-Commit Hook, & Telemetry Relay

**Spec**: [spec.md](../spec.md) | **Plan**: [plan.md](../plan.md)

## Terms

- **Cold-start secret materialization**: The process by which `materializeSsmSecrets()` in `libs/platform/shared/postgres/src/materialize-ssm-secrets.ts` reads KMS-encrypted `SecureString` parameters under `/capstone/demo/secrets/` from AWS Systems Manager Parameter Store (`GetParametersByPathCommand`) during Lambda startup and writes them to `/tmp/secrets` (`0700` directory, `0600` files) before opening database pools.
- **Same-origin browser span relay (`POST /traces`)**: The backend endpoint on `platform-chat-app` (reached at `/api/chat/traces` through CloudFront) that validates and forwards browser spans and Core Web Vitals attributes to the SigV4-signed OTLP `http/protobuf` exporter.
- **OAC**: Origin Access Control; see [OAC](../../docs/glossary.md#oac-origin-access-control).
- **LWA**: AWS Lambda Web Adapter; see [LWA](../../docs/glossary.md#lwa-aws-lambda-web-adapter).
- **EGW**: Egress-Only Internet Gateway; see [EGW](../../docs/glossary.md#egw-egress-only-internet-gateway).
- **SSM Parameter Store**: AWS Systems Manager Parameter Store; see [SSM Parameter Store](../../docs/glossary.md#ssm-parameter-store).
- **Stack policy**: CloudFormation stack update protection policy; see [Stack policy](../../docs/glossary.md#stack-policy).
- **Termination protection**: CloudFormation stack deletion protection; see [Termination protection](../../docs/glossary.md#termination-protection).
- **OTLP**: OpenTelemetry Protocol; see [OTLP](../../docs/glossary.md#otlp-opentelemetry-protocol).
- **Transaction Search**: CloudWatch Logs / X-Ray OTLP ingestion destination; see [Transaction Search](../../docs/glossary.md#transaction-search).
- **Dual-stack endpoint**: An AWS service address reachable over IPv6 (`<service>.<region>.api.aws`).
- **Pre-release snapshot**: Copies of the live `/registry.json` and `/capstone/index.html` that `release-s3` saves before it writes, so a rollback (`--restore`) puts back both.
- **Internet gateway**: The VPC part that lets traffic in from and out to the public internet. The demo VPC has none; the egress-only internet gateway lets IPv6 traffic out and nothing in.
- **Security group**: A set of rules on a VPC network interface naming which traffic may come in and go out.
- **Anomaly alert subscription**: The Cost Anomaly Detection rule that sends an alert when an anomaly that a monitor finds costs more than a set amount.
- **CDK telemetry**: Usage data the CDK CLI sends to AWS (`"cli-telemetry": false` in `cdk.json` turns it off) and the library version record CDK adds to each template (`--no-version-reporting`); `--no-notices` stops the CLI from fetching and printing AWS notices.
- **CDK context file (`cdk.context.json`)**: The file where the CDK CLI keeps values it looked up in the account (such as zone names); the CDK guide says to commit it so every synth uses the same values.
- **IAM change approval**: The prompt `cdk deploy` shows before deploying changes that widen IAM permissions, waiting for the person at the terminal to answer `y`; an agent's `!` shell has no terminal to answer it from.
- **Pointer rollback**: see [docs/glossary.md](../../docs/glossary.md).

---

## 1. AWS CDK Stacks & Resource Contract (`tools-infra`)

All AWS resource names and `description` properties MUST use ASCII hyphens (`-`), never em dashes.

Layout (Phase 4 plan P10, P12): `tools/infra/src/github-oidc-stack.ts`, `src/demo-stack.ts`, `src/cdk-app.ts` (the CDK app; `tools/infra/cdk.json` `"app": "node src/cdk-app.ts"`), `src/init-secrets.ts`, `src/verify-guardrails.ts`, `src/invoke-migrate.ts`, `src/ci-base.ts`, `src/cli.ts`; bins in `tools/infra/bin/*.js` (`ci-base`, `init-secrets`, `invoke-migrate`, `stack-policy`, which prints the OIDC stack policy `deploy-oidc` applies, and `verify-guardrails`); tests in `tools/infra/src/tests/*.unit.ts` (no `src/lib/` or `src/bin/`). CDK telemetry is off: `tools/infra/cdk.json` sets the context `"cli-telemetry": false`, and every `cdk` script passes `--no-version-reporting --no-notices`. `tools/infra/cdk.context.json` is committed (the CDK guide: commit it so lookups stay the same); it is empty, since no lookup runs. Targets: `synth`, `deploy`, `deploy-oidc`, `bootstrap` (`cdk bootstrap aws://<aws-account-id>/us-east-1`, critique R2-C14), `init-secrets`, `verify-guardrails`, `invoke-migrate`. `CapstoneDemoStackProps` takes `migrateCodeDir` and `chatCodeDir` (`cdk-app.ts` passes `dist/apps/platform/db-migrate/app` and `dist/apps/platform/chat/app`; tests synth with a temporary folder). Both stacks set `env: { account: '<aws-account-id>', region: 'us-east-1' }`, and `CapstoneDemoStack` overrides `availabilityZones` to return its two Availability Zones (`us-east-1a`, `us-east-1b`; the VPC does not name them), so synth needs no lookups or credentials.

### 1.1 Stacks (`us-east-1`, Account `<aws-account-id>`)

1. **`CapstoneGithubOidcStack`** (`tools/infra/src/github-oidc-stack.ts`):
   - Deployed once locally by the owner using `aws login` (`capstone-demo` profile, `josh-admin` with MFA) via `AWS_PROFILE=capstone-demo pnpm nx run tools-infra:deploy-oidc`. Because `aws-cdk-lib.StackProps` (`https://constructs.dev/packages/aws-cdk-lib/v/2.275.0/api/StackProps`) supports `terminationProtection?: boolean` and has **no** `stackPolicy` property (`D3`), `CapstoneGithubOidcStack` sets `terminationProtection: true` in CDK `StackProps`, and `tools-infra:deploy-oidc` runs `cdk deploy CapstoneGithubOidcStack` followed immediately by `aws cloudformation set-stack-policy --stack-name CapstoneGithubOidcStack --stack-policy-body "$(node bin/stack-policy.js)"` (`C5`, `D3`). The body, `{"Statement":[{"Effect":"Deny","Principal":"*","Action":"Update:*","Resource":"*"}]}`, comes from the `stack-policy` bin (`GITHUB_OIDC_STACK_POLICY` in `github-oidc-stack.ts`), so it has one source. `deploy-oidc` asks for IAM change approval (no `--require-approval never`), so the owner runs it in their own terminal: an agent's `!` shell cannot answer the prompt.
   - **Resources**:
     - `iam.OpenIdConnectProvider` for `https://token.actions.githubusercontent.com` (`clientIds: ['sts.amazonaws.com']`).
     - `iam.Role` (`roleName: 'capstone-demo-github-deploy'`, `description: 'GitHub Actions OIDC deploy role for capstone demo environment'`), trust policy restricted to `token.actions.githubusercontent.com:aud = sts.amazonaws.com` and `token.actions.githubusercontent.com:sub = repo:jbarker4682@187717606/capstone@885139004:environment:demo` (GitHub's immutable subject format, #185).
   - **Exact Permission Policy on `capstone-demo-github-deploy` (`R1-C8`, `R1-C35`, `C5`, `C7`, `D3`)**:
     - `sts:AssumeRole` on `arn:aws:iam::<aws-account-id>:role/cdk-hnb659fds-deploy-role-<aws-account-id>-us-east-1`, `arn:aws:iam::<aws-account-id>:role/cdk-hnb659fds-file-publishing-role-<aws-account-id>-us-east-1`, `arn:aws:iam::<aws-account-id>:role/cdk-hnb659fds-image-publishing-role-<aws-account-id>-us-east-1`, and `arn:aws:iam::<aws-account-id>:role/cdk-hnb659fds-lookup-role-<aws-account-id>-us-east-1`.
     - `cloudformation:DescribeStacks` on `arn:aws:cloudformation:us-east-1:<aws-account-id>:stack/CapstoneDemoStack/*` and `arn:aws:cloudformation:us-east-1:<aws-account-id>:stack/CDKToolkit/*`.
     - `budgets:ViewBudget`, `ce:GetAnomalyMonitors` and `ce:GetAnomalySubscriptions` on `*` (for `tools-infra:verify-guardrails`, critique R3-C12, R4-C8).
     - `lambda:InvokeFunction` on `arn:aws:lambda:us-east-1:<aws-account-id>:function:capstone-demo-db-migrate`.
     - `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject` (for `release-s3 --restore` of a file the snapshot recorded as absent, critique R3-C22), `s3:ListBucket` on `arn:aws:s3:::capstone-demo-cdn-<aws-account-id>-us-east-1` and `arn:aws:s3:::capstone-demo-cdn-<aws-account-id>-us-east-1/*`.
     - `cloudfront:CreateInvalidation` and `cloudfront:GetInvalidation` on `arn:aws:cloudfront::<aws-account-id>:distribution/*`.
     - **Zero** `ssm:GetParameter`, `ssm:GetParameters`, `ssm:GetParametersByPath`, or `ssm:PutParameter` permissions (`C7`).
     - **Trust-Boundary & Remaining-Risk Note (`C5`, `D3`)**: Per the AWS CDK Bootstrapping Guide (`https://docs.aws.amazon.com/cdk/v2/guide/bootstrapping-env.html`) and the bootstrap template shipped in our pinned `aws-cdk@2.1148.1` (`lib/api/bootstrap/bootstrap-template.yaml`, template version 33: `CdkBootstrapVersion` Value `'33'`), `CloudFormationExecutionRole` (`cdk-hnb659fds-cfn-exec-role-*`, lines 749–768) receives `AdministratorAccess` by default. Therefore, an IAM `Deny` on `capstone-demo-github-deploy` does not restrict CloudFormation stack resources deployed through `DeploymentActionRole` (`cdk-hnb659fds-deploy-role-*`). Furthermore, in that template `DeploymentActionRole` (lines 601–748) grants, in its `DeployPermissions` statement (lines 653–663), `cloudformation:CreateChangeSet`, `DeleteChangeSet`, `ExecuteChangeSet`, `CreateStack`, `UpdateStack`, `RollbackStack` and `ContinueUpdateRollback`; in its `CliPermissions` statement (lines 701–711), `cloudformation:DeleteStack`, `UpdateTerminationProtection` and `sts:GetCallerIdentity`; and it carries the managed policy `AWSCloudFormationReadOnlyAccess` (line 738). **No** statement grants `cloudformation:SetStackPolicy` (`D3`). (This replaces the earlier citation of template version 27 in `aws-cdk@2.1003.0`; the conclusions below are unchanged.) Thus:
       1. The CloudFormation stack policy (`Deny Update:*` on `Resource: "*"`) applied by the owner (`josh-admin`) to `CapstoneGithubOidcStack` cannot be modified or lifted by `cdk-hnb659fds-deploy-role-*`, blocking any in-place modification (`Update:*`) of the OIDC provider or `capstone-demo-github-deploy` role from CI.
       2. **Remaining Risk (`D3`)**: Because `cdk-hnb659fds-deploy-role-*` retains both `cloudformation:UpdateTerminationProtection` and `cloudformation:DeleteStack` (`CliPermissions`), `terminationProtection: true` on `CapstoneGithubOidcStack` prevents accidental deletion (`cdk destroy`), **not** a compromised `main` CI pipeline (which could call `UpdateTerminationProtection(EnableTerminationProtection=false)` followed by `DeleteStack`). Protecting the `main` branch and the `demo` GitHub Environment (`repo:jbarker4682@187717606/capstone@885139004:environment:demo`) remains the primary security boundary against a compromised CI workflow.
       3. `tools-infra:deploy` runs `cdk deploy CapstoneDemoStack` exclusively.

2. **`CapstoneDemoStack`** (`tools/infra/src/demo-stack.ts`):
   - **Network (`2-AZ Dual-Stack VPC`, `R1-C25`)**:
     - `ec2.Vpc` with `maxAzs: 2`, `natGateways: 0`, IPv6 Amazon-provided `/56` CIDR block attached (`ipProtocol: IpProtocol.DUAL_STACK`), 2 AZs of `PRIVATE_WITH_EGRESS` dual-stack subnets (for `CapstoneMigrateLambda` and Spec 012's future VPC attachment of `CapstoneChatLambda`, default IPv6 route `::/0` -> `CfnEgressOnlyInternetGateway` at $0/mo), and 2 AZs of `PRIVATE_ISOLATED` subnets (satisfying AWS RDS's 2-AZ `DBSubnetGroup` requirement at $0/mo, zero internet route). No internet gateway (`createInternetGateway: false`, no public subnet), so the egress-only gateway is the VPC's only way out.
   - **Database (`Amazon RDS for PostgreSQL 17`, `R1-C4`, `R1-C10`, `R1-C17`, `R1-C25`, `R1-C27`, `R1-C33`)**:
     - `rds.ParameterGroup`: engine `PostgresEngineVersion.VER_17`, parameters `{ 'rds.force_ssl': '1', 'log_statement': 'none', 'pg_stat_statements.track_utility': '0', 'log_min_error_statement': 'panic' }` (enforcing TLS in transit and preventing `CREATE ROLE ... PASSWORD` or `ALTER ROLE ... PASSWORD` statements from leaking into PostgreSQL logs, `pg_stat_statements`, or an error's logged statement; critique R2-C27). T019 asserts all four.
     - `rds.DatabaseInstance`: engine `PostgresEngineVersion.VER_17`, instance type `t4g.micro` (`ec2.InstanceType.of(InstanceClass.T4G, InstanceSize.MICRO)`), Single-AZ (`multiAz: false`), `vpcSubnets: { subnetType: SubnetType.PRIVATE_ISOLATED }`, `allocatedStorage: 20` (`gp3`), `storageEncrypted: true`, `publiclyAccessible: false`, `deletionProtection: true`, `removalPolicy: RemovalPolicy.RETAIN`, `backupRetention: Duration.days(7)`, master username `postgres`, master password `Credentials.fromPassword('postgres', SecretValue.ssmSecure('/capstone/demo/secrets/admin'))` (CloudFormation dynamic reference `{{resolve:ssm-secure:/capstone/demo/secrets/admin}}` supported on `AWS::RDS::DBInstance.MasterUserPassword`), database name `postgres`, security group allowing inbound TCP `5432` from the migration Lambda security group (and chat Lambda security group when attached in Spec 012).
   - **Secrets (`SSM Parameter Store`, ADR 0057 / `C7` / `D4`)**:
     - Created once prior to initial `cdk deploy` by the owner running `AWS_PROFILE=capstone-demo pnpm nx run tools-infra:init-secrets` locally.
     - Hierarchy prefix: `/capstone/demo/secrets/`
     - Parameters (`SecureString`, KMS `alias/aws/ssm`, following ADR 0057 `<dir>/admin` and `<dir>/<tenant>/<login>` where `<login>` is derived from `orderDomains([iamDomain, finDomain])`):
       - `/capstone/demo/secrets/admin` (master user password for RDS)
       - `/capstone/demo/secrets/demo/migrator`
       - `/capstone/demo/secrets/demo/audit_reader`
       - `/capstone/demo/secrets/demo/fin_reader`
       - `/capstone/demo/secrets/demo/fin_writer`
   - **Compute (`AWS Lambda`, `nodejs22.x`, `arm64`)**:
     - **`CapstoneMigrateLambda`** (`functionName: 'capstone-demo-db-migrate'`, timeout `120s`, memory `512 MB`, `tracing: Tracing.ACTIVE`, inside VPC `PRIVATE_WITH_EGRESS` subnets, `ipv6AllowedForDualStack: true`, its own security group with `allowAllOutbound: true` and `allowAllIpv6Outbound: true`, since the default outbound rule covers IPv4 only and this function's only route out is IPv6):
       - Handler: `lambda-handler.handler` (`lambda-handler.js`, built beside `main.js` through `tools-build`'s node `entries` option, so importing the handler never triggers `main.ts`'s CLI auto-run block, `R1-C17` / `R1-C29`, Phase 4 plan P6).
       - Environment (the settings the job's `config.ts` reads, Phase 4 plan P5):
         - `ADMIN_DATABASE_URL`: `'postgres://postgres@<rds endpoint>:5432/postgres?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert.pem'` (no password; TLS settings in the URL query, which `pg` reads; Lambda's Node.js 20 and later runtimes ship the Amazon CA certificates at `/var/runtime/ca-cert.pem`, AWS Lambda Node.js guide "CA certificate loading"; `R1-C4`, Phase 2 plan P4)
         - `SSM_PARAMETER_PREFIX`: `'/capstone/demo/secrets'`
         - `LOG_LEVEL`: `'info'`
         - The handler sets `SECRETS_DIR` from the folder `materializeSsmSecrets()` returns and `TENANT` from the event. No `PGHOST`, `PGPORT`, `PGDATABASE`, `PGSSLMODE` or `PGSSLROOTCERT`: nothing reads them.
         - No `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` (`D5`, Phase 4 plan P4, option (a), $0): X-Ray has no dual-stack endpoint in `us-east-1` (AWS General Reference "AWS X-Ray endpoints and quotas" lists only `xray.us-east-1.amazonaws.com` and `xray-fips.us-east-1.amazonaws.com`), and these subnets route only `::/0` to the EGW. The job's spans are made but not sent; Lambda active tracing records each invocation, and the run's trace id is in every log line and every `ctx.trace_id` row. T019 asserts the variable is absent.
       - IAM permissions: `ssm:GetParameter`, `ssm:GetParameters`, `ssm:GetParametersByPath` on both `arn:aws:ssm:us-east-1:<aws-account-id>:parameter/capstone/demo/secrets` and `arn:aws:ssm:us-east-1:<aws-account-id>:parameter/capstone/demo/secrets/*` and no other SSM resource (critique R2-C31), plus `xray:PutTraceSegments` and `xray:PutTelemetryRecords` (active tracing).
     - **`CapstoneChatLambda`** (`functionName: 'capstone-demo-chat-api'`, timeout `60s`, memory `512 MB`, `tracing: Tracing.ACTIVE`, **outside VPC in Spec 013** per `C3` / `D5` because `/health` and `POST /traces` do not connect to RDS; **no** `reservedConcurrentExecutions` per `C1` because account `<aws-account-id>` has `ConcurrentExecutions = 10` and AWS requires >=10 unreserved):
       - Layer: `arn:aws:lambda:us-east-1:753240598075:layer:LambdaAdapterLayerArm64:30` (the LWA v1.1.0 README, Phase 4 plan P9)
       - Handler: `'run.sh'` (`apps/platform/chat/app/run.sh` at the project root: `#!/bin/sh\nexec node main.js`, git mode `100755`, copied beside `main.js` by `build.config.ts` `files: ['run.sh']`; a `tools-build` unit test checks a copied file keeps mode `0755`; `R1-C3` / `R1-C18` / `R1-C29`, critique R2-C12)
       - Environment:
         - `AWS_LAMBDA_EXEC_WRAPPER`: `'/opt/bootstrap'` (owned exclusively by AWS Lambda Web Adapter)
         - `PORT`: `'3000'`
         - `AWS_LWA_PORT`: `'3000'`
         - `AWS_LWA_INVOKE_MODE`: `'response_stream'`
         - `AWS_LWA_READINESS_CHECK_PATH`: `'/health'`
         - `AWS_LWA_REMOVE_BASE_PATH`: `'/api/chat'` (LWA strips this prefix before the app sees the request, so `/api/chat/*` needs no CloudFront Function; Phase 4 plan P9)
         - `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`: `'https://xray.us-east-1.amazonaws.com/v1/traces'` (`C3` / `D5`)
         - `DATABASE_URL`: `'postgres://unused@127.0.0.1:1/unused'` and `OLLAMA_HOST`: `'http://127.0.0.1:1'` (documented workaround: the app's `config.ts` requires both, and in Spec 013 the Lambda serves only `/health` and `POST /traces`, which connect to neither; Spec 012 replaces them when `/turns` runs on AWS)
       - IAM permissions: `xray:PutTraceSegments`, `xray:PutTelemetryRecords` (no SSM or RDS permissions needed in Spec 013; `ssm:GetParametersByPath` on `/capstone/demo/secrets/demo/*` and VPC attachment are added in Spec 012 when `/turns` queries RDS).
       - Function URL: `authType: FunctionUrlAuthType.AWS_IAM`, `invokeMode: InvokeMode.RESPONSE_STREAM` (`C2`).
   - **Observability & Retention (`CloudWatch Log Groups & Alarms`, `R1-C10`, `R1-C23`, `R1-C33`)**:
     - Explicit `logs.LogGroup` for `/aws/lambda/capstone-demo-db-migrate` and `/aws/lambda/capstone-demo-chat-api` with `retention: RetentionDays.TWO_YEARS` (`731` days, satisfying Principle VI's 2-year audit retention within the 5 GB CloudWatch Logs free tier) and `removalPolicy: RemovalPolicy.RETAIN`.
     - Explicit `cloudwatch.Alarm` on `CapstoneMigrateLambda.metricErrors()` and `CapstoneChatLambda.metricErrors()` (`threshold: 1`, `evaluationPeriods: 1`, `treatMissingData: TreatMissingData.NOT_BREACHING`).
   - **CDN & Gateway (`S3 + CloudFront + OAC`, `C2`, `R1-C7`, `R1-C19`, `R1-C26`)**:
     - `s3.Bucket` (`bucketName: 'capstone-demo-cdn-<aws-account-id>-us-east-1'`, `blockPublicAccess: BlockPublicAccess.BLOCK_ALL`, `encryption: BucketEncryption.S3_MANAGED`).
     - `cloudfront.Distribution`:
       - Default behavior (`/*`): S3 bucket origin via `S3BucketOrigin.withOriginAccessControl(bucket)` with `cachePolicy: CachingPolicy.CACHING_OPTIMIZED` (honoring S3 `Cache-Control` object headers, `R1-C7`).
       - Additional behavior (`/capstone*`): S3 bucket origin with `cachePolicy: CachingPolicy.CACHING_OPTIMIZED` and a `viewer-request` CloudFront Function rewriting `/capstone` and `/capstone/*` (paths without a file extension) to `/capstone/index.html`.
       - Additional behavior (`/api/chat/*`): `FunctionUrlOrigin.withOriginAccessControl(chatFnUrl)` (`authType: FunctionUrlAuthType.AWS_IAM`) with `cachePolicy: CachingPolicy.CACHING_DISABLED`, `originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER`, `allowedMethods: AllowedMethods.ALLOW_ALL`, and no CloudFront Function: OAC signs the original `/api/chat/...` path to the Function URL, and LWA strips `/api/chat` (`AWS_LWA_REMOVE_BASE_PATH`) before the app (Phase 4 plan P9).
       - **POST Payload Hash Rule (`C2` Option (a))**: Because CloudFront Origin Access Control signs origin requests to `AWS_IAM` Lambda Function URLs using SigV4, the browser telemetry client (`POST /api/chat/traces`) and Spec 012's chat client (`POST /api/chat/turns`) MUST compute the SHA-256 hex digest of the JSON request body (`crypto.subtle.digest('SHA-256', bodyBytes)`) and send it in the `x-amz-content-sha256` request header.
   - **Identity (`Amazon Cognito`)**:
     - `cognito.UserPool` (`userPoolName: 'capstone-demo-users'`, self-sign-up disabled, email/username sign-in) and `cognito.UserPoolClient` (`userPoolClientName: 'capstone-demo-web-client'`, OAuth 2.0 Authorization Code with PKCE) ready for post-012 login integration (`#93` reduced / `#122`).
   - **Stack Outputs (`dist/tools/infra/cdk-outputs.json`)**:
     - `CloudFrontUrl`: `https://<distribution-domain>`
     - `DistributionId`: `<cloudfront-distribution-id>`
     - `CdnBucketName`: `capstone-demo-cdn-<aws-account-id>-us-east-1`
     - `MigrateFunctionName`: `capstone-demo-db-migrate`
     - `ChatFunctionName`: `capstone-demo-chat-api`
     - `CognitoUserPoolId`: `<user-pool-id>`
     - `CognitoUserPoolClientId`: `<client-id>`

### 1.2 Account Cost Guardrail Verification (`tools-infra:verify-guardrails`)

- **Command**: `pnpm nx run tools-infra:verify-guardrails`
- **Behavior**:
  1. Calls `BudgetsClient.send(new DescribeBudgetsCommand({ AccountId: '<aws-account-id>' }))` and asserts at least one active monthly `COST` budget with limit `<= 20.00 USD` exists.
  2. Calls `CostExplorerClient.send(new GetAnomalyMonitorsCommand({}))` and `CostExplorerClient.send(new GetAnomalySubscriptionsCommand({}))` (every page of each) and asserts an anomaly alert subscription that watches one of the monitors with an absolute threshold (`ANOMALY_TOTAL_IMPACT_ABSOLUTE` in its `ThresholdExpression`, at the top level or in an `Or` branch) of $5 or less (critique R3-C12, R4-C8).
  3. Exits `0` printing the budget name and limit and the subscription name with its monitor ARNs, or exits `1` naming each missing guardrail. Never creates duplicate budgets, monitors or subscriptions.

### 1.3 Local One-Time SSM Secret Initialization (`tools-infra:init-secrets`, `C7`, `D4`)

- **Command**: `AWS_PROFILE=capstone-demo pnpm nx run tools-infra:init-secrets` (run locally by the owner once before initial `cdk deploy`; never called by CI).
- **Depends on**: `platform-db-migrate-app:build`.
- **Behavior** (Phase 4 plan P8):
  1. Runs the built job's `secrets-init --tenant demo` (`node dist/apps/platform/db-migrate/app/main.js secrets-init --tenant demo`) with `SECRETS_DIR` set to a new mode-`0700` temporary folder. The job derives the login names from `orderDomains([iamDomain, finDomain])` (`apps/platform/db-migrate/app/src/commands.ts` / ADR 0057) and writes the admin password and one per login, each 32 cryptographically random bytes in `base64url` (not hex), never overwriting and returning names only:
     - `admin`
     - `demo/migrator`
     - `demo/audit_reader`
     - `demo/fin_reader`
     - `demo/fin_writer`
  2. For each file the job wrote, calls `SSMClient.send(new PutParameterCommand({ Name: '/capstone/demo/secrets/<path>', Value, Type: 'SecureString', KeyId: 'alias/aws/ssm', Overwrite: false }))`. `ParameterAlreadyExists` keeps the stored value and is reported as kept; another error stops the run with its name only.
  3. Prints parameter names and created/kept only, never a secret value, and removes the temporary folder in a `finally` block.
  - Why the job's command: the boundary rules let `type:tool` depend only on `type:tool`, `type:contracts`, `type:util` and `type:package` projects, so `tools-infra` cannot import the job's login list; one place then decides the logins and the password format. `base64url` is valid for an RDS PostgreSQL master password (letters, digits, `-`, `_`).

---

## 2. Cold-Start Secret Materialization Contract (`libs/platform/shared/postgres/src/materialize-ssm-secrets.ts`, `G1` / `C7` / `D4`)

- **Location**: `libs/platform/shared/postgres/src/materialize-ssm-secrets.ts` (exported from `platform-shared-postgres` so zero code from `tools/*` enters runtime bundles, satisfying Principle II).
- **Signature**: `export async function materializeSsmSecrets(options: MaterializeSsmSecretsOptions = {}): Promise<string | undefined>`, returning the folder to use as `SECRETS_DIR`, or `undefined` when there is no prefix (`SSM_PARAMETER_PREFIX` unset or empty), in which case it does nothing so local runs keep their own files.
  ```ts
  /** One `GetParametersByPath` page. */
  export type SendPage = (input: GetParametersByPathCommandInput) => Promise<GetParametersByPathCommandOutput>;

  export interface MaterializeSsmSecretsOptions {
    /** The SSM path holding the passwords, e.g. `/capstone/demo/secrets`; `SSM_PARAMETER_PREFIX` by default. */
    readonly prefix?: string;
    /** Where the password files go; `/tmp/secrets` by default (Lambda's only writable folder). */
    readonly secretsDir?: string;
    /** Reads `SSM_PARAMETER_PREFIX`; `process.env` by default. */
    readonly env?: Readonly<Record<string, string | undefined>>;
    /** Fetches one page; an SSM client on the dual-stack endpoint by default. Tests pass a fake. */
    readonly send?: SendPage;
  }
  ```
- **Input Environment Variables**:
  - `SSM_PARAMETER_PREFIX`: `/capstone/demo/secrets` (if unset or empty and no `prefix` is passed, `materializeSsmSecrets()` returns `undefined` as a no-op).
  - The output folder is the `secretsDir` option (default `/tmp/secrets`), not an environment variable; the caller (the migration Lambda handler) sets `SECRETS_DIR` to the returned folder.
- **Behavior**:
  1. Paginates `SSMClient({ region: process.env.AWS_REGION, useDualstackEndpoint: true }).send(new GetParametersByPathCommand({ Path: prefix, Recursive: true, WithDecryption: true }))`.
  2. Strips `${prefix}/` from each parameter `Name` to obtain its relative path (`admin`, `demo/migrator`, `demo/audit_reader`, `demo/fin_reader`, `demo/fin_writer` per ADR 0057 / `D4`).
  3. Creates `/tmp/secrets` and each tenant subdirectory (`/tmp/secrets/demo`) with mode `0700`.
  4. Writes each secret value (with a single trailing `\n`) to `/tmp/secrets/<relative-path>` with mode `0600`.
  5. Never logs any decrypted `Value`. Once written, the files are read through the `passwordFile` connection option (`libs/platform/shared/postgres/src/config.ts`) exactly as local Docker secrets are (ADR 0043).

---

## 3. Repeatable Seed & Reset CLI Contract (`platform-db-migrate-app`)

### 3.1 CLI Usage (`apps/platform/db-migrate/app/src/commands.ts`, `R1-C42`)

```text
usage: node main.js <secrets-init --tenant <name> | bootstrap | migrate | install | seed | reset>
```

- **`seed`**:
  - Connects to the tenant database named by `TENANT` (e.g. `demo`) as `<TENANT>_fin_writer`, reading password from `<SECRETS_DIR>/<TENANT>/fin_writer`.
  - Wraps execution in a root OpenTelemetry span (`db-migrate.seed`) and `withRequestContext({ requestId, traceId })` (`R1-C9`, `R1-C20`, `R1-C32`).
  - Runs inside a transaction with `set_config('ctx.user_id', '00000000-0000-4000-8000-000000000100', true)`, `set_config('ctx.app_id', 'platform-db-migrate-app', true)`, `set_config('ctx.app_version', '0.0.0-sample', true)`, and `set_config('ctx.trace_id', <32-hex-trace-id>, true)`.
    - *Actor attribution note (`R1-C42`)*: `fin.expenses` enforces Row-Level Security (`user_id = current_setting('ctx.user_id')::uuid`) and a foreign key to `iam.users(id)`. Setting `ctx.user_id` to the deterministic demo user (`00000000-0000-4000-8000-000000000100`) satisfies RLS and ownership while `ctx.app_id = 'platform-db-migrate-app'` and `ctx.app_version = '0.0.0-sample'` record in `fin.expense_changes` that the row was written by the seed job rather than the interactive web app.
  - Queries `SELECT count(*)::int AS count FROM fin.expenses WHERE user_id = '00000000-0000-4000-8000-000000000100' AND deleted_at IS NULL`.
  - If `count > 0`, commits without inserting and prints `already seeded (<count> active rows)`.
  - If `count === 0`, inserts the 60 deterministic sample expenses (`s01`..`s60`) and prints `seeded 60`.
- **`reset`**:
  - Connects as `<TENANT>_fin_writer` inside a root OpenTelemetry span (`db-migrate.reset`) and transaction with the same `ctx.*` settings.
  - Executes `UPDATE fin.expenses SET deleted_at = clock_timestamp() WHERE user_id = '00000000-0000-4000-8000-000000000100' AND deleted_at IS NULL` (which triggers append-only soft-delete rows in `fin.expense_changes` per Principle VI — never `DELETE` or `TRUNCATE`).
  - Inserts a fresh set of 60 sample expenses and prints `reset 60 (soft-deleted <N>)`.

### 3.2 Lambda Handler Contract (`apps/platform/db-migrate/app/src/lambda-handler.ts`, `R1-C17`, `R1-C29`)

- Built as a separate entry point (`lambda-handler.js`, through the node `entries` option in `tools-build`: `apps/platform/db-migrate/app/build.config.ts` `entries: { main: 'src/main.ts', 'lambda-handler': 'src/lambda-handler.ts' }`, output `<name>.js`) so importing it in Lambda never triggers `main.ts`'s CLI entry block (Phase 4 plan P6).
- **Payload Schema (`zod`)**:
  ```ts
  const MigrateEventSchema = z.object({
    command: z.enum(['bootstrap', 'migrate', 'install', 'seed', 'reset']),
    tenant: z.string().regex(/^[a-z][a-z0-9_]{0,30}$/),
  });
  ```
- **Behavior** (Phase 4 plan P5, P7):
  1. Refuses a bad `command` or `tenant` before any secret is read.
  2. Calls `await materializeSsmSecrets()` (`libs/platform/shared/postgres/src/materialize-ssm-secrets.ts`) to populate `/tmp/secrets/admin` and `/tmp/secrets/<tenant>/<login>` from SSM Parameter Store, and sets `SECRETS_DIR` to the folder it returns and `TENANT` to `event.tenant`.
  3. Runs the same `runJob` as the local CLI. The job starts a root OpenTelemetry span (`db-migrate.${event.command}`) using OTel's default random W3C ids (`C4`) and binds `withRequestContext({ requestId, traceId })`. On Lambda no traces endpoint is set, so the span is not exported (1.1); its trace id is in every log line and `ctx.trace_id` row.
  4. `runJob` returns `{ exitCode, traceId? }` (no trace id when the arguments or settings fail before the span starts). On exit code 0 the handler returns `{ status: 'ok', command: event.command, tenant: event.tenant, traceId, output: [...] }` (`output`: the job's stdout lines). On a non-zero exit it throws, so `Invoke` reports a `FunctionError` and the logs keep the job's own error line; no password is ever in the error.

---

## 4. Structured Logging, Manual OpenTelemetry Spans, & Browser Telemetry Relay Contract

### 4.1 `platform-shared-logging` JSON Log Line Schema

When code runs inside an active OpenTelemetry span (`trace.getActiveSpan()?.spanContext()`) or inside `withRequestContext({ requestId, traceId })`:

```json
{
  "timestamp": "2026-11-10T18:00:00.000Z",
  "level": "info",
  "service": "platform-chat-app",
  "requestId": "req-123",
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
  "spanId": "00f067aa0ba902b7",
  "message": "request completed",
  "context": { "method": "GET", "path": "/health", "statusCode": 200 }
}
```

- `traceId`: 32 lowercase hexadecimal characters (from the active OTel span context or `requestContext.traceId`, generated by OTel's default `RandomIdGenerator` per `C4`).
- `spanId`: 16 lowercase hexadecimal characters (included whenever an OTel span is active).

### 4.2 Manual Spans & SigV4 OTLP `http/protobuf` Export (`C3`, `C4`, `D2`, `D5`)

Three constraints rule out the AWS Distro for OpenTelemetry (ADOT) managed Lambda layer and collector-less ADOT JS (`@aws/aws-distro-opentelemetry-node-autoinstrumentation`) (`C3`, `D2`; full proofs in `research.md` R10):
1. **Single `AWS_LAMBDA_EXEC_WRAPPER` collision**: AWS Lambda supports only a single `AWS_LAMBDA_EXEC_WRAPPER` script (`https://docs.aws.amazon.com/lambda/latest/dg/runtimes-modify.html`), and `CapstoneChatLambda` already uses `AWS_LAMBDA_EXEC_WRAPPER=/opt/bootstrap` for AWS Lambda Web Adapter (`https://github.com/awslabs/aws-lambda-web-adapter`), which collides with ADOT's `AWS_LAMBDA_EXEC_WRAPPER=/opt/otel-handler` (`https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Application-Signals-Enable-LambdaMain.html`).
2. **Bundled ESM application output (`bundleDependencies: true`)**: While `@opentelemetry/api` registers under `globalThis[Symbol.for('opentelemetry.js.api.1')]` (`@opentelemetry/api/build/esm/internal/global-utils.js:6`), ESM auto-instrumentation (`--experimental-loader=@opentelemetry/instrumentation/hook.mjs`) hooks runtime module loads (`import 'pg'`), which never fire when `esbuild` (`bundleDependencies: true` in `build.config.ts`) has already inlined `pg` into `main.js` (and ADOT JS has no `ollama` instrumentation). Furthermore, `@aws/aws-distro-opentelemetry-node-autoinstrumentation@0.13.0`'s `build/src/register.js:11` uses a top-level CommonJS `return;` that cannot be bundled into ESM.
3. **`OTLPAwsSpanExporter` not exported by ADOT JS**: `@aws/aws-distro-opentelemetry-node-autoinstrumentation@0.13.0`'s `package.json:19-22` defines `"exports": { "./register": "./build/src/register.js", "./lite": "./build/src/opentelemetry-lite-sdk.js" }` (where `./lite` only exports `UdpSpanExporter`), so importing `OTLPAwsSpanExporter` fails under Node 22 ESM with `ERR_PACKAGE_PATH_NOT_EXPORTED` (and its `@smithy/*` / `@aws-crypto/*` dependencies are declared only in its `devDependencies`).

Instead, explicit manual spans made through `platform-shared-tracing` (`inSpan`, the repo's one entry point to `@opentelemetry/api`) wrap our single-chokepoint functions:
- `createAppServer` (`apps/platform/chat/app/src/server.ts`): Extracts inbound W3C `traceparent` via `W3CTraceContextPropagator`, starts an HTTP server span (`GET /health`, `POST /traces`) using OTel's default `RandomIdGenerator` (`C4`), echoes `traceparent` in the response headers, and binds `withRequestContext({ requestId, traceId })`.
- `bind` and `transaction` (`libs/platform/shared/postgres/src/database.ts`): Wraps each query/transaction in a child `db.query` / `db.transaction` span (`db.system = 'postgresql'`) and sets `ctx.trace_id` to the active 32-hex `traceId`.
- `createModelClient` (`libs/ollama/src/client.ts`): Wraps each model call in a child `gen_ai.chat` span.
- **Exporter** (`platform-shared-telemetry`, Phase 2 plan P1, amendments A1 and A4): `startTracing` registers a `TracerProvider` (`@opentelemetry/sdk-trace` 3.1.1) with a `SimpleSpanProcessor` (each ended span sent at once, critique R2-C26), the `AsyncLocalStorage` context manager and the W3C propagator; `SigV4OtlpTraceExporter` uses `ProtobufTraceSerializer` (`@opentelemetry/otlp-transformer`) + `SignatureV4` (`@smithy/signature-v4`, service `'xray'`) + `HttpRequest` and `Hash` (`@smithy/core`) + `defaultProvider` (`@aws-sdk/credential-provider-node`), POSTing `application/x-protobuf` to `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`: `https://xray.us-east-1.amazonaws.com/v1/traces` for `CapstoneChatLambda`; unset for `CapstoneMigrateLambda` (no X-Ray dual-stack endpoint for its IPv6-only subnets, 1.1), where spans are made but not sent.

### 4.3 `POST /traces` Relay Endpoint (`platform-chat-app`, `/api/chat/traces` via CloudFront)

- **Request**:
  - Method: `POST`
  - Path: `/traces` (browser calls `/api/chat/traces`; LWA strips `/api/chat` through `AWS_LWA_REMOVE_BASE_PATH`)
  - Headers:
    - `Content-Type: application/json`
    - `x-amz-content-sha256: <64-char lowercase hex SHA-256 of request body>` (required by CloudFront OAC when forwarding `POST` requests to an `AWS_IAM` Lambda Function URL, `C2`)
    - Optional `traceparent`
  - Rate limit (`R1-C15`, `R1-C31`): In-process token-bucket rate limiter capped at `60` requests per minute (`1` req/sec refill, burst `10`); returns `429 Too Many Requests` (`{"error":"rate_limit_exceeded"}`) when exceeded.
  - Body size limit: `64 KB` (`65536` bytes; returns `413 Payload Too Large` if exceeded).
  - Body Schema (`zod`, as in `apps/platform/chat/app/src/api/traces.ts`):
    ```ts
    // OTLP times are unsigned 64-bit nanoseconds
    const MAX_UNIX_NANO = 2n ** 64n - 1n;

    // Decimal strings, not JSON numbers: a nanosecond time is past 2^53, where a JSON number loses digits (critique R2-C28)
    const unixNano = z
      .string()
      .regex(/^\d{1,20}$/)
      .transform((text) => BigInt(text))
      .refine((nanos) => nanos <= MAX_UNIX_NANO);

    const MAX_ATTRIBUTES = 64;

    const attributes = z
      .record(z.string().max(64), z.union([z.string().max(512), z.number(), z.boolean()]))
      .refine((record) => Object.keys(record).length <= MAX_ATTRIBUTES);

    const browserSpan = z
      .object({
        traceId: z.string().regex(/^[0-9a-f]{32}$/),
        spanId: z.string().regex(/^[0-9a-f]{16}$/),
        parentSpanId: z.string().regex(/^[0-9a-f]{16}$/).optional(),
        name: z.string().min(1).max(128),
        startTimeUnixNano: unixNano,
        endTimeUnixNano: unixNano,
        attributes: attributes.optional(),
      })
      .refine((span) => span.endTimeUnixNano >= span.startTimeUnixNano);

    const tracePayload = z.object({ spans: z.array(browserSpan).min(1).max(50) });
    ```
    - `startTimeUnixNano` and `endTimeUnixNano` are decimal strings of 1 to 20 digits, compared as `BigInt`, at most `2^64 - 1`, with end at or after start (Phase 2 plan P6, critique R2-C28; this replaces the earlier JSON numbers).
    - `attributes`: at most 64 keys, each key at most 64 characters; values are strings of at most 512 characters, numbers or booleans.
  - **Untrusted Browser Attribute Stamping (`R1-C15`, `R1-C31`)**: `traces.ts` drops every client-supplied attribute whose key starts with `capstone.`, then adds `capstone.source = "browser-untrusted"` to each relayed browser span before forwarding it to X-Ray (`C4`: no epoch prefix check needed). The other attributes are kept as sent.
- **Response**:
  - `202 Accepted`: `{"status":"accepted","relayed":<count>}`
  - `400 Bad Request`: `{"error":"invalid_trace_payload"}`
  - `413 Payload Too Large`: `{"error":"payload_too_large"}`
  - `429 Too Many Requests`: `{"error":"rate_limit_exceeded"}`

---

## 5. Pre-Commit Hook Contract (`.githooks/pre-commit`, `R1-C21`, `R1-C38`)

1. Installed automatically on `pnpm install` via `"prepare": "git config core.hooksPath .githooks || true"` in root `package.json`.
2. **Step 1 — Secret scan**:
   - If `gitleaks` is not installed, prints `pre-commit: gitleaks is not installed; install v8.30.1 (https://github.com/gitleaks/gitleaks#installing) and commit again.` to `stderr` and exits `1` (fails closed).
   - Runs `gitleaks git --pre-commit --staged --redact --verbose` (`--verbose` names the file, line and rule of each finding; `--redact` keeps the secret out of the output). A non-zero exit stops the hook (`set -eu`), so the commit is refused. `.gitleaks.toml` and `.gitleaksignore` at the repo root are read by default.
3. **Step 2 — Schema sync check (`#108`)**:
   - Runs `pnpm nx affected -t schema-sync --uncommitted`.
   - Lists **any** unstaged (`git diff --name-only`) or untracked (`git ls-files --others --exclude-standard`) file under `':(glob)**/migrations/**' ':(glob)**/erd.md'`, whether sync just wrote it or it was already there (no exemption for pre-existing unstaged schema artifacts, `R1-C21` / `R1-C38`). Staged ones are part of the commit and pass.
   - If the list is non-empty, prints to `stderr`:
     ```text
     pre-commit: generated schema files are not staged:
     <path>
     Stage them, run the tests again, and commit again.
     ```
     and exits `1`.

---

## 6. S3 & CloudFront Publishing Contract (`tools-deploy`, `R1-C7`, `R1-C23`, `R1-C34`, `R1-C43`)

Files and bins (Phase 4 plan P12): `tools/deploy/src/publish-s3.ts` and `tools/deploy/src/release-s3.ts`, flags in `tools/deploy/src/cli.ts`, bins `publish-s3` and `release-s3` (`tools/deploy/bin/`), tests `tools/deploy/src/tests/publish-s3.unit.ts` and `tools/deploy/src/tests/release-s3.unit.ts`. Only `release-s3` writes the mutable entry points `/capstone/index.html` and `/registry.json` (critique R2-C17).

1. **`pnpm nx run tools-deploy:publish-s3`**:
   - **Flags**:
     - `--project <dir>` (repeatable; at least one: each web app project to publish, relative to the workspace root. The `publish-s3` package script passes `apps/web/ui/host/app`, `apps/web/ui/chat/app` and `apps/web/ui/design-system-sample/app`)
     - `--bucket <name>` (or read from `dist/tools/infra/cdk-outputs.json`)
     - `--version-suffix <suffix>` (e.g. `--version-suffix "git-${GITHUB_SHA::7}"`, appended to each app's `package.json` version so every `main` deploy publishes to an immutable `<app-id>/<version>-git-<sha>/` S3 key prefix, `R1-C34`).
     - `--allow-existing` (optional boolean; by default, `publish-s3` checks `HeadObjectCommand` on `<app-id>/<effective-version>/mf-manifest.json` and refuses to overwrite an existing version unless `--allow-existing` is passed, `R1-C7`).
   - **Behavior**: stages with the local `publish()` into a folder under `dist/tools/deploy/`, then uploads only versioned keys `<app-id>/<version>-<suffix>/`. The host's rendered page goes to `host-app/<version>-<suffix>/index.html`; the staged `capstone/index.html` is never uploaded, and no key outside `<app-id>/<version>/` is written (never `/capstone/index.html` or `/registry.json`).
   - **Cache-Control & Content-Type Metadata (`R1-C7`, `R1-C43`)**:
     - All versioned bundle assets under `<app-id>/<effective-version>/**` are uploaded with `CacheControl: 'public, max-age=31536000, immutable'`.
     - The host's page `host-app/<effective-version>/index.html` is uploaded with `CacheControl: 'public, max-age=31536000, immutable'` and `ContentType: 'text/html; charset=utf-8'`.
2. **`pnpm nx run tools-deploy:release-s3`**:
   - **Flags**:
     - `--bucket <name>`, `--distribution-id <id>`, `--cloudfront-url <url>` (or read from `dist/tools/infra/cdk-outputs.json`)
     - Exactly one input form:
       - `--registry <file> --version-suffix <s>` (normal release: each same-origin location `/<app-id>/<v>/` in the file becomes `/<app-id>/<v>-<s>/`; the host version is `host-app`'s package version plus the suffix)
       - `--registry-override <app-id>=<version>` (repeatable; pointer rollback: the pairs, validated via `zod` (app ids a-z, 0-9, -; versions 0-9, A-Z, a-z, . + -; an app named twice is refused), applied to the live `registry.json` read from S3; an unknown app id is refused; `host-app` selects the host page version, and without it the live `/capstone/index.html` is left as it is, critique R3-C22). Pairs, not JSON: Nx drops the double quotes from a JSON argument it forwards after `--` (found in the T030 rollback run)
       - `--restore <dir>` (puts back a snapshot's `registry.json` and `index.html` as they were, deleting the ones it recorded as absent; used by the automatic rollback, replacing the earlier `--registry-file` and `previous-registry.json`)
     - `--snapshot <dir>` (default `dist/tools/deploy/previous/`)
   - **Behavior**:
     1. Every form except `--restore` first saves the live `/registry.json` and `/capstone/index.html` (each if present) into the `--snapshot` folder (the pre-release snapshot), and lists the ones that were not present in `<snapshot>/absent.json` (on a first deploy, both; critique R3-C22, R3-C31).
     2. Verifies via `HeadObjectCommand` that `<app-id>/<target-version>/mf-manifest.json` exists in S3 for every entry in the candidate `registry.json` (checked with `parseRegistry` from `federation-core`) and, when a host page is released (the `--registry` form, or a `--registry-override` naming `host-app`), that `host-app/<v>/index.html` exists; a missing one refuses the release before any write.
     3. When a host page is released, `CopyObject` `host-app/<v>/index.html` to `/capstone/index.html` with `CacheControl: 'public, max-age=0, must-revalidate'` and `ContentType: 'text/html; charset=utf-8'`.
     4. Uploads `/registry.json` to S3 with `CacheControl: 'public, max-age=0, must-revalidate'` and `ContentType: 'application/json; charset=utf-8'`.
     5. Calls `CloudFrontClient.send(new CreateInvalidationCommand({ DistributionId, InvalidationBatch: { Paths: { Quantity: 2, Items: ['/registry.json', '/capstone/index.html'] }, CallerReference } }))` (`R1-C7`).
     6. Polls `GET ${cloudfrontUrl}/registry.json` every 2 seconds (up to 60 seconds) until the edge response matches the released `registry.json` payload (`R1-C43`).
   - **`--restore <dir>`** (critique R3-C22, R3-C31): uploads each file the snapshot saved back to its path with the `CacheControl` and `ContentType` of steps 3 and 4, deletes each path listed in `<dir>/absent.json`, then runs steps 5 and 6 (polling until the edge serves the restored `registry.json`, or a `404` when it was absent).
