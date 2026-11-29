# Capstone

A one-developer project that shows, end to end, how a production-minded platform is designed, built, delivered and
run, with most of the code written by AI coding agents under explicit human approval. It is organized around twelve
competencies (system design, frontend, backend and API, data, cloud and CI/CD, reliability, observability, security,
performance and cost, testing, AI systems, leadership and process); the [competency register](docs/competencies.md)
lists each item with its status (Built, due for the 2026-12-01 demo, or Later) and its evidence.

The demo runs on AWS at [https://<demo-domain>](https://<demo-domain>): you sign in as one of the
predefined demo users (sign-in returns you to `/capstone`) and ask an agent chat about that user's expenses; the
answer comes back as a table, a card or a form, with every figure read from the database by tools the model chooses.
Which parts are already proven live and which are being finished for 2026-12-01 is the register's status column
(12-1).

Start here:

- [Executive view by competency](docs/README.md): what is built in each competency and why, linking down.
- [Walkthrough](docs/walkthrough/README.md): developer setup, using the demo, and a presentation script.
- [Architecture overview](docs/architecture/README.md): the system and its parts, with the topic docs.
- [Competency register](docs/competencies.md): every item, its status, and its evidence.
- [Known limitations and roadmap](docs/limitations-and-roadmap.md): what is not built, and what comes next.

- [Purpose](#purpose)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Technologies](#technologies)
- [Tooling projects](#tooling-projects)
- [Testing](#testing)
- [AI-assisted workflow](#ai-assisted-workflow)
- [Getting started](#getting-started)
- [Status and roadmap](#status-and-roadmap)
- [Terms](#terms)
- [License](#license)

## Purpose

The repository is built to show, end to end, how a production-minded web platform is put together:

- **Independent delivery.** Each web app is built once, published to an immutable versioned folder,
and made live by changing one registry entry. No app (including the host) is rebuilt to release
another, and rolling back is pointing the entry at the previous version.
- **Accessibility as a gate.** Components are built on React Aria, `jsx-a11y` lint rules run on all UI,
and axe checks run in unit, functional, and end-to-end tests.
- **Tooling as code.** Lint, build, test, design tokens, and deploy are workspace projects with their
own bins and tests, so every app uses them the same way and upgrades happen in one place.
- **Pluggable by injection.** Every replaceable part (a model provider, the secret source, a design-system option, a
  sign-in method) is an interface with injected implementations, chosen by one setting from one registry per layer
  ([ADR 0081](docs/adr/0081-pluggable-by-injection.md)).
- **Agent chat on MCP over deterministic operations.** The model chooses read-only data tools, served over MCP by
  their own service, and a presentation plan; the tools run checked queries, every figure in an answer comes from a
  tool result, and data is written only when the user submits a form, never by the model
  ([ADR 0041](docs/adr/0041-mcp-tools-through-an-agent-host.md),
  [ADR 0078](docs/adr/0078-shape-only-replies-red-team-and-eval-set.md)).
- **A tenant database with roles and row-level security.** One PostgreSQL database per tenant, one schema per domain,
  least-privilege logins, RLS limiting each user to their own rows, and an audit trail on every row
  ([ADR 0036](docs/adr/0036-database-per-tenant.md), [ADR 0038](docs/adr/0038-roles-and-row-level-security.md),
  [ADR 0034](docs/adr/0034-audit-standard.md)).
- **An AWS demo environment defined in CDK.** CloudFront and S3 for the web apps, the chat and data services on
  Lambda in a dual-stack VPC with IPv6 egress only and no NAT gateway, RDS PostgreSQL, Cognito sign-in, secrets read
  by name from Secrets Manager, under a $50 a month ceiling
  ([ADR 0062](docs/adr/0062-aws-demo-hosting.md), [ADR 0068](docs/adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md)).
  Deployed from GitHub Actions through OIDC on every push to `main`: the owner first deployed the current stack (VPC,
  Cognito, Secrets Manager) from the spec 014 branch on 2026-11-25 (#307), and `deploy.yml` deployed the merge on
  2026-11-26 (run 45898782669: deploy, seed, release and smoke test passed; the run shows failed only because its
  shortcut job for already-verified merges crashed on the large diff, so the full checks ran instead).
- **OpenTelemetry tracing across every hop.** Manual spans in the browser, the chat and data services, each model call
  and each SQL statement share one trace ID, exported to X-Ray through a same-origin relay with no collector
  ([ADR 0063](docs/adr/0063-tracing-manual-spans-and-browser-relay.md),
  [ADR 0079](docs/adr/0079-browser-web-vitals-and-gen-ai-spans.md)); the per-hop spans are built and tested, and the
  whole browser-to-SQL chain is not yet seen on AWS (12-1).
- **AI-driven development, with guardrails.** Features are specified with Spec Kit, implemented by AI
agents (Claude Code, and Gemini in Antigravity) under an operating contract (`AGENTS.md`), and delivered as one GitHub
issue and commit per phase, and one branch and squash-merged pull request per spec.

## Architecture

```mermaid
flowchart LR
  subgraph Build["Build (per app)"]
    SRC[app source] -->|tools-build: build web| DIST["dist/{projectRoot}/<br/>main.js, remoteEntry.js,<br/>chunks/, mf-manifest.json"]
  end
  subgraph Deploy["Deploy (tools-deploy)"]
    DIST -->|publish| VER["<cdn>/<app-id>/<version>/<br/>(immutable)"]
    REG[registry/*.json] -->|release: validate| LIVE["<cdn>/registry.json"]
  end
  subgraph Browser
    PAGE["/capstone page"] --> HOST[host-app]
    HOST -->|1. fetch + validate| LIVE
    HOST -->|2. resolve URL to entry| ENTRY[registry entry]
    HOST -->|3. load mf-manifest.json + ./mount| VER
    HOST -->|4. mount / unmount| MFE[micro-frontend<br/>in its container]
    HOST -. shared singletons:<br/>React, React DOM, TanStack Router .-> MFE
  end
```

1. **Build.** `build web` turns each micro-frontend into a Module Federation remote: JavaScript plus a

   federation manifest, no HTML or CSS, usable from any folder.
2. **Publish.** `publish` copies the files a browser needs into `<cdn>/<app-id>/<version>/`. Existing

   versions are never overwritten.
3. **Release.** `release` validates a registry document (ids, paths, locations, nothing unpublished)

   and makes it the live `registry.json`. This is the only step that changes what users see.
4. **Run.** The host page loads the registry, maps the URL to the entry that owns it, loads that

   entry's `./mount` module through `@module-federation/runtime`, and calls `mount(container, props)`.
    Leaving the entry calls `unmount`. React and the router are provided by the host once.
5. **Contain failures.** A missing bundle, a wrong module shape, a throwing `mount`, a reported fatal

   error, or a 10 s timeout replaces only that app with an error view and "Try again".

Details: [docs/architecture/micro-frontends.md](docs/architecture/micro-frontends.md).
Why it is built this way: the [architecture decision records](docs/adr/README.md).

### Behind the web front end

- **Sign-in.** When the registry names Cognito as the sign-in option, the host checks the session first and loads no
  micro-frontend until the user signs in through Cognito's Managed Login
  ([demo-sign-in.md](docs/architecture/demo-sign-in.md)).
- **Chat.** The chat micro-frontend (`chat-app`, its page `chat-page`) talks only to the chat service
  (`platform-chat-app`), on the same origin under `/api/chat`. For each question the service runs the agent loop on
  the chosen model provider, calls the data service (`platform-data-mcp-app`) over MCP with a signed internal
  context, streams the answer as A2UI messages over SSE, and records the turn in the tenant database
  ([agent-chat.md](docs/architecture/agent-chat.md)).
- **Data.** The data service reads PostgreSQL through a read-only login; the migration job
  (`platform-db-migrate-app`) installs, migrates and seeds each tenant database; every row carries who wrote it and
  the request's trace ([audit-standard.md](docs/architecture/audit-standard.md)).
- **Secrets.** Every service reads its secrets by name through one injected secret source: Bitwarden locally, AWS
  Secrets Manager on AWS, generated in memory in tests ([secrets.md](docs/architecture/secrets.md)).

The whole system and the outside services around it: [architecture overview](docs/architecture/README.md). Its
deployable parts (C4 container level), kept current with every change:
[the register's architecture overview](docs/competencies.md#architecture-overview-c4-container-level-draft).

## Repository layout

```text
apps/web/ui/<name>/app     web app (Nx project <name>-app), a thin wrapper around its page
apps/web/ui/<name>/e2e     its end-to-end tests and test micro-frontends (<name>-e2e)
apps/platform/<name>/app   Node service (platform-<name>-app), optional e2e beside it
libs/web/pages/<name>      a web app's page (<name>-page): the screen and its feature folders
libs/<family>/<group>/<name>  libraries by family (web, platform, runtime-agnostic), group (scope), and layer
libs/design-system, libs/federation/core   earlier libraries outside that layout, moving in the cleanup spec (#13)
packages/<name>            publishable MIT packages (@jrb-capstone/<name>), built into their own dist/; none yet
tools/*                    tooling projects (lint, build, test, design tokens, schema, deploy, infra, review,
                           secrets, login, observability, generators)
docs/                      the executive view, walkthrough, architecture, ADRs, competency register, glossary
specs/NNN-*                Spec Kit specifications, plans, tasks, and research per feature
.specify/                  Spec Kit templates, scripts, and the project constitution
.agents/                   the hooks both agents run, plan files, agent exchanges, Antigravity settings
.claude/, .cursor/         agent skills, commands, and rules
```

| Project | Path | Role |
|---|---|---|
| `host-app` | `apps/web/ui/host/app` | the site shell at `/capstone` ([README](apps/web/ui/host/app/README.md)) |
| `host-e2e` | `apps/web/ui/host/e2e` | host behavior end to end, with its own test micro-frontends, and the post-deploy smoke test ([README](apps/web/ui/host/e2e/README.md)) |
| `chat-app` | `apps/web/ui/chat/app` | the chat micro-frontend ([README](apps/web/ui/chat/app/README.md)) |
| `chat-page` | `libs/web/pages/chat` | the chat screen: renders A2UI answers through its catalog ([README](libs/web/pages/chat/README.md)) |
| `chat-e2e` | `apps/web/ui/chat/e2e` | the chat journeys through the host, on the built services and a fresh database ([README](apps/web/ui/chat/e2e/README.md)) |
| `design-system-sample-app` | `apps/web/ui/design-system-sample/app` | a micro-frontend built from the design system |
| `design-system` | `libs/design-system` | accessible components ([README](libs/design-system/README.md)) |
| `federation-core` | `libs/federation/core` | host/micro-frontend contract, registry, routing, overrides ([README](libs/federation/core/README.md)) |
| `platform-chat-app` | `apps/platform/chat/app` | the chat service: sign-in, the agent loop, streamed answers, forms, history ([README](apps/platform/chat/app/README.md)) |
| `platform-data-mcp-app` | `apps/platform/data-mcp/app` | the MCP data service: read-only data tools ([README](apps/platform/data-mcp/app/README.md)) |
| `platform-db-migrate-app` | `apps/platform/db-migrate/app` | the migration job: install, migrate, seed and reset a tenant ([README](apps/platform/db-migrate/app/README.md)) |
| `platform-audit-app` | `apps/platform/audit/app` | the audit export ([README](apps/platform/audit/app/README.md)) |
| `platform-*-e2e` | `apps/platform/<name>/e2e` | each service's build output tested from outside ([chat](apps/platform/chat/e2e/README.md), [data-mcp](apps/platform/data-mcp/e2e/README.md), [db-migrate](apps/platform/db-migrate/e2e/README.md)) |
| `platform-shared-iam-data`, `-fin-data`, `-chat-data` | `libs/platform/shared/*-data` | one data domain each: its schema, migrations and queries ([iam](libs/platform/shared/iam-data/README.md), [fin](libs/platform/shared/fin-data/README.md), [chat](libs/platform/shared/chat-data/README.md)) |
| `platform-shared-postgres` | `libs/platform/shared/postgres` | the database pool, tenant bootstrap, platform roles ([README](libs/platform/shared/postgres/README.md)) |
| `platform-shared-ai` | `libs/platform/shared/ai` | picks the AI provider, then its model, from settings ([README](libs/platform/shared/ai/README.md)) |
| `platform-shared-ai-providers` | `libs/platform/shared/ai-providers` | the provider adapters (Ollama, Bedrock, the Claude API) and their registry ([README](libs/platform/shared/ai-providers/README.md)) |
| `platform-shared-secrets`, `-parameters` | `libs/platform/shared/{secrets,parameters}` | the secret source and the live-settings source, each with its options ([secrets](libs/platform/shared/secrets/README.md), [parameters](libs/platform/shared/parameters/README.md)) |
| `platform-shared-logging`, `-tracing`, `-telemetry` | `libs/platform/shared/{logging,tracing,telemetry}` | JSON-line logging with request and trace IDs, OpenTelemetry spans, and the X-Ray exporter ([logging](libs/platform/shared/logging/README.md), [tracing](libs/platform/shared/tracing/README.md), [telemetry](libs/platform/shared/telemetry/README.md)) |
| `web-shared-telemetry` | `libs/web/shared/telemetry` | browser spans and Web Vitals, sent through the chat service's relay ([README](libs/web/shared/telemetry/README.md)) |
| `runtime-agnostic-*` | `libs/runtime-agnostic/*/*` | contracts and settings shared by browser and server: chat, data, model, secret and telemetry contracts, the model modules, the settings reader ([chat contracts](libs/runtime-agnostic/chat/contracts/README.md), [data contracts](libs/runtime-agnostic/shared/data-contracts/README.md)) |
| `tools-*` | `tools/*` | see [Tooling projects](#tooling-projects) |

The live list is always `pnpm nx show projects`. New projects come from the generators
([README](tools/workspace/generators/README.md)); the layout and its reasons are
[ADR 0025](docs/adr/0025-project-layout.md), and lint enforces the boundaries between projects
([ADR 0026](docs/adr/0026-module-boundaries.md)).

## Technologies

### Nx (monorepo task runner), without plugins

Nx runs every task, caches results (locally and in Nx Cloud), and computes `affected` projects from
the project graph. Targets are inferred from each project's `package.json` scripts; **no Nx plugins**
are used, so a project's build and test behavior is visible in its own manifest and comes from the
workspace's tools rather than from generated configuration.

### pnpm workspaces and catalog

pnpm gives strict, non-hoisted `node_modules` (a project can only import what it declares). Shared
versions live once in the `catalog:` of `pnpm-workspace.yaml`; `overrides` force single instances of
React and axe-core across the workspace; pnpm's minimum release age holds back brand-new package versions
(exceptions are listed in `minimumReleaseAgeExclude`). The
root `package.json` holds only `nx` and `typescript`.

### TypeScript (strict, ESM only)

TypeScript 7 in strict mode everywhere, ESM only, named exports. `any`, `@ts-ignore`, and
`eslint-disable` are not allowed; `unknown` with narrowing is. Type checking is its own Nx target
(`typecheck`, plus `typecheck-unit`, `typecheck-functional`, `typecheck-e2e` for test code), and
builds only strip types, so type errors never hide behind a passing build.

### Vite 8 (Rolldown + Oxc)

`tools-build` drives Vite's JS API for both web micro-frontends and Node processes. Rolldown bundles
and Oxc strips TypeScript and JSX, without Babel. Web builds emit JavaScript only; styles are created
in code from design tokens.

### Module Federation

`@module-federation/vite` turns each web app into a remote with a manifest; the host uses
`@module-federation/runtime` to register and load remotes at runtime from registry locations. Shared
libraries (the app's `peerDependencies`) are singletons the host provides, so React is downloaded once.
Chosen over import maps because it handles shared-library negotiation and manifests out of the box.

### React 19 and TanStack Router

React renders the host and the apps. TanStack Router gives the host typed routes, route loaders for
the registry and module loading, pending and error states, and intent-based preloading (hovering or
focusing a link starts downloading its app). One catch-all route per entry keeps an app mounted while
the user moves within its paths.

### React Aria Components and design tokens (Terrazzo)

The design system builds on React Aria for behavior, keyboard support, and ARIA semantics, and styles
components only from design tokens. `tools-design-tokens` uses Terrazzo to turn DTCG token files into
a typed TypeScript module with light and dark themes. Styles are added when components render, scoped
to their container, and removed on unmount, so two micro-frontends never affect each other's styles.
Two design-system options (ours and one from a Figma Community template) are chosen at run time from the host's
header, and the build fails on any contrast pair below WCAG 2.2 AA
([ADR 0092](docs/adr/0092-design-system-options-chosen-at-run-time.md)).

### ESLint 10, jsx-a11y and knip

One flat config in `tools-lint` (with `typescript-eslint` and `eslint-plugin-jsx-a11y`) used by every
project through the tool's `eslint` bin. It also enforces the module boundaries (tags, a rule table through
`@nx/enforce-module-boundaries`, and file cycles with `import-x/no-cycle`) and complexity limits; type-aware rules run
inside each project's `typecheck` (`eslint-typed`). knip finds unused files, exports and dependencies across the
workspace on every CI run ([ADR 0080](docs/adr/0080-code-analysis-next-to-greptile.md)). Zero warnings is part of
the definition of done.

### Vitest 5 and Testcontainers

`tools-test-isolated` provides Vitest for **unit** tests (Node, or jsdom by opt-in; `*.unit.ts` in a `tests/` folder next to the code) and
**functional** tests (Vitest browser mode in real Chromium via Playwright, under `tests/functional`). Tests that need
a database start a real PostgreSQL in Docker through Testcontainers
([ADR 0033](docs/adr/0033-test-database-testcontainers.md)). Every run writes LCOV coverage for SonarQube Cloud.

### Playwright, axe-core and Lighthouse CI

`tools-test-e2e` provides Playwright for **end-to-end** tests against built, deployed output, plus
`checkA11y` (axe-core) and re-exported Playwright types. One axe-core version serves all three test
levels. It also starts a throwaway PostgreSQL for a suite (`with-postgres`), a scripted stand-in for the model
(`fake-ollama`), and Lighthouse CI's lab gate on the host and chat pages (`e2e-lhci`).

### Zod

Validates untrusted data at boundaries: the registry document in `federation-core`, the contracts the browser and the
services share (`runtime-agnostic-*`), and the model's presentation plan in `platform-chat-app`.

### PostgreSQL 17, pg and Drizzle

PostgreSQL is the platform database ([ADR 0031](docs/adr/0031-postgresql.md)): one database per tenant, one schema
per domain (`iam`, `fin`, `chat`, plus `sys`), roles and row-level security. Each domain's schema is one TypeScript
module written with Drizzle ORM's schema builder; `tools-schema` runs drizzle-kit to generate forward-only SQL
migrations from it, and the migration job applies them ([ADR 0035](docs/adr/0035-schema-as-code.md)). Queries run
through `pg` behind `platform-shared-postgres`, which accepts only query objects built from the schema, never raw SQL
text.

### AI providers and MCP

The chat service calls one `ModelClient` interface. `platform-shared-ai` picks the provider
(`AI_PROVIDER`), then one of the models that provider lists (`AI_MODEL`), from the registry in
`platform-shared-ai-providers`: Ollama locally (the e2e suites use its scripted stand-in), Amazon Bedrock (through
the AWS SDK's Converse API), and the Claude API (through `@anthropic-ai/sdk`), the demo's provider while Bedrock's
quotas are zero ([ADR 0088](docs/adr/0088-ai-library-providers-and-models.md)). No app calls a model provider
directly. The chat service reaches its data through the MCP SDK (`@modelcontextprotocol/sdk`): its MCP client calls
the data service's MCP server over Streamable HTTP, each request signed with an HMAC internal context
([ADR 0077](docs/adr/0077-signed-internal-context-between-services.md)). Answers stream to the page as A2UI messages
over server-sent events ([ADR 0075](docs/adr/0075-chat-turns-stream-as-server-sent-events.md)).

### AWS CDK and the AWS services

`tools-infra` defines the demo environment as AWS CDK stacks in TypeScript (`aws-cdk-lib` 2), checked by unit tests on
the synthesized template with no AWS access ([ADR 0062](docs/adr/0062-aws-demo-hosting.md)). The stack uses
CloudFront and S3 (web apps and registry), Lambda (the chat, data and migration services), RDS PostgreSQL 17, Amazon
Cognito (sign-in, [ADR 0091](docs/adr/0091-demo-domain-and-cognito-sign-in.md)), AWS Secrets Manager (secrets,
[ADR 0089](docs/adr/0089-secrets-off-the-file-system.md)), SSM Parameter Store (live settings such as the daily
model-call cap, [ADR 0094](docs/adr/0094-live-settings-through-a-parameter-source.md)), X-Ray and CloudWatch
(traces and logs), and AWS Budgets (the cost alarm). The chat service checks Cognito's tokens with `aws-jwt-verify`.

### OpenTelemetry

Manual spans through the OpenTelemetry API and trace SDK (`platform-shared-tracing`), with no auto-instrumentation and
no collector: a SigV4-signed OTLP exporter sends them to X-Ray (`platform-shared-telemetry`), and the browser's
spans and Web Vitals (`web-vitals`) go through the chat service's same-origin relay
([ADR 0063](docs/adr/0063-tracing-manual-spans-and-browser-relay.md)). Every log line carries the trace ID.

### GitHub Actions, SonarQube Cloud, Greptile and gitleaks

`ci.yml` runs the affected checks, the end-to-end suites and SonarQube Cloud's analysis, and reports one required
`verify` status; `deploy.yml` deploys the CDK stacks and the web apps on every push to `main` through a short-lived
GitHub OIDC role, then runs a smoke test against the live site
([ADR 0065](docs/adr/0065-github-actions-ci-and-cd.md), [ADR 0084](docs/adr/0084-split-ci-sonar-gate-and-verified-merges.md)).
Greptile reviews each pull request; gitleaks scans the staged changes for secrets before each commit, and `ci.yml`
scans the branch's commits again.

### Bitwarden Secrets Manager

Each developer's local secrets and the review tools' API keys are in their own Bitwarden projects, reached through
`bws` and never written to a file ([developer setup](docs/walkthrough/developer-setup.md#3-developer-credentials-bitwarden)).

## Tooling projects

Every capability a project needs (lint, build, test, tokens, deploy) comes from a tool project's bin;
projects never depend on `eslint`, `vite`, `vitest`, or `playwright` directly. Tool code never ships
in an application's runtime output.

| Tool | Bin(s) | Docs |
|---|---|---|
| `tools-lint` | `eslint`, `eslint-typed`; the `knip` target | [docs/tooling](docs/tooling/README.md#tools-lint) |
| `tools-build` | `build web`, `build node`, `build package`, `check-package` | [README](tools/build/README.md) |
| `tools-design-tokens` | `design-tokens` | [README](tools/design-tokens/README.md) |
| `tools-schema` | `schema sync`, `schema add-sql` (a domain's migrations from its schema) | [README](tools/schema/README.md) |
| `tools-deploy` | `publish`, `release`, `publish-s3`, `release-s3`, `serve-cdn`, `publish-package` | [README](tools/deploy/README.md) |
| `tools-test-common` | (shared browser and axe helpers) | [docs/tooling](docs/tooling/README.md#tools-test-common) |
| `tools-test-isolated` | `vitest` | [docs/tooling](docs/tooling/README.md#tools-test-isolated) |
| `tools-test-e2e` | `playwright`, `serve-static`, `e2e-fixtures`, `e2e-deploy`, `e2e-lhci`, `with-postgres`, `fake-ollama` | [docs/tooling](docs/tooling/README.md#tools-test-e2e) |
| `tools-observability` | (test helpers: span capture, in-memory exporter, log-line capture) | [README](tools/observability/README.md) |
| `tools-infra` | the AWS CDK app; `aws-check`, `invoke-migrate`, `provision-demo-users`, `verify-guardrails`, `ci-base`, `verified-pr`, `stack-policy`; tests for the pre-commit hook and the workflows | [README](tools/infra/README.md) |
| `tools-review` | `review` (plan critique and PR review checks) | [README](tools/review/README.md) |
| `tools-secrets` | `seed-local-secrets` (tooling keys read from Bitwarden; the local project seeded once) | [README](tools/secrets/README.md) |
| `tools-login` | `login-check` (each account a command needs is signed in, before it runs) | [README](tools/login/README.md) |
| `tools-workspace-generators` | Nx generators `create-web-app`, `create-platform-app`, `create-library`, `create-package`, `create-tooling-project` | [README](tools/workspace/generators/README.md) |

Overview: [docs/tooling/README.md](docs/tooling/README.md).

## Testing

| Level | Runner | Runs in | Where | Target |
|---|---|---|---|---|
| unit | Vitest | Node (jsdom by opt-in) | `src/**/tests/*.unit.ts` | `unit` |
| functional | Vitest browser mode | Chromium | `tests/functional/` | `functional` |
| end to end | Playwright | Chromium, against deployed output | `tests/e2e/` or an `<name>-e2e` project | `e2e` |

New behavior ships with tests and bug fixes with a regression test. End-to-end suites follow the
CI shape **build → deploy → test**: Nx builds the apps, a deploy step publishes them to a test CDN,
and Playwright only serves and tests. Reports go to `dist/reports/{projectRoot}/{unit|functional|e2e}/`.

Tests that touch data run on a real PostgreSQL (Testcontainers, `with-postgres`). Agent turns run against a scripted
model (`fake-ollama`); a recorded eval set checks each turn's tools, plan and figures, and red-team suites attack both
services with a compromised model, injected text and forged calls
([ADR 0078](docs/adr/0078-shape-only-replies-red-team-and-eval-set.md)). Tests of the shared, domain-free layers run
on data generated from each contract's own schema.

Details: [docs/testing/strategy.md](docs/testing/strategy.md).

## AI-assisted workflow

```mermaid
flowchart LR
  S[/speckit-specify/] --> C[/speckit-clarify/] --> P[/speckit-plan/] --> T[/speckit-tasks/]
  T --> M["milestone start<br/>(issue + branch)"] --> I["/speckit-implement<br/>one phase"]
  I --> A{{plan approved?}} -->|yes| E[edit + verify] --> F["milestone finish<br/>(commit, PR)"] --> G["merge<br/>(explicit)"]
```

- **Spec Kit** turns a feature description into `spec.md`, `plan.md`, `research.md`, contracts, and a
phased `tasks.md` under `specs/NNN-*`, checked against the project constitution
(`.specify/memory/constitution.md`). Gemini (in Antigravity) writes each spec; Claude Code plans and implements its
phases ([ADR 0060](docs/adr/0060-one-spec-workflow.md)).
- `AGENTS.md` is the operating contract for every agent (Claude Code reads it through `CLAUDE.md`):
no edits without an approved plan, stop on any failing target, a fixed definition of done, and
hard limits (no history rewrites, no secrets, no new dependencies without approval). The owner approves a plan file
with an `approve <code>` line, and a hook refuses any edit or commit the approval does not cover
([ADR 0072](docs/adr/0072-owner-approval-records.md)).
- **Reviews across models**: Grok, Gemini and a blind Claude critique each spec before its phases start; Gemini reviews
each phase plan through an exchange of watched turn files; Greptile reviews each pull request, and SonarQube Cloud's
quality gate is part of the required status ([ADR 0022](docs/adr/0022-cross-family-ai-review.md),
[ADR 0059](docs/adr/0059-agent-exchange-through-watched-files.md)).
- **Hooks**: both agents run the same guard scripts from `.agents/hooks/` (deny list, open gates, approvals, the login
check, hand-offs), tracked in git and tested in both agents' formats
([ADR 0058](docs/adr/0058-repo-agent-settings-tracked.md)).
- **Milestone workflow**: one GitHub issue and one commit per spec phase in the spec's milestone, one branch and one
squash-merged pull request per spec, and one issue branch and pull request for any other change; every change to
tracked files is tied to an issue.
- **Context tools**: the Nx MCP server for project-level questions and graphify (a knowledge graph of
the code) for code-level questions.

Details: [docs/ai-workflow/README.md](docs/ai-workflow/README.md).

## Getting started

Prerequisites: Node 22.23.4 or later, pnpm 12.10.1 (pinned in `package.json`), Docker, gitleaks 8.30.1 and `jq`; the
full list, with what each is for: [developer setup](docs/walkthrough/developer-setup.md#1-prerequisites).

```bash
pnpm install                                            # also turns on the pre-commit hook in .githooks/
pnpm nx run tools-test-common:install-browsers          # Chromium for functional and e2e tests

pnpm nx affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache
```

The checks need no secrets: the tests generate theirs in memory. Credentials, the local database and services, the
end-to-end suites, the AI workflow and AWS access: [docs/walkthrough/developer-setup.md](docs/walkthrough/developer-setup.md).
Run the site locally: see [host-app's README](apps/web/ui/host/app/README.md#run-locally).

### Developer credentials (Bitwarden)

Moved to the developer setup:
[Developer credentials (Bitwarden)](docs/walkthrough/developer-setup.md#3-developer-credentials-bitwarden). Every
credential a developer holds, and where it lives: [docs/tooling/developer-credentials.md](docs/tooling/developer-credentials.md).

## Status and roadmap

| Spec | Title | Delivered | Merged in |
|---|---|---|---|
| 001 | Tooling project generator | `tools-workspace-generators`: scaffold a tooling project | direct commits, before pull requests |
| 002 | Finish tools-test-unit | `tools-test-isolated` (unit) | direct commits |
| 003 | Isolated test tooling (unit + functional) | `tools-test-isolated` (unit, functional) | direct commits |
| 004 | Finish tools-test-e2e | `tools-test-e2e` | direct commits |
| 005 | Finish tools-build | `tools-build`: web micro-frontends and Node processes | direct commits |
| 006 | Design system library | `design-system` and `tools-design-tokens` | direct commits |
| 007 | Host and registry | `host-app`, `federation-core`, `tools-deploy`: host and registry | phases 1-2 direct; [#22](https://github.com/jbarker4682/capstone/pull/22), [#25](https://github.com/jbarker4682/capstone/pull/25) to [#29](https://github.com/jbarker4682/capstone/pull/29) |
| 008 | AI review agents | `tools-review`: cross-family AI review of plans (Grok and Gemini, through their APIs) and pull requests (Greptile) | [#43](https://github.com/jbarker4682/capstone/pull/43) |
| 009 | Workspace generators for apps, libs, and packages | generators for web apps, platform apps, libraries, and packages; module boundaries; package build, checks, and dry-run release | [#72](https://github.com/jbarker4682/capstone/pull/72) |
| 010 | PostgreSQL data platform | `platform-shared-postgres` (pool, queries, transactions, migrations), tested on a real PostgreSQL through Testcontainers | [#82](https://github.com/jbarker4682/capstone/pull/82) |
| 011 | Data foundations for the agent | one database per tenant with least-privilege logins and the migration job, schema as code (`tools-schema`), row-level security and change history, metadata-driven data access, the audit export | [#149](https://github.com/jbarker4682/capstone/pull/149) |
| 012 | Agent chat on MCP | the chat service and its agent loop, the MCP data service, A2UI answers over SSE, forms, history, the eval set and red-team suites | [#250](https://github.com/jbarker4682/capstone/pull/250) |
| 013 | GitHub Actions CI and AWS demo deployment | the CI gate, the CDK stacks, deploys through OIDC, tracing to X-Ray, the cost ceiling | [#181](https://github.com/jbarker4682/capstone/pull/181) |
| 014 | Demo login with persona users | Cognito sign-in as three persona users, the one AI library with the Claude API, secrets off the file system, design-system options | [#321](https://github.com/jbarker4682/capstone/pull/321) |
| Batch 0 | Demo blockers ([#262](https://github.com/jbarker4682/capstone/issues/262)), in progress | demo hardening, with the daily model-call cap and the on-demand data reset ([#164](https://github.com/jbarker4682/capstone/issues/164)), done; docs by competency ([#111](https://github.com/jbarker4682/capstone/issues/111)), in progress | on its branch |

What is not built, and what comes next: [docs/limitations-and-roadmap.md](docs/limitations-and-roadmap.md).

## Terms

- **Competency, competency register, executive view, C4 model, ADR, Nx, affected, pnpm, catalog (pnpm), Module
  Federation, micro-frontend, host app, registry (`registry.json`), design token, Terrazzo, design-system option,
  contrast pair, DTCG, ESLint, knip, type-aware rules, LCOV, code coverage, Testcontainers, Lighthouse CI, E2e test,
  fake-ollama, eval set, red-team suite, A2UI, SSE, MCP, Streamable HTTP, signed internal context, HMAC, agent loop,
  `ModelClient`, AI library, provider adapter, Claude API, Amazon Bedrock, Converse API, Ollama, RLS, tenant, persona,
  migration, migration job, schema-sync, CDK, synth, CloudFront, S3, Lambda, RDS, Cognito, Managed Login v2, VPC,
  AWS Secrets Manager, SSM Parameter Store, live setting, daily model-call cap, X-Ray, CloudWatch, OpenTelemetry,
  OTLP, span, trace, trace ID, trace relay, CWV (Core Web Vitals), SigV4, OIDC, PR gate, smoke test, SonarQube Cloud,
  quality gate, Spec Kit, critique, consult, exchange, turn file, plan file, approval code, approve line, agent
  hook, gate, hand-off, milestone workflow, skill, secret source, Bitwarden / `bws`, gitleaks, Git hook (pre-commit),
  pluggable by injection (injection rule), option registry, composition module:** see the
  [glossary](docs/glossary.md).
- **jq:** a command-line JSON processor.
- **Greptile:** an AI code reviewer that comments on each pull request through its GitHub app.
- **CI/CD:** continuous integration (every change checked automatically) and continuous delivery (every merge
  deployed automatically).
- **ESM:** JavaScript's standard module format (`import` and `export`).
- **jsdom:** a browser-like page environment that runs inside Node, for unit tests of UI code.
- **ARIA, jsx-a11y:** the web standard that tells assistive technology what a page element is and does, and the lint
  rules that check JSX for accessibility mistakes.
- **WCAG 2.2 AA:** the Web Content Accessibility Guidelines, version 2.2, level AA, the accessibility standard the
  site meets.
- **Import maps:** a browser feature that maps module names to URLs, the alternative Module Federation was chosen
  over.
- **Constitution (Spec Kit):** the project's standing principles in `.specify/memory/constitution.md`, which every
  spec and plan is checked against.
- **MIT:** a permissive open-source license.
- **12-1:** the register's status for an item that must be live in the demo by 2026-12-01.
- **Walking skeleton:** the thinnest version of the whole system, deployed end to end early; features fill in after.
- **Drizzle ORM, drizzle-kit:** a TypeScript library for describing database tables and building queries, and its
  tool that writes SQL migrations from those table descriptions.
- **pg:** the PostgreSQL client library for Node.js.
- **React Aria Components:** Adobe's library of accessible, unstyled React components.
- **TanStack Router:** a typed router for React apps.
- **Vite, Rolldown, Oxc:** the build tool, its bundler, and its TypeScript and JSX compiler.
- **Vitest, Playwright, axe-core:** the unit and functional test runner, the browser automation and end-to-end test
  runner, and the accessibility rule engine.
- **Zod:** a TypeScript library that checks data against a declared shape at run time.
- **MCP SDK:** the official TypeScript library for MCP clients and servers.
- **`aws-jwt-verify`:** AWS's library that checks a Cognito token's signature and claims.
- **AWS Budgets:** AWS's spending limits, which email an alarm when spending passes a set amount.
- **GitHub Actions:** GitHub's CI service, which runs the workflows in `.github/workflows/`.
- **Antigravity:** Google's agent-based editor, in which Gemini works on this repository.
- **graphify:** a tool that builds a searchable knowledge graph of the code; agents query it before reading files.
- **Squash-merged pull request:** a pull request whose commits land on `main` as one commit.

## License

All rights reserved; see [LICENSE](LICENSE).
