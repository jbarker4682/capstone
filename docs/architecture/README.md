# Architecture overview

How the capstone fits together, on one page, for an architect, reviewer or developer who wants the whole system before
any one part: the system context, how it works, the repository layout and the technologies, with links down to the topic
docs, the decisions and the projects. The executive view by competency is [docs/README.md](../README.md); the status of
each competency's items is in the [competency register](../competencies.md).

---

## System context (C4 level 1)

Who uses the capstone and which outside services it depends on. The container view (C4 level 2), kept current by
every change, is in the register: [Architecture overview](../competencies.md#architecture-overview-c4-container-level).

[View in Mermaid Chart](https://mermaid.ai/d/4f0e4c82-1d90-4058-bd4f-e1f2fd2bdd0b)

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

  visitor -->|#lt;demo-domain#gt;| capstone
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

---

## How it works

- **Web front end.** A host app at `/capstone` loads independently built and released micro-frontends at run time
  from a registry file, so one app is released or rolled back by changing one entry, with nothing rebuilt
  ([micro-frontends](micro-frontends.md); ADRs [0015](../adrs/records/frontend-and-federation/0015-micro-frontend-contract.md),
  [0017](../adrs/records/frontend-and-federation/0017-module-federation.md), [0018](../adrs/records/frontend-and-federation/0018-registry-and-immutable-releases.md)). The chat page
  is the first real micro-frontend. Every app renders through one accessible design system, whose look is a
  registered option picked at run time ([ADR 0092](../adrs/records/frontend-and-federation/0092-design-system-options-chosen-at-run-time.md)).
- **Sign-in.** A visitor signs in as a predefined persona through Amazon Cognito's Managed Login; the chat service
  trades the sign-in code for tokens and keeps an `HttpOnly` session cookie, so the browser never holds a token
  ([demo sign-in](demo-sign-in.md); [ADR 0091](../adrs/records/security-and-auth/0091-demo-domain-and-cognito-sign-in.md)).
- **Agent chat.** A question to `POST /turns` runs a two-phase agent turn: the model calls read-only data tools, then
  answers with a plan of components the page knows how to draw (A2UI), streamed as server-sent events
  ([agent chat](agent-chat.md); ADRs [0041](../adrs/records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md),
  [0075](../adrs/records/agent-chat-and-ai/0075-chat-turns-stream-as-server-sent-events.md)). The tools are served by a separate data service
  over MCP; every call carries a signed internal context naming the user and role, which the data service checks
  before any database use ([ADR 0077](../adrs/records/security-and-auth/0077-signed-internal-context-between-services.md)). Writes happen only
  through published actions, never through the model ([ADR 0069](../adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md)).
- **Models.** One AI library selects a provider, then a model that provider declares: the Claude API for the demo,
  Amazon Bedrock as a second provider, Ollama for local runs
  ([ADR 0088](../adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md)). A daily model-call cap per user bounds the spend
  on the deployed demo, changeable live in Parameter Store
  ([ADR 0093](../adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md),
  [ADR 0094](../adrs/records/cloud-and-delivery/0094-live-settings-through-a-parameter-source.md)).
- **Data.** One PostgreSQL database per tenant, one schema per domain (`iam`, `fin`, `chat`, `sys`), declared as code
  and migrated by a migration job ([ADRs 0035](../adrs/records/data-platform-and-schema/0035-schema-as-code.md),
  [0036](../adrs/records/data-platform-and-schema/0036-database-per-tenant.md), [0037](../adrs/records/data-platform-and-schema/0037-domain-schemas.md),
  [0040](../adrs/records/data-platform-and-schema/0040-migration-job.md)). Each service connects with its own logins, and row-level security limits
  every query to the caller's rows ([ADR 0038](../adrs/records/data-governance-and-audit/0038-roles-and-row-level-security.md)). Every change is
  auditable: who, when, under which role and trace ([audit standard](audit-standard.md)).
- **Secrets and settings.** Secrets are read at run time through one injected secret source, by name: Bitwarden
  locally, AWS Secrets Manager on AWS, never a file ([secrets](secrets.md);
  [ADR 0089](../adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)).
- **AWS demo environment.** Defined in CDK by `tools-infra`: CloudFront and S3 for the web, Lambda for the chat,
  data and migration services inside a VPC with IPv6 egress only, RDS PostgreSQL, and Cognito
  ([ADR 0062](../adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md),
  [ADR 0068](../adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md)). GitHub Actions deploys through OIDC,
  with no stored AWS keys ([ADRs 0064](../adrs/records/cloud-and-delivery/0064-deploy-role-and-oidc-stack-protection.md),
  [0065](../adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md)): on every push to `main`, `deploy.yml`
  deploys the stack, migrates and seeds the demo tenant, releases the web apps and smoke-tests the live site.
- **Live tenant databases.** The migration job runs as two Lambda functions from one build: the routine function,
  which the nightly reset and the deploy call (`migrate`, then `seed`), reads only the migrator's and the fin
  writer's passwords and cannot run a command that drops a database; the break-glass function, which runs the
  commands that connect as the database admin, only the owner calls (`invoke-migrate --admin`). AWS Backup copies
  the database daily into a vault with a Compliance-mode lock, each copy kept 7 days, and pgAudit logs every
  `DROP DATABASE` to the database log in CloudWatch Logs
  ([ADR 0098](../adrs/records/data-governance-and-audit/0098-protect-live-tenant-databases.md)). Both functions, the
  vault and the database log are in the stack that `deploy.yml` deploys.
- **Observability.** OpenTelemetry spans cover each hop from the browser through the chat service to the model calls,
  the data service and the SQL, and each stored row keeps its trace ID; on AWS they go to X-Ray and CloudWatch. Tests
  cover the spans of each hop; the whole browser-to-SQL chain is not yet seen on AWS
  ([ADR 0063](../adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md),
  [ADR 0079](../adrs/records/observability/0079-browser-web-vitals-and-gen-ai-spans.md)).
- **One design rule across all of it.** Every swappable part (model provider, secret source, parameter source,
  design system, table renderers, request signing) is an interface with registered options, chosen by one setting;
  generic code never names an option ([ADR 0081](../adrs/records/agent-chat-and-ai/0081-pluggable-by-injection.md)).
- **How it is built.** Specs written with Spec Kit and critiqued by other models, each phase planned by one AI agent,
  reviewed by another, approved by the owner, then implemented under hooks that enforce the approval
  ([AI workflow](../ai-workflow/process.md); ADRs [0021](../adrs/records/ai-assisted-workflow/0021-milestone-workflow.md),
  [0072](../adrs/records/ai-assisted-workflow/0072-owner-approval-records.md)).

---

## Repository layout

```text
apps/web/ui/<name>/app     web app (Nx project <name>-app), a thin wrapper around its page
apps/web/ui/<name>/e2e     its end-to-end tests and test micro-frontends (<name>-e2e)
apps/platform/<name>/app   Node service (platform-<name>-app), optional e2e beside it
libs/web/pages/<name>      a web app's page (<name>-page): the screen and its feature folders
libs/<family>/<group>/<name>  libraries by family (web, platform, runtime-agnostic), group (scope), and layer
libs/design-system, libs/federation/core   earlier libraries outside that layout, moving in the cleanup spec
packages/<name>            publishable MIT packages (@jrb-capstone/<name>), built into their own dist/; none yet
tools/*                    tooling projects (lint, build, test, design tokens, schema, deploy, infra, review,
                           secrets, login, observability, dev, generators)
docs/                      the executive view, walkthrough, architecture, ADRs, competency register, glossary
specs/NNN-*                Spec Kit specifications, plans, tasks, and research per feature
.specify/                  Spec Kit templates, scripts, and the project constitution
.agents/                   the hooks both agents run, plan files, the exchange wait script, Antigravity settings
.claude/, .cursor/         agent skills, commands, and rules
```

| Project | Path | Role |
|---|---|---|
| `host-app` | `apps/web/ui/host/app` | the site shell at `/capstone` ([README](../../apps/web/ui/host/app/README.md)) |
| `host-e2e` | `apps/web/ui/host/e2e` | host behavior end to end, with its own test micro-frontends, and the post-deploy smoke test ([README](../../apps/web/ui/host/e2e/README.md)) |
| `chat-app` | `apps/web/ui/chat/app` | the chat micro-frontend ([README](../../apps/web/ui/chat/app/README.md)) |
| `chat-page` | `libs/web/pages/chat` | the chat screen: renders A2UI answers through its catalog ([README](../../libs/web/pages/chat/README.md)) |
| `chat-e2e` | `apps/web/ui/chat/e2e` | the chat journeys through the host, on the built services and a fresh database ([README](../../apps/web/ui/chat/e2e/README.md)) |
| `design-system-sample-app` | `apps/web/ui/design-system-sample/app` | a micro-frontend built from the design system |
| `design-system` | `libs/design-system` | accessible components ([README](../../libs/design-system/README.md)) |
| `federation-core` | `libs/federation/core` | host/micro-frontend contract, registry, routing, overrides ([README](../../libs/federation/core/README.md)) |
| `platform-chat-app` | `apps/platform/chat/app` | the chat service: sign-in, the agent loop, streamed answers, forms, history ([README](../../apps/platform/chat/app/README.md)) |
| `platform-data-mcp-app` | `apps/platform/data-mcp/app` | the MCP data service: read-only data tools ([README](../../apps/platform/data-mcp/app/README.md)) |
| `platform-db-migrate-app` | `apps/platform/db-migrate/app` | the migration job: install, migrate, seed and reset a tenant ([README](../../apps/platform/db-migrate/app/README.md)) |
| `platform-audit-app` | `apps/platform/audit/app` | the audit export ([README](../../apps/platform/audit/app/README.md)) |
| `platform-*-e2e` | `apps/platform/<name>/e2e` | each service's build output tested from outside ([chat](../../apps/platform/chat/e2e/README.md), [data-mcp](../../apps/platform/data-mcp/e2e/README.md), [db-migrate](../../apps/platform/db-migrate/e2e/README.md)) |
| `platform-shared-iam-data`, `-fin-data`, `-chat-data` | `libs/platform/shared/*-data` | one data domain each: its schema, migrations and queries ([iam](../../libs/platform/shared/iam-data/README.md), [fin](../../libs/platform/shared/fin-data/README.md), [chat](../../libs/platform/shared/chat-data/README.md)) |
| `platform-shared-postgres` | `libs/platform/shared/postgres` | the database pool, tenant bootstrap, platform roles ([README](../../libs/platform/shared/postgres/README.md)) |
| `platform-shared-service-providers` | `libs/platform/shared/service-providers` | the AI service providers (Ollama, Bedrock, the Claude API), their client contract, the model modules, and the factories that pick a provider, then its model, from settings ([README](../../libs/platform/shared/service-providers/README.md)) |
| `platform-shared-secrets`, `-parameters` | `libs/platform/shared/{secrets,parameters}` | the secret source and the live-settings source, each with its options ([secrets](../../libs/platform/shared/secrets/README.md), [parameters](../../libs/platform/shared/parameters/README.md)) |
| `platform-shared-logging`, `-tracing`, `-telemetry` | `libs/platform/shared/{logging,tracing,telemetry}` | JSON-line logging with request and trace IDs, OpenTelemetry spans, and the X-Ray exporter ([logging](../../libs/platform/shared/logging/README.md), [tracing](../../libs/platform/shared/tracing/README.md), [telemetry](../../libs/platform/shared/telemetry/README.md)) |
| `web-shared-telemetry` | `libs/web/shared/telemetry` | browser spans and Web Vitals, sent through the chat service's relay ([README](../../libs/web/shared/telemetry/README.md)) |
| `runtime-agnostic-*` | `libs/runtime-agnostic/*/*` | contracts and settings shared by browser and server: chat, data, secret and telemetry contracts, the settings reader ([chat contracts](../../libs/runtime-agnostic/chat/contracts/README.md), [data contracts](../../libs/runtime-agnostic/shared/data-contracts/README.md)) |
| `tools-*` | `tools/*` | see the [tooling overview](../tooling/README.md) |

The live list is always `pnpm nx show projects`. New projects come from the generators
([README](../../tools/workspace/generators/README.md)); the layout and its reasons are
[ADR 0025](../adrs/records/workspace-and-boundaries/0025-project-layout.md), and lint enforces the boundaries between
projects ([ADR 0026](../adrs/records/workspace-and-boundaries/0026-module-boundaries.md)).

---

## Technologies

### Nx (monorepo task runner), without plugins

Nx runs every task, caches results (locally and in Nx Cloud), and computes `affected` projects from the project graph.
Targets are inferred from each project's `package.json` scripts; **no Nx plugins** are used, so a project's build and
test behavior is visible in its own manifest and comes from the workspace's tools rather than from generated
configuration.

### pnpm workspaces and catalog

pnpm gives strict, non-hoisted `node_modules` (a project can only import what it declares). Shared versions live once in
the `catalog:` of `pnpm-workspace.yaml`; `overrides` force single instances of React and axe-core across the workspace;
pnpm's minimum release age holds back brand-new package versions (exceptions are listed in `minimumReleaseAgeExclude`).
The root `package.json` holds only `nx` and `typescript`.

### TypeScript (strict, ESM only)

TypeScript 7 in strict mode everywhere, ESM only, named exports. `any`, `@ts-ignore`, and `eslint-disable` are not
allowed; `unknown` with narrowing is. Type checking is its own Nx target (`typecheck`, plus `typecheck-unit`,
`typecheck-functional`, `typecheck-e2e` for test code), and builds only strip types, so type errors never hide behind a
passing build.

### Vite 8 (Rolldown + Oxc)

`tools-build` drives Vite's JS API for both web micro-frontends and Node processes. Rolldown bundles and Oxc strips
TypeScript and JSX, without Babel. Web builds emit JavaScript only; styles are created in code from design tokens.

### Module Federation

`@module-federation/vite` turns each web app into a remote with a manifest; the host uses `@module-federation/runtime`
to register and load remotes at runtime from registry locations. Shared libraries (the app's `peerDependencies`) are
singletons the host provides, so React is downloaded once. Chosen over import maps because it handles shared-library
negotiation and manifests out of the box.

### React 19 and TanStack Router

React renders the host and the apps. TanStack Router gives the host typed routes, route loaders for the registry and
module loading, pending and error states, and intent-based preloading (hovering or focusing a link starts downloading
its app). One catch-all route per entry keeps an app mounted while the user moves within its paths.

### React Aria Components and design tokens (Terrazzo)

- **Behavior.** The design system builds on React Aria for behavior, keyboard support, and ARIA semantics, and styles
  components only from design tokens.
- **Tokens.** `tools-design-tokens` uses Terrazzo to turn DTCG token files into a typed TypeScript module with light
  and dark themes.
- **Scoped styles.** Styles are added when components render, scoped to their container, and removed on unmount, so
  two micro-frontends never affect each other's styles.
- **Contrast.** The build checks each of the two design-system options (ours and one from a Figma Community template)
  and fails on any contrast pair below WCAG 2.2 AA
  ([ADR 0092](../adrs/records/frontend-and-federation/0092-design-system-options-chosen-at-run-time.md)).

### ESLint 10, jsx-a11y and knip

- **One config.** One flat config in `tools-lint` (with `typescript-eslint` and `eslint-plugin-jsx-a11y`), used by
  every project through the tool's `eslint` bin.
- **Boundaries and limits.** It also enforces the module boundaries (tags, a rule table through
  `@nx/enforce-module-boundaries`, and file cycles with `import-x/no-cycle`) and complexity limits; type-aware rules
  run inside each project's `typecheck` (`eslint-typed`).
- **Unused code.** knip finds unused files, exports and dependencies across the workspace on every CI run
  ([ADR 0080](../adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md)).
- **Zero warnings.** Zero warnings is part of the definition of done.

### Vitest 5 and Testcontainers

`tools-test-isolated` provides Vitest for **unit** tests (Node, or jsdom by opt-in; `*.unit.ts` in a `tests/` folder
next to the code) and **functional** tests (Vitest browser mode in real Chromium via Playwright, under
`tests/functional`). Every run writes LCOV coverage for SonarQube Cloud.

Tests that need a database start a real PostgreSQL in Docker through Testcontainers
([ADR 0033](../adrs/records/testing-and-quality/0033-test-database-testcontainers.md)).

### Playwright, axe-core and Lighthouse CI

`tools-test-e2e` provides Playwright for **end-to-end** tests against built, deployed output, plus `checkA11y`
(axe-core) and re-exported Playwright types. One axe-core version serves all three test levels. It also starts a
throwaway PostgreSQL for a suite (`with-postgres`), a scripted stand-in for the model (`fake-ollama`), and Lighthouse
CI's lab gate on the host and chat pages (`e2e-lhci`).

### Zod

Validates untrusted data at boundaries: the registry document in `federation-core`, the contracts the browser and the
services share (`runtime-agnostic-*`), and the model's presentation plan in `platform-chat-app`.

### PostgreSQL 17, pg and Drizzle

PostgreSQL is the platform database ([ADR 0031](../adrs/records/data-platform-and-schema/0031-postgresql.md)). Each
domain's schema is one TypeScript module written with Drizzle ORM's schema builder; `tools-schema` runs drizzle-kit to
generate forward-only SQL migrations from it
([ADR 0035](../adrs/records/data-platform-and-schema/0035-schema-as-code.md)).

Queries run through `pg` behind `platform-shared-postgres`, which accepts only query objects built from the schema,
never raw SQL text.

### AI providers and MCP

- **One interface.** The chat service calls one `ServiceProviderClient` interface, and no app calls a model provider directly.
  `platform-shared-service-providers` picks the provider (`AI_PROVIDER`), then one of the models that provider lists
  (`AI_MODEL`), from its `SERVICE_PROVIDER_FACTORIES`
  ([ADR 0088](../adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md),
  [ADR 0107](../adrs/records/agent-chat-and-ai/0107-single-service-providers-library-and-registry.md)).
- **Providers.** Ollama locally (the e2e suites use its scripted stand-in), Amazon Bedrock (through the AWS SDK's
  Converse API), and the Claude API (through `@anthropic-ai/sdk`), the demo's provider while Bedrock's quotas are zero.
- **MCP.** The chat service reaches its data through the MCP SDK (`@modelcontextprotocol/sdk`): its MCP client calls
  the data service's MCP server over Streamable HTTP, each request signed with an HMAC internal context
  ([ADR 0077](../adrs/records/security-and-auth/0077-signed-internal-context-between-services.md)).

### AWS CDK and the AWS services

`tools-infra` defines the demo environment as AWS CDK stacks in TypeScript (`aws-cdk-lib` 2), checked by unit tests on
the synthesized template with no AWS access ([ADR 0062](../adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md)).
The AWS services the stack uses are named under [How it works](#how-it-works). Beyond those, AWS Budgets raises the
cost alarm, and the chat service checks Cognito's tokens with `aws-jwt-verify`.

### OpenTelemetry

Manual spans through the OpenTelemetry API and trace SDK (`platform-shared-tracing`), with no auto-instrumentation and
no collector: a SigV4-signed OTLP exporter sends them to X-Ray (`platform-shared-telemetry`), and the browser's spans
and Web Vitals (`web-vitals`) go through the chat service's same-origin relay
([ADR 0063](../adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md)).

Every log line carries the trace ID.

### GitHub Actions, SonarQube Cloud, Greptile and gitleaks

`ci.yml` runs the affected checks, the end-to-end suites and SonarQube Cloud's analysis, and reports one required
`verify` status ([ADR 0065](../adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md),
[ADR 0084](../adrs/records/cloud-and-delivery/0084-split-ci-sonar-gate-and-verified-merges.md)). What `deploy.yml` does
on every push to `main` is under [How it works](#how-it-works), AWS demo environment.

Greptile reviews each pull request; gitleaks scans the staged changes for secrets before each commit, and `ci.yml`
scans the branch's commits again.

### Bitwarden Secrets Manager

Each developer's local secrets and the review tools' API keys are in their own Bitwarden projects, reached through
`bws` and never written to a file
([developer setup](../walkthrough/developer-setup.md#3-developer-credentials-bitwarden)).

---

## Topic docs

| Doc | What it covers |
|---|---|
| [Agent chat](agent-chat.md) | The chat page, the agent host and the model's tools, on the data layer of spec 011 |
| [Audit standard](audit-standard.md) | The audit target every store and layer meets: who, when, how and under which trace |
| [Demo sign-in](demo-sign-in.md) | How Cognito signs a persona in, how the sign-in reaches the data, what is set once and per deploy |
| [Micro-frontends](micro-frontends.md) | The host, the registry and independently released apps |
| [Secrets](secrets.md) | Where secrets live and how each process reads them |

All decisions, with their reasons: the [ADR index](../adrs/README.md).

---

## Terms

- **Constitution:** the repository's standing architectural principles in `.specify/memory/constitution.md` that every
  spec and plan is checked against.
- **Persona:** a predefined demo user with its own role, title, and isolated sample data.

Shared repository concepts are defined in the [glossary](../glossary.md), which also links each domain's hub terms.
