# Capstone by competency

The capstone is one working system built to show twelve engineering competencies end to end: a micro-frontend web
platform, an AI agent that answers questions about a tenant's data through read-only tools, a PostgreSQL data layer
with per-user row security and a full audit trail, and its delivery to AWS. It was built by AI coding agents working
under a written contract, with the owner approving every plan. A visitor can try it at
[<demo-domain>](https://<demo-domain>) by signing in as one of the predefined persona users.

Where to go next:

- [Walkthrough](walkthrough/README.md): developer setup, using the demo, and the presentation script.
- [Architecture overview](architecture/README.md): how the parts fit together, with the system context view.
- [Competency register](competencies.md): every item, its status and its evidence; the sections below summarize it.
- [Known limitations and roadmap](limitations-and-roadmap.md): what v1 does not build, and why.
- [Decisions](adr/README.md): the architecture decision records, each with the alternatives it rejected.

## Status at a glance

Counts of register rows, with the register's own definitions: **Built** means merged on `main`, **12-1** means it
must be live in the demo by 2026-12-01, **Later** means documented in the known limitations and roadmap and built
after 12-1.

| Competency | Built | 12-1 | Later |
|---|---|---|---|
| [1. System design and architecture](competencies.md#1-system-design-and-architecture) | 10 | 1 | 1 |
| [2. Frontend](competencies.md#2-frontend) | 9 | 1 | 4 |
| [3. Backend and API](competencies.md#3-backend-and-api) | 6 | 1 | 2 |
| [4. Data](competencies.md#4-data) | 13 | 0 | 3 |
| [5. Cloud, CI and CD](competencies.md#5-cloud-ci-and-cd) | 13 | 0 | 2 |
| [6. Reliability](competencies.md#6-reliability-sre) | 4 | 0 | 1 |
| [7. Observability](competencies.md#7-observability) | 5 | 1 | 1 |
| [8. Security](competencies.md#8-security) | 7 | 4 | 2 |
| [9. Performance and cost](competencies.md#9-performance-and-cost) | 4 | 2 | 2 |
| [10. Testing](competencies.md#10-testing) | 10 | 0 | 0 |
| [11. AI systems](competencies.md#11-ai-systems) | 8 | 0 | 3 |
| [12. Leadership and process](competencies.md#12-leadership-and-process) | 8 | 2 | 0 |
| **Total** | **97** | **12** | **21** |

## 1. System design and architecture

- **Built:** a database per tenant with one schema per domain, each depending only on `iam`; an agent host whose
  model reaches data only through MCP tools over tested, deterministic operations; a web host that loads independently
  released micro-frontends from a registry.
- **12-1:** the single architecture overview that drills down per project (these docs, #111); Batch 0 merged in
  e5d383b (#341) and deployed on 2026-11-30.
- **Why:** isolation by construction, and a model that can only ask, never write SQL. Every swappable part is an
  interface with registered options chosen by one setting, so nothing generic names a concrete option.
- **Decisions:** [ADR 0036](adr/0036-database-per-tenant.md), [0041](adr/0041-mcp-tools-through-an-agent-host.md),
  [0018](adr/0018-registry-and-immutable-releases.md), [0081](adr/0081-pluggable-by-injection.md).
- **More:** [architecture overview](architecture/README.md), [agent chat](architecture/agent-chat.md),
  [micro-frontends](architecture/micro-frontends.md).

## 2. Frontend

- **Built:** the host and the chat micro-frontend; an accessible design system on React Aria with two design-system
  options picked at run time and contrast checked at build time against WCAG 2.2 AA; the chat page rendering the
  model's validated A2UI plans (tables, forms) as they stream; user-facing text passed between layers as message
  descriptors, ready for translation.
- **12-1:** the demo layout (#325): workspace tabs, the name menu, a full-height chat with a resizable, collapsible
  history panel and one chat column, and a Design system page that shows every component with mock data in the picked design system; left: the Batch 0
  merge.
- **Why:** each app releases on its own; accessibility is a gate, not a review item; the page draws only components it
  knows, so a model cannot inject markup.
- **Decisions:** [ADR 0017](adr/0017-module-federation.md), [0092](adr/0092-design-system-options-chosen-at-run-time.md),
  [0074](adr/0074-chat-catalog-registry-and-message-descriptors.md).
- **Later:** internationalization (#239) and three more; see the register.

## 3. Backend and API

- **Built:** the chat API (`POST /turns` streamed as server-sent events, actions, conversations, the trace relay), its
  session sign-in, per-caller rate limits, and failure logs that carry the trace but never values.
- **12-1:** live settings read from Parameter Store, which holds the daily model-call cap: built and tested on the
  Batch 0 branch (#262), merged in e5d383b (#341) and deployed on 2026-11-30.
- **Why:** a predictable contract the page and tests share, with spend and abuse bounded per user.
- **Decisions:** [ADR 0075](adr/0075-chat-turns-stream-as-server-sent-events.md),
  [0093](adr/0093-daily-model-call-cap.md), [0094](adr/0094-live-settings-through-a-parameter-source.md).
- **More:** [platform-chat-app README](../apps/platform/chat/app/README.md).

## 4. Data

- **Built:** PostgreSQL 17 with schema as code and generated migrations; roles and row-level security per user; an
  audit trail with identity history; atomic writes across domains under each domain's own writer role; action rules
  declared once and checked in the form, the service and the database; a repeatable demo seed and an on-demand reset.
- **Why:** every user sees only their own rows by the database's rule, not the application's, and every change can be
  traced to who, when, which role and which request.
- **Decisions:** [ADR 0035](adr/0035-schema-as-code.md), [0038](adr/0038-roles-and-row-level-security.md),
  [0034](adr/0034-audit-standard.md), [0070](adr/0070-unit-of-work-orchestrator.md),
  [0069](adr/0069-action-driven-forms-and-turn-events.md).
- **More:** [audit standard](architecture/audit-standard.md).

## 5. Cloud, CI and CD

- **Built:** AWS CDK stacks in TypeScript, checked by template assertions with no AWS access; deploys from GitHub
  Actions through OIDC with no stored keys; a pull request gate (lint, typecheck, unit, functional, e2e, Lighthouse)
  reported as one required `verify` status, with SonarQube Cloud's quality gate in it; the chat and data services in
  a VPC with IPv6 egress only, first deployed by the owner from the spec 014 branch on 2026-11-25 and deployed by
  `deploy.yml` when that spec merged on 2026-11-26, smoke test passing.
- **Decisions:** [ADR 0062](adr/0062-aws-demo-hosting.md), [0064](adr/0064-deploy-role-and-oidc-stack-protection.md),
  [0065](adr/0065-github-actions-ci-and-cd.md), [0084](adr/0084-split-ci-sonar-gate-and-verified-merges.md).
- **More:** [tools-infra README](../tools/infra/README.md).

## 6. Reliability

- **Built:** a health endpoint; a host that keeps working when a micro-frontend fails to load; flaky tasks retried
  once on CI and recorded; a post-deploy smoke test against the live environment.
- **Later:** service-level objectives, runbooks, load and failure tests (full operability, #112).

## 7. Observability

- **Built:** OpenTelemetry spans for each hop, from the browser through the chat service to each model call, data tool
  call and SQL statement, built and tested; one trace ID shared by spans, log lines and the rows a request writes;
  Web Vitals as spans.
- **12-1:** the whole browser-to-SQL chain is not yet seen on AWS: one browser turn's trace in X-Ray.
- **Decisions:** [ADR 0063](adr/0063-tracing-manual-spans-and-browser-relay.md),
  [0079](adr/0079-browser-web-vitals-and-gen-ai-spans.md).

## 8. Security

- **Built:** secrets never in source or files, read by name at run time; a signed internal context on every call
  between services, checked before any database use; tenant and user isolation in the database; database logins
  created from a salted password hash, never the password; secret scanning before commit; a least-privilege CI token
  with pinned actions; a prompt-injection threat model with red-team suites.
- **12-1:** four rows: the demo sign-in's first live check after the merge, secrets read by name on AWS (its price
  check), the tooling keys from Bitwarden (which token seeds the local project), and push protection (secret scanning
  of the branch's commits in CI is built).
- **Later:** Dependabot alert handling (#31), and permissions, sharing and a Content Security Policy; the Auditor's
  read access across users (#316) and the sign-in browser tests (#318) are in Backlog.
- **Decisions:** [ADR 0089](adr/0089-secrets-off-the-file-system.md),
  [0077](adr/0077-signed-internal-context-between-services.md),
  [0078](adr/0078-shape-only-replies-red-team-and-eval-set.md), [0091](adr/0091-demo-domain-and-cognito-sign-in.md).
- **More:** [secrets](architecture/secrets.md), [demo sign-in](architecture/demo-sign-in.md).

## 9. Performance and cost

- **Built:** an AWS cost ceiling of about $50 a month with a Budgets alarm and an anomaly alert.
- **12-1:** the daily model-call cap per user, changeable without a deploy: built and tested on the Batch 0 branch
  (#262), not yet deployed; and Web Vitals field data seen on AWS.
- **Later:** a token or cost cap in place of a call count, and one more; see the register.

## 10. Testing

- **Built:** real PostgreSQL in tests (Testcontainers); e2e journeys through the deployed host; a small AI eval set
  replayed from a real model's recorded replies; red-team suites; generated test data from each contract's own schema;
  coverage from every run; tests for the commit hook and the CI workflows.
- **More:** [testing strategy](testing/strategy.md).

## 11. AI systems

- **Built:** one AI library that picks a provider, then a model that provider declares; the Claude API as the demo's
  provider, answering live; Ollama for local runs; MCP data tools; every reply, model step and tool call stored under
  the audit standard.
- **Later:** Amazon Bedrock as a second provider, moved after 12-1 by the owner (#261, Bedrock access for the demo
  account) while the AWS account's verification is pending; and two more, see the register.
- **Decisions:** [ADR 0088](adr/0088-ai-library-providers-and-models.md),
  [0076](adr/0076-one-model-client-with-ollama-and-bedrock-adapters.md), [0067](adr/0067-append-only-user-data-tables.md).

## 12. Leadership and process

- **Built:** a spec-driven workflow where one AI agent writes the spec, another plans and implements each phase, and
  each reviews the other's plans; specs critiqued by models from other families; an operating contract with hooks that
  refuse edits without the owner's recorded approval; a login check before commands that need an account.
- **12-1:** these docs by competency (#111; Batch 0 merged in e5d383b (#341) and deployed on 2026-11-30) and the demo script with its limitations page
  (#115).
- **Decisions:** [ADR 0060](adr/0060-one-spec-workflow.md), [0066](adr/0066-agent-gates-and-rules-card.md),
  [0072](adr/0072-owner-approval-records.md).
- **More:** [AI workflow](ai-workflow/process.md).

## Terms

- **Competency, competency register, executive view, C4 model, documented only:** see [glossary.md](glossary.md).
- **Persona:** a predefined demo user with its own role, title and sample data.
- **Micro-frontend, host, registry, MCP, A2UI, SSE (server-sent events), RLS (row-level security), tenant,
  signed internal context, published action:** see [glossary.md](glossary.md).
- **Message descriptor:** a piece of user-facing text passed as a key with values, so each app formats it in its own
  language.
- **Workspace tabs:** the row of links across the top of every page, one per app in the registry. **Name menu:** the
  signed-in person's name in the header, a menu button with Sign out. **Collapsible panel, menu button, mock data:**
  see [glossary.md](glossary.md).
- **CDK, OIDC, Lambda, VPC, X-Ray, Parameter Store, Budgets:** see [glossary.md](glossary.md) (AWS).
- **OpenTelemetry, trace, span, Web Vitals:** see [glossary.md](glossary.md) (Observability).
- **Testcontainers, eval set, red-team suite:** see [glossary.md](glossary.md).
- **WCAG 2.2 AA:** the web accessibility standard, version 2.2, level AA.
- **ADR (architecture decision record):** see [glossary.md](glossary.md).
