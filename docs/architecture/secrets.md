# Secrets

Decision: [ADR 0089](../adr/0089-secrets-off-the-file-system.md), which supersedes
[ADR 0043](../adr/0043-secrets-injected-as-files.md) and the secrets layout of
[ADR 0057](../adr/0057-migration-job-history-and-secrets-layout.md). Requirement: spec 011 FR-059. No secret is ever
in source, an image, a template, a URL setting or a file.

## How a secret is read

- Every secret is read at run time through one injected secret source, `SecretSource.get(name)`
  ([platform-shared-secrets](../../libs/platform/shared/secrets/README.md)). `SECRET_SOURCE` picks the option:
  - `env` (the default): the process environment. Locally, `bws run` fills it from Bitwarden.
  - `aws-secrets-manager`: `GetSecretValue` by name, on AWS.
  - Tests use an in-memory source (`createMemorySecretSource`), or `env` with values they generate.
- Each service reads a secret-name setting per secret, ending in `_SECRET`. The setting names the secret, never its
  value. Locally the defaults name `LOCAL_*` variables, for example
  `CHAT_APP_PASSWORD_SECRET=LOCAL_CHAT_WRITER_PASSWORD`. On AWS they name Secrets Manager secrets, for example
  `capstone/demo/postgres/demo_chat_wrtr_lgn`.
- No `*_FILE` setting and no secret file remain. A service never knows which store it reads from.

## Every secret, token and key from creation to use

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/013a99bc-83b3-4abd-8b01-8bfe93dda1f3/version/v0.1/edit)

```mermaid
---
title: "[DRAFT: Security - Secrets] Each secret, token and key from creation to use · spec-014"
---
flowchart LR
  subgraph VENDORS["Issued by a vendor, typed in by a person"]
    xai["xAI console<br/>issues XAI_API_KEY"]
    goog["Google AI Studio<br/>issues GEMINI_API_KEY"]
    anth["Anthropic console<br/>issues the Claude API key"]
    bwapp["Bitwarden web app<br/>issues each machine account's<br/>access token"]
  end

  subgraph BW["Bitwarden: each developer's own organization"]
    tooling[("project capstone-tooling<br/>XAI_API_KEY<br/>GEMINI_API_KEY")]
    localp[("project capstone-local<br/>POSTGRES_ADMIN_PASSWORD<br/>LOCAL_DB_MIGRATOR_PASSWORD<br/>LOCAL_AUDIT_READER_PASSWORD<br/>LOCAL_CHAT_WRITER_PASSWORD<br/>LOCAL_FIN_READER_PASSWORD<br/>LOCAL_FIN_WRITER_PASSWORD<br/>LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD<br/>INTERNAL_CONTEXT_SECRET_CURRENT<br/>ANTHROPIC_API_KEY")]
  end

  subgraph DEV["Local: the developer's machine"]
    kc[("OS keychain, service capstone<br/>CAPSTONE_TOOLING_BWS_TOKEN: Can read capstone-tooling<br/>CAPSTONE_LOCAL_BWS_TOKEN: Can read capstone-local")]
    seedtok["CAPSTONE_LOCAL_SEED_BWS_TOKEN<br/>Can read, write capstone-local, with an expiry<br/>read into one terminal, never stored;<br/>its machine account deleted after seeding"]
    seed["seed-local-secrets (tools-secrets)<br/>32 random bytes as hex per missing key<br/>bws secret create; never changes a key"]
    svc["your service terminal<br/>exports CAPSTONE_LOCAL_BWS_TOKEN"]
    bwsrun["bws run --project-id capstone-local<br/>every key becomes an environment variable<br/>of that one process tree"]
    envsrc{{"secret source: env (SECRET_SOURCE=env)<br/>reads each *_SECRET name from the environment"}}
    pg[("local PostgreSQL in Docker (db-* targets)<br/>admin password set on first creation")]
    migl["migration job<br/>creates the six logins with their passwords"]
    chatl["chat service<br/>3 login passwords, context key,<br/>Claude key when AI_PROVIDER=claude-api"]
    dmcpl["data MCP service<br/>fin reader password, context key"]
    auditl["audit job<br/>audit reader password"]
  end

  subgraph AGENT["Agent session (Claude Code, Antigravity)"]
    agt["exports CAPSTONE_TOOLING_BWS_TOKEN only;<br/>the local tokens never reach it"]
    ts["tools-secrets inside tools-review and the login check<br/>bws secret list, token only in bws's environment;<br/>values kept in memory"]
    seats["Grok and Gemini review seats<br/>key sent only in the request header"]
  end

  subgraph TESTS["Tests: unit, functional, e2e (local and CI)"]
    wp["with-postgres (tools-test-e2e)<br/>generates every password and the context key<br/>in memory, new for each run"]
    tproc["test database and services<br/>SECRET_SOURCE=env, values only in the child environment"]
  end

  subgraph AWS["AWS demo, us-east-1"]
    cfn["CloudFormation deploy (tools-infra:deploy)"]
    sm[("AWS Secrets Manager, capstone/demo/<br/>postgres/admin<br/>postgres/demo_db_mgrtr_lgn, demo_audit_rdr_lgn,<br/>demo_chat_wrtr_lgn, demo_fin_rdr_lgn,<br/>demo_fin_wrtr_lgn, demo_chat_fin_orc_lgn<br/>context/current, context/previous<br/>anthropic-api-key, created empty")]
    rds[("RDS PostgreSQL<br/>master password = postgres/admin<br/>(dynamic reference at deploy)")]
    smsrc{{"secret source: aws-secrets-manager<br/>GetSecretValue by name, IAM read grant per function,<br/>dual-stack endpoint, 5-minute cache"}}
    migL["routine migration Lambda<br/>migrator and fin writer passwords"]
    admL["break-glass migration Lambda, the owner only<br/>admin and all six login passwords"]
    chatL["chat Lambda<br/>3 login passwords, context/current,<br/>anthropic-api-key"]
    dmL["data MCP Lambda<br/>fin reader password,<br/>context/current and context/previous"]
  end

  claude["Claude API, api.anthropic.com"]

  %% Setup, once (dashed)
  bwapp -. "S1 developer creates the two projects,<br/>three machine accounts and their tokens" .-> kc
  bwapp -. "S1 seeding token, one use" .-> seedtok
  xai -. "S2 developer types it" .-> tooling
  goog -. "S2 developer types it" .-> tooling
  anth -. "S2 developer types it" .-> localp
  seedtok -. "S3" .-> seed
  seed -. "S3 creates the eight generated keys" .-> localp
  cfn -. "A1 GenerateSecretString:<br/>32 letters and digits, nine secrets" .-> sm
  anth -. "A2 owner pastes the key in the console" .-> sm
  sm -. "A3 resolved at deploy" .-> rds

  %% Normal use (solid)
  kc -- "U1 export per session" --> svc
  svc --> bwsrun
  localp -- "U2 bws reads the project" --> bwsrun
  bwsrun -- "POSTGRES_ADMIN_PASSWORD" --> pg
  bwsrun --> envsrc
  envsrc --> migl
  envsrc --> chatl
  envsrc --> dmcpl
  envsrc --> auditl
  migl --> pg
  chatl --> pg
  dmcpl --> pg
  auditl --> pg
  chatl -- "signs the internal context" --> dmcpl
  chatl -- "Claude key" --> claude

  kc -- "T1 export per session" --> agt
  agt --> ts
  tooling -- "T2 bws secret list" --> ts
  ts --> seats

  wp --> tproc

  smsrc --> migL
  smsrc --> admL
  smsrc --> chatL
  smsrc --> dmL
  sm -- "R1 GetSecretValue" --> smsrc
  admL -- "creates the logins" --> rds
  migL -- "migrate, seed, reset, go-live" --> rds
  chatL --> rds
  dmL --> rds
  chatL -- "signs the internal context" --> dmL
  chatL -- "Claude key, over IPv6" --> claude
```

Key to the step labels. Dashed arrows happen once; solid arrows are normal use.

- **S1-S3, local setup:** the developer creates the two Bitwarden projects, the machine accounts and their tokens
  (S1); types the vendor keys into Bitwarden (S2); runs `seed-local-secrets` once to generate the local passwords and
  context key (S3).
- **U1-U2, local use:** the developer exports the local token in a service terminal (U1); `bws run` reads
  `capstone-local` and starts the service with its values in the environment (U2).
- **T1-T2, agent sessions:** the session exports the tooling token only (T1); `tools-secrets` lists
  `capstone-tooling` for the review seats and the login check (T2).
- **A1-A3, AWS setup:** the deploy creates the generated secrets (A1); the owner pastes the Claude key once (A2);
  CloudFormation sets the RDS master password from its secret at deploy (A3).
- **R1, AWS use:** each function reads its own secrets with `GetSecretValue` (R1).

## Locally: Bitwarden under `bws run`

- Each developer has their own Bitwarden organization, so local values never collide.
- Project `capstone-local` holds the local admin and login passwords, the local context key and the Claude key.
  `seed-local-secrets` ([tools-secrets](../../tools/secrets/README.md)) generates the passwords and the context key
  once; the developer types the Claude key.
- The developer runs local services and the `db-*` targets in their own service terminal, under `bws run` with
  `CAPSTONE_LOCAL_BWS_TOKEN`. Every key in the project becomes an environment variable of that one process tree, and
  the `env` source reads it by name.
- Agents never run `bws`, never hold the local token, and never start the local database or services.

## Tooling keys

- Project `capstone-tooling` holds the xAI and Gemini keys.
- `tools-secrets` reads a key with `bws` inside the calling tool's own process (`tools-review` and the login check),
  with `CAPSTONE_TOOLING_BWS_TOKEN` passed only in `bws`'s environment. The value stays in memory and goes only into
  the request header.
- The tooling token may be in agent sessions; the local token never is.

## Tests

- Tests generate every password and the context key in memory, new for each run. Agent-run verification and CI need
  no Bitwarden token.
- `with-postgres` ([tools-test-e2e](../../tools/test/e2e/README.md)) hands the admin password
  (`--admin-password-env`) and each generated secret (`--secret-env`) to the processes it starts as environment
  variables, with `SECRET_SOURCE=env`.

## On AWS: Secrets Manager

- The demo stack declares every secret under `capstone/demo/`: the RDS master password, the six tenant login
  passwords, the two context key slots, and the Claude key. Secrets Manager generates each value at deploy (32
  letters and digits); the Claude key starts empty and the owner pastes it once. No value is in the template.
- Each Lambda's settings set `SECRET_SOURCE=aws-secrets-manager` and its `*_SECRET` names. Its role may read exactly
  its own secrets (`MIGRATE_ROUTINE_SECRETS` and `MIGRATE_ADMIN_SECRETS`, the migration job's routine and break-glass
  functions, [ADR 0098](../adr/0098-protect-live-tenant-databases.md); `CHAT_SECRETS` and `DATA_MCP_SECRETS`; all in
  `tools/infra/src/demo-stack.ts`), so only the break-glass function can read the admin password.
- The RDS master password is a dynamic reference to the plain-text secret `capstone/demo/postgres/admin`.
- The table of secrets, the grants, the cost and the owner's steps:
  [Secrets in AWS Secrets Manager](../../tools/infra/README.md#secrets-in-aws-secrets-manager). Rotating the context
  key: [Rotating the context secret](../../tools/infra/README.md#rotating-the-context-secret).

## Where each credential is listed

[Developer credentials](../tooling/developer-credentials.md) lists every credential a developer holds: where it is
stored, what reads it and how it reaches that reader, never a value. GitHub secrets hold only what GitHub's own
processes need (the Nx Cloud tokens).

## Who owns what

| Party | Owns or does |
|---|---|
| Secrets store (Bitwarden locally, AWS Secrets Manager on AWS) | The values, encrypted at rest; access control; the access log |
| Platform owner | The store, its access grants and rotation |
| Migration job | Sets each tenant login's password from the same secrets the services read |
| Each service | Reads only its own secrets, by name, through the secret source; never knows which store exists |
| Developers | Their own Bitwarden organization and local values; never a value in the repository |
| Auditors | Read the store's access log, not the values |

## Later

- End state: the store creates short-lived logins per service lease as members of our group roles (`fin_wrtr_grp`,
  `fin_rdr_grp`, and so on), so no long-lived password exists.
- Where the Bitwarden tokens rest, and what a process can reach, is revisited with sidecar containers (#300).

## Terms

- **Tenant, tenant login, group role, migration job, ADR, CI, FR, Lambda, CDK, CloudFormation, AWS Secrets Manager,
  dynamic reference:** see [docs/glossary.md](../glossary.md).
- **Break-glass function, routine function (migration job):** see [docs/glossary.md](../glossary.md); the migration
  job's two Lambda functions, the one only the owner runs, which alone reads the admin password, and the one the
  nightly reset and the deploy call.
- **Secret source, secret-name setting, Bitwarden / `bws`, capstone-tooling / capstone-local, machine account, access
  token, OS keychain, seed-local-secrets, tools-secrets:** see [docs/glossary.md](../glossary.md).
- **`with-postgres`:** the `tools-test-e2e` bin that starts a test database and the processes under test with
  generated secrets.
- **Service terminal:** a terminal the developer opens to run local services or `db-*` targets, never one an agent
  session runs in.
- **Secrets store:** a service that keeps secret values encrypted and controls and logs who reads them.
- **`GetSecretValue`:** the Secrets Manager call that returns one secret's value.
- **Context key:** the key the chat service signs each MCP call's internal context with; the data MCP service checks
  the signature.
- **Rotation:** replacing a secret's value with a new one.
- **Dynamic, short-lived login (lease):** a login the store creates for one service for a limited time and then
  removes.
- **Mermaid Chart:** the hosted editor where a copy of the diagram is kept.
