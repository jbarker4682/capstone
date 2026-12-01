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

Read with this register: the executive view, one short section per competency with its status counts
([docs/README.md](README.md)); the architecture overview, with the C4 level 1 view (this file keeps level 2)
([architecture/README.md](architecture/README.md)); the walkthrough: developer setup, using the demo, and the
presentation script ([walkthrough/](walkthrough/README.md)); and what v1 does not build, every Later row included
([limitations-and-roadmap.md](limitations-and-roadmap.md)).

## Terms
- **C4 container level** (C4 level 2): an architecture diagram style where each box is something deployed or run.
  **C4 level 1** (system context): the system as one box, with the people and outside services around it.
- **Executive view**: a short top-level doc for a reader who will not open the code, one section per competency,
  linking down. **Documented only**: an item v1 records as a limitation or roadmap entry instead of building it.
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
  interface VPC endpoint, synth, SSM Parameter Store, AWS Secrets Manager, dynamic reference, dual-stack endpoint,
  Claude API, unit of work, action (unit of work), group role, orchestrator,
  action metadata, action rule, published action, turn event, form state, shape-only reply, catalog registry,
  composition point, message descriptor, generated fixture, landmark, result placeholder, secret source, secret-name setting, Bitwarden / `bws`, capstone-tooling /
  capstone-local, tools-secrets, seed-local-secrets, Streamable
  HTTP, `ModelClient`, fake-ollama, prompt injection, `gen_ai` attributes, ESLint, cyclomatic complexity, type-aware
  rules, project service, suppressions file, code coverage, LCOV, PKCE, redirect URI, prefix domain, AAAA record,
  schema DSL, lookup, persona, role key, role access, person-assignable role, expand/contract migration, sample set,
  Managed Login v2, branding style, pre-token-generation trigger, self-service scope, choice-based sign-in, feature
  plan, hosted zone, alias record, alternate domain name, ACM, DNS validation, SNI, token endpoint, session cookie,
  caller, active person, deny by default, public allow-list, design token, Terrazzo, design-system option, page
  design-system attribute, contrast pair, menu button, account menu, collapsible panel, mock data, full-height layout,
  window splitter, reflow, rail, raised surface, pager, bare field, sticky header, focus ring, tab stop, A2UI answer,
  text response, NUL, lone surrogate, storable text, rolling and calendar periods, message key, default messages,
  nested descriptor, label default bridge, instant, aggregate, container query, tier, drawer, modal dialog, grab zone,
  Label in Name, placeholder, EventBridge Scheduler, flexible time window, daylight-saving change, UTC day**:
  see [glossary.md](glossary.md).
  **Value renderer registry**: the chat page's one lookup, by kind of value (currency, decimal, integer, date,
  timestamp, text), of how to show a value, with its **comparator** (sort order) and its table **layout hints**
  (right-aligned, one line) beside it.
  **Workspace tabs**: the row of links across the top of every page, one per app in the registry. **Name menu**: the
  signed-in person's name in the header, a menu button with the sign-in option's account menu: Sign out on the demo,
  the personas to switch between on a local run. **Person cookie**: the chat service's `capstone_local_person`
  cookie naming the persona a local run acts as.
  **Writer group**: the one group role a table's grants allow to insert; an action runs under it.
  **Code exchange, signing keys**: the chat service trading the one-time sign-in code for tokens at Cognito's token
  endpoint, and the user pool's published keys (its JWKS, see the glossary) that check the token's signature.
  **`gen_ai` span**: an OpenTelemetry span for one model call, with the generative-AI attributes (operation,
  provider, model, token counts), never prompt or reply text. **Synthesized**: written in CDK and turned into a
  template that the unit tests check; deployed means that template applied to the AWS account.
  **`TABLE_ROW_LIMIT`**: the most rows one data query returns to the chat (200 by default).
- **SBOM** (software bill of materials): the list of every library an app ships, with versions and licenses.
- **Eval set**: questions with known answers, scored on every change. **Red-team suite**: automated attack prompts.
- **E2e (end-to-end) test**: a test that runs the built apps and services and drives them from outside, as a user or
  caller does. **Ollama**: runs AI models on the developer's own machine.
- **ADR**: architecture decision record, in `docs/adr/`.
- **WCAG 2.2 AA**: the Web Content Accessibility Guidelines, version 2.2, level AA, the accessibility standard the
  site meets.

## Architecture overview (C4 container level, draft)

Solid = built and, inside AWS, proven live (T030 and the first deploy runs, 2026-11-13); thick = built and in the
synthesized CDK stack (spec 012 Phase 7), deployed when spec 012 merges; dashed = planned for 12-1. The AWS part
shows the stack as synthesized: the chat API and the data-mcp service inside the VPC. Bedrock is off by default: the
chat function gets `bedrock:InvokeModel` only from a synth with `-c bedrockEnabled=true` (a CDK context flag), so a
deploy opens no Bedrock turns; Bedrock on the demo is after 12-1 (#261). Login (#93) is built; the spend cap (#164,
ADR 0093: model calls per user and day, the number a live setting in SSM Parameter Store, ADR 0094) is built on the
Batch 0 branch (#262), merged in e5d383b (#341) and deployed on 2026-11-30; local runs
and the e2e suites use the Ollama adapter. Since #272, merged in a0fa142 (#321), the chat function runs on the Claude API
(`AI_PROVIDER=claude-api`), and every function reads its secrets by name from AWS Secrets Manager (ADR 0089). On
2026-11-25 the owner deployed the stack from the spec 014 branch and checked its Cognito sign-in live (T008a); the line
styles below still show the state before that deploy. Local `pnpm dev:up` (#336) is a developer command, not a
container, so it is not a box here; its diagram is in [tools-dev](../tools/dev/README.md#how-it-fits-together). Each box drills down to its project README; the AWS decisions are ADRs
[0062](adr/0062-aws-demo-hosting.md) to [0065](adr/0065-github-actions-ci-and-cd.md) and
[0068](adr/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md).

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/d2928fec-6b0d-4bee-9b7a-344057a18eb1/version/v0.1/edit)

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
    subgraph vpc[VPC, IPv6 egress only]
      chatapi[platform-chat-app on Lambda<br/>behind OAC: health, trace relay,<br/>chat API, agent host]
      datamcp[platform-data-mcp-app on Lambda<br/>read-only MCP data tools,<br/>AWS_IAM Function URL]
      migrate[platform-db-migrate-app<br/>on Lambda: install, migrate, seed, reset]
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

  user -->|<demo-domain>| cdn
  cdn --> host
  host --> chatui
  chatui --> ds
  host -->|picker sets html data-ds-system,<br/>every root follows it| ds
  dsopts --> ds
  host -.-> cognito
  host ==>|Web Vitals spans to /api/chat/traces,<br/>session check GET /me, sign-in exchange POST /session| chatapi
  chatui ==>|same-origin /api/chat via CloudFront, session cookie:<br/>POST /turns as SSE of A2UI, POST /actions| chatapi
  chatapi ==>|IPv6: code exchange, signing keys| cognito
  chatapi ==> brep
  brep ==>|inference profile| bedrock
  chatapi -->|local runs: AI_PROVIDER=ollama| ollama
  chatapi ==>|IPv6, AI_PROVIDER=claude-api,<br/>key from the secret source| claudeapi
  chatapi ==>|logins chat_wrtr_lgn, chat_fin_orc_lgn,<br/>fin_rdr_lgn read-only| pg
  chatapi ==>|MCP over Streamable HTTP,<br/>signed internal context;<br/>SigV4, service lambda| datamcp
  datamcp ==>|fin_rdr_lgn, read-only| pg
  chatapi ==>|IPv6 dual-stack, by name| secretsmanager
  chatapi ==>|IPv6 dual-stack, GetParameter<br/>under /capstone/demo/chat/| parameterstore
  datamcp ==>|IPv6 dual-stack, by name| secretsmanager
  chatapi ==>|spans| xrep
  datamcp ==>|spans| xrep
  xrep ==> xray
  migrate ==>|IPv6 dual-stack, by name| secretsmanager
  migrate --> pg
  migrate -->|logs, active tracing| xray
  scheduler ==>|nightly 04:00 New York:<br/>reset the demo tenant| migrate
  audit --> pg
  ci --> tools
  tools -->|design-tokens: token folders,<br/>themes and contrast per option| dsopts
  ci -->|deploy.yml through OIDC| oidcrole
  oidcrole -->|CDK deploy, release| cdn
  devflow --> ci
  devflow -->|review keys with bws,<br/>inside tools-secrets| bitwarden
```

## 1. System design and architecture

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Micro-frontends with module federation, one contract | Built | host-app, federation-core, tools-build | Web | ADR 0015, 0017 |
| Immutable releases behind a registry pointer | Built | tools-deploy, host-app | CDN + registry | ADR 0018 |
| Database per tenant, one schema per domain, dependencies point to iam | Built | platform-shared-iam-data, platform-shared-fin-data, platform-shared-chat-data | Tenant database | ADR 0036, 0037, 0073 (each domain grants its own reads of iam) |
| Enforced module boundaries and layers | Built | tools-lint, tools-workspace-generators | All | ADR 0025, 0026 |
| Decisions recorded as ADRs | Built | docs/adr | All | 93 ADRs (0001-0094; 0082 unused) |
| Complexity limits in lint and type-aware rules in typecheck, on production and tooling code | Built | tools-lint, tools-workspace-generators | All | ADR 0080; #255 commit 1, merged in 1323ea2 (#259): complexity 15, nesting depth 3, 4 parameters and 3 nested callbacks in `lint`; typescript-eslint's type-aware rules through the project service inside every project's `typecheck`, tests excluded from both; the findings that existed then (54 of each) recorded in suppressions files, fixed under #258 (Later) |
| Unused files, exports and dependencies found on every CI run (knip) | Built | tools-lint | All | ADR 0080; #255 commit 3, merged in 1323ea2 (#259): `tools-lint:knip` over the whole workspace in `ci.yml`'s `verify`, never cached; `knip.json` tells knip how our projects start (tools-* bring Vitest, ESLint and Playwright; fixtures are their parent's code); the findings that existed then (7 unused dependencies, 144 unused exports and 150 unused types in 116 files, 1 duplicate export, 1 catalog reference outside the catalog) recorded and fixed under #258 (Later) |
| Third-party frameworks behind one entry-point library each; tooling only through tools projects | Built | platform-shared-tracing, tools-observability | All | spec 013 phase 2 plan (04-claude.md) |
| Agent host with MCP tools over deterministic operations | Built | platform-chat-app, platform-data-mcp-app, platform-shared-fin-data, tools-infra, platform-data-mcp-e2e, platform-chat-e2e | Platform | ADR 0041, spec 012; Phase 3 (#216): the two-phase agent loop behind `POST /turns` and the three read-only MCP tools; Phase 7 (#221): the data-mcp service as its own Lambda behind an `AWS_IAM` Function URL that only the chat Lambda may call (SigV4, service `lambda`), both in the VPC; synthesized and unit-tested in CDK (ADR 0068), deployed by the owner from the spec 014 branch on 2026-11-25 (T008a, #307); Phase 8 (#246): `platform-data-mcp-e2e` calls the built data service from outside (stateless Streamable HTTP, exactly the three read tools, SQL in a filter read as a value) and `platform-chat-e2e` runs a turn through it on a fresh tenant database; the signed context: ADR 0077; live: a chat turn on the demo answered through the Claude API with three data tool calls (2026-11-26, recorded in #321) |
| Single architecture overview, drilling down per project | 12-1 | docs/architecture | All | this file (the C4 level 2 view above); #111: [docs/README.md](README.md) (executive view by competency), [docs/architecture/README.md](architecture/README.md) (architecture overview with a C4 level 1 view), [docs/walkthrough/](walkthrough/README.md) (developer setup, using the demo, presentation script), [docs/limitations-and-roadmap.md](limitations-and-roadmap.md); Batch 0 merged in e5d383b (#341) and deployed on 2026-11-30 |
| Domain metadata handed in at one composition point | Built | platform-chat-app, runtime-agnostic-chat-contracts, runtime-agnostic-shared-data-contracts, chat-page | Platform, Web | ADR 0069, 0074; spec 012 Phase 4a (#222): the chat service's `cli.ts` is the only chat module that names `fin`; it hands the routes, the agent loop and the surface builder `finDatasets`, `publishedActions(finDatasets)`, `recordHistory` and `changesSince`; the contracts and the page name no domain, and their tests run on generated data |
| Agnostic layers outside the Form path | Later | platform-data-mcp-app, platform-shared-fin-data, platform-shared-postgres, design-system | Platform | #241: the data service's datasets handed in by its `main.ts`, the query engine moved out of `platform-shared-fin-data`, and those projects' tests on generated data |

## 2. Frontend

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| React host with TanStack Router, failure and loading states | Built | host-app | Web | ADR 0019, spec 007 |
| Design system with tokens (Terrazzo) | Built | design-system, tools-design-tokens | Web | ADR 0016 |
| Design-system options with a run-time picker and build-time contrast checks | Built | design-system, tools-design-tokens, host-app, chat-page | Web | [ADR 0092](adr/0092-design-system-options-chosen-at-run-time.md); #309 (spec 014), merged in a0fa142 (#321): two options, ours and one from a Figma Community template, each a token folder with light and dark; `tools-design-tokens` builds each one and fails the build on any of the 13 contrast pairs below WCAG 2.2 AA in either theme (ten at first, three more on the raised surface with the chat layout rules, #325); the picker, on the Design system page since #325, sets `data-ds-system` on `<html>` and every micro-frontend's root follows it; the sign-in failure screens stay on our default; the app shell's navigation and `Page` container, and the chat page laid out with `Stack` ([design-system README](../libs/design-system/README.md), [tools-design-tokens README](../tools/design-tokens/README.md), [host-app README](../apps/web/ui/host/app/README.md#design-system-and-layout)) |
| Accessibility, WCAG 2.2 AA checked in tests (axe) | Built | design-system, tools-test-e2e, chat-e2e | Web | ADR 0010; spec 012 Phase 8 (#246): `chat-e2e` checks every chat journey step on the real stack; a conversation of two answers repeated landmark names, so a `Card` is now an `article` and the `Table` pager and details panel named groups |
| Generic results rendering (presentational table) | Built | design-system, chat-page | Web | ADR 0042; spec 012 Phase 3 (#216): `Table` reports sort, filter and page changes, and `chat-page` sorts, filters and pages the rows in the browser; Phase 5 (#218): `Table` row selection with a details panel beside the table that wraps under it on a narrow screen; Batch 1 (#349, on the #353 branch): one-line headers and `nowrap` columns (`TableColumn`'s generic `numeric` and `nowrap`), the details panel only while a row is selected, and the page's table cells, cards, sent Forms and row history rendered through one value renderer registry keyed by the kind of value, with a comparator and layout hints per kind, so no view branches on a column's type and timestamps sort as instants (#344); left: the Batch 1 merge |
| A2UI messages rendered in chat, streamed over SSE | Built | chat-page, chat-app, platform-chat-app, runtime-agnostic-chat-contracts, chat-e2e | Web | spec 012, ADR 0075; Phase 3 (#216): the service builds and checks the messages, the page renders `DataTable` and `Card` through the catalog only; Phase 4 (#217): the page renders a metadata-driven `Form`, and an action's `updateDataModel` reply updates the answer's table and card in place (live sync); Phase 8 (#246): `chat-e2e` asks through the host on the real stack, and the streamed table and card agree on figures read from the database; deployed 2026-11-25 (T008a, #307), and a chat turn on the demo answered through the Claude API with three data tool calls (2026-11-26, recorded in #321); Batch 1 (#348, on the #353 branch): a summary card whose every measure is null says no rows matched instead of showing "-", and malformed card values show an error alert; left: the Batch 1 merge |
| Chat catalog registry | Built | runtime-agnostic-chat-contracts, platform-chat-app, chat-page | Platform, Web | ADR 0074; spec 012 Phase 4a (#222): `chatCatalog`, one entry per component (its schema, what it shows, its state, its description), with each entry's parts found by schema identity; the service's builder registry and the page's view registry each have one function per entry, typed so an entry without one fails to compile, and no code checks a component name; the plan prompt's component lines come from the entries' descriptions |
| Generic metadata-driven Form | Built | chat-page, runtime-agnostic-chat-contracts, platform-chat-app | Web | ADR 0069; spec 012 Phase 4a (#222): one `FormView` for any published action: controls from column metadata, the shared field and rule checks before sending, the service's refusals on their fields, default Submit and Cancel labels that props or messages override, a confirm before discarding a changed Form, a sent or cancelled Form shown read-only, and a `409` notice when it was already completed; tested in real Chromium on generated actions; Phase 8 (#246): `chat-e2e` submits, cancels, reopens and meets an already completed Form on the real stack; Batch 1 (#243, on the #353 branch): a sent Form's amounts in the surface currency, its fields carrying the column's unit (`measure`, optional, so Forms saved before still read); left: the Batch 1 merge |
| User-facing text as message descriptors | Built | runtime-agnostic-shared-data-contracts, runtime-agnostic-chat-contracts, platform-shared-iam-data, platform-chat-app, chat-page | Platform, Web | ADR 0074; spec 012 Phase 4a (#222): labels and refusals cross layers as `{ id, values, defaultMessage }`, never as English text; each module exports its keys and `en-US` messages; the page formats them with a `formatMessage` stand-in of react-intl's shape, and an app overrides any of them by spread; Batch 1 (#328 part 1, on the #353 branch): a descriptor's values may be descriptors themselves (a nested descriptor, such as a measure's "Total {column}" naming the column's own label), formatted inner first by `formatDefault` and the page's `formatMessage` |
| Column labels from domain message files | 12-1 | runtime-agnostic-shared-data-contracts, runtime-agnostic-chat-contracts, platform-shared-iam-data, platform-shared-fin-data, platform-chat-app, chat-page | Platform, Web | #328 part 1 and #317, in Batch 1 (#353, on its branch): each column's metadata carries its label's message key (`columnMetadata.messageKey`), set by the schema helpers when they define the column (`table()` and `lookup()`: `data.<dataset>.<column>`, or a shared `data.audit.<column>` for the audit columns), so no code derives a label from a column key and `labelOf` is gone; `fin` and the audit columns export their keys and `en-US` text (`finMessageKeys`, `finDefaultMessages`, `auditMessageKeys`, `auditDefaultMessages`), registered once in the chat service's `cli.ts`; measure labels are one message per aggregate (`measureMessageKeys`, `catalogMessages`) naming the column's label as a nested descriptor; until the browser loads locale files (#352) the service fills each label's `defaultMessage` with the registered text (the label default bridge); "Category id" reads "Category" and "Updated by user id" reads "Updated by"; tests derive the expected keys from `finDatasets` and run the audit keys on generated tables; left: the Batch 1 merge |
| Demo layout: workspace tabs, name menu, collapsible chat history, one chat column, a component showcase per design system, a full-height chat with a resizable history panel, layout and style rules | 12-1 | design-system, host-app, chat-page, chat-app, design-system-sample-app | Web | #325, six commits on the Batch 0 branch (#262): 3b2e591 the design system's tab-style `NavList`, `MenuButton`, `CollapsiblePanel` and the picker in the library; 347924b the host's workspace tabs from the registry and the name menu with Sign out, each page owning its h1 and width; 9917270 the chat page's one title, collapsible history with delete, one column and local dates; b4552b7 the Design system page: the picker and every exported component with mock data, a 24-row table that sorts, filters and pages, checked with axe in `host-e2e` ([design-system-sample-app README](../apps/web/ui/design-system-sample/app/README.md)); the fifth, the full-height chat: the host gives a page the whole height under its header ([contract](architecture/micro-frontends.md#contract)), the history panel and the chat area each scroll on their own, the panel resizes by its window splitter (drag or arrow keys) and closes to its rail past its minimum, a welcome with the person's first name and suggested questions, a one-line conversation header and a docked question box; on a small window or at 400% zoom it stacks and scrolls as one page (WCAG 1.4.10) ([chat-page README](../libs/web/pages/chat/README.md), [design-system README](../libs/design-system/README.md)); the sixth, the chat tab's 21 layout and style rules ([chat-page README](../libs/web/pages/chat/README.md#layout-and-style-rules)): equal space around the header's name menu, its focus ring drawn inside; New Chat in the history panel's bar and an icon-only one on its rail; each conversation, question, text response and A2UI answer a raised block of its own (questions at the column's end, at most 70% wide; text responses at its start, at most 85%; A2UI answers the column's full width); every table's count ("1-4 of 4 records", "(filtered from N)" while filtered) with Previous and Next only past one page, and its own scroll area with a sticky header; the question box as one rounded box whose text area grows to 8 lines (Enter sends, Shift+Enter adds a line); anything that overflows scrolls inside its own space, the answer block a tab stop only while it does; and the contrast pairs on the raised surface extended to the text and controls now on it; agent text replies, the agent's own reply with no component, are Later (#339); Batch 0 merged in e5d383b (#341); Batch 1 (#350, on the #353 branch): the responsive chat layout, three tiers by the page row's width through container queries over named rem lengths (`chat-layout.ts`: the history panel beside the chat from 57.5rem, only its rail from 40rem, below that or on a window under 30rem high neither, with a "Chat history" button), the history as a drawer (a react-aria modal dialog) where the row has no room for the panel, closing on any pick, one column of at most 75rem with at least 3rem of side space, nothing scrolling sideways at 320px; the splitter's line on the panel's border, its grab zone 4px over the panel and 20px over the chat; "Recent Conversations" with each conversation's and each turn's time, the history's time beside its link (Label in Name, WCAG 2.5.3); the question box as one frame with a placeholder and Ask beside the text, one element across the welcome and a conversation; a keyboard-only focus ring; wider spacing in cards, fields, forms and lists; bold initials in the host's name menu; the `font.size.lg` and `font.weight.bold` tokens ([chat-page README](../libs/web/pages/chat/README.md#layout-and-style-rules), [design-system README](../libs/design-system/README.md)); left: the Batch 1 merge |
| Internationalization | Later | chat-page, runtime-agnostic-chat-contracts, runtime-agnostic-shared-data-contracts, platform-shared-iam-data, platform-shared-fin-data, platform-chat-app | Web | #239: formatjs's `formatMessage` in place of the stand-in, and locales; #352 (#328 part 2): each domain's locale files, extracted from its default messages and loaded by the browser, after which labels no longer carry the registered text as their default |
| A2UI views in a shared web UI library | Later | chat-page | Web | #240: only if a second app needs them |
| Storybook | Later | design-system | Web | #11 |
| Content Security Policy | Later | host-app | Web | #115 stretch |

## 3. Backend and API

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Node HTTP service with health check and typed config | Built | platform-chat-app | Platform | README |
| Shared validated contracts (zod) across browser and server | Built | runtime-agnostic-chat-contracts, runtime-agnostic-shared-data-contracts | Platform, Web | spec 011 |
| Chat API with SSE streaming | Built | platform-chat-app, platform-chat-e2e | Platform | spec 012, ADR 0075; Phase 3 (#216): `POST /turns` with progress events, a heartbeat, and one answer or error event after the turn commits; Phase 8 (#246): `platform-chat-e2e` streams a turn from the built service through the real data service and database; deployed 2026-11-25 (T008a, #307), and a chat turn on the demo answered through the Claude API with three data tool calls (2026-11-26, recorded in #321) |
| Rate limiting (token bucket on the trace relay) | Built | platform-chat-app | Platform | spec 013 |
| Rate limiting for the chat routes | Built | platform-chat-app, platform-chat-e2e | Platform | spec 012 FR-038; Phase 6 (#219): one `rateLimited` wrapper on `POST /turns`, `/actions`, `/turns/:id/refresh` and `/traces`, a bucket per route per acting owner, sized by `RATE_LIMIT_BURST` and `RATE_LIMIT_PER_MINUTE`, refusing with `429` before the body is read; Phase 8 (#246): `platform-chat-e2e` gets the `429` from a built service of its own |
| Failed data commands logged with the request's trace, never values | Built | platform-chat-app, platform-data-mcp-app, platform-shared-iam-data, platform-shared-fin-data | Platform | spec 012 FR-020; Phase 6 (#219): `failureFields` gives the class, code and constraint only; each service's catch logs them with the trace the request wrote its rows with; #222: `failureFields` moved to `platform-shared-iam-data`, which `platform-shared-fin-data` re-exports for the data service until #241 |
| Live settings through a parameter source (Parameter Store on AWS) | 12-1 | platform-shared-parameters, runtime-agnostic-shared-config, platform-chat-app, tools-infra | Platform | #164, ADR 0094: `ParameterSource` and `readLiveSetting` beside the settings reader; the `env` and `aws-ssm-parameter-store` options chosen by `PARAMETER_SOURCE`; `GetParameter` of `PARAMETER_PREFIX` + name on the dual-stack endpoint, cached a minute, missing = the default; the chat function's `ssm:GetParameter` on `/capstone/demo/chat/*` only, no parameter written by the stack; first live setting `MODEL_CALLS_PER_DAY`; built on the Batch 0 branch (#262, commit 76f7389); merged in e5d383b (#341) and deployed on 2026-11-30; left: the first live refusal |
| Idempotency keys, OpenAPI from zod | Later | platform-chat-app | Platform | #115 stretch |
| Request lifecycle | Later | platform-chat-app | Platform | #96 |

## 4. Data

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Schema as code, generated and fingerprinted migrations | Built | tools-schema, *-data libraries | Tenant database | ADR 0035, 0046, 0055 |
| Roles and row-level security per user | Built | platform-shared-iam-data, platform-shared-postgres | Tenant database | ADR 0038, 0070 (role names), 0073 (platform groups in platform-shared-postgres); spec 012 Phase 3 (#216): read-only pools (`readOnly`) as a second control for the MCP data service; Phase 5 (#218): the chat service's read-only `fin_rdr_lgn` pool for the stale check and row history |
| Audit trail, identity history, records updated in place | Built | platform-shared-iam-data, platform-audit-app | Tenant database | ADR 0034, 0039, 0056 |
| Atomic writes across domains, each under its own domain's writer group (unit of work) | Built | platform-shared-iam-data, platform-shared-postgres, platform-db-migrate-app, platform-chat-app, tools-infra | Tenant database | ADR 0070; #231 P3: `withUnitOfWork`, actions declared on `table()`, every `*_by_db_role` recording the group a write ran as; P4: the chat and fin orchestrator (`chat_fin_orc_grp`, switch-only memberships, `<tenant>_chat_fin_orc_lgn` with no default role) provisioned by every install, its password on the chat function (a file until #272 commit 4, now read through the secret source), and the privilege boundary proven against PostgreSQL (iam-data and chat-app `unit-of-work.test.ts`, the postgres bootstrap and db-migrate install tests); #222 T041, T043: `POST /actions` runs a submit's action and its turn event in one unit on the orchestrator login, and the chat service holds no fin writer login |
| Action rules declared once on the schema | Built | runtime-agnostic-shared-data-contracts, platform-shared-iam-data, platform-shared-fin-data, chat-page | Tenant database, Web | ADR 0069; spec 012 Phase 4a (#222): a rule (`maxDate`, bound `today`) declared on an action; the same `checkActionRules` runs in the Form and in the unit of work before any SQL, and generation adds a `<table>_validate` trigger (today in the request's time zone) as the last check; `addExpense`'s date rule is the first |
| Published actions | Built | runtime-agnostic-shared-data-contracts, platform-shared-iam-data, platform-shared-fin-data, platform-chat-app, platform-data-mcp-app | Platform | ADR 0069; spec 012 Phase 4a (#222): `datasetMetadata` lists each dataset's actions (name, kind, field keys, rules) and whether it keeps a history; `describe_datasets` lists them; a plan and `POST /actions` may use only these, and a system-create action never |
| Turn events: an append-only record of what the user did with each Form | Built | platform-shared-chat-data, platform-chat-app | Tenant database | ADR 0067, 0069; spec 012 Phase 4a (#222 T040): `chat.turn_events`, at most one per Form (unique turn and component), written in the submit's unit of work or alone for a cancel, and read back by history and the audit trail |
| Migration job with run history | Built | platform-db-migrate-app | Platform | ADR 0040, 0057 |
| Metadata-driven reads and summaries (any column) | Built | platform-shared-fin-data | Tenant database | ADR 0048 |
| Swappable fuzzy matcher (pg_trgm) | Built | platform-shared-fin-data | Tenant database | ADR 0049 |
| PostgreSQL on Amazon RDS for the demo, migrated by the job inside AWS | Built | platform-db-migrate-app | Tenant database | spec 013 T030 (install and seed through the migration Lambda) |
| Repeatable demo seed and reset, soft-deleting only | Built | platform-db-migrate-app | Tenant database | spec 013 FR-015; spec 014 Phase 2 (#271): per persona, from the `PERSONAS` registry: distinct sample sets for `local.developer`, `avery.collins` and `jordan.patel` (none for `riley.morgan`), `seed` adding a set only when the persona has no live sample rows, and `reset [--persona <login>]` soft-deleting every live expense of each persona in one transaction before adding its set again (the demo personas by default); #164 (ADR 0093): the demo's reset is on demand, by the owner, without a redeploy (`pnpm nx run tools-infra:invoke-migrate -- --command reset --tenant demo`); it leaves the chat rows, so no one's model-call cap resets; since #351 it also runs every night (the next row) |
| Scheduled demo data reset | 12-1 | platform-db-migrate-app, tools-infra | Tenant database | #351 in Batch 1 (#353, on its branch), ADR 0093 amended 2026-11-30: an EventBridge Scheduler schedule (`DemoResetSchedule` in `tools/infra/src/demo-stack.ts`) invokes the migration Lambda with `{"command":"reset","tenant":"demo"}` every day at 04:00 America/New_York (the seed dates rows by the UTC day, the same date then, and outside the daylight-saving change), flexible time window off, no retry and dropped after 30 minutes (two overlapping resets could add a sample set twice; a per-persona lock is Backlog, #356), through the role CDK makes for it, which may only invoke that function; synthesized and unit-tested (the exact input, the expression and time zone, the retry policy, no em dash); a failed night trips `MigrateErrorsAlarm`; left: the merge, the deploy, the first scheduled run |
| Tenant bootstrap and install without a superuser (the RDS master user); TLS settings from the URL | Built | platform-shared-postgres, platform-db-migrate-app | Tenant database | spec 013 FR-014 |
| Backup and restore, pooler, upgrade migrations after go-live | Later | | Tenant database | #92, #120, #121 |
| Retrieval over user text (pgvector) | Later | | Tenant database | #113 |

## 5. Cloud, CI and CD

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Nx monorepo on pnpm, no plugins, tools as projects | Built | tools/* | Delivery | ADR 0002-0005 |
| Only apps are built; outputs in one place | Built | tools-build | Delivery | ADR 0011, 0013, 0014 |
| PR gate: affected lint, typecheck, unit, functional, e2e and Lighthouse, started by hand, reported as a required `verify` commit status | Built | tools-infra, GitHub Actions | Delivery | spec 013 Phases 3-4 (#167, #173), proving run 43370705839 passed; required by the `Require CI on main` ruleset since spec 013's merge (ADR 0065) |
| One `verify` status from split CI jobs, SonarQube Cloud's gate deciding merges and deploys, deploys that skip already-verified files | Built | tools-infra, GitHub Actions | Delivery | ADR 0084; #284, merged in 1a1a2a3 (#291): `ci.yml` checks, then e2e and sonar side by side, then verify-status; `deploy.yml` skips re-checks for a verified merge; `sonar-main.yml` scans main after each merge |
| Remote build cache in CI (Nx Cloud) | Built | nx.json | Delivery | ADR 0023, 0065: `ci.yml` reads it (read-only token), `deploy.yml` writes it; deploy run 43477875504 got 3 of 7 tasks from the remote cache |
| Publish web host and remotes to CloudFront + S3, same-origin API routing | Built | tools-deploy, host-app, chat-app | CDN + registry | ADR 0062; spec 013 Phases 4-5, T030 (versions A and B live) |
| Infrastructure as code: AWS CDK stacks in TypeScript, checked by synthesized-template assertions, synth with no AWS access | Built | tools-infra | Delivery | ADR 0062, 0064; spec 013 Phase 4, deployed in T030 |
| SonarQube Cloud analysis with every project's coverage, secretless (GitHub OIDC) | Built | tools-infra, GitHub Actions | Delivery | ADR 0080 item 8; #255 commit 4, merged in 1323ea2 (#259): a `sonar` job in `ci.yml` (pull requests into `main`) and in `deploy.yml` (pushes to `main`), the only jobs beside `deploy` with `id-token`, running no project code; every project's LCOV from `dist/reports`; its quality gate decides `verify` and deploys since ADR 0084, with an owner-only skip; entry points, launchers and tool configs left out of coverage (ADR 0085); first real runs with #255's pull request and merge |
| Deploy the CDK stacks from GitHub Actions through OIDC | Built | tools-infra, GitHub Actions | Delivery | ADR 0064, 0065; `deploy.yml` runs on every push to `main`: runs 43466627004 (attempt 3) and 43477875504 passed, smoke test included; the automatic restore has not had to run |
| CI base from the branch's last passing run, else the merge base with main | Built | tools-infra, GitHub Actions | Delivery | ADR 0065; spec 013 Phase 4 |
| Deploy the chat API on Lambda and the migration job to one AWS demo environment | Built | platform-chat-app, platform-db-migrate-app | Platform | ADR 0062; spec 013 T030 |
| Chat in the VPC with Bedrock and X-Ray interface endpoints, a data-mcp Lambda only chat may call, secrets by name and a rotatable context key | Built | tools-infra, platform-chat-app, platform-data-mcp-app, platform-shared-postgres, platform-shared-iam-data, platform-shared-telemetry | Platform | ADR 0068, 0089; spec 012 Phase 7 (#221): `CapstoneDemoStack` synthesized and unit-tested; #272 commit 6, merged in a0fa142 (#321): the secrets moved from SSM parameters to AWS Secrets Manager and the chat function to the Claude API, synthesized and unit-tested; deployed by the owner from the spec 014 branch on 2026-11-25 with the steps in `tools/infra/README.md` (T008a, #307); `deploy.yml` deployed the merge on 2026-11-26 (run 45898782669: deploy, seed, release and smoke test passed; the run shows failed only because its `verified` shortcut job crashed on the large diff, so the full checks ran instead) |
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
| Manual OpenTelemetry spans (HTTP server, SQL, model) and a SigV4-signed OTLP exporter for X-Ray, no collector | Built | platform-shared-tracing, platform-shared-telemetry, platform-shared-postgres, platform-shared-ai-providers, platform-chat-app, platform-db-migrate-app | Platform | ADR 0063; spec 013 FR-017 |
| Browser spans relayed through the same-origin chat service (`POST /traces`) | Built | platform-chat-app, platform-shared-telemetry | Platform | ADR 0063; spec 013 contracts 4.3 |
| OpenTelemetry traces from browser to chat API to model and SQL, in X-Ray/CloudWatch | 12-1 | platform-chat-app, platform-data-mcp-app, chat-page, web-shared-telemetry, runtime-agnostic-shared-telemetry-contracts, platform-shared-telemetry, tools-infra | All | ADR 0063, 0068, 0079; spec 013 T030: health and browser spans in Transaction Search; model and SQL spans with spec 012; Phase 3 (#216): the MCP service's spans and rows join the turn's signed trace; Phase 7 (#221): browser turn and action spans with an attribute allowlist, sent through the relay, whose `traceparent` the turn and action requests carry, a `gen_ai` span per Bedrock call, and per-hop trace tests in the chat and data-mcp services; the X-Ray interface endpoint both services export through is synthesized in CDK and deployed 2026-11-25 (T008a, #307), but no such trace is recorded as seen on AWS yet; left: one browser turn's trace seen in X-Ray |
| Trace ID on every log line | Built | platform-shared-logging, platform-shared-tracing | Platform | spec 013 FR-016 |
| SLOs, dashboards, collector, sampling | Later | | All | #50, #112 |

## 8. Security

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Secrets never committed and never in a file | Built | platform-shared-postgres, apps, tools-test-e2e, tools-infra | Platform | ADR 0043, superseded for files by ADR 0089; spec 012 Phase 8 (#246): the e2e suites ran the built services with no password in any setting; #272 commit 4, merged in a0fa142 (#321): no `*_FILE` setting is left, each service names its passwords and context key in `*_SECRET` settings read through the secret source, and the e2e targets hand the built services the admin password and generated passwords and signing key as environment variables (`with-postgres --admin-password-env`, `--secret-env`), with nothing written to a file; #272 commit 5, merged in a0fa142 (#321): the review and login tools read no key file (`XAI_API_KEY_FILE`, `GEMINI_API_KEY_FILE` and `~/.config/capstone/*` are gone), and every credential a developer holds is listed, without values, in `docs/tooling/developer-credentials.md`, which also names the ones that are still files managed by a vendor tool or not yet moved; #272 commit 6, merged in a0fa142 (#321): the demo stack sets no `*_FILE` or SSM setting, and its template holds no secret value (Secrets Manager generates each one; the RDS master password is a dynamic reference), asserted by `tools-infra`'s unit tests |
| Secrets read by name on AWS, so each service's role names exactly its own secrets | 12-1 | platform-chat-app, platform-data-mcp-app, platform-db-migrate-app, tools-infra | Platform | ADR 0062, 0068, 0089; spec 012 Phase 7 (#221) copied SSM SecureStrings named one by one into files at cold start (`materializeSsmFiles`); #272 commit 4 removed that copying: each service reads its secrets by name through the secret source (`aws-secrets-manager` on AWS); #272 commit 6, merged in a0fa142 (#321): the demo stack declares the ten Secrets Manager secrets under `capstone/demo/` (the admin and six login passwords and the two context keys generated by Secrets Manager, the Claude key created empty for the owner to paste), all retained, and grants each function read on exactly its own (`grantRead`), its settings naming them; synthesized and unit-tested; deployed by the owner on 2026-11-25 (T008a, #307: Secrets Manager answered over IPv6 from the subnets, the template held no secret value, `recreate` ran with the new logins), and a turn on the demo answered through the Claude API with the key read from Secrets Manager (2026-11-26, recorded in #321); left: the price check #272's plan sets, not recorded |
| Tenant and user isolation in the database | Built | platform-shared-iam-data | Tenant database | ADR 0038 |
| Secrets read through one injected secret source: Bitwarden locally, AWS Secrets Manager on AWS, generated in memory for tests | Built | platform-shared-secrets, runtime-agnostic-shared-secret-contracts, runtime-agnostic-shared-config | Platform | ADR 0089; #272 commit 2: the secret-source registry (`env`, `aws-secrets-manager` with a cache and the dual-stack endpoint) and the in-memory source, tested on generated values; commit 3: the chat service reads the Claude API key through it, per request; commit 4: the database passwords and the context key move to it in the chat, data-mcp, audit and migration services and the e2e targets, and the chat and data-mcp pools open on first use (`lazyDatabase`); commit 5, merged in a0fa142 (#321): the tools read their keys from Bitwarden themselves (the next row), and the root README sets up each developer's Bitwarden projects and keychain tokens; commit 6, merged in a0fa142 (#321): the demo stack moves to it, each function with `SECRET_SOURCE=aws-secrets-manager` and its secret names, synthesized and unit-tested; deployed 2026-11-25, when `recreate` read the new logins from Secrets Manager (T008a, #307) |
| Tooling keys read from Bitwarden inside the tool's process | 12-1 | tools-secrets, tools-review, tools-login | AI dev workflow | ADR 0089; #272 commit 5, merged in a0fa142 (#321): `readToolSecret` lists the developer's `capstone-tooling` project with `bws`, the token only as `BWS_ACCESS_TOKEN` in `bws`'s own environment and never on a command line, and no key from a file or the tool's own environment; the review seats read the xAI and Gemini keys through it; the login check's `bitwarden-tooling` account lists the project and warns when `state_opt_out` is not set; `seed-local-secrets` creates the local project's generated values once, never changing one; tested with a fake `bws`, no real one; left: which token seeds `capstone-local` (an owner decision, #272) |
| Secret scanning before commit (gitleaks, staged changes) with an allowlist for content digests | Built | .githooks, tools-infra | Delivery | spec 013 Phase 1 and 3 |
| Secret scanning in CI (the branch's commits); push protection | 12-1 | GitHub Actions | Delivery | #18 comment, spec 013 Phase 3: `ci.yml` runs gitleaks over the branch's commits (built); left: push protection |
| Least-privilege CI token, pinned actions (asserted by tests) | Built | tools-infra, GitHub Actions | Delivery | ADR 0064, 0065; spec 013 Phase 3; in use since deploy run 43466627004 |
| Login as a predefined demo user (Amazon Cognito) | 12-1 | platform-shared-iam-data, platform-chat-app, host-app, runtime-agnostic-chat-contracts, chat-page, federation-core, tools-infra, design-system | Platform, Web | #93 reduced, #122; spec 014 Phase 1 (#270): the sign-in bodies and codes (`meResponse`, `sessionRequest`, `unauthorized`, `forbidden`, `unavailable`), the registry's `auth`, the page's sign-in messages; the IPv6 (AAAA) check of a Cognito prefix domain found addresses, so the chat service trades the sign-in code (#265); Phase 2 (#271): `iam.roles` and `iam.titles` as lookups, each profile's login, role key and title, the three persona users added by an expand/contract migration, roles declared once in the schema DSL (each domain's `domain()` declares its role access; fin's role accessor and the person-assignable roles derived, ADR 0090), `LOGIN_READS` granted to fin's reader, and `meResponse` with first and last names and a text `role`; the Cognito infrastructure step after Phase 2 (ADR 0091; synthesized and unit-tested in `tools-infra`, deployed and checked live by the owner, T008a, 2026-11-25, results on #307): Managed Login v2 on the prefix domain `capstone-demo-users` with a branding style, password as the only sign-in method (choice-based sign-in), a `V2_0` pre-token trigger that removes `aws.cognito.signin.user.admin` from every access token, `admin_only` recovery and admin-only creation, the demo on `https://<demo-domain>` (its own ACM certificate, A and AAAA alias records, sign-in returning to `/capstone`), the chat function's `AUTH_MODE=cognito` and Cognito settings, the `HostAuth` output, `provision-demo-users` for the three personas, and an in-subnet probe for the token endpoint and the signing keys over IPv6; T008a's live check passed (deploy, probe, personas, Managed Login sign-in for each with a `scope` of only `openid`, password change refused, sign-up and forgot-password refused); Phase 3: the chat service's sign-in: `POST /session` trades the Managed Login code at Cognito's token endpoint and sets the `HttpOnly` session cookie `capstone_demo_session`, every route except the public allow-list needs a caller (deny by default), the caller is an active person looked up by login (`AUTH_MODE=cognito` on AWS, `local` with `OWNER_ID` locally and in tests), `GET /me` returns the caller, data calls are signed with the caller's user and role, and the page reports a `401` to the host; Phase 4 (#310): the host's sign-in options picked by the registry's `auth.kind` (`none` by default, `cognito`), Managed Login with PKCE, the session check gating the workspace (signed out: a redirect straight to Managed Login, #312, and no micro-frontend loads), the header's name, login and title with Sign out, sign-out on a micro-frontend's `401`, and `release-s3` copying `HostAuth` into `registry.json`; local persona switching (#335, on the Batch 0 branch, #262): with `AUTH_MODE=local` and the host's `local` sign-in option (`registry/local.json`), the name menu lists the active personas from the chat service's `GET /people` with the current one checked (`MenuButton`'s `selected`), and picking one sets the `HttpOnly` person cookie `capstone_local_person` (`POST /session`) and reloads, so every later request acts as that persona through the same active-person lookup, else as `OWNER_ID`; `DELETE /session` clears it after a refused request; each sign-in option gives the frame its account menu (`cognito`: Signed in as and Sign out, unchanged on the demo); never deployed, since the live release writes the stack's `auth` ([platform-chat-app README](../apps/platform/chat/app/README.md#sign-in-and-session), [host-app README](../apps/web/ui/host/app/README.md#sign-in)); moved to Backlog (PR #321): the Auditor's read-only access across users (#316) and the sign-in browser tests (#318); left: the first live sign-in after the merge (T021) |
| Signed internal context; prompt-injection threat model | Built | platform-chat-app, platform-data-mcp-app, platform-shared-iam-data, platform-shared-telemetry, tools-infra, platform-data-mcp-e2e | Platform | spec 012, ADR 0077, 0078; Phase 2: signing and checking in platform-shared-iam-data; Phase 3 (#216): the chat service signs every MCP request and the MCP service checks it; Phase 6 (#219): red-team suites in both services, including unsigned, tampered and expired calls refused before any database use; Phase 7 (#221): the check takes two keys (current, previous) so the secret rotates without a refused request, `tools-infra:init-secrets` created both SSM slots (since #272 commit 6, merged in a0fa142 (#321), the demo stack declares both as Secrets Manager secrets with generated values, and `init-secrets` is gone), and the chat service SigV4-signs its MCP calls (`sigv4Fetch`) for the data-mcp Function URL's `AWS_IAM` auth; synthesized in CDK (ADR 0068), deployed 2026-11-25 (T008a, #307); Phase 8 (#246): `platform-data-mcp-e2e` signs from the contract alone, and the built data service refuses unsigned, forged and replayed calls; spec 014 Phase 2 (#271): the payload carries the acting user's role key, read by the chat service from that user's profile, and the data service refuses a role with no access in fin (403 `unknown_role`) before any database use (ADR 0077 amended, ADR 0090); live: a chat turn on the demo made three data tool calls, the chat Lambda's signed calls to the data-mcp Function URL (2026-11-26, recorded in #321) |
| SBOM (software bill of materials) published with each build | Built | GitHub Actions | Delivery | ADR 0065: `deploy.yml` writes a CycloneDX SBOM and uploads it with each run's reports (run 43477875504); attested once the repository is public |
| Dependency vulnerability handling (Dependabot alerts) | Later | | Delivery | #31 (auto-pin versions from Dependabot alerts, closed); documented only in #115's list ([limitations and roadmap](limitations-and-roadmap.md)) |
| Permissions and sharing; SCRAM verifier; CSP | Later | | Platform | #94, #146 |

## 9. Performance and cost

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Shared dependencies through federation; JavaScript-only output | Built | tools-build | Web | ADR 0014, 0017 |
| Task caching (Nx) | Built | nx.json | Delivery | ADR 0012, 0023 |
| Model cost cap for the public demo | 12-1 | platform-chat-app, platform-shared-chat-data, runtime-agnostic-chat-contracts, chat-page | Platform | #164, ADR 0093: a daily model-call cap per signed-in user, `MODEL_CALLS_PER_DAY` (200 by default) model calls since midnight in `TIME_ZONE`, counted from the stored `chat.agent_steps` rows (`modelCallsToday`), so every Lambda copy agrees; `POST /turns` refuses past it with `429 daily_limit_reached` before the stream or the model, logs `turn refused` with the user, count, cap and trace, and the page says the day's limit is reached; the cap is a live setting in Parameter Store (section 3, "Live settings through a parameter source", ADR 0094); built on the Batch 0 branch (#262, commit 76f7389); since the PR #341 review every call counts: a prompt the database cannot store gets `400 invalid_prompt` before any model call, and a turn whose rows are refused is kept as failed `not_stored` with its model calls, their text made storable (ADR 0093 amended); merged in e5d383b (#341) and deployed on 2026-11-30; left: the first live refusal |
| Model token or cost cap (in place of calls) | Later | platform-chat-app, platform-shared-ai-providers, runtime-agnostic-shared-model-contracts, platform-shared-chat-data | Platform | #164 follow-up (ADR 0093): needs token counts in `ChatResponse` from each provider adapter and a column on `chat.agent_steps` |
| AWS cost ceiling (about $50 a month) with a Budgets alarm | Built | tools-infra (`verify-guardrails`) | Delivery | spec 013 T030: monthly budget and $5 anomaly alert checked by `verify-guardrails`; spec 012 Phase 7 (#221): the ceiling raised from $20 to $50 (`BUDGET_CEILING_USD`; the account's monthly budget is $50), about $28.42 fixed ($13.82 for the spec 013 skeleton plus 2 x $7.30 for the two interface endpoints in one zone), the rest for usage, mostly model tokens (ADR 0068) |
| Lighthouse CI lab gate (accessibility 1.0, layout shift) on the host and chat pages | Built | host-e2e, tools-test-e2e | Web, Delivery | spec 013 Phase 3 |
| Core Web Vitals: field data through OTel, lab data from Lighthouse CI in the PR gate | 12-1 | host-app, chat-page, web-shared-telemetry, GitHub Actions | Web, Delivery | spec 013, spec 012, ADR 0079; Phase 7 (#221): the host page records LCP, INP, CLS, FCP and TTFB with `web-vitals` as `browser.web_vital` span events carrying `session.id`, sent through the chat service's trace relay (`web-shared-telemetry`, shared with chat-app as one federation module); deployed 2026-11-25 (T008a, #307); left: field data seen on AWS (none recorded yet) |
| Server-side table paging and virtualization | Later | design-system | Web | #97; in-browser paging of up to `TABLE_ROW_LIMIT` rows came in spec 012 Phase 3 (#216) |

## 10. Testing

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| Test tools by execution model (unit, functional, e2e) | Built | tools-test-* | Delivery | ADR 0009, 0029 |
| Real PostgreSQL in tests (Testcontainers) | Built | tools-test-isolated, tools-test-e2e | Delivery | ADR 0033; spec 012 Phase 8 (#246): `with-postgres` runs repeatable setup steps in order, so each e2e suite installs and seeds a tenant with the migration job from nothing |
| Logging and tracing test tools (span capture, log lines) and an RDS-like admin, all in tools projects | Built | tools-observability, tools-test-isolated | Delivery | spec 013 |
| E2e through the deployed host | Built | host-e2e, chat-e2e | Delivery | ADR 0012; spec 012 Phase 8 (#246): `chat-e2e` runs the chat journeys through the host against the built chat service, data service and a fresh database ([chat-e2e README](../apps/web/ui/chat/e2e/README.md#how-the-stack-is-built)) |
| Tests for the pre-commit hook (in a temporary git repo) and the CI workflows (parsed YAML) | Built | tools-infra | Delivery | spec 013 Phase 3 |
| Code coverage from every unit and functional run (LCOV) | Built | tools-test-isolated, tools-test-common, tools-lint | Delivery | ADR 0080; #255 commit 2, merged in 1323ea2 (#259): every Vitest run writes `dist/reports/<project>/<kind>/coverage/lcov.info` through `@vitest/coverage-v8`, and the two `node --test` projects through Node's own reporter, each file named from the repo root for SonarQube Cloud; Nx keeps the report folders as cache outputs |
| Every test kind runs in CI | Built | GitHub Actions | Delivery | spec 013: `ci.yml` and `deploy.yml` run the gate from schema sync to e2e (run 43477875504) |
| Scripted fake model for agent turns (text, delays, tool calls) | Built | tools-test-e2e | Delivery | spec 012 T013, Phase 3 (#216): `fake-ollama` scripts both phases of a turn; Phase 8 (#246): result placeholders (`<result:N>`) bind a scripted plan to the turn's real results |
| Small AI eval set and prompt-injection red-team suite | Built | platform-chat-app, platform-data-mcp-app, chat-e2e | Platform | spec 012, ADR 0078; Phase 6 (#219): the red-team suites (a compromised model against the chat routes; injected writes, cross-owner probes, SQL-injection strings and forged calls against the MCP service); Phase 7 (#221): the eval set, version 1 with six cases, checks each turn's trajectory (tools and arguments), plan and grounded figure, replaying recorded replies from a real local model (qwen3.6:27b, all six passed live) in the functional tests; `evals-live` re-records against a local model; #222: a seventh case, a request to add an expense answered with a `Form` for the published action; Phase 8 (#246): `chat-e2e:e2e-real` asks the browser questions of a local Ollama on the real stack, by hand, never in CI (passed live on qwen3.6:27b, 2026-11-19); the empty summary card fix (#326, on the Batch 0 branch, #262): version 4 with eight cases, the eighth `past-week` ("How much did I spend in the past week?", a sum over the 7 days up to the fixed eval day `EVAL_TODAY`, 2026-10-14, shown in one `Card`), each grounded figure from one table, a components check that counts repeats so a second card for the same figure fails, and the recordings from `claude-haiku-5-5` on the Claude API, re-recorded by the owner with `evals-live`; the PR #341 review: version 5 with nine cases, the ninth `last-month` ("How much did I spend last month?", the calendar month before `EVAL_TODAY`'s, in one `Card`), since the date message keeps a calendar period's own bounds, all nine re-recorded live ([platform-chat-app README](../apps/platform/chat/app/README.md#eval-set)); Batch 0 merged in e5d383b (#341) and deployed on 2026-11-30 |
| Generated test data from a contract's own schema | Built | tools-test-common, tools-test-isolated, runtime-agnostic-shared-data-contracts, runtime-agnostic-chat-contracts, platform-shared-iam-data, platform-chat-app, chat-page | Delivery | spec 012 Phase 4a (#222): `generate(schema, { seed })` and `randomSource`, seeded, with no new dependency, reading the schema's own Standard Schema; the agnostic layers' tests run on generated datasets, results, actions and domains, never expenses, each seed in the test's name; the contract gaps they found were closed in the contracts; the rest: #241 |

## 11. AI systems

| Competency | Status | Projects | Element | Evidence |
|---|---|---|---|---|
| AI-assisted engineering: spec-driven, multi-model critique and consult, AI PR review | Built | tools-review, .claude/skills | AI dev workflow | ADR 0006, 0022, 0047, 0051 |
| Both coding agents read SonarQube Cloud through its MCP server, read-only | Built | .mcp.json, .agents/plugins/capstone-sonar | AI dev workflow | ADR 0080 item 9; #255 commit 5, merged in 1323ea2 (#259): Claude Code signs in with OAuth and the read-only scope, Antigravity with a user token in its own plugin's setup dialog, read-only header; no token in a tracked file; both configs validated (`claude mcp get`, `agy plugin validate`), the first read call waits for the owner's sign-in |
| Local model adapter | Built | platform-shared-ai-providers | Model | README; #272 moved it from ollama-lib into the `ollama` provider |
| Model decides, deterministic operations run through MCP tools | Built | platform-chat-app, platform-data-mcp-app, platform-shared-fin-data | Platform | ADR 0041; spec 012 Phase 3 (#216): the model picks tools and a presentation plan; the tools run metadata-checked reads, and every figure in an answer comes from a tool result; Phase 4 (#217): writes only on the user path (`POST /actions`, the expense and its change row in one transaction), never as a tool, then the turn's reads replayed over MCP; #222: the write and its turn event in one unit of work on the orchestrator login, and the model reads each result's shape only; the empty summary card fix (#326, on the Batch 0 branch, #262): the tool steps are told today's date in the owner's time zone, since filters take only absolute dates, and the plan step is told which results matched nothing, so it shows one component per figure and no empty card beside the real one; Batch 0 merged in e5d383b (#341) and deployed on 2026-11-30 |
| Shape-only tool replies | Built | platform-data-mcp-app, platform-chat-app, runtime-agnostic-shared-data-contracts | Platform | ADR 0078; spec 012 FR-039, contracts/answer-plan.md; Phase 4a (#222): a read's text, which the model reads, is its `resultShape` (id, kind, dataset, column keys and types, row count, `asOf`), never a row value, so text stored in a row cannot instruct the model; `structuredContent` holds the full result the service renders from; the tools prompt tells the model it sees shapes only, and an eval check fails a re-query for values |
| Amazon Bedrock as a second model provider behind ModelClient; Ollama stays for local runs | Later | platform-shared-ai-providers, runtime-agnostic-shared-model-contracts, platform-chat-app, tools-infra | Model | spec 012, ADR 0076; Phase 2: `ModelClient` with tool calls in runtime-agnostic-shared-model-contracts, implemented by ollama-lib; Phase 7 (#221): the Bedrock adapter (Converse, structured output, adaptive thinking off, a `gen_ai` span per call), chosen in the chat service by `MODEL_PROVIDER=bedrock` (since #272 the `bedrock` provider, `AI_PROVIDER=bedrock`); the chat Lambda reaches Bedrock through an interface endpoint on the US inference profile for Claude Haiku 5.5, synthesized in CDK with the invoke grant off by default (`-c bedrockEnabled=true`), deployed with the grant off on 2026-11-25 (T008a, #307); no live Bedrock call yet, since AWS account verification is pending (ADR 0068); since #272 commit 6, merged in a0fa142 (#321), the chat function runs `AI_PROVIDER=claude-api`, and the Bedrock grant stays behind the flag; moved to after 12-1 by the owner on 2026-11-26 (comment on #261, Bedrock access for the demo account); left: the account's verification, then the first live Bedrock call, with the grant turned on (`-c bedrockEnabled=true`) and `AI_PROVIDER=bedrock` ([limitations and roadmap](limitations-and-roadmap.md)) |
| One AI library: provider adapters declare their models, chosen provider first; the Claude API as the demo's provider | Built | runtime-agnostic-shared-model-contracts, runtime-agnostic-shared-ai-models, platform-shared-ai, platform-shared-ai-providers, platform-shared-chat-data, platform-chat-app, tools-infra | Model | ADR 0088; #272 commit 2: the `ModelSpec` and `ProviderAdapter` contracts and the model modules (Claude Haiku 5.5, Qwen 3.6, the fake model); commit 3: `selectAi` and `createAi`, the `ollama`, `bedrock` and `claude-api` providers in one registry, `agent_steps.provider` as free text, and the chat service's one registration line, all settings errors at once; commit 6, merged in a0fa142 (#321): the chat Lambda on the Claude API (`AI_PROVIDER=claude-api`, `AI_MODEL=claude-haiku-5-5`), its key read from the Secrets Manager secret `capstone/demo/anthropic-api-key`, which the owner fills in the console, synthesized and unit-tested; deployed 2026-11-25 (T008a, #307), and the first live call from AWS: a chat turn on the demo answered by `claude-haiku-5-5` (2026-11-26, recorded in #321) |
| Generated replies versioned under the audit standard | Built | platform-chat-app, platform-shared-chat-data, platform-shared-iam-data, platform-audit-app, platform-db-migrate-app | Platform, Tenant database | spec 012, ADR 0067; Phase 2: the `chat` schema (append-only turn records), migrated by the job and exported by `--conversation`; Phase 3 (#216): `POST /turns` writes each turn, model attempt, tool call and shown result in one transaction; Phase 5 (#218): a reopened answer shows its saved snapshot, and a delete is a soft delete whose change row carries the request's trace |
| Conversation history: reopen a conversation from its URL, a stale-data notice with `Refresh` (the turn's tool calls replayed, no model call), delete after confirmation, a table row's edit history | Built | platform-chat-app, platform-shared-chat-data, runtime-agnostic-chat-contracts, design-system, chat-page, chat-app, chat-e2e | Platform, Web | spec 012 User Story 3; Phase 5 (#218): `GET` and `DELETE /conversations`, `POST /turns/:id/refresh`, `GET /expenses/:ref/history`, and the page's sidebar, Refresh and row history; #222: the history route is `GET /datasets/:historySource/rows/:ref/history`, for any dataset whose metadata keeps a history, and history shows a Form only after an action, read-only; Phase 8 (#246): `chat-e2e` reopens conversations, refreshes a stale answer and reads a row's history on the real stack; Batch 1 (#344, on the #353 branch): a turn's and a replay's snapshot time is the latest instant (`latestIso`, by `Date.parse`), not the last in text order; left: the Batch 1 merge |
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
| Logins checked before the commands that need them, with an expiry-aware cache per terminal, for both agents | Built | tools-login, .agents/hooks | AI dev workflow | ADR 0086; #288: nine account options behind one composition module, the hook refusing with the fix; #272 commit 5, merged in a0fa142 (#321): the xAI and Gemini key accounts became one `bitwarden-tooling` account (eight options); where it lives revisited in #296 |
| One command brings the local site up, and another stops its three servers | 12-1 | tools-dev | AI dev workflow | #336; [developer setup](walkthrough/developer-setup.md) |
| Docs by competency, kept current per spec | 12-1 | docs, every README | All | this file; #111: [docs/README.md](README.md) (executive view by competency), [docs/architecture/README.md](architecture/README.md) (architecture overview with a C4 level 1 view; level 2 stays in this file), [docs/walkthrough/](walkthrough/README.md) (developer setup, using the demo, presentation script), [docs/limitations-and-roadmap.md](limitations-and-roadmap.md); Batch 0 merged in e5d383b (#341) and deployed on 2026-11-30 |
| Demo script, known limitations and roadmap | 12-1 | docs | All | #115; #111 commit b1bc6fd: [docs/walkthrough/presentation-script.md](walkthrough/presentation-script.md) (a 30-minute talk track with a 10-minute cut and deep-dive answers), [docs/limitations-and-roadmap.md](limitations-and-roadmap.md) (every documented-only item of #115 and every Later row, each with its issue); Batch 0 merged in e5d383b (#341) and deployed on 2026-11-30 |
