# Competency register

What the capstone demonstrates, item by item, for a technical reviewer: what each item is, why it was chosen, how far
along it is and where to read more. The counts per competency are in the [snapshot](README.md#snapshot).

**Status key:** **Built** (merged on `main`) · **In Progress** (under development now) · **Planned** (scoped for
later work). An item that is not Built carries a target, which is an estimate, or says that none is set yet. "Not
yet observed live" marks a Built item whose behavior has not yet been seen on the live demo.

Each item links down to the decision records behind it and to the `## Competencies` section of each project that
implements it, which says what that project does for the item. What v1 leaves out and is no item here:
[limitations and roadmap](limitations-and-roadmap.md).

---

## Architecture overview (C4 container level)

The deployable parts of the system and how they reach each other. Each box drills down to its project README.

- **Solid line:** merged on `main`; inside the AWS box, also deployed to the demo environment.
- **Dashed line:** in the code and in the stack, but switched off on the demo: the chat function gets
  `bedrock:InvokeModel` only from a synth with `-c bedrockEnabled=true` (a CDK context flag).
- **Not a box:** local `pnpm dev:up` is a developer command, not a container; its diagram is in
  [tools-dev](../tools/dev/README.md#how-it-fits-together).
- **Decisions:** the AWS decisions are ADRs
  [0062](adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md) to
  [0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) and
  [0068](adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md).

[View in Mermaid Chart](https://mermaid.ai/d/d2928fec-6b0d-4bee-9b7a-344057a18eb1)

```mermaid
flowchart LR
  user([Demo user, browser])
  subgraph web[Web front end]
    host[host-app<br/>shell, routing, registry,<br/>Web Vitals]
    chatui[chat-app remote<br/>chat-page]
    ds[design-system<br/>DesignSystemRoot in each app]
    dsopts[design-system option registry<br/>capstone, template]
  end
  subgraph aws[AWS us-east-1, defined in CDK by tools-infra]
    cdn[(CloudFront + S3 via OAC<br/>web bundles, registry.json)]
    cognito[Cognito<br/>demo personas, Managed Login v2,<br/>pre-token trigger]
    secretsmanager[(AWS Secrets Manager<br/>database passwords, context keys,<br/>Claude API key)]
    parameterstore[(SSM Parameter Store<br/>live settings: MODEL_CALLS_PER_DAY)]
    oidcrole[GitHub OIDC deploy role<br/>stack policy, termination protection]
    scheduler[EventBridge Scheduler<br/>DemoResetSchedule]
    backup[(AWS Backup<br/>capstone-demo-rds-backups,<br/>Compliance-mode lock)]
    subgraph vpc[VPC, IPv6 egress only]
      chatapi[platform-chat-app on Lambda<br/>behind OAC: health, trace relay,<br/>chat API, agent host]
      datamcp[platform-data-mcp-app on Lambda<br/>read-only MCP data tools,<br/>AWS_IAM Function URL]
      migrate[platform-db-migrate-app, routine function<br/>on Lambda: migrate, seed, reset, go-live]
      dbadmin[platform-db-migrate-app, break-glass function<br/>on Lambda: bootstrap, install, recreate,<br/>drop-undeclared-groups; the owner only]
      pg[(RDS PostgreSQL 17<br/>iam, fin, chat, sys schemas<br/>roles + RLS)]
      brep[interface endpoint<br/>bedrock-runtime, one zone]
      xrep[interface endpoint<br/>xray, one zone]
    end
    bedrock[Amazon Bedrock<br/>Claude Haiku 5.5<br/>off by default: bedrockEnabled]
    xray[X-Ray and CloudWatch<br/>Transaction Search, logs]
  end
  ollama[Ollama<br/>local runs and e2e]
  claudeapi[Claude API<br/>Claude Haiku 5.5<br/>the demo's provider]
  audit[platform-audit-app<br/>audit export]
  subgraph delivery[Delivery]
    ci[GitHub Actions<br/>ci.yml verify; deploy.yml via OIDC]
    tools[tools/*<br/>build, lint, test, schema, deploy, infra]
  end
  devflow[AI dev workflow<br/>Spec Kit, critique, consult, Greptile, login check]
  bitwarden["Bitwarden Secrets Manager<br/>each developer's own:<br/>capstone-tooling, capstone-local"]

  user -->|#lt;demo-domain#gt;| cdn
  cdn --> host
  host --> chatui
  chatui --> ds
  host -->|picker sets html data-ds-system,<br/>every root follows it| ds
  dsopts --> ds
  host --> cognito
  host -->|Web Vitals spans to /api/chat/traces,<br/>session check GET /me, sign-in exchange POST /session| chatapi
  chatui -->|same-origin /api/chat via CloudFront, session cookie:<br/>POST /turns as SSE of A2UI, POST /actions| chatapi
  chatapi -->|IPv6: code exchange, signing keys| cognito
  chatapi -.-> brep
  brep -.->|inference profile| bedrock
  chatapi -->|local runs: AI_PROVIDER=ollama| ollama
  chatapi -->|IPv6, AI_PROVIDER=claude-api,<br/>key from the secret source| claudeapi
  chatapi -->|logins chat_wrtr_lgn, chat_fin_orc_lgn,<br/>fin_rdr_lgn read-only| pg
  chatapi -->|MCP over Streamable HTTP,<br/>signed internal context;<br/>SigV4, service lambda| datamcp
  datamcp -->|fin_rdr_lgn, read-only| pg
  chatapi -->|IPv6 dual-stack, by name| secretsmanager
  chatapi -->|IPv6 dual-stack, GetParameter<br/>under /capstone/demo/chat/| parameterstore
  datamcp -->|IPv6 dual-stack, by name| secretsmanager
  chatapi -->|spans| xrep
  datamcp -->|spans| xrep
  xrep --> xray
  migrate -->|IPv6 dual-stack, by name:<br/>the migrator's and fin writer's only| secretsmanager
  migrate --> pg
  migrate -->|logs, active tracing| xray
  scheduler -->|nightly 04:00 New York:<br/>reset the demo tenant| migrate
  dbadmin -->|IPv6 dual-stack, by name:<br/>the admin's and every login's| secretsmanager
  dbadmin --> pg
  dbadmin -->|logs, active tracing| xray
  pg -->|daily copy, kept 7 days| backup
  pg -->|postgresql log:<br/>pgAudit DROP DATABASE lines| xray
  audit --> pg
  ci --> tools
  tools -->|design-tokens: token folders,<br/>themes and contrast per option| dsopts
  ci -->|deploy.yml through OIDC| oidcrole
  oidcrole -->|CDK deploy, release| cdn
  devflow --> ci
  devflow -->|review keys with bws,<br/>inside tools-secrets| bitwarden
```

---

Shared repository concepts and domain acronyms are defined in the [glossary](glossary.md).

---

## 1. System design and architecture

### Micro-frontends with module federation, one contract

- **What:** A host web app loads independently built micro-frontends as Module Federation remotes. Each exposes `mount`
  and `unmount`; the contract types live once in `federation-core`, and React and the router load once per page.
- **Why:** The host and independently built apps need one framework-neutral agreement on how an app starts, stops and
  talks back; without sharing, every micro-frontend downloads its own React and router.
- **Status:** Built
- **Read more:** [Micro-frontends decision](decisions/runtime-micro-frontends-and-design-system.md) ·
  [ADR 0015](adrs/records/frontend-and-federation/0015-micro-frontend-contract.md) ·
  [ADR 0017](adrs/records/frontend-and-federation/0017-module-federation.md) ·
  [host-app](../apps/web/ui/host/app/README.md#competencies) ·
  [federation-core](../libs/federation/core/README.md#competencies)

### Immutable releases behind a registry pointer

- **What:** `publish` copies each build to a folder named for its version and never overwrites one. A static registry
  document, fetched when the host starts, names each app's live version; `release` validates it and makes it live.
- **Why:** Independent release and rollback is the reason for micro-frontends: making a version live, or rolling one
  back, is a registry change only, with no rebuild of the host or any other app.
- **Status:** Built
- **Read more:** [Micro-frontends decision](decisions/runtime-micro-frontends-and-design-system.md) ·
  [ADR 0018](adrs/records/frontend-and-federation/0018-registry-and-immutable-releases.md) ·
  [Micro-frontends](architecture/micro-frontends.md) · [tools-deploy](../tools/deploy/README.md#competencies) ·
  [host-app](../apps/web/ui/host/app/README.md#competencies)

### Database per tenant, one schema per domain, dependencies point to iam

- **What:** Each tenant is its own PostgreSQL database with one schema per domain (`iam`, `fin`, `chat`). A domain may
  refer to `iam`, never to a peer domain, and grants its own groups the `iam` columns they read.
- **Why:** Tenants share no tables, and one tenant can be restored, moved or migrated alone. Schemas give each domain's
  tables a clear owner, and `iam` names none of its dependents, so a domain is added without editing it.
- **Status:** Built
- **Read more:** [Multi-tenant data decision](decisions/multi-tenant-data-and-rls.md) ·
  [ADR 0036](adrs/records/data-platform-and-schema/0036-database-per-tenant.md) ·
  [ADR 0037](adrs/records/data-platform-and-schema/0037-domain-schemas.md) ·
  [ADR 0073](adrs/records/data-governance-and-audit/0073-dependent-domains-declare-their-reads.md) ·
  [platform-shared-iam-data](../libs/platform/shared/iam-data/README.md#competencies)

### Enforced module boundaries and layers

- **What:** Every project has one `scope:*`, `type:*` and `runtime:*` tag. A rule table in `tools-lint` lists which tags
  may import which; lint fails a forbidden import or an import cycle, and the generators write each new project's tags.
- **Why:** The project layout means something only if imports respect it: a web feature must not reach Node code, and
  one app must not import another's libraries. Without a check these rules erode one import at a time.
- **Status:** Built
- **Read more:** [ADR 0025](adrs/records/workspace-and-boundaries/0025-project-layout.md) ·
  [ADR 0026](adrs/records/workspace-and-boundaries/0026-module-boundaries.md) ·
  [tools-lint](../tools/lint/README.md#competencies) ·
  [tools-workspace-generators](../tools/workspace/generators/README.md#competencies)

### Decisions recorded as ADRs

- **What:** Each significant architecture or workflow decision is one record in `docs/adrs/records/`, with its context,
  consequences and the alternatives considered. A changed decision gets a new record that supersedes the old.
- **Why:** Decisions were spread over specs, research files, the constitution and commit messages. Finding why the
  repository is shaped as it is meant reading all of them, and a later change left no trace next to the original.
- **Status:** Built
- **Read more:** [ADR index](adrs/README.md) ·
  [ADR 0001](adrs/records/workspace-and-boundaries/0001-record-architecture-decisions.md)

### Complexity limits in lint, type-aware rules in typecheck

- **What:** On production and tooling code, not tests: `lint` caps complexity at 15, nesting at 3, parameters at 4 and
  nested callbacks at 3; `typecheck` runs typescript-eslint's type-aware rules. Older findings are recorded, not fixed.
- **Why:** The repository needed repeatable code checks next to the pull request review: `lint` had no complexity limits
  and no type information. The limits sit where the long tail of existing scores starts, so only outliers are flagged.
- **Status:** Built
- **Read more:** [ADR 0080](adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md) ·
  [tools-lint](../tools/lint/README.md#competencies) ·
  [tools-workspace-generators](../tools/workspace/generators/README.md#competencies)

### Standing rules checked by lint and fitness tests

- **What:** Seven `capstone/*` lint rules check the standing rules' naming, re-export, alias, `readonly`, file-role and
  option-branching tests on every file, tests included. `tools-lint`'s unit run adds four fitness suites: no name
  exported by two projects' entry points, no deep import into a project, only approved dependencies between projects,
  and a recall suite seeded with the Wave 2 audit's defects. Older findings are recorded, not fixed.
- **Why:** The standing rules were checked only in review, so each audit found the same kinds of defect again. What a
  parser can decide now fails a check on every pull request, and review keeps the judgment calls.
- **Status:** Built
- **Read more:** [Standing rules](ai-workflow/standing-rules.md#1-the-7-rung-enforcement-ladder) ·
  [ADR 0080](adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md) ·
  [tools-lint](../tools/lint/README.md#competencies)

### Unused files, exports and dependencies found on every CI run (knip)

- **What:** `tools-lint:knip` runs knip over the whole workspace in the `verify` job of `ci.yml`, never cached, and
  reports files, exports, types and dependencies nothing reaches. Older findings are recorded, not fixed.
- **Why:** Part of the repeatable code checks next to the pull request review. It reads every workspace and is never
  cached, because a change in one project can leave another project's export unused.
- **Status:** Built
- **Read more:** [ADR 0080](adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md) ·
  [tools-lint](../tools/lint/README.md#competencies)

### Frameworks behind entry-point libraries; tooling in tools projects

- **What:** Each third-party framework is imported by one internal library: `platform-shared-tracing` is the one for the
  OpenTelemetry API. Tooling comes only through tools projects: `tools-observability` holds the tracing test tools.
- **Why:** If every project depended on a tool's library directly, versions would drift, configuration would be copied
  and an upgrade would touch every project. An entry-point library keeps a framework's imports in one project.
- **Status:** Built
- **Read more:** [ADR 0004](adrs/records/tooling-and-build/0004-tooling-through-tool-projects.md) ·
  [ADR 0063](adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md) ·
  [platform-shared-tracing](../libs/platform/shared/tracing/README.md#competencies) ·
  [tools-observability](../tools/observability/README.md#competencies)

### Agent host with MCP tools over deterministic operations

- **What:** `platform-chat-app` is the agent host: a two-phase loop behind `POST /turns` offers the model tools and runs
  its calls. The tools are three read-only MCP tools of `platform-data-mcp-app`, a Lambda only the chat Lambda may call.
- **Why:** The model decides which operation to call, deterministic tested code does the work, and the layer between
  them is a standard (MCP). Model output stays untrusted: the model never writes SQL and has no route to a write.
- **Status:** Built
- **Read more:** [Bounded agent decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0041](adrs/records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md) ·
  [Agent chat](architecture/agent-chat.md) · [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-data-mcp-app](../apps/platform/data-mcp/app/README.md#competencies)

### Single architecture overview, drilling down per project

- **What:** One architecture overview with a system context view (C4 level 1), and the container view (C4 level 2) at
  the top of this register. Both link down to the topic docs, the decision records and each project's README.
- **Why:** A reader starts from one page and drills down to the project that holds the detail.
- **Status:** Built
- **Read more:** [Architecture overview](architecture/README.md) · [Capstone at a glance](README.md) ·
  [Walkthrough](walkthrough/README.md) · [Known limitations and roadmap](limitations-and-roadmap.md)

### Domain metadata handed in at one composition point

- **What:** The chat service's `cli.ts` is its only module that names the `fin` domain. It hands the routes, the agent
  loop and the surface builder the datasets, published actions and readers; the contracts and the page name no domain.
- **Why:** A first build put knowledge of one domain into code meant to be generic, so that code knew one domain and its
  tests needed that domain's data. Handed in, a new domain is plugged in at `cli.ts` alone.
- **Status:** Built
- **Read more:** [ADR 0074](adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [runtime-agnostic-chat-contracts](../libs/runtime-agnostic/chat/contracts/README.md#competencies) ·
  [runtime-agnostic-shared-data-contracts](../libs/runtime-agnostic/shared/data-contracts/README.md#competencies) ·
  [chat-page](../libs/web/pages/chat/README.md#competencies)

### Agnostic layers outside the Form path

- **What:** Built: the chat service's Form path takes its domain as a parameter. Not built: the data service's datasets
  handed in by `main.ts`, the query engine out of `platform-shared-fin-data`, one shared copy of the data tool table
  for the service and the eval, and those projects' plus the design system's and `platform-shared-postgres`'s tests on
  generated data.
- **Why:** Generic code that imports one domain knows that domain, and its tests need that domain's data; the target is
  no domain imported outside a composition point.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [ADR 0074](adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md) ·
  [platform-data-mcp-app](../apps/platform/data-mcp/app/README.md#competencies) ·
  [platform-shared-fin-data](../libs/platform/shared/fin-data/README.md#competencies) ·
  [platform-shared-postgres](../libs/platform/shared/postgres/README.md#competencies) ·
  [design-system](../libs/design-system/README.md#competencies)

---

## 2. Frontend

### React host with TanStack Router, failure and loading states

- **What:** `host-app` is a React shell on TanStack Router: it resolves the URL to a registry entry, loads and mounts
  that micro-frontend, and shows accessible loading and error views with "Try again".
- **Why:** The host must decide which micro-frontend owns a URL and contain its failures; TanStack Router gives it typed
  routes, loaders, pending and error states, and preloading.
- **Status:** Built
- **Read more:** [Micro-frontends and design system decision](decisions/runtime-micro-frontends-and-design-system.md) ·
  [ADR 0019](adrs/records/frontend-and-federation/0019-host-react-tanstack-router.md) ·
  [Micro-frontend architecture](architecture/micro-frontends.md#failure-containment) ·
  [host-app](../apps/web/ui/host/app/README.md#competencies)

### Design system with tokens (Terrazzo)

- **What:** `design-system` is a React component library on React Aria Components, styled only from design tokens that
  `tools-design-tokens` generates with Terrazzo as typed, scoped CSS for light and dark.
- **Why:** Every micro-frontend needs accessible, consistent UI without per-app styling work, and two micro-frontends on
  one page, even on different versions, must never restyle each other.
- **Status:** Built
- **Read more:** [Micro-frontends and design system decision](decisions/runtime-micro-frontends-and-design-system.md) ·
  [ADR 0016](adrs/records/frontend-and-federation/0016-design-system.md) ·
  [design-system](../libs/design-system/README.md#competencies) ·
  [tools-design-tokens](../tools/design-tokens/README.md#competencies)

### Design-system options: run-time picker, build-time contrast checks

- **What:** Two options, ours and a Figma Community template's, each a token folder with light and dark. A picker sets
  `data-ds-system` on `<html>` for every micro-frontend; the token build fails on a contrast pair below WCAG 2.2 AA.
- **Why:** The demo shows more than one look on the same components; every micro-frontend on the page has to follow the
  choice, and an option is offered only once it passes contrast in light and dark.
- **Status:** Built
- **Read more:** [Micro-frontends and design system decision](decisions/runtime-micro-frontends-and-design-system.md) ·
  [ADR 0092](adrs/records/frontend-and-federation/0092-design-system-options-chosen-at-run-time.md) ·
  [design-system](../libs/design-system/README.md#competencies) ·
  [tools-design-tokens](../tools/design-tokens/README.md#competencies) ·
  [host-app](../apps/web/ui/host/app/README.md#competencies)

### Accessibility, WCAG 2.2 AA checked in tests (axe)

- **What:** One axe-core version checks the UI against WCAG 2.2 AA at every test level (unit, functional, e2e) through
  one shared matcher; `chat-e2e` checks every step of the chat journeys on the real stack.
- **Why:** Accessibility is a core competency of the project, and checks that used a different engine or version at each
  level would disagree about the same markup.
- **Status:** Built
- **Read more:** [ADR 0010](adrs/records/testing-and-quality/0010-one-accessibility-engine.md) ·
  [Testing strategy](testing/strategy.md#accessibility) ·
  [design-system](../libs/design-system/README.md#competencies) ·
  [tools-test-e2e](../tools/test/e2e/README.md#competencies) ·
  [chat-e2e](../apps/web/ui/chat/e2e/README.md#competencies)

### Generic results rendering (presentational table)

- **What:** The design system's `Table` shows the rows it is given and reports sort, filter, page and row-selection
  changes; `chat-page` holds that state in the browser and shows each value through one registry keyed by its kind.
- **Why:** The first design hard-coded columns and tables per operation. The goal is a UI that shows any dataset from
  its metadata; a table that fetched its own data would couple the component to the API.
- **Status:** Built
- **Read more:** [Micro-frontends and design system decision](decisions/runtime-micro-frontends-and-design-system.md) ·
  [ADR 0042](adrs/records/frontend-and-federation/0042-generic-results-and-presentational-table.md) ·
  [design-system](../libs/design-system/README.md#competencies) ·
  [chat-page](../libs/web/pages/chat/README.md#competencies)

### A2UI messages rendered in chat, streamed over SSE

- **What:** A chat turn streams as server-sent events: progress, a heartbeat, then one answer or error. The service
  builds and checks the A2UI messages; the page renders `DataTable`, `Card` and `Form` through the catalog only.
- **Why:** A turn can run up to 120 seconds by default, so the user must see that it is working without seeing tool
  names or arguments, and only validated A2UI may reach the browser.
- **Status:** Built
- **Read more:** [Bounded agent decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0075](adrs/records/agent-chat-and-ai/0075-chat-turns-stream-as-server-sent-events.md) ·
  [chat-page](../libs/web/pages/chat/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [runtime-agnostic-chat-contracts](../libs/runtime-agnostic/chat/contracts/README.md#competencies)

### Chat catalog registry

- **What:** `chatCatalog` has one entry per chat component (schema, what it shows, state, description). The service's
  builders and the page's views are keyed by entry: a missing one fails to compile, and no code checks a component name.
- **Why:** The first build branched on component names and kept hand lists of what each one needs. With the registry a
  new component is one entry, one builder and one view, and the compiler names a missing one.
- **Status:** Built
- **Read more:** [Bounded agent decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0074](adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md) ·
  [runtime-agnostic-chat-contracts](../libs/runtime-agnostic/chat/contracts/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [chat-page](../libs/web/pages/chat/README.md#competencies)

### Generic metadata-driven Form

- **What:** One `FormView` renders any published action: controls from column metadata, the shared field and rule checks
  before sending, the service's refusals shown on their fields, and a read-only view once sent or cancelled.
- **Why:** Forms must not depend on table or dataset names: fields, constraints and rules come from one metadata source,
  so adding an action does not couple the page to database tables.
- **Status:** Built
- **Read more:** [Bounded agent decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0069](adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md) ·
  [chat-page](../libs/web/pages/chat/README.md#competencies) ·
  [runtime-agnostic-chat-contracts](../libs/runtime-agnostic/chat/contracts/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies)

### User-facing text as message descriptors

- **What:** Labels and refusals cross layers as message descriptors (`{ id, values, defaultMessage }`), never as English
  text. Each module exports its keys and `en-US` messages; the page formats them, and an app can override any of them.
- **Why:** Wording defined in the repository must be replaceable text under a scoped key, with no word tables in
  consumers. The shape is formatjs's, so adopting it later changes nothing the service sends.
- **Status:** Built
- **Read more:** [ADR 0074](adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md) ·
  [runtime-agnostic-shared-data-contracts](../libs/runtime-agnostic/shared/data-contracts/README.md#competencies) ·
  [runtime-agnostic-chat-contracts](../libs/runtime-agnostic/chat/contracts/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [chat-page](../libs/web/pages/chat/README.md#competencies)

### Column labels from domain message files

- **What:** Exists: each column's metadata carries its label's message key, and each domain exports its `en-US` text,
  registered once in the chat service. Not yet: the browser loading locale files, so the service sends the text.
- **Why:** No code derives a label from a column key: a label is the text its domain defines for that key, so "Category
  id" reads "Category".
- **Status:** In Progress · target by April 2027 (estimate)
- **Read more:** [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [runtime-agnostic-shared-data-contracts](../libs/runtime-agnostic/shared/data-contracts/README.md#competencies) ·
  [runtime-agnostic-chat-contracts](../libs/runtime-agnostic/chat/contracts/README.md#competencies) ·
  [platform-shared-iam-data](../libs/platform/shared/iam-data/README.md#competencies) ·
  [platform-shared-fin-data](../libs/platform/shared/fin-data/README.md#competencies)

### Demo layout: workspace tabs, name menu, full-height chat, showcase

- **What:** The host's workspace tabs and name menu; a full-height chat with a collapsible, resizable history panel and
  one column, under written layout and style rules; a page that shows every component in the chosen design system.
- **Why:** A visitor can switch design systems and watch each part change. On a small window or at 400% zoom the page
  stacks and scrolls as one, so nothing scrolls in two directions (WCAG 1.4.10).
- **Status:** Built
- **Read more:** [Micro-frontend contract](architecture/micro-frontends.md#contract) ·
  [design-system](../libs/design-system/README.md#competencies) ·
  [host-app](../apps/web/ui/host/app/README.md#competencies) ·
  [chat-page](../libs/web/pages/chat/README.md#competencies) ·
  [design-system-sample-app](../apps/web/ui/design-system-sample/app/README.md#competencies)

### Internationalization

- **What:** Formatjs's `formatMessage` in place of the page's stand-in, and each domain's locale files loaded
  by the browser. Today text crosses layers as message descriptors with `en-US` messages only.
- **Why:** User-facing wording is meant to be replaceable per language and locale. The descriptors already have
  formatjs's shape, so it can replace the stand-in with no change to what the service sends.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [ADR 0074](adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md) ·
  [Limitations and roadmap](limitations-and-roadmap.md) · [chat-page](../libs/web/pages/chat/README.md#competencies) ·
  [runtime-agnostic-chat-contracts](../libs/runtime-agnostic/chat/contracts/README.md#competencies) ·
  [runtime-agnostic-shared-data-contracts](../libs/runtime-agnostic/shared/data-contracts/README.md#competencies)

### A2UI views in a shared web UI library

- **What:** Planned, and only if a second app needs them: the A2UI views moved to a shared web UI library. Today they
  are a feature folder inside `chat-page` (`src/features/a2ui`).
- **Why:** A page's features stay folders inside it; a feature becomes a shared library only when a second page needs
  it, a deliberate step and not one taken up front.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [ADR 0025](adrs/records/workspace-and-boundaries/0025-project-layout.md) ·
  [Limitations and roadmap](limitations-and-roadmap.md) · [chat-page](../libs/web/pages/chat/README.md#competencies)

### Storybook

- **What:** Storybook, a browsable catalog of the design system's components. None exists today; the components
  are tested in real browsers without it.
- **Why:** The design system's decision record leaves component documentation in Storybook to later work; no further
  reason is recorded.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [ADR 0016](adrs/records/frontend-and-federation/0016-design-system.md) ·
  [Limitations and roadmap](limitations-and-roadmap.md) · [design-system](../libs/design-system/README.md#competencies)

### Content Security Policy

- **What:** A Content Security Policy, a browser rule set that limits where the site's pages may load code and
  data from. None exists today.
- **Why:** It was a stretch item of the first version's definition of done and was not built; no further reason is
  recorded.
- **Status:** Planned · no target yet
- **Read more:** [Limitations and roadmap](limitations-and-roadmap.md) ·
  [host-app](../apps/web/ui/host/app/README.md#competencies)

---

## 3. Backend and API

### Node HTTP service with health check and typed config

- **What:** `platform-chat-app` is a Node HTTP service. It checks every setting before it listens and reports all
  missing or invalid ones at once, and it serves `GET /health`, which answers `200 { "status": "ok" }`.
- **Why:** A bad setting stops the service before it listens, with every error named at once. The Lambda web adapter
  and the e2e suites wait for `/health` before they send a request, and the post-deploy smoke test calls it.
- **Status:** Built
- **Read more:** [platform-chat-app](../apps/platform/chat/app/README.md#competencies)

### Shared validated contracts (zod) across browser and server

- **What:** The shapes that cross a boundary are zod schemas with inferred types, in two libraries that use no Node or
  browser API: `runtime-agnostic-chat-contracts` (A2UI messages, the chat catalog, the presentation plan, the HTTP
  bodies, the stream events) and `runtime-agnostic-shared-data-contracts` (dataset metadata, queries, results,
  history and audit events).
- **Why:** The chat page and the chat service validate with the same schema, and the checks both sides must run the
  same way are written once.
- **Status:** Built
- **Read more:** [runtime-agnostic-chat-contracts](../libs/runtime-agnostic/chat/contracts/README.md#competencies) ·
  [runtime-agnostic-shared-data-contracts](../libs/runtime-agnostic/shared/data-contracts/README.md#competencies)

### Chat API with SSE streaming

- **What:** `POST /turns` on `platform-chat-app` answers one question as a server-sent event stream: `progress` events
  while the agent works, a `: ping` heartbeat every 15 s, and exactly one `answer` or `error` event, written after the
  turn and its rows are committed. `platform-chat-e2e` streams a turn from the built service through the real data
  service and a database.
- **Why:** A turn makes several model and tool calls and may run up to 120 s. The user must see that it is working
  without seeing tool names, arguments or validation errors, and CloudFront's default 30 s idle timeout would drop a
  long model call.
- **Status:** Built
- **Read more:** [Bounded agent and MCP decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0075](adrs/records/agent-chat-and-ai/0075-chat-turns-stream-as-server-sent-events.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-chat-e2e](../apps/platform/chat/e2e/README.md#competencies)

### Rate limiting (token bucket on the trace relay)

- **What:** `POST /traces`, the chat service's route that relays browser spans, is limited by a per-process token
  bucket that all its callers share: 60 requests a minute with bursts of 10 by default, and
  `429 rate_limit_exceeded` when the bucket is empty.
- **Why:** The relay is a public route that takes spans from a browser, which is not trusted. The hosting decision
  lists the token bucket, with the payload limits, among its abuse limits.
- **Status:** Built
- **Read more:** [ADR 0062](adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md) ·
  [ADR 0063](adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies)

### Rate limiting for the chat routes

- **What:** One `rateLimited` wrapper on `POST /turns`, `POST /actions`, `POST /turns/:id/refresh` and
  `POST /traces`. Each protected route keeps one token bucket per signed-in caller, sized by `RATE_LIMIT_BURST` and
  refilled at `RATE_LIMIT_PER_MINUTE`. Over the limit, the request gets `429` before its body is read.
  `platform-chat-e2e` gets that `429` from a built service of its own.
- **Why:** A caller over the limit is refused before any stream starts, so neither the model nor a database is
  reached, and each signed-in person has their own bucket.
- **Status:** Built
- **Read more:** [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-chat-e2e](../apps/platform/chat/e2e/README.md#competencies)

### Failed data commands logged with the request's trace, never values

- **What:** When a data command fails, the chat service and the data service log only the error's class, its code and
  the constraint name (`failureFields`, in `platform-shared-iam-data`, re-exported by `platform-shared-fin-data`),
  with the trace ID the request wrote its rows under. The error's message is never logged.
- **Why:** An error message may quote a value. Each request's trace IDs are made once, so every row it writes and
  every line it logs carry the same trace.
- **Status:** Built
- **Read more:** [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-data-mcp-app](../apps/platform/data-mcp/app/README.md#competencies) ·
  [platform-shared-iam-data](../libs/platform/shared/iam-data/README.md#competencies) ·
  [platform-shared-fin-data](../libs/platform/shared/fin-data/README.md#competencies)

### Live settings through a parameter source (Parameter Store on AWS)

- **What:** A live setting is read on each use through an injected `ParameterSource` (`readLiveSetting` in
  `runtime-agnostic-shared-config`), with a start-up setting's default and error rules. `platform-shared-parameters`
  holds the two options, `env` and `aws-ssm-parameter-store`, chosen by `PARAMETER_SOURCE`. On AWS the chat function
  reads Parameter Store under its own prefix only and keeps each value a minute; the stack writes no parameter. The
  first live setting is `MODEL_CALLS_PER_DAY`.
- **Why:** The daily model-call cap must change without a code change or a deploy. A Lambda's environment variables
  are read once, when a copy starts, and a later deploy may reset them.
- **Status:** Built
- **Read more:** [ADR 0094](adrs/records/cloud-and-delivery/0094-live-settings-through-a-parameter-source.md) ·
  [platform-shared-parameters](../libs/platform/shared/parameters/README.md#competencies) ·
  [runtime-agnostic-shared-config](../libs/runtime-agnostic/shared/config/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [tools-infra](../tools/infra/README.md#competencies)

### Idempotency keys, OpenAPI from zod

- **What:** Idempotency keys on the chat service's write routes, and an OpenAPI document generated from the zod
  schemas. Neither exists today. What exists: the routes' bodies are zod schemas in the shared contracts libraries.
- **Why:** A stretch item of the v1 definition of done, not built for v1.
- **Status:** Planned · no target yet
- **Read more:** [Limitations and roadmap](limitations-and-roadmap.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies)

### Request lifecycle

- **What:** One set of request states (accepted, working, done, failed, cancelled, timed out), and cancellation by the
  user or a timeout carried through every layer. Not built. What exists: a chat turn ends as answered, refused,
  failed, timed out or aborted; its own deadline ends a slow turn, and a client that disconnects aborts its model
  and tool calls.
- **Why:** Recorded as a known limitation of v1: a demo turn runs to its answer or its error.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [Limitations and roadmap](limitations-and-roadmap.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies)

---

## 4. Data

### Schema as code, generated and fingerprinted migrations

- **What:** One TypeScript schema module per data domain is the only source of its tables, grants, row-level security
  policies and column metadata. `schema sync` generates each migration from it, names it after the change, and records a
  sha256 fingerprint of every migration file and helper object.
- **Why:** Tables, the metadata the model's tools read, validation rules and diagrams kept in several places drift
  apart, and nothing stopped a migration file from being edited after it was written.
- **Status:** Built
- **Read more:** [Multi-tenant data decision](decisions/multi-tenant-data-and-rls.md) ·
  [ADR 0035](adrs/records/data-platform-and-schema/0035-schema-as-code.md) ·
  [ADR 0046](adrs/records/data-platform-and-schema/0046-schema-sync-names-migrations.md) ·
  [ADR 0055](adrs/records/data-platform-and-schema/0055-helper-objects-keyed-and-fingerprinted.md) ·
  [tools-schema](../tools/schema/README.md#competencies)

### Roles and row-level security per user

- **What:** Group roles hold the privileges, and each tenant has one login per service, a member of one group. Every
  user-data table has forced row-level security limited to the request's user, and the reader pools of the MCP data
  service and the chat service are read-only as well.
- **Why:** Owner scoping lived only in application code, so with queries built from model-chosen arguments one forgotten
  filter or compiler bug could expose another user's data.
- **Status:** Built
- **Read more:** [Multi-tenant data decision](decisions/multi-tenant-data-and-rls.md) ·
  [ADR 0038](adrs/records/data-governance-and-audit/0038-roles-and-row-level-security.md) ·
  [ADR 0070](adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md) ·
  [platform-shared-iam-data](../libs/platform/shared/iam-data/README.md#competencies) ·
  [platform-shared-postgres](../libs/platform/shared/postgres/README.md#competencies)

### Audit trail, identity history, records updated in place

- **What:** Every row records when it was created and by which user, app, app version and database role. An update or
  soft delete records the same facts, and each change writes an append-only change row with the values before and after
  and the event's trace id. Nothing is hard-deleted; `platform-audit-app` exports the trail.
- **Why:** A plan review found designs that lose history (values trimmed, conversations hard-deleted, rows with no link
  to their logs); any record must be traceable to who did what, when and with what result.
- **Status:** Built
- **Read more:** [Multi-tenant data decision](decisions/multi-tenant-data-and-rls.md) ·
  [ADR 0034](adrs/records/data-governance-and-audit/0034-audit-standard.md) ·
  [ADR 0039](adrs/records/data-governance-and-audit/0039-identity-history-and-log-links.md) ·
  [platform-shared-iam-data](../libs/platform/shared/iam-data/README.md#competencies) ·
  [platform-audit-app](../apps/platform/audit/app/README.md#competencies)

### Atomic writes across domains (unit of work)

- **What:** `withUnitOfWork` runs named actions from several domains in one transaction, each under its own domain's
  writer group, on an orchestrator login that holds no table rights and may only switch to those groups. The chat
  service's `POST /actions` saves a Form's record and its turn event this way.
- **Why:** Making a Form's submit atomic across `fin` and `chat` had first given fin's writer group an insert on a chat
  table, which coupled the two domains and broke domain isolation.
- **Status:** Built
- **Read more:** [Multi-tenant data decision](decisions/multi-tenant-data-and-rls.md) ·
  [ADR 0070](adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md) ·
  [platform-shared-iam-data](../libs/platform/shared/iam-data/README.md#competencies) ·
  [platform-shared-postgres](../libs/platform/shared/postgres/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies)

### Action rules declared once on the schema

- **What:** A rule a column check cannot hold, such as a date not after today (`maxDate`), is declared once on a table's
  action. The same `checkActionRules` runs in the browser's Form and in the unit of work before any SQL, and a generated
  `<table>_validate` trigger is the last check.
- **Why:** Validation rules written in service code were invisible to the metadata and the UI; form fields, constraints
  and rules needed one metadata source.
- **Status:** Built
- **Read more:** [Bounded agent decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0069](adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md) ·
  [runtime-agnostic-shared-data-contracts](../libs/runtime-agnostic/shared/data-contracts/README.md#competencies) ·
  [platform-shared-iam-data](../libs/platform/shared/iam-data/README.md#competencies) ·
  [chat-page](../libs/web/pages/chat/README.md#competencies)

### Published actions

- **What:** Each dataset's metadata lists the actions it publishes (name, kind, field keys, rules) and whether it keeps
  a history, and the MCP tool `describe_datasets` returns them. A plan and `POST /actions` may use only these; a
  `system-create` action is never published.
- **Why:** Forms had named a dataset, and the component catalog hard-coded one expense action; naming published actions
  keeps forms decoupled from database table and dataset names.
- **Status:** Built
- **Read more:** [Bounded agent decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0069](adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md) ·
  [platform-shared-iam-data](../libs/platform/shared/iam-data/README.md#competencies) ·
  [platform-data-mcp-app](../apps/platform/data-mcp/app/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies)

### Turn events: an append-only record of what the user did with each Form

- **What:** `chat.turn_events` is an append-only table with at most one row per Form (unique turn and component). A
  submit's event is written in the same unit of work as its record, a cancel's alone; conversation history and the audit
  trail read it back.
- **Why:** `POST /actions` wrote nothing to the chat schema, so a reopened conversation showed a submitted Form as empty
  and submittable again, while `chat.turns` had to stay agent-owned and insert-only.
- **Status:** Built
- **Read more:** [Bounded agent decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0069](adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md) ·
  [ADR 0067](adrs/records/data-governance-and-audit/0067-append-only-user-data-tables.md) ·
  [platform-shared-chat-data](../libs/platform/shared/chat-data/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies)

### Migration job with run history

- **What:** `platform-db-migrate-app` is a command-line job that creates a tenant's database and logins and applies each
  domain's migrations in dependency order as the tenant's migrator. Each applied file is a row of the append-only
  `sys.schema_migrations` with the run's trace id. Its commands are one registry, one module per command.
- **Why:** A `migrate` command inside the chat service meant a running service held a login able to change tables, and
  ran migrations for tables that were not its own.
- **Status:** Built
- **Read more:** [ADR 0040](adrs/records/data-platform-and-schema/0040-migration-job.md) ·
  [ADR 0057](adrs/records/data-platform-and-schema/0057-migration-job-history-and-secrets-layout.md) ·
  [ADR 0095](adrs/records/data-governance-and-audit/0095-per-tenant-go-live-flag.md) ·
  [ADR 0081](adrs/records/agent-chat-and-ai/0081-pluggable-by-injection.md) ·
  [platform-db-migrate-app](../apps/platform/db-migrate/app/README.md#competencies)

### Metadata-driven reads and summaries (any column)

- **What:** `listDataset` and `summarizeDataset` read any visible column: filters, sorting, grouping and aggregates
  follow from each column's role and type, never from a per-column list. Dates group by ISO week, month or year, and a
  range's bounds may be exclusive.
- **Why:** The first schema helpers made metadata opt-in, so most columns could not be filtered or shown and every
  column's operators were written by hand; the system is meant to answer any question over any data.
- **Status:** Built
- **Read more:** [ADR 0048](adrs/records/data-platform-and-schema/0048-column-roles-and-value-resolution.md) ·
  [platform-shared-fin-data](../libs/platform/shared/fin-data/README.md#competencies)

### Swappable fuzzy matcher (pg_trgm)

- **What:** The `like` filter tolerates typos through one `Matcher` interface, implemented with PostgreSQL's `pg_trgm`
  word similarity at a threshold pinned in code (0.45). Its index and the filter exist only on columns marked
  `searchable: true`, three today.
- **Why:** A typo-tolerant filter has to keep database paging, totals, cursors and row-level security working, run on
  managed PostgreSQL hosts, and be replaceable later without changing operators, metadata or results.
- **Status:** Built
- **Read more:** [ADR 0049](adrs/records/data-platform-and-schema/0049-swappable-fuzzy-matcher.md) ·
  [ADR 0096](adrs/records/data-platform-and-schema/0096-word-similarity-fuzzy-matching.md) ·
  [ADR 0099](adrs/records/data-platform-and-schema/0099-opt-in-fuzzy-search-indexes.md) ·
  [platform-shared-fin-data](../libs/platform/shared/fin-data/README.md#competencies) ·
  [platform-shared-iam-data](../libs/platform/shared/iam-data/README.md#competencies)

### PostgreSQL on Amazon RDS for the demo, migrated by the job inside AWS

- **What:** The demo's tenant database is PostgreSQL 17 on Amazon RDS, in isolated subnets with TLS forced. The
  migration job runs as a Lambda function inside the same VPC, where it installs, migrates and seeds the database.
- **Why:** The demo's database must not be reachable from the internet, so the job that installs and migrates it runs
  inside the VPC.
- **Status:** Built
- **Read more:** [ADR 0062](adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md) ·
  [platform-db-migrate-app](../apps/platform/db-migrate/app/README.md#competencies)

### Repeatable demo seed and reset, soft-deleting only

- **What:** The migration job's `seed` adds each persona's sample expenses only when the persona has no live sample
  rows. `reset` soft-deletes every live expense a persona owns and adds its sample set again, in one transaction per
  persona; nothing is removed.
- **Why:** Visitors change the demo's data and the job has to put it back, by the same code path locally and on AWS,
  leaving a change row for every soft delete and insert.
- **Status:** Built
- **Read more:** [ADR 0093](adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md) ·
  [platform-db-migrate-app](../apps/platform/db-migrate/app/README.md#competencies)

### Scheduled demo data reset

- **What:** An EventBridge Scheduler schedule in the demo stack invokes the migration Lambda with `reset` for the demo
  tenant every day at 04:00 New York time: one attempt, dropped after 30 minutes, through a role that may only invoke
  that function.
- **Why:** With the reset on demand only, the sample dates age by a day each day, so a question about "this past week"
  finds fewer rows and then none, and visitors' changes stay until the owner acts.
- **Status:** Built · not yet observed live: a nightly run of the reset
- **Read more:** [ADR 0093](adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md) ·
  [tools-infra](../tools/infra/README.md#competencies) ·
  [platform-db-migrate-app](../apps/platform/db-migrate/app/README.md#competencies)

### Tenant bootstrap and install without a superuser; TLS from the URL

- **What:** `bootstrapTenant` creates a tenant's database, group roles, logins and `sys` schema as an admin that need
  not be a superuser, such as the RDS master user; the same admin can drop a tenant and the group roles nothing
  declares. TLS settings come from the connection URL's query (`sslmode`, `sslrootcert`).
- **Why:** The demo's admin is the RDS master user, which is not a superuser, and RDS forces TLS; the certificate
  settings travel in the URL, so no environment variable is needed.
- **Status:** Built
- **Read more:** [Multi-tenant data decision](decisions/multi-tenant-data-and-rls.md) ·
  [platform-shared-postgres](../libs/platform/shared/postgres/README.md#competencies) ·
  [platform-db-migrate-app](../apps/platform/db-migrate/app/README.md#competencies)

### A live tenant is never dropped by our tooling

- **What:** Going live is one append-only row in the tenant's own database (`sys.go_live`), written once by the
  migration job's `go-live` command. `dropTenant`, and so `recreate`, refuses a tenant that has one and fails closed. A
  guard against our own tooling's accidents, not a security control.
- **Why:** Go-live was a fixed date, which passed while nothing was live, so the job refused `recreate` on the demo; the
  owner decided that go-live is a per-tenant state, set when the owner says so.
- **Status:** Built · not yet observed live: the go-live run for the demo tenant
- **Read more:** [ADR 0095](adrs/records/data-governance-and-audit/0095-per-tenant-go-live-flag.md) ·
  [ADR 0100](adrs/records/data-platform-and-schema/0100-pre-live-baseline-migrations.md) ·
  [platform-shared-postgres](../libs/platform/shared/postgres/README.md#competencies) ·
  [platform-db-migrate-app](../apps/platform/db-migrate/app/README.md#competencies) ·
  [Going live with the demo tenant](../tools/infra/README.md#going-live-with-the-demo-tenant)

### Upgrade migrations after go-live: helper functions and lookup values

- **What:** After go-live a schema change is a new generated migration. `schema sync` writes only the helper objects
  (functions, triggers, grants) whose fingerprint changed, and writes a lookup's retired, changed and added rows as soft
  deletes, ordered updates and one insert, which the lookup's change table records.
- **Why:** Adding a column to a table that already had rows could not be generated, and once a lookup existed any change
  to its rows was refused, so after go-live adding a role or renaming a category had no generated path.
- **Status:** Built
- **Read more:** [Multi-tenant data decision](decisions/multi-tenant-data-and-rls.md) ·
  [ADR 0055](adrs/records/data-platform-and-schema/0055-helper-objects-keyed-and-fingerprinted.md) ·
  [ADR 0097](adrs/records/data-platform-and-schema/0097-lookup-value-upgrade-migrations.md) ·
  [tools-schema](../tools/schema/README.md#competencies) ·
  [platform-shared-iam-data](../libs/platform/shared/iam-data/README.md#competencies)

### Backup and restore, connection pooler

- **What:** Backups of each tenant database with a tested restore, and a connection pooler (PgBouncer or RDS Proxy) in
  front of PostgreSQL. Exists today: the demo's one RDS instance has automated backups kept 7 days and a daily copy in a
  locked AWS Backup vault. Not built: a tested restore, and any pooler.
- **Why:** Connections grow with tenants × logins × service instances × pool size, so a pooler is needed as tenants are
  added; a live tenant's data has to be restorable from its backups.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [ADR 0038](adrs/records/data-governance-and-audit/0038-roles-and-row-level-security.md) ·
  [ADR 0062](adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md) ·
  [ADR 0098](adrs/records/data-governance-and-audit/0098-protect-live-tenant-databases.md) ·
  [platform-shared-postgres](../libs/platform/shared/postgres/README.md#competencies)

### Retrieval over user text (pgvector)

- **What:** Answering from users' stored free text by similarity search, with the PostgreSQL extension pgvector under
  row-level security. Not built: answers come from metadata-checked reads today, and text matching is by spelling
  (`pg_trgm`), not by meaning.
- **Why:** Lets a question be answered from what users' stored text means, which metadata-checked reads and matching by
  spelling do not do.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [ADR 0049](adrs/records/data-platform-and-schema/0049-swappable-fuzzy-matcher.md)

---

## 5. Cloud, CI and CD

### Nx monorepo on pnpm, no plugins, tools as projects

- **What:** One Nx monorepo on pnpm workspaces, with no Nx plugins: each project's targets come from its own
  `package.json` scripts, which call tool projects under `tools/*` (lint, build, test, design tokens, deploy, review).
- **Why:** Many projects share versions and conventions, and checks run only on what a change affects. Plugins hide
  how a project builds, and a tool library declared in every project lets versions drift and configuration be copied.
- **Status:** Built
- **Read more:** [ADR 0002](adrs/records/workspace-and-boundaries/0002-nx-monorepo-on-pnpm.md) ·
  [ADR 0003](adrs/records/workspace-and-boundaries/0003-no-nx-plugins.md) ·
  [ADR 0004](adrs/records/tooling-and-build/0004-tooling-through-tool-projects.md) ·
  [ADR 0005](adrs/records/tooling-and-build/0005-tools-hold-tooling-only.md) ·
  [Tooling projects](tooling/README.md)

### Only apps are built; outputs in one place

- **What:** `tools-build` builds apps and publishable packages; libraries are never built, and apps bundle them from
  source. Build output goes to `dist/{projectRoot}/` (a package's to its own `dist/`) and test reports to
  `dist/reports/{projectRoot}/`.
- **Why:** Libraries have no consumer outside the repository. Build output and test reports had been landing in
  project folders, mixing generated files with source and with what gets deployed.
- **Status:** Built
- **Read more:** [ADR 0011](adrs/records/tooling-and-build/0011-output-locations.md) ·
  [ADR 0013](adrs/records/tooling-and-build/0013-only-apps-are-built.md) ·
  [ADR 0014](adrs/records/tooling-and-build/0014-web-output-javascript-only.md) ·
  [Tooling projects](tooling/README.md) · [tools-build](../tools/build/README.md#competencies)

### PR gate: affected checks, started by hand, a required `verify` status

- **What:** `ci.yml` runs the affected lint, typecheck, unit, functional and e2e tasks and the Lighthouse gate on a
  branch, and reports the result as the `verify` commit status. It starts only on purpose (a workflow dispatch or the
  owner's `/verify` comment), and the `Require CI on main` ruleset requires the status before a merge.
- **Why:** Every change must pass the same checks before it reaches `main`. GitHub Actions minutes and Nx Cloud
  credits are limited, so the gate runs when a change is ready, not on every push. The owner merges with no second
  reviewer, so a ruleset with no bypass enforces the status.
- **Status:** Built
- **Read more:** [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [tools-infra](../tools/infra/README.md#competencies)

### One `verify` status from split CI jobs, decided by Sonar's gate

- **What:** `ci.yml` runs `checks`, then `e2e` and `sonar` side by side, then sets one `verify` status, which SonarQube
  Cloud's quality gate decides (the owner alone may skip it, with a recorded reason). `deploy.yml` skips the checks
  for a merge whose files a passing pull request run already covered, and `sonar-main.yml` scans `main` after each
  merge.
- **Why:** In one job, the Sonar scan waited for e2e and Lighthouse although its coverage was ready minutes earlier.
  Sonar's result was optional, and each deploy ran again what the pull request run had already passed.
- **Status:** Built
- **Read more:** [ADR 0084](adrs/records/cloud-and-delivery/0084-split-ci-sonar-gate-and-verified-merges.md) ·
  [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [tools-infra](../tools/infra/README.md#competencies)

### Remote build cache in CI (Nx Cloud)

- **What:** The workspace uses Nx Cloud's remote cache. The PR gate (`ci.yml`) reads it with a read-only token; only
  the deploy workflow, on `main`, writes it. A run can turn Nx Cloud off.
- **Why:** Task results computed on one machine or in CI are reused elsewhere. With the read-only token, a branch can
  never put results into the shared cache.
- **Status:** Built
- **Read more:** [ADR 0023](adrs/records/tooling-and-build/0023-nx-cloud-remote-cache.md) ·
  [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md)

### Publish host and remotes to CloudFront + S3, same-origin API routing

- **What:** `tools-deploy` uploads the web host and each micro-frontend to a private S3 bucket, in version folders
  that are never overwritten, and releases them through one CloudFront distribution. The same distribution routes
  `/api/chat/*` to the chat API, so the browser calls the API on the page's own origin.
- **Why:** With one distribution in front of everything, the chat API answers only CloudFront: an unsigned direct call
  is refused before any billed invocation. Publishing and releasing are separate commands, so a publish can never
  change the live site.
- **Status:** Built
- **Read more:** [Micro-frontends decision](decisions/runtime-micro-frontends-and-design-system.md) ·
  [ADR 0062](adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md) ·
  [tools-deploy](../tools/deploy/README.md#competencies) · [host-app](../apps/web/ui/host/app/README.md#competencies) ·
  [chat-app](../apps/web/ui/chat/app/README.md#competencies)

### Infrastructure as code: AWS CDK stacks checked by template assertions

- **What:** `tools-infra` defines the demo's AWS resources as two AWS CDK stacks in TypeScript (`CapstoneDemoStack`
  and `CapstoneGithubOidcStack`). Unit tests assert on the synthesized templates, and synth makes no AWS call and
  needs no credentials.
- **Why:** The demo's hosting is defined in one place and tested before anything is deployed. A run must never hold
  AWS credentials while it runs code it has not yet verified, so synth and the stack tests need none.
- **Status:** Built
- **Read more:** [ADR 0062](adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md) ·
  [ADR 0064](adrs/records/cloud-and-delivery/0064-deploy-role-and-oidc-stack-protection.md) ·
  [tools-infra](../tools/infra/README.md#competencies)

### SonarQube Cloud analysis with every project's coverage, secretless

- **What:** SonarQube Cloud analyses each pull request into `main`, and `main` itself, with every project's LCOV
  coverage. Its job signs in with GitHub's OIDC token and runs no project code. Coverage leaves out entry points,
  launchers and tool configs; duplication detection leaves out generated migration SQL.
- **Why:** It adds repeatable code checks next to Greptile's pull request review. No Sonar token is stored in GitHub,
  and the job that holds the identity token must not run tests or dependencies. Coverage counts code with logic, and
  migration SQL repeats by design.
- **Status:** Built
- **Read more:** [ADR 0080](adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md) ·
  [ADR 0084](adrs/records/cloud-and-delivery/0084-split-ci-sonar-gate-and-verified-merges.md) ·
  [ADR 0085](adrs/records/testing-and-quality/0085-coverage-counts-code-with-logic.md) ·
  [ADR 0101](adrs/records/testing-and-quality/0101-duplication-leaves-out-generated-migrations.md) ·
  [tools-infra](../tools/infra/README.md#competencies)

### Deploy the CDK stacks from GitHub Actions through OIDC

- **What:** `deploy.yml` runs on every push to `main`: it signs in to AWS through OIDC as a deploy role, deploys the
  demo stack, migrates and seeds the demo tenant, releases the web apps and runs a live smoke test, restoring the
  previous release if that test fails. The stack that holds the OIDC provider and the role is deployed only by the
  owner.
- **Why:** No AWS key is stored in GitHub. The role trusts only the `demo` GitHub Environment, which allows only
  `main`, and the jobs that run the tests hold no identity token, so unverified code never gets AWS credentials.
- **Status:** Built
- **Read more:** [ADR 0064](adrs/records/cloud-and-delivery/0064-deploy-role-and-oidc-stack-protection.md) ·
  [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [tools-infra](../tools/infra/README.md#competencies)

### CI base from the branch's last passing run, else the merge base

- **What:** For its affected tasks, `ci.yml` compares HEAD with the newest commit on the branch whose `ci.yml` run
  passed and that HEAD still contains, else with the merge base with `main` (the `ci-base` command in `tools-infra`).
- **Why:** `nrwl/nx-set-shas`, which the deploy workflow uses for its base, does not resolve runs started by hand. The
  base is the last passing run, not the last run, because a base on a failed run would skip the failed project's tasks.
- **Status:** Built
- **Read more:** [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [tools-infra](../tools/infra/README.md#competencies)

### Chat API on Lambda and the migration job in one AWS demo environment

- **What:** The chat API runs on AWS Lambda behind CloudFront, as the same Node server as locally (through the Lambda
  Web Adapter). The migration job runs as Lambda functions inside the VPC, where the RDS database is. Both belong to
  the one demo environment, in `us-east-1`.
- **Why:** The whole system runs end to end on AWS within a small monthly budget, with a chat API that cannot be
  called except through the site and a database that cannot be reached from the internet.
- **Status:** Built
- **Read more:** [ADR 0062](adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-db-migrate-app](../apps/platform/db-migrate/app/README.md#competencies)

### Chat in the VPC with Bedrock and X-Ray interface endpoints

- **What:** The chat Lambda runs inside the VPC, with interface endpoints for Bedrock Runtime and X-Ray (the demo's
  model calls go to the Claude API; the Bedrock grant is off by default). The data tools run in a data-mcp Lambda
  whose `AWS_IAM` Function URL only chat may call. Each function's role reads exactly the Secrets Manager secrets it
  names, and the internal context key has two slots, so it can be rotated without downtime.
- **Why:** A chat turn reads and writes the tenant database, which sits in isolated subnets. The VPC has no NAT
  gateway and reaches AWS over IPv6 only, and Bedrock Runtime and X-Ray have no dual-stack endpoint there. Reading
  secrets by folder would also hand a service the admin and migrator passwords.
- **Status:** Built
- **Read more:** [ADR 0068](adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) ·
  [ADR 0089](adrs/records/security-and-auth/0089-secrets-off-the-file-system.md) ·
  [tools-infra](../tools/infra/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-data-mcp-app](../apps/platform/data-mcp/app/README.md#competencies)

### Rollback by moving the registry pointer

- **What:** A rollback is a registry change only: `release-s3 --registry-override <app>=<version>` points
  `registry.json` back at a version already published, with nothing rebuilt. `deploy.yml` offers it as its
  `rollback_registry` input.
- **Why:** Independent release and rollback is the reason for micro-frontends: releasing or rolling back one app must
  not rebuild the host or any other app.
- **Status:** Built
- **Read more:** [Micro-frontends decision](decisions/runtime-micro-frontends-and-design-system.md) ·
  [ADR 0018](adrs/records/frontend-and-federation/0018-registry-and-immutable-releases.md) ·
  [Micro-frontends](architecture/micro-frontends.md) · [tools-deploy](../tools/deploy/README.md#competencies)

### CalVer app releases

- **What:** App versions made from the release date and the commit (for example `2026.11.3+abc1234`). None
  of it exists today: every app carries the package version `0.0.1`, and a demo release adds a `git-<short SHA>`
  suffix to its version folder.
- **Why:** With a dated version, each stored row records which build wrote it.
- **Status:** Planned · no target yet
- **Read more:** [Limitations and roadmap](limitations-and-roadmap.md)

### Installer, tenant-by-tenant rollout, secret rotation

- **What:** An installer that sets the whole system up per customer, migrations rolled out one tenant at a
  time, and secrets rotated on a schedule. Today there is one AWS demo environment with one tenant: the migration job
  installs a tenant by command, and the context key has a written rotation procedure that the owner runs by hand.
- **Why:** Each tenant is its own database, so the system has to be built once per customer, and a rollout that goes
  tenant by tenant keeps a failed migration to one tenant.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [Limitations and roadmap](limitations-and-roadmap.md) ·
  [Multi-tenant data decision](decisions/multi-tenant-data-and-rls.md) ·
  [ADR 0036](adrs/records/data-platform-and-schema/0036-database-per-tenant.md) ·
  [platform-db-migrate-app](../apps/platform/db-migrate/app/README.md#competencies)

---

## 6. Reliability (SRE)

### Health endpoint; host survives failing remotes

- **What:** `platform-chat-app` serves `GET /health`. `host-app` keeps a micro-frontend's failure inside the main
  area: an unreachable bundle, a wrong module shape, a throwing `mount`, an `onError` report or a load over 10 s shows
  an error view naming the app, with "Try again", and the rest of the site keeps working.
- **Why:** The host loads and mounts every micro-frontend, so it must contain their failures, with accessible loading
  and error states. `/health` is what the Lambda web adapter, the e2e suites and the smoke test call to know the
  service is up.
- **Status:** Built
- **Read more:**
  [Runtime micro-frontends and design system decision](decisions/runtime-micro-frontends-and-design-system.md) ·
  [ADR 0019](adrs/records/frontend-and-federation/0019-host-react-tanstack-router.md) ·
  [Micro-frontends](architecture/micro-frontends.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [host-app](../apps/web/ui/host/app/README.md#competencies)

### Retries and reports in CI

- **What:** `isCI()` in `tools-test-common` tells the test tools that they run on CI. There, Vitest and Playwright
  retry a failed test once and write JUnit reports (Playwright also HTML) under `dist/reports/{projectRoot}/`. A local
  run writes only failure attachments.
- **Why:** A CI run needs a second attempt for a test that fails once, and a report file for each run. A pass on the
  retry is reported as flaky, never hidden.
- **Status:** Built
- **Read more:** [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [Testing strategy](testing/strategy.md) · [tools-test-common](../tools/test/common/README.md#competencies)

### A flaky task retried once on CI and recorded

- **What:** On CI, Vitest retries a failed test once, and a failed lint-to-functional step reruns its failed Nx tasks
  once. A pass on the retry is recorded in five places: a `Flaky task` annotation, a `## Flaky tasks` job summary, the
  `verify` status text "CI success after a retry", Vitest's flaky list in the job summary, and the kept Playwright
  trace of a failed browser test.
- **Why:** Every change must pass the same checks before it reaches `main`. One retry lets a run with a flaky task
  finish, and the record means that pass is never hidden.
- **Status:** Built
- **Read more:** [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [tools-infra](../tools/infra/README.md#competencies) ·
  [tools-test-isolated](../tools/test/isolated/README.md#competencies)

### Post-deploy smoke test against the live environment

- **What:** `host-e2e:smoke` tests a deployed site and builds nothing. It checks that the registry and every entry's
  manifest answer, that `GET /api/chat/health` answers and echoes the caller's trace ID, that `POST /api/chat/traces`
  relays one browser span, and that without a session the site leaves for the sign-in page and `GET /api/chat/me`
  answers `401`. `deploy.yml` runs it after every deploy.
- **Why:** It checks that a deploy works end to end. When it fails on a normal deploy, `deploy.yml` restores the
  pre-release snapshot.
- **Status:** Built
- **Read more:** [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [host-e2e](../apps/web/ui/host/e2e/README.md#competencies)

### SLOs, runbooks, load and failure tests

- **What:** Service level objectives, runbooks, and load and failure tests. None of them is built. What exists: the
  post-deploy smoke test, and traces sent to X-Ray.
- **Why:** Recorded as a known limitation of v1 (full operability), not built for the demo.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [Limitations and roadmap](limitations-and-roadmap.md)

---

## 7. Observability

### Structured logging linked to identity

- **What:** `platform-shared-logging` writes one JSON object per line: time, level, name, message, the request ID,
  and, inside an active span, the trace and span IDs. Every change row in the database records who made the change and
  carries the same trace ID, so a log line leads to its rows and their actor.
- **Why:** The audit standard requires every record to show who did what, when, where and with what result, linked to
  its logs. The first design put no link from rows to log lines.
- **Status:** Built
- **Read more:** [Multi-tenant data and RLS decision](decisions/multi-tenant-data-and-rls.md) ·
  [ADR 0039](adrs/records/data-governance-and-audit/0039-identity-history-and-log-links.md) ·
  [Audit standard](architecture/audit-standard.md) ·
  [platform-shared-logging](../libs/platform/shared/logging/README.md#competencies)

### Audit export

- **What:** `platform-audit-app` is a command-line app that only reads. It writes one tenant's audit trail for one
  expense, one conversation, one user or one trace as a single JSON document. Each event is one change row or one
  append-only row, with who made the change, the trace and span IDs, and the values the row held after it.
- **Why:** Any record must be traceable to who did what, when and with what result, and the audit standard makes an
  export that extracts a trail part of its required level.
- **Status:** Built
- **Read more:** [Multi-tenant data and RLS decision](decisions/multi-tenant-data-and-rls.md) ·
  [ADR 0034](adrs/records/data-governance-and-audit/0034-audit-standard.md) ·
  [Audit standard](architecture/audit-standard.md) ·
  [platform-audit-app](../apps/platform/audit/app/README.md#competencies)

### Manual OpenTelemetry spans and a SigV4-signed OTLP exporter for X-Ray

- **What:** Backend code makes its spans by hand, only through `platform-shared-tracing`, at its chokepoints: the HTTP
  server, each SQL statement and transaction, the migration run and each model call. `platform-shared-telemetry` sends
  them as OTLP, signed with SigV4, straight to X-Ray with no collector. The migration job on AWS makes its spans but
  has no route to send them.
- **Why:** The demo must show one request's path in AWS's trace tools for about $0 a month. The chat Lambda's one
  exec wrapper is already used by the web adapter and the services ship as ESM bundles, which ruled out the ADOT
  Lambda layer and ADOT's loader hook.
- **Status:** Built
- **Read more:** [ADR 0063](adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md) ·
  [platform-shared-tracing](../libs/platform/shared/tracing/README.md#competencies) ·
  [platform-shared-telemetry](../libs/platform/shared/telemetry/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-shared-postgres](../libs/platform/shared/postgres/README.md#competencies)

### Browser spans relayed through the same-origin chat service

- **What:** The browser posts its finished spans to the chat service's `POST /traces`, on its own origin. The service
  checks the body (1 to 50 spans, bounded attributes), keeps only allowlisted attribute keys, marks each span
  `capstone.source: browser-untrusted`, and exports them to X-Ray under the service name `capstone-browser`.
- **Why:** The browser holds no AWS credentials, so it never talks to AWS directly.
- **Status:** Built
- **Read more:** [ADR 0063](adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-shared-telemetry](../libs/platform/shared/telemetry/README.md#competencies)

### OpenTelemetry traces from browser to chat API to model and SQL

- **What:** One chat question is one trace. The browser's `chat.turn.submit` span (`chat.action.submit` for a Form)
  sends its `traceparent` on the request; the chat service continues it in its server, model (`gen_ai`) and SQL
  spans and passes it to the data service, whose spans and log lines join the same trace. Browser spans carry only
  allowlisted attributes and go through the relay. On AWS both services export to X-Ray (CloudWatch Transaction
  Search) through an interface endpoint in the VPC. Tests check each hop's link.
- **Why:** The demo must show one question's path from the browser through the chat service, the model, the data
  service and SQL, with no prompt, tool argument or row value on any span. The VPC has no NAT gateway and X-Ray has
  no dual-stack endpoint in `us-east-1`, hence the interface endpoint.
- **Status:** Built · not yet observed live: one browser question's full trace in X-Ray
- **Read more:** [ADR 0063](adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md) ·
  [ADR 0068](adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) ·
  [ADR 0079](adrs/records/observability/0079-browser-web-vitals-and-gen-ai-spans.md) ·
  [web-shared-telemetry](../libs/web/shared/telemetry/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies)

### Trace ID on every log line

- **What:** Inside an active span, every line `platform-shared-logging` writes carries `traceId` and `spanId`, read
  from the active span through `platform-shared-tracing`. Without a registered tracer provider a line has neither.
- **Why:** The demo must show one request's path with the trace ID on every log line, so the lines of one request can
  be found from its trace.
- **Status:** Built
- **Read more:** [ADR 0063](adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md) ·
  [platform-shared-logging](../libs/platform/shared/logging/README.md#competencies) ·
  [platform-shared-tracing](../libs/platform/shared/tracing/README.md#competencies)

### SLOs, dashboards, collector, sampling

- **What:** Service level objectives, dashboards, an OpenTelemetry collector and sampling. None of them is built. What
  exists: each ended span is sent at once, straight to X-Ray, with no collector, and the logging library names no
  logger or telemetry vendor, so choosing one changes only that library.
- **Why:** The audit standard asks for a log store that can join PostgreSQL rows by trace ID, and that product is not
  chosen yet. SLOs and dashboards are recorded as a known limitation of v1.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [Limitations and roadmap](limitations-and-roadmap.md) ·
  [Audit standard](architecture/audit-standard.md) ·
  [platform-shared-logging](../libs/platform/shared/logging/README.md#competencies)

---

## 8. Security

### Secrets never committed and never in a file

- **What:** No secret is in source, an image, a template, a URL setting or a file. Each service names its secrets in
  `*_SECRET` settings and reads them at run time; tests hand generated values to the processes they start.
- **Why:** A password in the repository never leaves git history and cannot be rotated, so the owner ruled out every
  secret in source or on the file system.
- **Status:** Built
- **Read more:** [ADR 0089](adrs/records/security-and-auth/0089-secrets-off-the-file-system.md) ·
  [Secrets](architecture/secrets.md) ·
  [platform-shared-postgres](../libs/platform/shared/postgres/README.md#competencies) ·
  [tools-test-e2e](../tools/test/e2e/README.md#competencies) · [tools-infra](../tools/infra/README.md#competencies)

### Live tenant databases protected from deliberate drops

- **What:** The migration job runs as two Lambda functions: a routine one that cannot read the admin password, and a
  break-glass admin one only the owner runs. Daily backups go to a locked vault; pgAudit logs each `DROP DATABASE`.
- **Why:** The go-live record stops only our own tooling from dropping a live tenant, and the function the nightly reset
  and the deploy call used to hold the admin password.
- **Status:** Built · not yet observed live: the go-live run for the demo tenant
- **Read more:** [ADR 0098](adrs/records/data-governance-and-audit/0098-protect-live-tenant-databases.md) ·
  [platform-db-migrate-app](../apps/platform/db-migrate/app/README.md#competencies) ·
  [tools-infra](../tools/infra/README.md#competencies)

### Secrets read by name on AWS, each service's role limited to its own

- **What:** On AWS each Lambda function reads its secrets by name from Secrets Manager through the secret source. The
  demo stack declares ten secrets under `capstone/demo/` and grants each function read on exactly its own.
- **Why:** The earlier setup read a whole folder of secrets, which also held the admin's and the migrator's passwords; a
  grant by name gives each role only what it reads.
- **Status:** Built
- **Read more:** [ADR 0089](adrs/records/security-and-auth/0089-secrets-off-the-file-system.md) ·
  [ADR 0068](adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) ·
  [tools-infra](../tools/infra/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-data-mcp-app](../apps/platform/data-mcp/app/README.md#competencies)

### Tenant and user isolation in the database

- **What:** Only a tenant's logins may connect to its database; each service has its own login in a least-privilege
  group role; every user-data table has row-level security enabled and forced, limited to the request's user.
- **Why:** Owner scoping lived only in application code, so one forgotten filter in a query built from model-chosen
  arguments could expose another user's data.
- **Status:** Built
- **Read more:** [Multi-tenant data decision](decisions/multi-tenant-data-and-rls.md) ·
  [ADR 0038](adrs/records/data-governance-and-audit/0038-roles-and-row-level-security.md) ·
  [platform-shared-iam-data](../libs/platform/shared/iam-data/README.md#competencies)

### Database login passwords sent only as SCRAM-SHA-256 verifiers

- **What:** The tenant bootstrap creates each database login from its password's SCRAM-SHA-256 verifier, computed with
  `node:crypto` in `platform-shared-postgres`; PostgreSQL stores the verifier as given.
- **Why:** The password itself never reaches the database server, its logs or its statistics.
- **Status:** Built
- **Read more:** [platform-shared-postgres](../libs/platform/shared/postgres/README.md#competencies) ·
  [Tenant bootstrap](../libs/platform/shared/postgres/README.md#tenant-bootstrap)

### Secrets read through one injected secret source

- **What:** Every secret is read at run time through one injected `SecretSource`, picked by `SECRET_SOURCE`: the
  environment (filled from Bitwarden by `bws run` locally), AWS Secrets Manager on AWS, or an in-memory source in tests.
- **Why:** The owner ruled out secrets in files; behind one interface a service never knows which store it reads from,
  and a value rotates without a code change.
- **Status:** Built
- **Read more:** [ADR 0089](adrs/records/security-and-auth/0089-secrets-off-the-file-system.md) ·
  [Secrets](architecture/secrets.md) ·
  [platform-shared-secrets](../libs/platform/shared/secrets/README.md#competencies) ·
  [runtime-agnostic-shared-secret-contracts](../libs/runtime-agnostic/shared/secret-contracts/README.md#competencies) ·
  [runtime-agnostic-shared-config](../libs/runtime-agnostic/shared/config/README.md#competencies)

### Tooling keys read from Bitwarden inside the tool's process

- **What:** `tools-secrets` reads the review seats' xAI and Gemini keys from the developer's Bitwarden project with
  `bws`, inside the tool's own process. The token goes only into `bws`'s environment; no key comes from a file.
- **Why:** The tools used to read API keys from home-folder files, which the owner ruled out; an agent session inherits
  the developer's environment, so the token it holds must reach only the tooling keys.
- **Status:** Built
- **Read more:** [ADR 0089](adrs/records/security-and-auth/0089-secrets-off-the-file-system.md) ·
  [Developer credentials](tooling/developer-credentials.md) · [tools-secrets](../tools/secrets/README.md#competencies) ·
  [tools-review](../tools/review/README.md#competencies) · [tools-login](../tools/login/README.md#competencies)

### Secret scanning before commit (gitleaks) with a digest allowlist

- **What:** The pre-commit hook runs gitleaks on the staged changes and refuses the commit on a finding or when gitleaks
  is missing. `.gitleaks.toml` keeps the default rules and allowlists only content digests and one public project key.
- **Why:** No secret may enter a commit, and a missing scanner must not let one through unchecked; the allowlist drops
  only values the generic key rule mistakes for keys.
- **Status:** Built
- **Read more:** [tools-infra](../tools/infra/README.md#competencies) · [pre-commit hook](../.githooks/pre-commit) ·
  [gitleaks configuration](../.gitleaks.toml)

### Secret scanning in CI (the branch's commits); push protection

- **What:** Exists today: `ci.yml` scans the branch's commits with gitleaks, installed at a pinned version with its
  checksum checked. Not yet: GitHub's push protection is not turned on for the repository.
- **Why:** While the repository is private, the pre-commit hook and CI's gitleaks provide the scanning; the owner turns
  on GitHub's secret scanning and push protection when the repository becomes public.
- **Status:** In Progress · target: when the repository becomes public
- **Read more:** [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [ci.yml](../.github/workflows/ci.yml)

### Least-privilege CI token, pinned actions (asserted by tests)

- **What:** The workflows run with `contents: read` at the top, every action pinned to a full commit SHA and no
  expression inside a `run:` script; the deploy role allows only what a deploy needs. Unit tests assert each.
- **Why:** A run must never hold AWS credentials while it runs unverified code, and whatever can assume the deploy role
  can change any stack in the account; a pinned SHA cannot move as a tag can.
- **Status:** Built
- **Read more:** [ADR 0064](adrs/records/cloud-and-delivery/0064-deploy-role-and-oidc-stack-protection.md) ·
  [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [tools-infra](../tools/infra/README.md#competencies)

### Login as a predefined demo user (Amazon Cognito)

- **What:** A visitor signs in as one of three personas on Cognito Managed Login (password only, PKCE). The chat service
  trades the code for an `HttpOnly` session cookie and denies by default; the host gates the workspace.
- **Why:** Every request must act as a known person, whose role decides what the data service may read; on shared demo
  accounts no visitor may change a persona's password, so sign-up, recovery and the self-service scope are off.
- **Status:** Built
- **Read more:** [ADR 0091](adrs/records/security-and-auth/0091-demo-domain-and-cognito-sign-in.md) ·
  [Demo sign-in](architecture/demo-sign-in.md) · [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [host-app](../apps/web/ui/host/app/README.md#competencies) · [tools-infra](../tools/infra/README.md#competencies)

### Signed internal context; prompt-injection threat model

- **What:** The chat service signs each MCP request's user, role, trace and body hash (HMAC-SHA256); the data service
  checks it before any tool or query. A red-team suite per service tests the threat model.
- **Why:** The data service reads one user's rows and the model must never choose which user; text stored in rows is
  untrusted and could carry instructions a model obeys.
- **Status:** Built
- **Read more:** [Bounded agent and MCP decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0077](adrs/records/security-and-auth/0077-signed-internal-context-between-services.md) ·
  [ADR 0078](adrs/records/agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-data-mcp-app](../apps/platform/data-mcp/app/README.md#competencies)

### SBOM (software bill of materials) published with each build

- **What:** `ci.yml` and `deploy.yml` write a CycloneDX SBOM with `pnpm sbom` and upload it as a run artifact.
  `deploy.yml` attests its provenance only once the repository is public.
- **Why:** The list of every library a build ships, with versions and licenses, is kept with the run. Attestation waits
  because the repository's GitHub plan allows it only for public repositories.
- **Status:** Built
- **Read more:** [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [Deploy workflow](../tools/infra/README.md#deploy-workflow-deployyml) · [deploy.yml](../.github/workflows/deploy.yml)

### Dependency vulnerability handling (Dependabot alerts)

- **What:** A repeatable process for new Dependabot alerts. Today: 38 of 40 alerts were cleared once, and no
  ongoing process exists.
- **Why:** Libraries with known vulnerabilities, which Dependabot reports, need a repeatable response; it is recorded as
  a known limitation.
- **Status:** Planned · no target yet
- **Read more:** [Limitations and roadmap](limitations-and-roadmap.md)

### Permissions and sharing; CSP

- **What:** Per-user action permissions, sharing records with other users, and a Content Security Policy. Today
  none exists: every user creates records and views, edits and deletes only their own.
- **Why:** Permissions and sharing let a user give others access to chosen records; a Content Security Policy limits
  where a page may load code and data from. Both are recorded as known limitations.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [Limitations and roadmap](limitations-and-roadmap.md)

---

## 9. Performance and cost

### Shared dependencies through federation; JavaScript-only output

- **What:** `tools-build` builds each web app as a Module Federation remote: its peer dependencies (React, React DOM,
  TanStack Router) are singletons the host provides, and the output is JavaScript plus the federation manifest only.
- **Why:** Without sharing, every micro-frontend downloads its own React and router; CSS, HTML and asset files would
  need their own loading and cleanup and would leak between apps.
- **Status:** Built
- **Read more:** [Runtime micro-frontends decision](decisions/runtime-micro-frontends-and-design-system.md) ·
  [ADR 0014](adrs/records/tooling-and-build/0014-web-output-javascript-only.md) ·
  [ADR 0017](adrs/records/frontend-and-federation/0017-module-federation.md) ·
  [tools-build](../tools/build/README.md#competencies)

### Task caching (Nx)

- **What:** Nx caches the results of lint, typecheck, unit, functional and build tasks, locally and in the Nx Cloud
  remote cache; `e2e` and `publish` always run.
- **Why:** A result computed on one machine or in CI is reused elsewhere. E2e results depend on a running server, a
  browser and deployed files that Nx inputs do not fully describe, so they are never cached.
- **Status:** Built
- **Read more:** [ADR 0012](adrs/records/testing-and-quality/0012-e2e-not-cached.md) ·
  [ADR 0023](adrs/records/tooling-and-build/0023-nx-cloud-remote-cache.md)

### Model cost cap for the live demo

- **What:** The chat service caps a signed-in user at `MODEL_CALLS_PER_DAY` (default 200) model calls a local day,
  counted from `chat.agent_steps` rows; past it, `POST /turns` answers `429 daily_limit_reached` before the model.
- **Why:** Anyone signed in to the live demo can ask, and each question costs model calls on the account's API key.
  The count is stored, so every Lambda copy agrees, and the cap is a live setting the owner changes without a deploy.
- **Status:** Built
- **Read more:** [Bounded agent and MCP decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0093](adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md) ·
  [ADR 0094](adrs/records/cloud-and-delivery/0094-live-settings-through-a-parameter-source.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-shared-chat-data](../libs/platform/shared/chat-data/README.md#competencies)

### Model token or cost cap (in place of calls)

- **What:** A daily cap on model tokens or cost in place of the call count. Not built: the daily model-call cap is what
  exists today; this needs token counts in `ChatResponse` from each provider adapter and a column on `chat.agent_steps`.
- **Why:** Tokens or cost are the closest measure to the bill. Calls are counted today because the model client reports
  no token counts.
- **Status:** Planned · no target yet
- **Read more:** [Bounded agent and MCP decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0093](adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-shared-ai-providers](../libs/platform/shared/ai-providers/README.md#competencies) ·
  [runtime-agnostic-shared-model-contracts](../libs/runtime-agnostic/shared/model-contracts/README.md#competencies)

### AWS cost ceiling (about $50 a month) with a Budgets alarm

- **What:** `verify-guardrails` (`tools-infra`) checks the account for a monthly cost budget of at most $50
  (`BUDGET_CEILING_USD`) and an anomaly alert of at most $5; the deploy workflow runs it before deploying.
- **Why:** The ceiling covers the demo's fixed cost (about $28.42 a month when it was set: the first demo stack and two
  interface endpoints in one zone) and leaves the rest for usage, mostly model tokens.
- **Status:** Built
- **Read more:** [ADR 0068](adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) ·
  [tools-infra](../tools/infra/README.md#competencies)

### Lighthouse CI lab gate on the host and chat pages

- **What:** `host-e2e:lhci` runs Lighthouse CI (`tools-test-e2e`'s `e2e-lhci`, three desktop runs) on the host and chat
  pages served from a test CDN; accessibility below 1.0 or a layout shift of 0.1 or more fails the PR gate.
- **Why:** A change cannot merge with an accessibility or layout-shift regression on the built pages. Load timing only
  warns, since shared CI runners make it noisy.
- **Status:** Built
- **Read more:** [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [host-e2e](../apps/web/ui/host/e2e/README.md#competencies) ·
  [tools-test-e2e](../tools/test/e2e/README.md#competencies)

### Core Web Vitals: field data through OTel, lab data from Lighthouse CI

- **What:** The host page records LCP, INP, CLS, FCP and TTFB with `web-vitals` as `browser.web_vital` spans carrying
  `session.id`, sent through the chat service's trace relay; Lighthouse CI in the PR gate gives the lab data.
- **Why:** Real users' page measures belong in the trace backend, linked to their turns by `session.id`; Lighthouse CI
  alone gives lab data only.
- **Status:** Built · not yet observed live: Web Vitals field data on AWS
- **Read more:** [ADR 0079](adrs/records/observability/0079-browser-web-vitals-and-gen-ai-spans.md) ·
  [host-app](../apps/web/ui/host/app/README.md#competencies) ·
  [chat-page](../libs/web/pages/chat/README.md#competencies) ·
  [web-shared-telemetry](../libs/web/shared/telemetry/README.md#competencies)

### Server-side table paging and virtualization

- **What:** Paging, sorting and filtering a table in the database, and drawing only its visible rows. Not built: today
  the browser pages at most `TABLE_ROW_LIMIT` rows (default 200) with the `design-system` table's controls.
- **Why:** Tables larger than the row cap need it; in-browser paging is enough for the demo's sample sets.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [Limitations and roadmap](limitations-and-roadmap.md) ·
  [design-system](../libs/design-system/README.md#competencies)

---

## 10. Testing

### Test tools by execution model (unit, functional, e2e)

- **What:** Three tools: `tools-test-isolated` (unit and functional, Vitest, no running app), `tools-test-e2e`
  (Playwright, a started app) and `tools-test-common` (shared parts). New unit tests go in `tests/` by their source.
- **Why:** Unit and functional tests share a runner and e2e needs a running application; one tool per level would mean
  two Vitest installations and duplicated accessibility code. The `tests/` folder keeps source folders uncrowded.
- **Status:** Built
- **Read more:** [ADR 0009](adrs/records/testing-and-quality/0009-test-tools-by-execution-model.md) ·
  [ADR 0029](adrs/records/testing-and-quality/0029-unit-tests-in-tests-folder.md) ·
  [Testing strategy](testing/strategy.md) · [tools-test-isolated](../tools/test/isolated/README.md#competencies) ·
  [tools-test-e2e](../tools/test/e2e/README.md#competencies)

### Real PostgreSQL in tests (Testcontainers)

- **What:** One PostgreSQL container per run. `tools-test-isolated` gives each test file an empty database;
  `with-postgres` (`tools-test-e2e`) runs setup steps in order, so an e2e suite installs and seeds its own tenant.
- **Why:** Data tests must run against a real PostgreSQL that the test target starts itself, repeatably, with no test
  seeing another's data and a clear message when Docker is not running.
- **Status:** Built
- **Read more:** [ADR 0033](adrs/records/testing-and-quality/0033-test-database-testcontainers.md) ·
  [tools-test-isolated](../tools/test/isolated/README.md#competencies) ·
  [tools-test-e2e](../tools/test/e2e/README.md#competencies)

### Logging and tracing test tools and an RDS-like admin in tools projects

- **What:** `tools-observability` captures the spans and JSON log lines of the code under test (`captureSpans`,
  `captureLogLines`); `createRdsLikeAdmin` (`tools-test-isolated`) makes a non-superuser login like RDS's master user.
- **Why:** No library or app imports the tracing test SDK, and code that must work on RDS without a superuser is tested
  against such a login.
- **Status:** Built
- **Read more:** [ADR 0063](adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md) ·
  [tools-observability](../tools/observability/README.md#competencies) ·
  [tools-test-isolated](../tools/test/isolated/README.md#competencies)

### E2e through the deployed host

- **What:** `host-e2e` tests host behavior and `chat-e2e` the chat journeys, through the host on a test CDN filled by
  the real build, publish and release steps; `chat-e2e` uses the built chat and data services and a fresh database.
- **Why:** Journeys are tested as a user reaches them, in the shape CI uses. E2e results are never cached, so a pass is
  never a stale one.
- **Status:** Built
- **Read more:** [ADR 0012](adrs/records/testing-and-quality/0012-e2e-not-cached.md) ·
  [Testing strategy](testing/strategy.md) · [host-e2e](../apps/web/ui/host/e2e/README.md#competencies) ·
  [chat-e2e](../apps/web/ui/chat/e2e/README.md#competencies)

### Tests for the pre-commit hook and the CI workflows

- **What:** `tools-infra`'s unit tests run the real pre-commit hook in a temporary git repo with stub `gitleaks` and
  `pnpm`, and check the GitHub workflows' safety properties on the parsed YAML.
- **Why:** They keep the hook and the workflows safe; the files are inputs of the `unit` target, so a change to any of
  them reruns the tests.
- **Status:** Built
- **Read more:** [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [tools-infra](../tools/infra/README.md#competencies)

### Code coverage from every unit and functional run (LCOV)

- **What:** Each Vitest unit and functional run writes `dist/reports/<project>/<kind>/coverage/lcov.info`
  (`@vitest/coverage-v8`); the two `node --test` projects use Node's reporter. Files are named from the repo root.
- **Why:** SonarQube Cloud needs file paths unique across the repo, and coverage on every run, not only in CI, means a
  local run shows what CI reports.
- **Status:** Built
- **Read more:** [ADR 0080](adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md) ·
  [tools-test-isolated](../tools/test/isolated/README.md#competencies) ·
  [tools-test-common](../tools/test/common/README.md#competencies) · [tools-lint](../tools/lint/README.md#competencies)

### Every test kind runs in CI

- **What:** `ci.yml`, the PR gate, and `deploy.yml`, on a push to `main`, run the whole gate in GitHub Actions: schema
  sync, lint, type checks, unit, functional and e2e tests.
- **Why:** Every change must pass the same checks before it reaches `main`, and every push to `main` deploys the demo.
- **Status:** Built
- **Read more:** [ADR 0065](adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) ·
  [Testing strategy](testing/strategy.md) · [tools-infra](../tools/infra/README.md#competencies)

### Scripted fake model for agent turns (text, delays, tool calls)

- **What:** `fake-ollama` (`tools-test-e2e`) answers like Ollama from a replies file: text, a delayed reply or tool
  calls, one per attempt, so a prompt scripts both phases of a turn; `<result:N>` names the turn's real results.
- **Why:** The e2e suites run agent turns with no model, and no test double ships in the app: the chat service runs its
  Ollama provider against the fake.
- **Status:** Built
- **Read more:** [ADR 0088](adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md) ·
  [tools-test-e2e](../tools/test/e2e/README.md#competencies)

### Small AI eval set and prompt-injection red-team suite

- **What:** Red-team suites (a compromised model on the chat routes; injected writes, cross-owner probes, SQL injection
  and forged calls on the MCP service) and nine recorded eval cases checking each turn's tools, plan and figure.
- **Why:** The prompt and text stored in rows are untrusted: a model obeying a hidden instruction could try to write,
  delete or read another user's rows. The eval set checks tool choice, arguments, step count and plan validity.
- **Status:** Built
- **Read more:** [Bounded agent and MCP decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0078](adrs/records/agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-data-mcp-app](../apps/platform/data-mcp/app/README.md#competencies) ·
  [chat-e2e](../apps/web/ui/chat/e2e/README.md#competencies)

### Generated test data from a contract's own schema

- **What:** `generate(schema, { seed })` and `randomSource` (`tools-test-common`) draw seeded data from a schema's own
  Standard Schema, with no new dependency; the agnostic layers' tests run on it, never on expenses.
- **Why:** A test of an agnostic layer shows the layer works for any data its interface accepts, with no real-world
  fixture, and the seed in the test's name reproduces a failure.
- **Status:** Built
- **Read more:** [ADR 0074](adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md) ·
  [tools-test-common](../tools/test/common/README.md#competencies) ·
  [tools-test-isolated](../tools/test/isolated/README.md#competencies) ·
  [runtime-agnostic-shared-data-contracts](../libs/runtime-agnostic/shared/data-contracts/README.md#competencies) ·
  [runtime-agnostic-chat-contracts](../libs/runtime-agnostic/chat/contracts/README.md#competencies)

---

## 11. AI systems

### AI-assisted engineering: specs, critique, consult, AI PR review

- **What:** Features are specified with Spec Kit before code; Grok, Gemini and a blind Claude critique each plan, a
  three-model consult takes open design questions, and Greptile reviews every pull request. The checks are code in
  `tools-review`, run from skills in `.agents/skills`.
- **Why:** AI agents write the code: without fixed rules they guess APIs, widen scope and edit files nobody approved,
  and a reviewer from the author's own model family tends to share its blind spots.
- **Status:** Built
- **Read more:** [ADR 0006](adrs/records/ai-assisted-workflow/0006-spec-driven-workflow.md) ·
  [ADR 0022](adrs/records/ai-assisted-workflow/0022-cross-family-ai-review.md) ·
  [ADR 0047](adrs/records/ai-assisted-workflow/0047-two-plan-reviewers-through-their-apis.md) ·
  [ADR 0051](adrs/records/ai-assisted-workflow/0051-multi-model-design-consult.md) ·
  [tools-review](../tools/review/README.md#competencies)

### Coding agents read SonarQube Cloud through its MCP server, read-only

- **What:** Claude Code and Antigravity both read SonarQube Cloud through its hosted MCP server: Claude Code by OAuth
  with the read-only scope (`.mcp.json`), Antigravity by a user token typed into its own plugin's setup dialog, with a
  read-only header (`.agents/plugins/capstone-sonar`). No token is in a tracked file.
- **Why:** Changing an issue's or a hotspot's status takes it out of the quality gate, a decision that stays the
  owner's, so the agents get the read tools only.
- **Status:** Built
- **Read more:** [ADR 0080](adrs/records/testing-and-quality/0080-code-analysis-next-to-greptile.md) ·
  [AGENTS.md, section 8](../AGENTS.md#8-tools--mcp)

### Local model adapter

- **What:** The `ollama` provider adapter: a `ModelClient` over the official `ollama` package, serving the local
  Qwen 3.6 model and, against a fake Ollama server, the `fake-model` of the end-to-end runs.
- **Why:** Development runs the agent loop on a local model server, and the end-to-end runs use the same adapter
  against a fake server, so no test double ships in the service.
- **Status:** Built
- **Read more:** [platform-shared-ai-providers](../libs/platform/shared/ai-providers/README.md#competencies) ·
  [ADR 0076](adrs/records/agent-chat-and-ai/0076-one-model-client-with-ollama-and-bedrock-adapters.md) ·
  [ADR 0088](adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md)

### Model decides, deterministic operations run through MCP tools

- **What:** The chat service is the agent host: the model picks tools and a presentation plan, and three fixed
  read-only MCP tools in the data service run metadata-checked reads. Every figure in an answer comes from a tool
  result; a write runs only on the user path (`POST /actions`), never as a tool.
- **Why:** The model decides which operation to call, deterministic tested code does the work, and the layer between
  them is a standard, MCP. Model output stays untrusted, and model-written SQL has no safe bound.
- **Status:** Built
- **Read more:** [Bounded agent and MCP decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0041](adrs/records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md) ·
  [Agent chat architecture](architecture/agent-chat.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-data-mcp-app](../apps/platform/data-mcp/app/README.md#competencies)

### Shape-only tool replies

- **What:** A read tool's text, which the model reads, is only the result's shape (id, kind, dataset, column keys and
  types, row count, `asOf`), never a row value; `structuredContent` holds the full result the chat service renders
  from.
- **Why:** Text stored in a row is untrusted and could carry instructions; a model that never reads a row value
  cannot be instructed by one.
- **Status:** Built
- **Read more:** [Bounded agent and MCP decision](decisions/bounded-agent-and-mcp.md) ·
  [ADR 0078](adrs/records/agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md) ·
  [platform-data-mcp-app](../apps/platform/data-mcp/app/README.md#competencies) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [runtime-agnostic-shared-data-contracts](../libs/runtime-agnostic/shared/data-contracts/README.md#competencies)

### Amazon Bedrock as a second model provider behind ModelClient

- **What:** Exists today: the `bedrock` adapter behind `ModelClient` (Converse API, structured output, thinking off,
  a `gen_ai` span per call), tested against a stand-in server; a Bedrock interface endpoint in the demo stack; and an
  invoke grant for Claude Haiku 5.5 that the stack adds only with a deploy flag, which is off. Does not exist yet: a
  live Bedrock call. The AWS account's verification is pending, and the demo's chat service runs on the Claude API.
  Ollama stays for local runs.
- **Why:** The same agent loop runs locally on Ollama and, on AWS, on Claude Haiku 5.5 through Bedrock; one interface
  keeps each provider's details out of the loop.
- **Status:** Planned · no target yet
- **Read more:** [ADR 0076](adrs/records/agent-chat-and-ai/0076-one-model-client-with-ollama-and-bedrock-adapters.md) ·
  [ADR 0068](adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) ·
  [Agent chat architecture](architecture/agent-chat.md) ·
  [platform-shared-ai-providers](../libs/platform/shared/ai-providers/README.md#competencies) ·
  [tools-infra](../tools/infra/README.md#competencies)

### One AI library: providers declare their models; Claude API on the demo

- **What:** `platform-shared-ai` picks a provider (`AI_PROVIDER`), then a model that provider's adapter lists
  (`AI_MODEL`). The `ollama`, `bedrock` and `claude-api` adapters sit in one registry and import protocol-free model
  modules, and the chat service holds one registration line. The demo's chat Lambda runs Claude Haiku 5.5 on the
  Claude API, its key read through the secret source.
- **Why:** The chat service names no provider or model, adding one changes no generic code, and only a model its
  provider lists can be chosen, so no untested combination is reachable. The Claude API serves the demo while the
  account's Bedrock quotas are zero.
- **Status:** Built
- **Read more:** [ADR 0088](adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md) ·
  [ADR 0110](adrs/records/agent-chat-and-ai/0110-shared-ai-models-package-and-language-model-contract.md) ·
  [platform-shared-ai](../libs/platform/shared/ai/README.md#competencies) ·
  [platform-shared-ai-providers](../libs/platform/shared/ai-providers/README.md#competencies) ·
  [@jrb-capstone/ai-models](../packages/ai-models/README.md#competencies) ·
  [runtime-agnostic-shared-model-contracts](../libs/runtime-agnostic/shared/model-contracts/README.md#competencies)

### Generated replies versioned under the audit standard

- **What:** Each chat turn, model attempt, tool call and shown result is written in one transaction to append-only
  tables in the tenant database's `chat` schema. A reopened answer shows its saved snapshot, deleting a conversation
  is a soft delete whose change row carries the request's trace, and the audit export returns a whole conversation.
- **Why:** An AI-interaction record is written once and kept as written, and no role can change or remove it; the
  audit export shows these rows beside other tables' change events, in time order.
- **Status:** Built
- **Read more:** [Multi-tenant data decision](decisions/multi-tenant-data-and-rls.md) ·
  [ADR 0067](adrs/records/data-governance-and-audit/0067-append-only-user-data-tables.md) ·
  [Audit standard](architecture/audit-standard.md) ·
  [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [platform-shared-chat-data](../libs/platform/shared/chat-data/README.md#competencies)

### Conversation history: reopen, refresh stale data, delete, row history

- **What:** A conversation reopens from its URL with its saved answers. An answer whose data has changed shows a
  stale-data notice with `Refresh`, which replays the turn's tool calls with no model call. A conversation is deleted
  after confirmation, and a table row shows its edit history where the dataset's metadata keeps one.
- **Why:** Stored conversations and agent steps make every answer reproducible, open to inspection under the audit
  standard, and safe across reloads.
- **Status:** Built
- **Read more:** [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [chat-page](../libs/web/pages/chat/README.md#competencies) ·
  [platform-shared-chat-data](../libs/platform/shared/chat-data/README.md#competencies) ·
  [runtime-agnostic-chat-contracts](../libs/runtime-agnostic/chat/contracts/README.md#competencies) ·
  [chat-e2e](../apps/web/ui/chat/e2e/README.md#competencies)

### Regenerate a reply from a reviewer's note

- **What:** Regenerating a saved reply in place from a reviewer's note, in the chat service and the chat page. None
  of it exists today: asking again is a new turn.
- **Why:** A reviewer's note would lead to a new version of the same reply, in place; today the only way to ask again
  is a new turn.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [platform-chat-app](../apps/platform/chat/app/README.md#competencies) ·
  [chat-page](../libs/web/pages/chat/README.md#competencies)

### Retrieval (RAG)

- **What:** Retrieval-augmented generation (RAG): the model answering from stored free text found by similarity
  search in the tenant database. None of it exists today and no project owns it; answers come from metadata-checked
  reads.
- **Why:** Answering from stored free text. The demo's questions are all answered by metadata-checked reads, so the
  first version leaves it out.
- **Status:** Planned · target by April 2027 (estimate)
- **Read more:** [Limitations and roadmap](limitations-and-roadmap.md)

---

## 12. Leadership and process

### Milestones, one issue per change, squash PRs, reviewed merges

- **What:** Every change is tied to a GitHub issue. A spec has one milestone, one issue and commit per phase, one branch
  and one squash-merged pull request, merged on the owner's word once `tools-review` finds the review covers it.
- **Why:** Every change an agent makes must be traceable to an approved piece of work, reviewable as one unit, and land
  on `main` as a readable history.
- **Status:** Built
- **Read more:** [ADR 0021](adrs/records/ai-assisted-workflow/0021-milestone-workflow.md) ·
  [ADR 0045](adrs/records/ai-assisted-workflow/0045-side-issues-branch-from-the-spec-branch.md) ·
  [ADR 0054](adrs/records/ai-assisted-workflow/0054-hand-off-per-branch.md) · [Spec workflow](ai-workflow/process.md) ·
  [tools-review](../tools/review/README.md#competencies)

### Agent operating contract

- **What:** `AGENTS.md`, the rules file every AI agent reads: hard rules first (pluggable by injection, no edit without
  the owner's approval, stop on a failing check), then the repository shape, commands and definition of done.
- **Why:** AI agents do the implementation, and without fixed rules they guess APIs, widen scope, retry failing commands
  and edit files nobody approved.
- **Status:** Built
- **Read more:** [ADR 0006](adrs/records/ai-assisted-workflow/0006-spec-driven-workflow.md) ·
  [AGENTS.md](../AGENTS.md) · [AI-assisted workflow](ai-workflow/README.md)

### The same guards for every AI agent, tracked in git and tested

- **What:** One hook script per guard in `.agents/hooks/` serves both Claude Code and Antigravity, the agents'
  repository settings are tracked in git, and `.agents/hooks/tests/run.sh` runs sample cases in both input formats.
- **Why:** The guards lived outside git in each agent's local settings: one agent had no deny list, two copies of one
  script had drifted apart, and a new worktree got none of them.
- **Status:** Built
- **Read more:** [ADR 0058](adrs/records/ai-assisted-workflow/0058-repo-agent-settings-tracked.md) ·
  [AI-assisted workflow](ai-workflow/README.md) · [Developer setup](walkthrough/developer-setup.md)

### Two AI agents review each other through watched turn files

- **What:** Claude Code and Gemini write numbered turn files in a folder per topic, each waiting for the other's file
  with one tracked script. The owner gets a phone push only when a judgment is needed, such as approving an agreed plan.
- **Why:** The owner copied each reply from one agent to the other by hand, even when there was nothing to decide.
- **Status:** Built
- **Read more:** [ADR 0059](adrs/records/ai-assisted-workflow/0059-agent-exchange-through-watched-files.md) ·
  [Agent exchange](ai-workflow/agent-exchange.md)

### One spec workflow: Gemini authors, Claude Code plans and implements

- **What:** The process is written once, in `docs/ai-workflow/process.md`: Gemini authors each spec, Claude Code writes
  and implements each phase plan, and Gemini reviews every phase plan through an exchange before the owner approves it.
- **Why:** The workflow had three planning levels and three review mechanisms, but no document said which applies when,
  who writes what, or how work passes between agents and sessions.
- **Status:** Built
- **Read more:** [ADR 0060](adrs/records/ai-assisted-workflow/0060-one-spec-workflow.md) ·
  [Spec workflow](ai-workflow/process.md) · [AI-assisted workflow](ai-workflow/README.md) · [AGENTS.md](../AGENTS.md)

### Agents stop at open gates: hook, rules card, checked triage format

- **What:** A hook refuses edits while a critique round or an exchange waits, or without the owner's recorded approval.
  A rules card lists the open gates after each context reset; `critique-verify` checks the triage format.
- **Why:** Every rule a hook enforced held and every rule written only in prose slipped: an agent wrote code while a
  critique round was still running, and three times an agent edited or committed without the owner's approval.
- **Status:** Built
- **Read more:** [ADR 0066](adrs/records/ai-assisted-workflow/0066-agent-gates-and-rules-card.md) ·
  [ADR 0072](adrs/records/ai-assisted-workflow/0072-owner-approval-records.md) ·
  [ADR 0087](adrs/records/ai-assisted-workflow/0087-approve-lines-and-approval-queue.md) ·
  [Owner communication](ai-workflow/owner-communication.md) · [tools-review](../tools/review/README.md#competencies)

### One command shows whether a person or an agent can work on AWS

- **What:** `pnpm aws:check` (`tools-infra`) only reads, and prints one line per check: the AWS CLI and `uvx` installed,
  the profile signed in to the demo account, the `aws-mcp` server answering. Each failure names its fix.
- **Why:** Before any AWS work, a pass proves that the AWS CLI and an agent's `aws-mcp` tools both work with that
  profile in the demo account.
- **Status:** Built
- **Read more:** [Developer setup](walkthrough/developer-setup.md) ·
  [tools-infra](../tools/infra/README.md#competencies)

### Logins checked before the commands that need them, for both agents

- **What:** `login-check` (`tools-login`) confirms each account a command needs is signed in, and refuses the command
  with the fix when one is not. Both agents run it from a hook before every shell call; a pass is cached per terminal.
- **Why:** Commands that need a signed-in account failed late, after they had spent time or CI money, because nothing
  checked a login before a command ran.
- **Status:** Built
- **Read more:** [ADR 0086](adrs/records/security-and-auth/0086-login-check-before-commands.md) ·
  [tools-login](../tools/login/README.md#competencies)

### One command brings the local site up, another stops its three servers

- **What:** `pnpm dev:up` starts the local database and model, builds the apps, publishes the web apps `tools-dev` finds
  changed, and opens the data service, chat service and local CDN in terminal tabs; `pnpm dev:down` stops those three.
- **Why:** Without it, a developer starts the database and runs the three servers by hand, each in its own terminal.
- **Status:** Built
- **Read more:** [Developer setup](walkthrough/developer-setup.md) · [tools-dev](../tools/dev/README.md#competencies)

### Docs by competency, kept current per spec

- **What:** `docs/README.md` has one table row per competency, this register one section per item, and each project
  README a `## Competencies` section. The definition of done has each change update those READMEs and this register.
- **Why:** The capstone is built to show twelve engineering competencies, so its docs are ordered by competency and show
  what is built and what is planned under each one.
- **Status:** Built
- **Read more:** [Capstone at a glance](README.md) · [Architecture overview](architecture/README.md) ·
  [Walkthrough](walkthrough/README.md) · [AGENTS.md](../AGENTS.md)

### Known limitations and roadmap

- **What:** `docs/limitations-and-roadmap.md`, one page that lists what version 1 does not build, each item with what it
  is and why it is left out, and the work that comes after version 1.
- **Why:** An item that version 1's definition of done does not list is recorded on that page instead of being built.
- **Status:** Built
- **Read more:** [Limitations and roadmap](limitations-and-roadmap.md)
