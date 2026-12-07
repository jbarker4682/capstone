# 0062. AWS demo hosting: CloudFront in front, the chat API behind OAC, an IPv6-only VPC, and passwords from SSM

- Status: Accepted; partly superseded by [0068](0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) (items 6
  and 7 for the chat and data-mcp Lambdas, and the $20 a month: chat moves into the VPC, secrets are read by name, the
  ceiling is $50); item 7 amended by [0089](../security-and-auth/0089-secrets-off-the-file-system.md) (passwords from AWS Secrets Manager
  through the secret source, no files)
- Date: 2026-11-10
- Source: spec 013 (`specs/013-ci-deploy/plan.md`, contract `contracts/aws-infra-and-cli.md` 1.1, research R4 and
  R5); contentions `C1`, `C2`, `C8`, `D4` in
  `specs/013-ci-deploy/reviews/round-1-revision-contentions-gemini.md` (private `capstone-governance-logs` archive);
  built in `tools/infra/src/demo-stack.ts` (spec 013 Phase 4), first deployed 2026-11-13 (T030)

## Terms

- **CloudFront, S3, OAC (Origin Access Control), Lambda, Lambda Function URL, LWA (Lambda Web Adapter), RDS, VPC,
  Dual-stack, Egress-only internet gateway, NAT gateway, SSM Parameter Store, SecureString, Dynamic reference,
  Reserved concurrency, Cognito, Token bucket, SigV4:** see the [glossary](../../../glossary.md).
- **Unreserved account concurrency:** how many Lambda invocations an account may run at once across all functions
  that have no reservation of their own; on this account, 10.
- **`x-amz-content-sha256`:** the header carrying the SHA-256 hash of a request body; CloudFront needs it from the
  browser to sign a POST to a Function URL with OAC.
- **Cold start:** the first invocation of a new Lambda instance, when its code is loaded and set up.
- **Walking skeleton:** the thinnest version of the whole system, deployed end to end early.

## Context

Spec 013 puts the walking skeleton on AWS (account `<aws-account-id>`, `us-east-1`) for about $20 a month: the web apps,
the chat API (in spec 013 only `GET /health` and the browser trace relay `POST /traces`), the migration job and a
PostgreSQL database. The chat API must not be callable except through the site, the database must not be reachable
from the internet, and passwords stay in files read through `SECRETS_DIR` ([0043](../security-and-auth/0043-secrets-injected-as-files.md),
[0057](../data-platform-and-schema/0057-migration-job-history-and-secrets-layout.md)). A NAT gateway (about $32 a month) does not fit the budget.

## Decision

`CapstoneDemoStack` (AWS CDK, `tools-infra`) defines:

1. **One CloudFront distribution in front of everything.** A private S3 bucket behind OAC serves the web apps
   (`/capstone*` rewritten to the host page by a CloudFront Function); `/api/chat/*` goes to the chat Lambda's
   Function URL, also through OAC.
2. **The chat API answers only CloudFront.** Its Function URL uses `AuthType: AWS_IAM` and `RESPONSE_STREAM`, and
   LWA runs the same Node server as locally (`AWS_LAMBDA_EXEC_WRAPPER=/opt/bootstrap`, `/api/chat` stripped).
   CloudFront signs each request; for a POST the browser sends `x-amz-content-sha256` (the body hash), as the
   CloudFront guide requires. An unsigned direct call is refused before any billed invocation.
3. **Abuse limits:** no reserved concurrency; the account's unreserved concurrency (10) caps total spend; the relay
   route has a per-process token bucket (`429` when empty) and payload limits (at most 50 spans, bounded attribute
   counts and sizes); the browser's `capstone.*` attributes are dropped and the server marks every relayed span
   `capstone.source = browser-untrusted`.
4. **An IPv6-only way out.** A 2-AZ dual-stack VPC with private subnets only: no internet gateway, no NAT gateway; an
   egress-only internet gateway is the only route out, and AWS's dual-stack endpoints (SSM at
   `ssm.us-east-1.api.aws`) are reached over IPv6.
5. **The database:** RDS PostgreSQL 17, `db.t4g.micro`, single-AZ, in isolated subnets, reachable only from the
   migration Lambda's security group; TLS forced (`rds.force_ssl`), statements that set passwords kept out of logs,
   encrypted storage, 7-day backups, deletion protection. Its master password comes from the SSM SecureString
   `/capstone/demo/secrets/admin` through a CloudFormation dynamic reference (supported for
   `AWS::RDS::DBInstance` `MasterUserPassword`).
6. **The migration Lambda inside the VPC, the chat Lambda outside it** in spec 013: the chat API does not open a
   database connection until spec 012, so it needs no VPC.
7. **Passwords from SSM, as files.** The owner creates the SecureStrings once (`tools-infra:init-secrets`, ADR 0064);
   `materializeSsmSecrets()` in `platform-shared-postgres`
   (`libs/platform/shared/postgres/src/materialize-ssm-secrets.ts`) reads the function's allowed parameters at cold
   start over IPv6 and writes ADR 0057's layout (`<dir>/admin`, `<dir>/<tenant>/<login>`, logins derived from the
   registered domains) into `/tmp/secrets` (folder `0700`, files `0600`), then sets `SECRETS_DIR`. No password is in
   an environment variable or a URL.
8. Two-year log groups kept when the stack goes, an error alarm per function, and a Cognito user pool with no
   self sign-up, ready for login (#122).

## Consequences

- T030 proved it on 2026-11-13: `install` read its secrets from SSM over IPv6 and installed the `demo` tenant (trace
  `eb2fda1b4137283c4db823cfb4938170`), `seed` wrote 60 rows, and the live smoke test passed 5 of 5 through
  CloudFront, including `GET /api/chat/health` and a signed `POST /api/chat/traces`.
- Every POST the web apps make to `/api/chat` must send `x-amz-content-sha256` (the trace relay now, chat turns in
  spec 012), and must use `fetch(..., { keepalive: true })` rather than `navigator.sendBeacon`, which cannot set
  headers.
- A flood of signed requests through the site would take the shared 10 and throttle the migration job too; a
  per-function cap needs an owner-requested quota increase first.
- The migration job cannot reach an AWS service that has no dual-stack endpoint; X-Ray is one (ADR 0063).
- When spec 012 connects the chat API to RDS it moves into the VPC, and the X-Ray route has to be revisited then.
- `platform-shared-postgres` depends on `@aws-sdk/client-ssm`; every secret it materializes is a PostgreSQL
  password, so the dependency sits with its only use.

## Alternatives considered

- **`reservedConcurrentExecutions: 5` on the chat Lambda** (`C1`): cannot deploy. The account reports
  `"UnreservedConcurrentExecutions": 10`, and Lambda allows reserving only up to that value minus 100.
- **An `x-origin-verify` header from an SSM SecureString** (`C2`): CloudFormation resolves `ssm-secure` only in a
  listed set of properties, and CloudFront origin headers are not among them. A plain String parameter would put the
  value in the template and the distribution settings; a Secrets Manager reference costs about $0.40 a month and
  still lets a direct call invoke the Lambda. OAC with `AWS_IAM` refuses unsigned calls at no cost.
- **Secret loading in a new shared config library** (`C8`): considered while the origin header was also a secret;
  with `C2` settled every secret is a PostgreSQL password, so it stays in `platform-shared-postgres`.
- **Other secret names** (`D4`): names such as `admin_login` or `app_login` were replaced by ADR 0057's layout,
  derived from the registered domains, so one function (`secrets-init`) defines both the local files and the SSM
  parameters.
- **`resolve:ssm-secure` into Lambda environment variables** (research R5): puts passwords in the function's
  configuration, against ADR 0043.
- **A NAT gateway or IPv4 interface endpoints for SSM**: about $32 a month for the NAT gateway, about $7 a month per
  interface endpoint; the dual-stack SSM endpoint over the free egress-only gateway costs nothing.
- **The chat Lambda inside the VPC in spec 013**: a VPC cold-start cost and no route to X-Ray's IPv4-only endpoint,
  for a function that does not use the database yet.
