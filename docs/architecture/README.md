# Architecture overview

How the capstone fits together, on one page, with links down to the topic docs, the decisions and the projects. The
executive view by competency is [docs/README.md](../README.md); what each competency has built, planned and left out
is in the [competency register](../competencies.md).

## System context (C4 level 1)

Who uses the capstone and which outside services it depends on. The container view (C4 level 2), kept current by
every change, is in the register: [Architecture overview](../competencies.md#architecture-overview-c4-container-level-draft).

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/4f0e4c82-1d90-4058-bd4f-e1f2fd2bdd0b/version/v0.1/edit)

```mermaid
flowchart LR
  visitor([Demo visitor<br/>a browser])
  developer([Developer<br/>with AI coding agents])
  capstone[["Capstone platform<br/>web host and chat page, chat and data services,<br/>routine and break-glass migration functions,<br/>tenant PostgreSQL; AWS us-east-1"]]
  cognito[Amazon Cognito<br/>persona sign-in]
  claude[Claude API<br/>the demo's model provider]
  bedrock[Amazon Bedrock<br/>second provider, off by default]
  ollama[Ollama<br/>local and e2e model runs]
  github[GitHub<br/>code, issues, Actions CI and deploy]
  sonar[SonarQube Cloud<br/>quality gate]
  greptile[Greptile<br/>pull request review]
  critics[Grok and Gemini APIs<br/>plan critique and consults]
  bitwarden[Bitwarden Secrets Manager<br/>each developer's credentials]
  backup[AWS Backup<br/>capstone-demo-rds-backups, Compliance-mode lock]
  logs[Amazon CloudWatch Logs<br/>the database log, pgAudit's DROP DATABASE lines]

  visitor -->|<demo-domain>| capstone
  visitor -->|Managed Login| cognito
  capstone -->|code exchange, signing keys| cognito
  capstone -->|model calls| claude
  capstone -.->|when enabled| bedrock
  capstone -.->|local runs| ollama
  capstone -->|daily database copy, kept 7 days| backup
  capstone -->|PostgreSQL log export| logs
  developer -->|plans, approvals, pushes| github
  developer -->|bws run| bitwarden
  developer -->|critique rounds| critics
  developer -->|"invoke-migrate --admin, the owner only"| capstone
  github -->|CDK deploy through OIDC| capstone
  github -->|analysis| sonar
  github -->|review| greptile
```

## How it works

- **Web front end.** A host app at `/capstone` loads independently built and released micro-frontends at run time
  from a registry file, so one app is released or rolled back by changing one entry, with nothing rebuilt
  ([micro-frontends](micro-frontends.md); ADRs [0015](../adr/0015-micro-frontend-contract.md),
  [0017](../adr/0017-module-federation.md), [0018](../adr/0018-registry-and-immutable-releases.md)). The chat page
  is the first real micro-frontend. Every app renders through one accessible design system, whose look is a
  registered option picked at run time ([ADR 0092](../adr/0092-design-system-options-chosen-at-run-time.md)).
- **Sign-in.** A visitor signs in as a predefined persona through Amazon Cognito's Managed Login; the chat service
  trades the sign-in code for tokens and keeps an `HttpOnly` session cookie, so the browser never holds a token
  ([demo sign-in](demo-sign-in.md); [ADR 0091](../adr/0091-demo-domain-and-cognito-sign-in.md)).
- **Agent chat.** A question to `POST /turns` runs a two-phase agent turn: the model calls read-only data tools, then
  answers with a plan of components the page knows how to draw (A2UI), streamed as server-sent events
  ([agent chat](agent-chat.md); ADRs [0041](../adr/0041-mcp-tools-through-an-agent-host.md),
  [0075](../adr/0075-chat-turns-stream-as-server-sent-events.md)). The tools are served by a separate data service
  over MCP; every call carries a signed internal context naming the user and role, which the data service checks
  before any database use ([ADR 0077](../adr/0077-signed-internal-context-between-services.md)). Writes happen only
  through published actions, never through the model ([ADR 0069](../adr/0069-action-driven-forms-and-turn-events.md)).
- **Models.** One AI library selects a provider, then a model that provider declares: the Claude API for the demo,
  Amazon Bedrock as a second provider, Ollama for local runs
  ([ADR 0088](../adr/0088-ai-library-providers-and-models.md)). A daily model-call cap per user bounds the spend,
  changeable live in Parameter Store; it is built and tested on the Batch 0 branch (#262), not yet deployed ([ADR 0093](../adr/0093-daily-model-call-cap.md),
  [ADR 0094](../adr/0094-live-settings-through-a-parameter-source.md)).
- **Data.** One PostgreSQL database per tenant, one schema per domain (`iam`, `fin`, `chat`, `sys`), declared as code
  and migrated by a migration job ([ADRs 0035](../adr/0035-schema-as-code.md),
  [0036](../adr/0036-database-per-tenant.md), [0037](../adr/0037-domain-schemas.md),
  [0040](../adr/0040-migration-job.md)). Each service connects with its own logins, and row-level security limits
  every query to the caller's rows ([ADR 0038](../adr/0038-roles-and-row-level-security.md)). Every change is
  auditable: who, when, under which role and trace ([audit standard](audit-standard.md)).
- **Secrets and settings.** Secrets are read at run time through one injected secret source, by name: Bitwarden
  locally, AWS Secrets Manager on AWS, never a file ([secrets](secrets.md);
  [ADR 0089](../adr/0089-secrets-off-the-file-system.md)).
- **AWS demo environment.** Defined in CDK by `tools-infra`: CloudFront and S3 for the web, Lambda for the chat,
  data and migration services inside a VPC with IPv6 egress only, RDS PostgreSQL, and Cognito
  ([ADR 0062](../adr/0062-aws-demo-hosting.md),
  [ADR 0068](../adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md)). GitHub Actions deploys through OIDC,
  with no stored AWS keys ([ADRs 0064](../adr/0064-deploy-role-and-oidc-stack-protection.md),
  [0065](../adr/0065-github-actions-ci-and-cd.md)). The owner first deployed the current stack (VPC, Cognito,
  Secrets Manager) from the spec 014 branch on 2026-11-25 (#307); `deploy.yml` deployed the merge on 2026-11-26
  (run 45898782669, smoke test passing).
- **Live tenant databases.** The migration job runs as two Lambda functions from one build: the routine function,
  which the nightly reset and the deploy call (`migrate`, then `seed`), reads only the migrator's and the fin
  writer's passwords and cannot run a command that drops a database; the break-glass function, which runs the
  commands that connect as the database admin, only the owner calls (`invoke-migrate --admin`). AWS Backup copies
  the database daily into a vault with a Compliance-mode lock, each copy kept 7 days, and pgAudit logs every
  `DROP DATABASE` to the database log in CloudWatch Logs. Built and tested on the Batch E branch (#198, #367), not
  yet deployed ([ADR 0098](../adr/0098-protect-live-tenant-databases.md)).
- **Observability.** OpenTelemetry spans cover each hop from the browser through the chat service to the model calls,
  the data service and the SQL, and each stored row keeps its trace ID; on AWS they go to X-Ray and CloudWatch. The
  per-hop spans are built and tested; the whole browser-to-SQL chain is not yet seen on AWS (12-1)
  ([ADR 0063](../adr/0063-tracing-manual-spans-and-browser-relay.md),
  [ADR 0079](../adr/0079-browser-web-vitals-and-gen-ai-spans.md)).
- **One design rule across all of it.** Every swappable part (model provider, secret source, parameter source,
  design system, table renderers, request signing) is an interface with registered options, chosen by one setting;
  generic code never names an option ([ADR 0081](../adr/0081-pluggable-by-injection.md)).
- **How it is built.** Specs written with Spec Kit and critiqued by other models, each phase planned by one AI agent,
  reviewed by another, approved by the owner, then implemented under hooks that enforce the approval
  ([AI workflow](../ai-workflow/process.md); ADRs [0021](../adr/0021-milestone-workflow.md),
  [0072](../adr/0072-owner-approval-records.md)).

## Topic docs

| Doc | What it covers |
|---|---|
| [Agent chat](agent-chat.md) | The chat page, the agent host and the model's tools, on the data layer of spec 011 |
| [Audit standard](audit-standard.md) | The audit target every store and layer meets: who, when, how and under which trace |
| [Demo sign-in](demo-sign-in.md) | How Cognito signs a persona in, how the sign-in reaches the data, what is set once and per deploy |
| [Micro-frontends](micro-frontends.md) | The host, the registry and independently released apps |
| [Secrets](secrets.md) | Where secrets live and how each process reads them |

All decisions, with their reasons: the [ADR index](../adr/README.md).

## Terms

- **C4 model (level 1, level 2):** see [docs/glossary.md](../glossary.md).
- **Micro-frontend, host, registry, design system:** see [docs/glossary.md](../glossary.md).
- **MCP (Model Context Protocol), A2UI, turn, agent loop, SSE (server-sent events):** see
  [docs/glossary.md](../glossary.md).
- **RLS (row-level security), tenant, migration job:** see [docs/glossary.md](../glossary.md).
- **Domain schema:** the PostgreSQL schema one domain owns in a tenant's database (`iam`, `fin`, `chat`, `sys`).
- **Signed internal context, published action:** see [docs/glossary.md](../glossary.md).
- **Provider, secret source, parameter source, daily model-call cap:** see [docs/glossary.md](../glossary.md).
- **CDK, Lambda, VPC, RDS, CloudFront, S3, Cognito, Managed Login, OIDC, X-Ray:** see
  [docs/glossary.md](../glossary.md) (AWS).
- **Break-glass function, routine function, Compliance-mode vault lock, pgAudit, CloudWatch:** see
  [docs/glossary.md](../glossary.md); a function only the owner runs by hand, the one the automated paths call, a
  backup vault whose copies no one can delete or shorten before they expire, a PostgreSQL extension that logs chosen
  classes of statements, and AWS's monitoring and log service.
- **AWS Backup, `DROP DATABASE`:** AWS's service that copies resources on a schedule into a backup vault; and the
  PostgreSQL statement that deletes a whole database.
- **OpenTelemetry, trace:** see [docs/glossary.md](../glossary.md).
- **ADR (architecture decision record), Spec Kit:** see [docs/glossary.md](../glossary.md).
- **Persona:** a predefined demo user with its own role, title and sample data.
