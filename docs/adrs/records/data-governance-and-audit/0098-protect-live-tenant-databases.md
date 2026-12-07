# 0098. Protecting live tenant databases: a break-glass admin function, locked backups and a drop audit

- Status: Accepted
- Date: 2026-12-02
- Source: issue "Protect live tenant databases from deliberate drops" (#367); agreed by Claude and Gemini in
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/` (turns 66-72), its AWS claims checked against
  the AWS documentation and the AWS Price List there (`68-claude.md`), and approved by the owner with the recommended
  choices D1a, D2a, D3a, D4a and D5a; built as Unit 9 of "Batch E: schema and database" (#198), plan
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/69-gemini.md` (private `capstone-governance-logs` archive) as
  `docs/issues/198-batch-e-schema-and-database/reviews/batch-e-plan/71-gemini.md` (private `capstone-governance-logs` archive) updates it; amends
  [0064](../cloud-and-delivery/0064-deploy-role-and-oidc-stack-protection.md) item 6, [0089](../security-and-auth/0089-secrets-off-the-file-system.md) and
  [0095](0095-per-tenant-go-live-flag.md)

## Terms

- **Break-glass function, routine function:** see the [glossary](../../../glossary.md). The break-glass function
  (`capstone-demo-db-admin`) is kept out of every automated path and run only by the owner, by hand; it is the only
  one that can read the database admin's password. The routine function (`capstone-demo-db-migrate`) is the one the
  nightly reset and the deploy call.
- **Compliance-mode vault lock, pgAudit:** see the [glossary](../../../glossary.md); a backup vault whose recovery points no
  one, the account's root user included, can delete or shorten before they expire, and a PostgreSQL extension that
  logs chosen classes of statements.
- **Hyperplane ENI, inactive function:** see the [glossary](../../../glossary.md); the network interface a Lambda function in
  a VPC reaches it through, and the state of a VPC function idle for 14 days, whose next call fails.
- **R2-C27, R3-C17:** critique findings the stack keeps: no statement that sets a password reaches a log or
  `pg_stat_statements`; every function's logs are kept two years in their own retained log group.
- **Static parameter:** an RDS parameter that takes effect only after the database restarts.
- **SCP (service control policy):** an AWS Organizations policy that caps what accounts in an organization may do; it
  needs an organization and never limits its management account.
- **Dynamic reference:** a `{{resolve:secretsmanager:...}}` expression CloudFormation resolves at deploy, so no
  secret value is in the template.

## Context

- The go-live record (#366, [0095](0095-per-tenant-go-live-flag.md)) stops our own tooling from dropping a live tenant;
  it is not a security control. `DROP DATABASE` is run by the database's owner or a superuser from another database,
  and nothing inside the dropped database can stop it. A tenant database is created with no `OWNER` clause
  (`libs/platform/shared/postgres/src/bootstrap.ts:171`), so the RDS admin login owns it.
- Before this decision, one migration function held the admin password for every command
  (`MIGRATE_SECRETS`), and it was the function the nightly reset schedule and CI's deploy invoked.
- The demo runs in one standalone AWS account, with a $50 a month budget ceiling and about $32.42 of fixed cost
  (`tools/infra/README.md`, "Budget ceiling").

## Decision

1. **Two migration functions from one build (D1a).** Each job command's `uses`, the connection URL it reads, also
   decides which function runs it:
   - `adminUrl`: `bootstrap`, `install`, `recreate` and `drop-undeclared-groups` run on `capstone-demo-db-admin`
     (`lambda-handler.adminHandler`, `ADMIN_DATABASE_URL`, all seven secrets, `MIGRATE_ADMIN_SECRETS`);
   - `databaseUrl`: `migrate`, `seed`, `reset` and `go-live` run on `capstone-demo-db-migrate`
     (`lambda-handler.routineHandler`, `DATABASE_URL`, the migrator's and the fin writer's secrets only,
     `MIGRATE_ROUTINE_SECRETS`).

   Each handler refuses the other's commands before any secret is read. `DATABASE_URL` replaces
   `MIGRATOR_DATABASE_URL`: a base URL with no login, into which `migrate` and `go-live` put the tenant's migrator and
   `seed` and `reset` its fin writer. The deploy runs `migrate` and `seed` on the routine function; CI's role may
   invoke only that function (`github-oidc-stack.ts`, unchanged); the owner reaches the admin function with
   `invoke-migrate --admin`. Both functions share the migration security group and subnets.
2. **No IAM-only guardrail (D2a).** Deletion protection and retain-on-delete on the RDS instance stay. No resource
   policy or IAM deny is added, for the reasons in Consequences; a multi-account setup is a Backlog issue,
   "Multi-account guardrails: AWS Organizations SCPs and a narrowed CDK execution policy" (#376).
3. **Locked daily backups (D3a).** AWS Backup copies the database daily at 05:00 UTC into the retained vault
   `capstone-demo-rds-backups`, each copy kept 7 days. The vault has a Compliance-mode lock: 7 days least, 14 days
   most, locking 3 days after the deploy that creates it.
4. **A drop audit (D4a).** The parameter group adds `shared_preload_libraries`
   `pg_stat_statements,pg_tle,pgaudit` (RDS's own postgres17 default, `pg_stat_statements,pg_tle`, plus pgAudit) and
   `pgaudit.log` `ddl`, and the instance exports its `postgresql` log to CloudWatch Logs. The R2-C27 settings stay as
   they were (`log_statement` `none`, `pg_stat_statements.track_utility` `0`, `log_min_error_statement` `panic`).
5. **Spec 011's contracts stay as written (D5a).** `specs/011-agent-chat-app/contracts/cli.md` and `roles.md` still
   name `MIGRATOR_DATABASE_URL`; this record is where the rename is kept. Spec 013's
   `contracts/aws-infra-and-cli.md` (AWS 1.1) and `tasks.md` (T019) still name `lambda-handler.handler`, kept as
   written the same way.

## Consequences

- **Cost: $0.00 a month added.** An idle Lambda has no fixed charge. The fifth alarm stays inside CloudWatch's 10 free
  alarm metrics. AWS Backup's RDS snapshots "count toward your total backup storage alongside automated backups", and
  RDS's free allowance, equal to the provisioned 20 GiB, "covers both automated backups and manual snapshots
  combined" (AWS Backup guide, `rds-backup.html`); Vault Lock "is available at no additional charge". The exported log
  stays inside the 5 GB a month CloudWatch Logs free tier. If the instance were deleted, its allowance would go with it
  and the locked copies would bill at $0.095 per GB-month until they expire: pennies for a few MB.
- **What holds, and against whom.** The nightly reset and CI's deploy can no longer read the admin password or run a
  command that drops a database. The locked vault is the one control that holds against an IAM administrator, or the
  root user, of this account. In a standalone account an IAM administrator can rewrite any IAM policy, invoke the
  admin function, or change its code; SCPs would need AWS Organizations and never limit its management account.
  `rds:ModifyDBInstance` has no condition key for deletion protection, so it cannot be protected on its own.
- **What records an admin run.** CloudTrail's free 90-day event history records each `GetSecretValue` on the admin
  secret and any `UpdateFunctionCode`; Lambda `Invoke` is a data event, not recorded unless a trail pays for it. The
  admin function's own log group keeps each run's command and output for two years. pgAudit adds a line for each
  `DROP DATABASE`, but the admin can turn pgAudit off for a user or a database first (`ALTER USER` / `ALTER DATABASE
  ... SET pgaudit.log`; RDS guide, "Excluding users or databases from audit logging"), so it records careless or
  unhidden drops, not a determined admin's.
- **Deploy and new roles.** `install` ran the admin `bootstrap`, which creates a missing database, group roles and
  logins. Deploy's `migrate` does not, so a release that declares a new group role or login, or a new tenant, fails at
  that step until the owner runs `invoke-migrate --admin --command install --tenant <tenant>` and reruns the job.
- **An idle admin function.** After 14 days with no call, Lambda may set it `Inactive`: "The next invocation attempt
  will fail" (Lambda guide, `configuration-vpc.html`). The owner runs it again a few minutes later. Sharing the routine
  function's security group and subnets shares the network interface the nightly reset keeps in use; whether that
  keeps the admin function active is not documented.
- **Owner steps after the deploy.** The parameter change is static. With `ApplyImmediately` at its default, the deploy
  may restart the database itself for a minute or two; if the instance still shows `pending-reboot`, the owner
  restarts it. The owner then sets the exported log's retention once:
  `aws logs put-retention-policy --log-group-name /aws/rds/instance/<instance>/postgresql --retention-in-days 731`.
  RDS creates that log group outside CloudFormation, so this causes no drift.
- **Teardown.** Once locked, the vault cannot be deleted while it holds a copy: tearing the stack down means removing
  the backup plan, then waiting 7 days for the last copies to expire.

## Alternatives considered

- **D1b, a reset-only function, with deploy keeping `install` on the admin function:** refused; CI could still invoke
  `recreate` and read the admin password.
- **D1c, one function:** refused; the nightly schedule and CI keep the power to drop a database.
- **A `routine` or `admin` scope field, read by `readConfig`:** refused. `readConfig` reads only secret names, every
  name has a default, and a password is fetched only when a command asks for it; the boundary is the routine
  function's IAM and its handler. A branch on the scope would choose behavior by a kind (rule 0.0); `uses` already
  says which URL, and so which function.
- **D2b, a resource policy denying the admin secret to all but the admin function:** refused. CloudFormation
  "retrieves the secret value only during resource creation or updates that modify the resource containing the
  dynamic reference", so the deny would break every deploy that changes the database instance, and an IAM
  administrator can delete the policy.
- **D3b, an unlocked vault now and the lock added in a CDK change at go-live:** declined for D3a, which costs nothing
  more and needs no later step. A lock applied outside CloudFormation was also considered; how a later stack update
  treats it is not documented.
- **D3c, only RDS's automated backups and a manual go-live snapshot:** refused; an IAM administrator can delete both.
- **D4b, no pgAudit:** declined by the owner for D4a; it would leave CloudTrail and the admin function's log as the
  only record, with no restart and no retention step.
- **CDK `cloudwatchLogsRetention` on the instance:** refused; CDK sets it through a helper function whose own logs
  would have no retention, against R3-C17.
- **Declaring the RDS log group in the stack:** refused; its name needs the instance's generated identifier, and the
  instance would have to depend on it, a CloudFormation cycle. A fixed identifier would replace the instance.
- **A separate security group for the admin function:** refused; it adds an ingress rule and a network interface the
  nightly reset does not keep in use.
- **D5b, dated amendment notes in spec 011's contracts:** declined by the owner for D5a.
