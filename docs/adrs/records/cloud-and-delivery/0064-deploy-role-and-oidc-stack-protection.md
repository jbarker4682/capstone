# 0064. The GitHub deploy role, the OIDC stack's protection, and owner-only secret and data writes

- Status: Accepted; item 5 amended by [0089](../security-and-auth/0089-secrets-off-the-file-system.md) (the demo stack creates the
  secrets in AWS Secrets Manager; the owner only pastes the Claude key; no `init-secrets`); item 6 amended by
  [0095](../data-governance-and-audit/0095-per-tenant-go-live-flag.md) (a per-tenant go-live record, not a date, makes `recreate` refuse a live
  tenant) and by [0098](../data-governance-and-audit/0098-protect-live-tenant-databases.md) (the deploy runs `migrate` and `seed` on a routine
  function with no admin secret; the admin commands run only on the owner's break-glass function)
- Date: 2026-11-11
- Source: spec 013 (FR-013, `contracts/aws-infra-and-cli.md` 1.1, research R5); contentions `C5`, `C7`, `D3`, `D6`
  in `specs/013-ci-deploy/reviews/round-1-revision-contentions-gemini.md` (private `capstone-governance-logs` archive);
  built in `tools/infra/src/github-oidc-stack.ts` (spec 013 Phase 4), deployed 2026-11-13 (T030)

## Terms

- **OIDC (OpenID Connect), Immutable OIDC subject, GitHub Environment, CDK, CDK bootstrap roles, CloudFormation, Stack policy, Termination
  protection, SSM Parameter Store, SecureString:** see the [glossary](../../../glossary.md).
- **Deploy role:** `capstone-demo-github-deploy`, the IAM role a GitHub Actions job assumes through OIDC.
- **CDK deploy role / execution role:** two of the CDK bootstrap roles. `cdk deploy` assumes the deploy role
  (`cdk-hnb659fds-deploy-role-*`) to start a CloudFormation change; CloudFormation then makes the changes as the
  execution role (`cdk-hnb659fds-cfn-exec-role-*`), which has `AdministratorAccess` by default.
- **Bootstrap template version:** the version of the `CDKToolkit` stack `cdk bootstrap` installed, which fixes what the
  bootstrap roles may do; this account runs version 33 (bootstrapped 2026-11-13).
- **`josh-admin`:** the owner's own AWS user, for local human use only; CI never uses it.
- **Go-live, go-live record, CONNECT grant, migration job:** see the [glossary](../../../glossary.md).

## Context

`deploy.yml` deploys from GitHub with no stored AWS key. Whatever can assume the deploy role can, through the CDK
roles, change any stack in the account, because the execution role is an administrator. The stack that defines the
OIDC provider and the deploy role (`CapstoneGithubOidcStack`) must not be changed or removed by that same path, and
CI must not be able to read or write the database passwords.

## Decision

1. **Who can deploy:** the deploy role trusts only the OIDC subject
   `repo:jbarker4682@187717606/capstone@885139004:environment:demo` (GitHub's immutable subject format: the owner's
   and the repository's IDs follow their names), and the `demo` GitHub Environment allows only `main`. Its permissions: assume the four CDK bootstrap roles, read the
   demo and toolkit stacks, read the budget and anomaly settings (`verify-guardrails`), invoke the migration Lambda,
   write the web bucket and create CloudFront invalidations. Nothing else.
2. **The OIDC stack is the owner's.** CI never deploys it: `tools-infra:deploy` deploys only `CapstoneDemoStack`, and
   the owner runs `tools-infra:deploy-oidc` from their own terminal (it asks to approve IAM changes).
3. **Termination protection** on `CapstoneGithubOidcStack` in CDK (`terminationProtection: true`), against accidental
   deletion.
4. **A stack policy** on `CapstoneGithubOidcStack` (`Deny` `Update:*` on every resource), applied by the owner
   (`josh-admin`) with `aws cloudformation set-stack-policy` inside `tools-infra:deploy-oidc` right after the deploy;
   the body comes from the `stack-policy` bin, so it has one source. CDK has no stack policy setting.
5. **Secrets are created only by the owner**, locally and once: `tools-infra:init-secrets` runs the migration job's
   `secrets-init` and puts each password in SSM (`Overwrite: false`). The deploy role has no SSM permission;
   CloudFormation resolves the RDS master password itself at deploy time (ADR 0062).
6. **No database reset from CI:** `deploy.yml` has no `reset_demo_db` input. Seeding runs on every deploy (it does
   nothing when the demo rows are already there); a reset is the owner's `invoke-migrate` call.

## Consequences

- T030 checked it on 2026-11-13: `CapstoneGithubOidcStack` is `CREATE_COMPLETE` with termination protection on and
  the `Deny Update:*` policy.
- The CDK deploy role in bootstrap version 33 has no `cloudformation:SetStackPolicy` (read from its live policy on
  2026-11-13), so a compromised `main` pipeline cannot lift the stack policy. It does keep
  `cloudformation:UpdateTerminationProtection` and `cloudformation:DeleteStack`: termination protection stops
  accidents, not a compromised pipeline. The OIDC trust (only `main`, through the `demo` environment, and only code
  that passed the required `verify` check, ADR 0065) is the real boundary.
- Any planned change to the OIDC stack is an owner step: lift the policy with `set-stack-policy`, deploy, put the
  policy back.
- 2026-11-13, #185: the first `deploy.yml` run was refused (`AccessDenied` on `AssumeRoleWithWebIdentity`). GitHub
  signs this repository's tokens with the immutable subject (the default for repositories created after July 15,
  2026; the IDs cannot be removed) and the role trusted the names-only form. The trust now names the immutable
  subject, set in `tools/infra/src/names.ts` and passed to the stack as a property. A rename or transfer changes the
  subject, so it needs the same owner update of the OIDC stack; #186 tracks a check that refuses a deploy whose
  subject differs from GitHub's.
- A new secret means the owner runs `init-secrets` again before the deploy that needs it.
- 2026-11-19, #254: a reset of the demo database's structure (its logins and migrations, not only its rows) is the
  owner's `invoke-migrate --command recreate --tenant demo`. It drops the tenant's database and every login granted
  CONNECT on it, then installs it again. The migration job refuses it from go-live (`GO_LIVE_DATE`, 2026-12-01), and
  `deploy-workflow.unit.ts` checks that `deploy.yml` calls `invoke-migrate` only to install and seed. Amended by
  [0095](../data-governance-and-audit/0095-per-tenant-go-live-flag.md): the date check is gone; `dropTenant` refuses a tenant that has a go-live
  record, which only the owner's `invoke-migrate --command go-live` writes.
- 2026-12-02, #367: amended by [0098](../data-governance-and-audit/0098-protect-live-tenant-databases.md). `deploy.yml` calls `invoke-migrate` only
  to migrate and seed, never with `--admin`, on `capstone-demo-db-migrate`, which holds no admin secret and refuses the
  admin commands; the deploy role still may invoke only that function. `bootstrap`, `install`, `recreate` and
  `drop-undeclared-groups` run only on `capstone-demo-db-admin`, through the owner's `invoke-migrate --admin`.
- Re-bootstrapping with a newer CDK changes the bootstrap roles; the version and the deploy role's actions are
  checked again then.

## Alternatives considered

- **An IAM `Deny` on the deploy role** (`C5`): binds only calls that role makes itself. `cdk deploy` acts through the
  CDK deploy role and CloudFormation through the execution role, so the deny protects nothing.
- **A stack policy set from CDK** (`D3`): `StackProps` has `terminationProtection` but no stack policy, and
  `cdk deploy` has no such flag.
- **A narrower execution role at bootstrap (`--cloudformation-execution-policies`)**: named in `C5` as a real control;
  not taken in spec 013, since the demo stack needs a broad set of services and the OIDC trust already limits who can
  deploy.
- **`init-secrets` in `deploy.yml` with SSM read and write grants for CI** (`C7`): after the first run the parameters
  exist and later runs do nothing, so CI would hold write access to the RDS admin password with no need for it.
- **A `reset_demo_db` input on `deploy.yml`** (`D6`): no requirement asked for it, and it would let a manual run wipe
  the demo data from CI.
