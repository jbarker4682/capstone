---
audience: executive, reviewer
competencies: all
---

# Competency register

What the capstone demonstrates, where, and how far along it is. Each row names the project(s) that own it and
the architecture element it sits in (the containers in the overview diagram below). A project README lists its own
rows under "Competencies", split into Implemented and Planned, and links back here.

Status: **Built** (merged on `main`) · **12-1** (must be live in the demo by 2026-12-01) · **Later** (documented in
known limitations and roadmap, built after 12-1).

How these map to the signals Staff and Principal roles screen for: [industry-alignment.md](industry-alignment.md).

## Terms
- **C4 container level**: an architecture diagram style where each box is something deployed or run.
- **Walking skeleton**: the thinnest version of the whole system, deployed end to end early; features fill in after.
- **AWS**: Amazon's cloud. **S3**: its file storage. **CloudFront**: its CDN (servers worldwide that cache and serve
  files close to the user). **Lambda**: runs our code per request with no server to manage. **RDS**: AWS-managed
  PostgreSQL. **Cognito**: AWS's managed login. **Bedrock**: AWS's hosted AI models behind one API. **X-Ray /
  CloudWatch**: AWS's trace viewer / logs, metrics and alarms. **IAM**: AWS permissions. **AWS Budgets alarm**: an
  email when spending passes a set amount.
- **CDK** (AWS Cloud Development Kit): the cloud setup written in TypeScript and applied through CloudFormation
  (infrastructure as code). **OIDC**: GitHub Actions gets short-lived AWS credentials per run, so no key is stored.
- **OpenTelemetry (OTel)**: the open standard for traces (one request's path), spans (its steps) and their trace ID.
- **Core Web Vitals**: Google's page-experience measures (LCP load, INP responsiveness, CLS layout shift); field data
  from real browsers, lab data from Lighthouse.
- **Nx Cloud**: Nx's hosted remote cache (build and test results shared between machines).
- **Micro-frontends, module federation**: separately built and deployed web apps loaded into one host at runtime.
- **RLS** (row-level security): PostgreSQL rules limiting each user to their own rows.
- **MCP** (Model Context Protocol): the standard way a model calls tools. **A2UI**: the format in which the model
  describes UI for our page to render. **SSE**: the server streams a reply in pieces over one response.
  **Presentation plan, catalog, heartbeat, tool call, signed internal context, replay, stale (answer), Refresh, row
  selection details, read-only pool, login, soft delete, token bucket, rate-limit key, failure fields, compromised
  model, indirect prompt injection, trajectory, recorded fixture, Converse API, structured output, adaptive thinking,
  inference profile, attribute allowlist, `session.id`, Web Vitals event, `traceparent`, SigV4, Lambda Function URL,
  interface VPC endpoint, synth, SSM Parameter Store, unit of work, action (unit of work), group role, orchestrator,
  action metadata, action rule, published action, turn event, form state, shape-only reply, catalog registry,
  composition point, message descriptor, generated fixture, landmark, result placeholder, secrets folder, Streamable
  HTTP, `ModelClient`, fake-ollama, prompt injection, `gen_ai` attributes, ESLint, cyclomatic complexity, type-aware
  rules, project service, suppressions file, code coverage, LCOV**: see [glossary.md](glossary.md).
  **Writer group**: the one group role a table's grants allow to insert; an action runs under it.
  **`gen_ai` span**: an OpenTelemetry span for one model call, with the generative-AI attributes (operation,
  provider, model, token counts), never prompt or reply text. **Synthesized, not deployed**: written in CDK and
  turned into a template that the unit tests check, but not yet applied to the AWS account.
  **`TABLE_ROW_LIMIT`**: the most rows one data query returns to the chat (200 by default).
- **SBOM** (software bill of materials): the list of every library an app ships, with versions and licenses.
- **Eval set**: questions with known answers, scored on every change. **Red-team suite**: automated attack prompts.
- **E2e (end-to-end) test**: a test that runs the built apps and services and drives them from outside, as a user or
  caller does. **Ollama**: runs AI models on the developer's own machine.
- **ADR**: architecture decision record, in `docs/adr/`.

## Architecture overview (C4 container level, draft)

Solid = built and, inside AWS, proven live (T030 and the first deploy runs, 2026-11-13); thick = built and in the
synthesized CDK stack (spec 012 Phase 7), deployed when spec 012 merges; dashed = planned for 12-1. The AWS part
shows the stack as synthesized: the chat API and the data-mcp service inside the VPC. Bedrock is off by default: the
chat function gets `bedrock:InvokeModel` only from a synth with `-c bedrockEnabled=true` (a CDK context flag), so a
deploy opens no paid model turns before the spend cap (#164) and login (#93) land; local runs and the e2e suites use
the Ollama adapter. Each box drills down to its project README; the AWS decisions are ADRs
[0062](adr/0062-aws-demo-hosting.md) to [0065](adr/0065-github-actions-ci-and-cd.md) and
[0068](adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md).

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/d2928fec-6b0d-4bee-9b7a-344057a18eb1/version/v0.1/edit)

```mermaid
flowchart LR
  user([Demo user, browser])
  subgraph web[Web front end]
    host[host-app<br/>shell, routing, registry,<br/>Web Vitals]
    chatui[chat-app remote<br/>chat-page]
    ds[design-system]
  end
  subgraph aws[AWS us-east-1, defined in CDK by tools-infra]
    cdn[(CloudFront + S3 via OAC<br/>web bundles, registry.json)]
    cognito[Cognito<br/>demo users]
    ssm[(SSM Parameter Store<br/>database passwords,<br/>context secret)]
    oidcrole[GitHub OIDC deploy role<br/>stack policy, termination protection]
    subgraph vpc[VPC, IPv6 egress only]
      chatapi[platform-chat-app on Lambda<br/>behind OAC: health, trace relay,<br/>chat API, agent host]
      datamcp[platform-data-mcp-app on Lambda<br/>read-only MCP data tools,<br/>AWS_IAM Function URL]
      migrate[platform-db-migrate-app<br/>on Lambda: install, migrate, seed]
      pg[(RDS PostgreSQL 17<br/>iam, fin, chat, sys schemas<br/>roles + RLS)]
      brep[interface endpoint<br/>bedrock-runtime, one zone]
      xrep[interface endpoint<br/>xray, one zone]
    end
    bedrock[Amazon Bedrock<br/>Claude Haiku 5.5<br/>off by default: bedrockEnabled]
    xray[X-Ray and CloudWatch<br/>Transaction Search, logs]
  end
  ollama[Ollama<br/>local runs and e2e]
  audit[platform-audit-app<br/>audit export]
  subgraph delivery[Delivery]
    ci[GitHub Actions<br/>ci.yml verify; deploy.yml via OIDC]
    tools[tools/*<br/>build, lint, test, schema, deploy, infra]
  end
  devflow[AI dev workflow<br/>Spec Kit, critique, consult, Greptile, login check]

  user --> cdn
  cdn --> host
  host --> chatui
  chatui --> ds
  host -.-> cognito
  host ==>|Web Vitals spans,<br/>same-origin /api/chat/traces| chatapi
  chatui ==>|same-origin /api/chat via CloudFront:<br/>POST /turns as SSE of A2UI, POST /actions| chatapi
  chatapi ==> brep
  brep ==>|inference profile| bedrock
  chatapi -->|local runs: MODEL_PROVIDER=ollama| ollama
  chatapi ==>|logins chat_wrtr_lgn, chat_fin_orc_lgn,<br/>fin_rdr_lgn read-only| pg
  chatapi ==>|MCP over Streamable HTTP,<br/>signed internal context;<br/>SigV4, service lambda| datamcp
  datamcp ==>|fin_rdr_lgn, read-only| pg
  chatapi ==>|IPv6, by name| ssm
  datamcp ==>|IPv6, by name| ssm
  chatapi ==>|spans| xrep
  datamcp ==>|spans| xrep
  xrep ==> xray
  migrate -->|IPv6| ssm
  migrate --> pg
  migrate -->|logs, active tracing| xray
  audit --> pg
  ci --> tools
  ci -->|deploy.yml through OIDC| oidcrole
  oidcrole -->|CDK deploy, release| cdn
  devflow --> ci
```

## 1. System design and architecture

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Micro-frontends with module federation, one contract | Built | host-app, federation-core, tools-build | Web | ADR 0015, 0017 |
| Immutable releases behind a registry pointer | Built | tools-deploy, host-app | CDN + registry | ADR 0018 |
| Database per tenant, one schema per domain, dependencies point to iam | Built | platform-shared-iam-data, platform-shared-fin-data, platform-shared-chat-data | Tenant database | ADR 0036, 0037, 0073 (each domain grants its own reads of iam) |
| Enforced module boundaries and layers | Built | tools-lint, tools-workspace-generators | All | ADR 0025, 0026 |
| Decisions recorded as ADRs | Built | docs/adr | All | 80 ADRs (0001-0080) |
| Complexity limits in lint and type-aware rules in typecheck, on production and tooling code | Built | tools-lint, tools-workspace-generators | All | ADR 0080; #255 commit 1 (on its issue branch until the PR merges): complexity 15, nesting depth 3, 4 parameters and 3 nested callbacks in `lint`; typescript-eslint's type-aware rules through the project service inside every project's `typecheck`, tests excluded from both; the findings that existed then (54 of each) recorded in suppressions files, fixed under #258 (Later) |
| Unused files, exports and dependencies found on every CI run (knip) | Built | tools-lint | All | ADR 0080; #255 commit 3 (on its issue branch until the PR merges): `tools-lint:knip` over the whole workspace in `ci.yml`'s `verify`, never cached; `knip.json` tells knip how our projects start (tools-* bring Vitest, ESLint and Playwright; fixtures are their parent's code); the findings that existed then (7 unused dependencies, 144 unused exports and 150 unused types in 116 files, 1 duplicate export, 1 catalog reference outside the catalog) recorded and fixed under #258 (Later) |
| Third-party frameworks behind one entry-point library each; tooling only through tools projects | Built | platform-shared-tracing, tools-observability | All | spec 013 phase 2 plan (04-claude.md) |
| Agent host with MCP tools over deterministic operations | 12-1 | platform-chat-app, platform-data-mcp-app, platform-shared-fin-data, tools-infra, platform-data-mcp-e2e, platform-chat-e2e | Platform | ADR 0041, spec 012; Phase 3 (#216): the two-phase agent loop behind `POST /turns` and the three read-only MCP tools, on the spec branch; Phase 7 (#221): the data-mcp service as its own Lambda behind an `AWS_IAM` Function URL that only the chat Lambda may call (SigV4, service `lambda`), both in the VPC; synthesized and unit-tested in CDK, not yet deployed (ADR 0068); Phase 8 (#246, on the spec branch): `platform-data-mcp-e2e` calls the built data service from outside (stateless Streamable HTTP, exactly the three read tools, SQL in a filter read as a value) and `platform-chat-e2e` runs a turn through it on a fresh tenant database; the signed context: ADR 0077; left: the deploy, then a turn through the data-mcp Lambda on AWS, which needs Bedrock (AI systems, the Bedrock row) |
| Single architecture overview, drilling down per project | 12-1 | docs/architecture | All | this file, #111 |
| Domain metadata handed in at one composition point | Built | platform-chat-app, runtime-agnostic-chat-contracts, runtime-agnostic-shared-data-contracts, chat-page | Platform, Web | ADR 0069, 0074; spec 012 Phase 4a (#222, merged into the spec branch): the chat service's `cli.ts` is the only chat module that names `fin`; it hands the routes, the agent loop and the surface builder `finDatasets`, `publishedActions(finDatasets)`, `recordHistory` and `changesSince`; the contracts and the page name no domain, and their tests run on generated data |
| Agnostic layers outside the Form path | Later | platform-data-mcp-app, platform-shared-fin-data, platform-shared-postgres, design-system | Platform | #241: the data service's datasets handed in by its `main.ts`, the query engine moved out of `platform-shared-fin-data`, and those projects' tests on generated data |

## 2. Frontend

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| React host with TanStack Router, failure and loading states | Built | host-app | Web | ADR 0019, spec 007 |
| Design system with tokens (Terrazzo) | Built | design-system, tools-design-tokens | Web | ADR 0016 |
| Accessibility, WCAG 2.2 AA checked in tests (axe) | Built | design-system, tools-test-e2e, chat-e2e | Web | ADR 0010; spec 012 Phase 8 (#246, on the spec branch): `chat-e2e` checks every chat journey step on the real stack; a conversation of two answers repeated landmark names, so a `Card` is now an `article` and the `Table` pager and details panel named groups |
| Generic results rendering (presentational table) | Built | design-system, chat-page | Web | ADR 0042; spec 012 Phase 3 (#216): `Table` reports sort, filter and page changes, and `chat-page` sorts, filters and pages the rows in the browser; Phase 5 (#218): `Table` row selection with a details panel beside the table that wraps under it on a narrow screen |
| A2UI messages rendered in chat, streamed over SSE | 12-1 | chat-page, chat-app, platform-chat-app, runtime-agnostic-chat-contracts, chat-e2e | Web | spec 012, ADR 0075; Phase 3 (#216): the service builds and checks the messages, the page renders `DataTable` and `Card` through the catalog only; Phase 4 (#217): the page renders a metadata-driven `Form`, and an action's `updateDataModel` reply updates the answer's table and card in place (live sync); Phase 8 (#246, on the spec branch): `chat-e2e` asks through the host on the real stack, and the streamed table and card agree on figures read from the database; left: the deploy, then a turn streamed through CloudFront on AWS, which needs Bedrock (AI systems, the Bedrock row) |
| Chat catalog registry | Built | runtime-agnostic-chat-contracts, platform-chat-app, chat-page | Platform, Web | ADR 0074; spec 012 Phase 4a (#222, merged into the spec branch): `chatCatalog`, one entry per component (its schema, what it shows, its state, its description), with each entry's parts found by schema identity; the service's builder registry and the page's view registry each have one function per entry, typed so an entry without one fails to compile, and no code checks a component name; the plan prompt's component lines come from the entries' descriptions |
| Generic metadata-driven Form | Built | chat-page, runtime-agnostic-chat-contracts, platform-chat-app | Web | ADR 0069; spec 012 Phase 4a (#222, merged into the spec branch): one `FormView` for any published action: controls from column metadata, the shared field and rule checks before sending, the service's refusals on their fields, default Submit and Cancel labels that props or messages override, a confirm before discarding a changed Form, a sent or cancelled Form shown read-only, and a `409` notice when it was already completed; tested in real Chromium on generated actions; Phase 8 (#246, on the spec branch): `chat-e2e` submits, cancels, reopens and meets an already completed Form on the real stack |
| User-facing text as message descriptors | Built | runtime-agnostic-shared-data-contracts, runtime-agnostic-chat-contracts, platform-shared-iam-data, platform-chat-app, chat-page | Platform, Web | ADR 0074; spec 012 Phase 4a (#222, merged into the spec branch): labels and refusals cross layers as `{ id, values, defaultMessage }`, never as English text; each module exports its keys and `en-US` messages; the page formats them with a `formatMessage` stand-in of react-intl's shape, and an app overrides any of them by spread |
| Internationalization | Later | chat-page, runtime-agnostic-chat-contracts, runtime-agnostic-shared-data-contracts | Web | #239: formatjs's `formatMessage` in place of the stand-in, and locales |
| A2UI views in a shared web UI library | Later | chat-page | Web | #240: only if a second app needs them |
| Storybook | Later | design-system | Web | #11 |
| Content Security Policy | Later | host-app | Web | #115 stretch |

## 3. Backend and API

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Node HTTP service with health check and typed config | Built | platform-chat-app | Platform | README |
| Shared validated contracts (zod) across browser and server | Built | runtime-agnostic-chat-contracts, runtime-agnostic-shared-data-contracts | Platform, Web | spec 011 |
| Chat API with SSE streaming | 12-1 | platform-chat-app, platform-chat-e2e | Platform | spec 012, ADR 0075; Phase 3 (#216): `POST /turns` with progress events, a heartbeat, and one answer or error event after the turn commits; Phase 8 (#246, on the spec branch): `platform-chat-e2e` streams a turn from the built service through the real data service and database; left: the deploy, then a turn streamed by the chat Lambda's response stream on AWS, which needs Bedrock (AI systems, the Bedrock row) |
| Rate limiting (token bucket on the trace relay) | Built | platform-chat-app | Platform | spec 013 |
| Rate limiting for the chat routes | Built | platform-chat-app, platform-chat-e2e | Platform | spec 012 FR-038; Phase 6 (#219): one `rateLimited` wrapper on `POST /turns`, `/actions`, `/turns/:id/refresh` and `/traces`, a bucket per route per acting owner, sized by `RATE_LIMIT_BURST` and `RATE_LIMIT_PER_MINUTE`, refusing with `429` before the body is read; Phase 8 (#246, on the spec branch): `platform-chat-e2e` gets the `429` from a built service of its own |
| Failed data commands logged with the request's trace, never values | Built | platform-chat-app, platform-data-mcp-app, platform-shared-iam-data, platform-shared-fin-data | Platform | spec 012 FR-020; Phase 6 (#219): `failureFields` gives the class, code and constraint only; each service's catch logs them with the trace the request wrote its rows with; #222: `failureFields` moved to `platform-shared-iam-data`, which `platform-shared-fin-data` re-exports for the data service until #241 |
| Idempotency keys, OpenAPI from zod | Later | platform-chat-app | Platform | #115 stretch |
| Request lifecycle | Later | platform-chat-app | Platform | #96 |

## 4. Data

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Schema as code, generated and fingerprinted migrations | Built | tools-schema, *-data libraries | Tenant database | ADR 0035, 0046, 0055 |
| Roles and row-level security per user | Built | platform-shared-iam-data, platform-shared-postgres | Tenant database | ADR 0038, 0070 (role names), 0073 (platform groups in platform-shared-postgres); spec 012 Phase 3 (#216): read-only pools (`readOnly`) as a second control for the MCP data service; Phase 5 (#218): the chat service's read-only `fin_rdr_lgn` pool for the stale check and row history |
| Audit trail, identity history, records updated in place | Built | platform-shared-iam-data, platform-audit-app | Tenant database | ADR 0034, 0039, 0056 |
| Atomic writes across domains, each under its own domain's writer group (unit of work) | Built | platform-shared-iam-data, platform-shared-postgres, platform-db-migrate-app, platform-chat-app, tools-infra | Tenant database | ADR 0070; #231 P3: `withUnitOfWork`, actions declared on `table()`, every `*_by_db_role` recording the group a write ran as; P4: the chat and fin orchestrator (`chat_fin_orc_grp`, switch-only memberships, `<tenant>_chat_fin_orc_lgn` with no default role) provisioned by every install, its password file on the chat function, and the privilege boundary proven against PostgreSQL (iam-data and chat-app `unit-of-work.test.ts`, the postgres bootstrap and db-migrate install tests); #222 T041, T043 (merged into the spec branch): `POST /actions` runs a submit's action and its turn event in one unit on the orchestrator login, and the chat service holds no fin writer login |
| Action rules declared once on the schema | Built | runtime-agnostic-shared-data-contracts, platform-shared-iam-data, platform-shared-fin-data, chat-page | Tenant database, Web | ADR 0069; spec 012 Phase 4a (#222, merged into the spec branch): a rule (`maxDate`, bound `today`) declared on an action; the same `checkActionRules` runs in the Form and in the unit of work before any SQL, and generation adds a `<table>_validate` trigger (today in the request's time zone) as the last check; `addExpense`'s date rule is the first |
| Published actions | Built | runtime-agnostic-shared-data-contracts, platform-shared-iam-data, platform-shared-fin-data, platform-chat-app, platform-data-mcp-app | Platform | ADR 0069; spec 012 Phase 4a (#222, merged into the spec branch): `datasetMetadata` lists each dataset's actions (name, kind, field keys, rules) and whether it keeps a history; `describe_datasets` lists them; a plan and `POST /actions` may use only these, and a system-create action never |
| Turn events: an append-only record of what the user did with each Form | Built | platform-shared-chat-data, platform-chat-app | Tenant database | ADR 0067, 0069; spec 012 Phase 4a (#222 T040, merged into the spec branch): `chat.turn_events`, at most one per Form (unique turn and component), written in the submit's unit of work or alone for a cancel, and read back by history and the audit trail |
| Migration job with run history | Built | platform-db-migrate-app | Platform | ADR 0040, 0057 |
| Metadata-driven reads and summaries (any column) | Built | platform-shared-fin-data | Tenant database | ADR 0048 |
| Swappable fuzzy matcher (pg_trgm) | Built | platform-shared-fin-data | Tenant database | ADR 0049 |
| PostgreSQL on Amazon RDS for the demo, migrated by the job inside AWS | Built | platform-db-migrate-app | Tenant database | spec 013 T030 (install and seed through the migration Lambda) |
| Repeatable demo seed and reset, soft-deleting only | Built | platform-db-migrate-app | Tenant database | spec 013 FR-015 |
| Tenant bootstrap and install without a superuser (the RDS master user); TLS settings from the URL | Built | platform-shared-postgres, platform-db-migrate-app | Tenant database | spec 013 FR-014 |
| Backup and restore, pooler, upgrade migrations after go-live | Later | | Tenant database | #92, #120, #121 |
| Retrieval over user text (pgvector) | Later | | Tenant database | #113 |

## 5. Cloud, CI and CD

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Nx monorepo on pnpm, no plugins, tools as projects | Built | tools/* | Delivery | ADR 0002-0005 |
| Only apps are built; outputs in one place | Built | tools-build | Delivery | ADR 0011, 0013, 0014 |
| PR gate: affected lint, typecheck, unit, functional, e2e and Lighthouse, started by hand, reported as a required `verify` commit status | Built | tools-infra, GitHub Actions | Delivery | spec 013 Phases 3-4 (#167, #173), proving run 43370705839 passed; required by the `Require CI on main` ruleset since spec 013's merge (ADR 0065) |
| One `verify` status from split CI jobs, SonarQube Cloud's gate deciding merges and deploys, deploys that skip already-verified files | Built | tools-infra, GitHub Actions | Delivery | ADR 0084; #284 (on its issue branch until the PR merges): `ci.yml` checks, then e2e and sonar side by side, then verify-status; `deploy.yml` skips re-checks for a verified merge; `sonar-main.yml` scans main after each merge |
| Remote build cache in CI (Nx Cloud) | Built | nx.json | Delivery | ADR 0023, 0065: `ci.yml` reads it (read-only token), `deploy.yml` writes it; deploy run 43477875504 got 3 of 7 tasks from the remote cache |
| Publish web host and remotes to CloudFront + S3, same-origin API routing | Built | tools-deploy, host-app, chat-app | CDN + registry | ADR 0062; spec 013 Phases 4-5, T030 (versions A and B live) |
| Infrastructure as code: AWS CDK stacks in TypeScript, checked by synthesized-template assertions, synth with no AWS access | Built | tools-infra | Delivery | ADR 0062, 0064; spec 013 Phase 4, deployed in T030 |
| SonarQube Cloud analysis with every project's coverage, secretless (GitHub OIDC) | Built | tools-infra, GitHub Actions | Delivery | ADR 0080 item 8; #255 commit 4 (on its issue branch until the PR merges): a `sonar` job in `ci.yml` (pull requests into `main`) and in `deploy.yml` (pushes to `main`), the only jobs beside `deploy` with `id-token`, running no project code; every project's LCOV from `dist/reports`; its quality gate decides `verify` and deploys since ADR 0084, with an owner-only skip; entry points, launchers and tool configs left out of coverage (ADR 0085); first real runs with #255's pull request and merge |
| Deploy the CDK stacks from GitHub Actions through OIDC | Built | tools-infra, GitHub Actions | Delivery | ADR 0064, 0065; `deploy.yml` runs on every push to `main`: runs 43466627004 (attempt 3) and 43477875504 passed, smoke test included; the automatic restore has not had to run |
| CI base from the branch's last passing run, else the merge base with main | Built | tools-infra, GitHub Actions | Delivery | ADR 0065; spec 013 Phase 4 |
| Deploy the chat API on Lambda and the migration job to one AWS demo environment | Built | platform-chat-app, platform-db-migrate-app | Platform | ADR 0062; spec 013 T030 |
| Chat in the VPC with Bedrock and X-Ray interface endpoints, a data-mcp Lambda only chat may call, secrets by name and a rotatable context key | 12-1 | tools-infra, platform-chat-app, platform-data-mcp-app, platform-shared-postgres, platform-shared-iam-data, platform-shared-telemetry | Platform | ADR 0068; spec 012 Phase 7 (#221): `CapstoneDemoStack` synthesized and unit-tested, not yet deployed; left: the deploy, from `deploy.yml` after the spec merges, with the owner's steps in `tools/infra/README.md` |
| Rollback by moving the registry pointer | Built | tools-deploy | CDN + registry | ADR 0018, spec 013 T030 (live in 1.19 s) |
| CalVer app releases | Later | | Delivery | #18 comment |
| Installer, tenant-by-tenant rollout, secret rotation | Later | | Platform | #92 |

## 6. Reliability (SRE)

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Health endpoint; host survives failing remotes | Built | platform-chat-app, host-app | Platform, Web | spec 007 |
| Retries and reports in CI | Built | tools-test-common | Delivery | isCI() |
| A flaky task retried once on CI and recorded (annotation, job summary, `verify` text, Vitest flaky list, browser traces) | Built | tools-infra, tools-test-isolated | Delivery | ADR 0065; spec 013 Phase 4, plan.md Complexity Tracking |
| Post-deploy smoke test against the live environment | Built | host-e2e | Delivery | spec 013 Phase 5 (`host-e2e:smoke`, 5/5 live) |
| SLOs, runbooks, load and failure tests | Later | | All | #112 |

## 7. Observability

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Structured logging linked to identity | Built | platform-shared-logging | Platform | ADR 0039 |
| Audit export | Built | platform-audit-app | Platform | spec 011 |
| Manual OpenTelemetry spans (HTTP server, SQL, model) and a SigV4-signed OTLP exporter for X-Ray, no collector | Built | platform-shared-tracing, platform-shared-telemetry, platform-shared-postgres, ollama-lib, platform-chat-app, platform-db-migrate-app | Platform | ADR 0063; spec 013 FR-017 |
| Browser spans relayed through the same-origin chat service (`POST /traces`) | Built | platform-chat-app, platform-shared-telemetry | Platform | ADR 0063; spec 013 contracts 4.3 |
| OpenTelemetry traces from browser to chat API to model and SQL, in X-Ray/CloudWatch | 12-1 | platform-chat-app, platform-data-mcp-app, chat-page, web-shared-telemetry, runtime-agnostic-shared-telemetry-contracts, platform-shared-telemetry, tools-infra | All | ADR 0063, 0068, 0079; spec 013 T030: health and browser spans in Transaction Search; model and SQL spans with spec 012; Phase 3 (#216): the MCP service's spans and rows join the turn's signed trace; Phase 7 (#221): browser turn and action spans with an attribute allowlist, sent through the relay, whose `traceparent` the turn and action requests carry, a `gen_ai` span per Bedrock call, and per-hop trace tests in the chat and data-mcp services; the X-Ray interface endpoint both services export through is synthesized in CDK, not yet deployed, so no such trace has been seen on AWS; left: the deploy, then one browser turn's trace seen in X-Ray, whose model span needs Bedrock (AI systems, the Bedrock row) |
| Trace ID on every log line | Built | platform-shared-logging, platform-shared-tracing | Platform | spec 013 FR-016 |
| SLOs, dashboards, collector, sampling | Later | | All | #50, #112 |

## 8. Security

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Secrets injected as files, never committed | Built | platform-shared-postgres, apps, tools-test-e2e | Platform | ADR 0043; spec 012 Phase 8 (#246, on the spec branch): the e2e suites run the built services on password files and a signing key in `with-postgres`'s per-run secrets folder (`--secret`), with no password in any setting |
| SSM SecureStrings materialized as password files at cold start | Built | platform-shared-postgres, tools-infra | Platform | ADR 0062; spec 013 FR-013; spec 012 Phase 7 (#221): `materializeSsmFiles` reads by name, so the chat and data-mcp roles name exactly their own parameters (ADR 0068); built and unit-tested, used by Lambdas synthesized in CDK, not yet deployed |
| Tenant and user isolation in the database | Built | platform-shared-iam-data | Tenant database | ADR 0038 |
| Secret scanning before commit (gitleaks, staged changes) with an allowlist for content digests | Built | .githooks, tools-infra | Delivery | spec 013 Phase 1 and 3 |
| Secret scanning in CI (the branch's commits); push protection | 12-1 | GitHub Actions | Delivery | #18 comment, spec 013 Phase 3 |
| Least-privilege CI token, pinned actions (asserted by tests) | Built | tools-infra, GitHub Actions | Delivery | ADR 0064, 0065; spec 013 Phase 3; in use since deploy run 43466627004 |
| Login as a predefined demo user (Amazon Cognito) | 12-1 | platform-shared-iam-data, platform-chat-app, host-app | Platform, Web | #93 reduced, #122 |
| Signed internal context; prompt-injection threat model | 12-1 | platform-chat-app, platform-data-mcp-app, platform-shared-iam-data, platform-shared-telemetry, tools-infra, platform-data-mcp-e2e | Platform | spec 012, ADR 0077, 0078; Phase 2: signing and checking in platform-shared-iam-data; Phase 3 (#216): the chat service signs every MCP request and the MCP service checks it; Phase 6 (#219): red-team suites in both services, including unsigned, tampered and expired calls refused before any database use; Phase 7 (#221): the check takes two keys (current, previous) so the secret rotates without a refused request, `tools-infra:init-secrets` creates both SSM slots, and the chat service SigV4-signs its MCP calls (`sigv4Fetch`) for the data-mcp Function URL's `AWS_IAM` auth; synthesized in CDK, not yet deployed (ADR 0068); Phase 8 (#246, on the spec branch): `platform-data-mcp-e2e` signs from the contract alone, and the built data service refuses unsigned, forged and replayed calls; left: the deploy, where the chat Lambda first SigV4-signs a call to the data-mcp Function URL |
| SBOM (software bill of materials) published with each build | Built | GitHub Actions | Delivery | ADR 0065: `deploy.yml` writes a CycloneDX SBOM and uploads it with each run's reports (run 43477875504); attested once the repository is public |
| Dependency vulnerability handling (Dependabot alerts) | 12-1 | | Delivery | #31 |
| Permissions and sharing; SCRAM verifier; CSP | Later | | Platform | #94, #146 |

## 9. Performance and cost

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Shared dependencies through federation; JavaScript-only output | Built | tools-build | Web | ADR 0014, 0017 |
| Task caching (Nx) | Built | nx.json | Delivery | ADR 0012, 0023 |
| Model cost cap for the public demo | 12-1 | platform-chat-app | Platform | spec 012 or 013 |
| AWS cost ceiling (about $50 a month) with a Budgets alarm | Built | tools-infra (`verify-guardrails`) | Delivery | spec 013 T030: monthly budget and $5 anomaly alert checked by `verify-guardrails`; spec 012 Phase 7 (#221): the ceiling raised from $20 to $50 (`BUDGET_CEILING_USD`; the account's monthly budget is $50), about $28.42 fixed ($13.82 for the spec 013 skeleton plus 2 x $7.30 for the two interface endpoints in one zone), the rest for usage, mostly model tokens (ADR 0068) |
| Lighthouse CI lab gate (accessibility 1.0, layout shift) on the host and chat pages | Built | host-e2e, tools-test-e2e | Web, Delivery | spec 013 Phase 3 |
| Core Web Vitals: field data through OTel, lab data from Lighthouse CI in the PR gate | 12-1 | host-app, chat-page, web-shared-telemetry, GitHub Actions | Web, Delivery | spec 013, spec 012, ADR 0079; Phase 7 (#221): the host page records LCP, INP, CLS, FCP and TTFB with `web-vitals` as `browser.web_vital` span events carrying `session.id`, sent through the chat service's trace relay (`web-shared-telemetry`, shared with chat-app as one federation module); left: the deploy, after which field data reaches AWS (none seen there yet) |
| Server-side table paging and virtualization | Later | design-system | Web | #97; in-browser paging of up to `TABLE_ROW_LIMIT` rows came in spec 012 Phase 3 (#216) |

## 10. Testing

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Test tools by execution model (unit, functional, e2e) | Built | tools-test-* | Delivery | ADR 0009, 0029 |
| Real PostgreSQL in tests (Testcontainers) | Built | tools-test-isolated, tools-test-e2e | Delivery | ADR 0033; spec 012 Phase 8 (#246, on the spec branch): `with-postgres` runs repeatable setup steps in order, so each e2e suite installs and seeds a tenant with the migration job from nothing |
| Logging and tracing test tools (span capture, log lines) and an RDS-like admin, all in tools projects | Built | tools-observability, tools-test-isolated | Delivery | spec 013 |
| E2e through the deployed host | Built | host-e2e, chat-e2e | Delivery | ADR 0012; spec 012 Phase 8 (#246, on the spec branch): `chat-e2e` runs the chat journeys through the host against the built chat service, data service and a fresh database ([chat-e2e README](../apps/web/ui/chat/e2e/README.md#how-the-stack-is-built)) |
| Tests for the pre-commit hook (in a temporary git repo) and the CI workflows (parsed YAML) | Built | tools-infra | Delivery | spec 013 Phase 3 |
| Code coverage from every unit and functional run (LCOV) | Built | tools-test-isolated, tools-test-common, tools-lint | Delivery | ADR 0080; #255 commit 2 (on its issue branch until the PR merges): every Vitest run writes `dist/reports/<project>/<kind>/coverage/lcov.info` through `@vitest/coverage-v8`, and the two `node --test` projects through Node's own reporter, each file named from the repo root for SonarQube Cloud; Nx keeps the report folders as cache outputs |
| Every test kind runs in CI | Built | GitHub Actions | Delivery | spec 013: `ci.yml` and `deploy.yml` run the gate from schema sync to e2e (run 43477875504) |
| Scripted fake model for agent turns (text, delays, tool calls) | Built | tools-test-e2e | Delivery | spec 012 T013, Phase 3 (#216): `fake-ollama` scripts both phases of a turn; Phase 8 (#246, on the spec branch): result placeholders (`<result:N>`) bind a scripted plan to the turn's real results |
| Small AI eval set and prompt-injection red-team suite | Built | platform-chat-app, platform-data-mcp-app, chat-e2e | Platform | spec 012, ADR 0078; Phase 6 (#219): the red-team suites (a compromised model against the chat routes; injected writes, cross-owner probes, SQL-injection strings and forged calls against the MCP service); Phase 7 (#221): the eval set, version 1 with six cases, checks each turn's trajectory (tools and arguments), plan and grounded figure, replaying recorded replies from a real local model (qwen3.6:27b, all six passed live) in the functional tests; `evals-live` re-records against a local model; #222: a seventh case, a request to add an expense answered with a `Form` for the published action; Phase 8 (#246, on the spec branch): `chat-e2e:e2e-real` asks the browser questions of a local Ollama on the real stack, by hand, never in CI (passed live on qwen3.6:27b, 2026-11-19) |
| Generated test data from a contract's own schema | Built | tools-test-common, tools-test-isolated, runtime-agnostic-shared-data-contracts, runtime-agnostic-chat-contracts, platform-shared-iam-data, platform-chat-app, chat-page | Delivery | spec 012 Phase 4a (#222, merged into the spec branch): `generate(schema, { seed })` and `randomSource`, seeded, with no new dependency, reading the schema's own Standard Schema; the agnostic layers' tests run on generated datasets, results, actions and domains, never expenses, each seed in the test's name; the contract gaps they found were closed in the contracts; the rest: #241 |

## 11. AI systems

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| AI-assisted engineering: spec-driven, multi-model critique and consult, AI PR review | Built | tools-review, .claude/skills | AI dev workflow | ADR 0006, 0022, 0047, 0051 |
| Both coding agents read SonarQube Cloud through its MCP server, read-only | Built | .mcp.json, .agents/plugins/capstone-sonar | AI dev workflow | ADR 0080 item 9; #255 commit 5 (on its issue branch until the PR merges): Claude Code signs in with OAuth and the read-only scope, Antigravity with a user token in its own plugin's setup dialog, read-only header; no token in a tracked file; both configs validated (`claude mcp get`, `agy plugin validate`), the first read call waits for the owner's sign-in |
| Local model adapter | Built | ollama-lib | Model | README |
| Model decides, deterministic operations run through MCP tools | Built | platform-chat-app, platform-data-mcp-app, platform-shared-fin-data | Platform | ADR 0041; spec 012 Phase 3 (#216): the model picks tools and a presentation plan; the tools run metadata-checked reads, and every figure in an answer comes from a tool result; Phase 4 (#217): writes only on the user path (`POST /actions`, the expense and its change row in one transaction), never as a tool, then the turn's reads replayed over MCP; #222: the write and its turn event in one unit of work on the orchestrator login, and the model reads each result's shape only |
| Shape-only tool replies | Built | platform-data-mcp-app, platform-chat-app, runtime-agnostic-shared-data-contracts | Platform | ADR 0078; spec 012 FR-039, contracts/answer-plan.md; Phase 4a (#222, merged into the spec branch): a read's text, which the model reads, is its `resultShape` (id, kind, dataset, column keys and types, row count, `asOf`), never a row value, so text stored in a row cannot instruct the model; `structuredContent` holds the full result the service renders from; the tools prompt tells the model it sees shapes only, and an eval check fails a re-query for values |
| Amazon Bedrock as a second model provider behind ModelClient; Ollama stays for local runs | 12-1 | ollama-lib, platform-shared-bedrock, runtime-agnostic-shared-model-contracts, platform-chat-app, tools-infra | Model | spec 012, ADR 0076; Phase 2: `ModelClient` with tool calls in runtime-agnostic-shared-model-contracts, implemented by ollama-lib; Phase 7 (#221): the Bedrock adapter (Converse, structured output, adaptive thinking off, a `gen_ai` span per call), chosen in the chat service by `MODEL_PROVIDER=bedrock`; the chat Lambda reaches Bedrock through an interface endpoint on the US inference profile for Claude Haiku 5.5, synthesized in CDK with the invoke grant off by default (`-c bedrockEnabled=true`), not yet deployed; no live Bedrock call yet, since AWS account verification is pending (ADR 0068); left: the deploy and the account's verification, then the first live Bedrock call, with the grant turned on (`-c bedrockEnabled=true`) once the spend cap (#164) and login (#93) land |
| Generated replies versioned under the audit standard | Built | platform-chat-app, platform-shared-chat-data, platform-shared-iam-data, platform-audit-app, platform-db-migrate-app | Platform, Tenant database | spec 012, ADR 0067; Phase 2: the `chat` schema (append-only turn records), migrated by the job and exported by `--conversation`; Phase 3 (#216): `POST /turns` writes each turn, model attempt, tool call and shown result in one transaction; Phase 5 (#218): a reopened answer shows its saved snapshot, and a delete is a soft delete whose change row carries the request's trace |
| Conversation history: reopen a conversation from its URL, a stale-data notice with `Refresh` (the turn's tool calls replayed, no model call), delete after confirmation, a table row's edit history | Built | platform-chat-app, platform-shared-chat-data, runtime-agnostic-chat-contracts, design-system, chat-page, chat-app, chat-e2e | Platform, Web | spec 012 User Story 3; Phase 5 (#218): `GET` and `DELETE /conversations`, `POST /turns/:id/refresh`, `GET /expenses/:ref/history`, and the page's sidebar, Refresh and row history, on the spec branch; #222: the history route is `GET /datasets/:historySource/rows/:ref/history`, for any dataset whose metadata keeps a history, and history shows a Form only after an action, read-only; Phase 8 (#246, on the spec branch): `chat-e2e` reopens conversations, refreshes a stale answer and reads a row's history on the real stack |
| Regenerate a reply from a reviewer's note (first to cut) | Later | platform-chat-app, chat-page | Platform, Web | #249; spec 012 cut it in its Phase 0 critique triage (FR-042) |
| Retrieval (RAG) | Later | | Tenant database | #113 |

## 12. Leadership and process

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Milestones, one issue per change, squash PRs, reviewed merges | Built | tools-review | AI dev workflow | ADR 0021, 0045, 0054 |
| Agent operating contract | Built | AGENTS.md | AI dev workflow | |
| The same guards for every AI agent, tracked in git and tested in both agents' formats | Built | .agents/hooks | AI dev workflow | ADR 0058 |
| Two AI agents review each other through watched turn files; the owner is pushed only for judgment | Built | .agents/exchange | AI dev workflow | ADR 0059, #155 |
| One written spec workflow: Gemini authors specs, Claude Code plans and implements phases, every phase plan reviewed by the other agent | Built | AGENTS.md, docs/ai-workflow, .claude/skills | AI dev workflow | ADR 0060, #161 |
| Agents stop at open gates: a hook refuses edits while a critique round or an exchange waits, a rules card after every context reset, and a checked triage format | Built | .agents/hooks, tools-review, docs/ai-workflow | AI dev workflow | ADR 0066, #176; owner approvals: ADR 0072, 0087 |
| One command shows whether a person or an agent can work on AWS (CLI, sign-in and account, the `aws-mcp` handshake) | Built | tools-infra | AI dev workflow | spec 012 Phase 7 (#221): `pnpm aws:check`, read-only, each failure naming its fix |
| Logins checked before the commands that need them, with an expiry-aware cache per terminal, for both agents | Built | tools-login, .agents/hooks | AI dev workflow | ADR 0086; #288: nine account options behind one composition module, the hook refusing with the fix; where it lives revisited in #296 |
| Docs by competency, kept current per spec | 12-1 | docs, every README | All | #111, this file |
| Demo script, known limitations and roadmap | 12-1 | docs | All | #115 |
