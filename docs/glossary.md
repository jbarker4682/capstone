# Glossary

Repository-wide definitions for capstone-specific architectural concepts and non-obvious cross-domain acronyms
([AGENTS.md](../AGENTS.md), section 5). Domain-scoped terms live once in their domain hub and are indexed under
[Domain glossaries](#domain-glossaries) below. Entries are alphabetical within each group.

---

## Workspace and workflow

- **ADR (Architecture Decision Record):** a short, immutable Markdown record in `docs/adrs/records/` capturing an
  architecture or workflow decision, its context, alternatives, and consequences
  ([docs/adrs/README.md](adrs/README.md)).
- **Affected:** the Nx projects changed since the base commit plus everything that depends on them (`pnpm nx affected`).
- **Built, In Progress, Planned:** the three public lifecycle states used across repository docs: **Built** (merged on
  `main`), **In Progress** (actively under development), and **Planned** (scoped for future phases).
- **C4 model:** an architecture diagram hierarchy: level 1 (system context) shows the system with its users and external
  services; level 2 (containers) shows each deployed app, service, and data store.
- **Competency register:** [docs/competencies.md](competencies.md), the single home for engineering capability statuses
  (`Built`, `In Progress`, `Planned`) and evidence links.
- **Composition module:** the single module in a layer that knows concrete implementations, registers them in its
  **option registry**, and passes the selected option into generic code ([ADR 0081](adrs/records/agent-chat-and-ai/0081-pluggable-by-injection.md)).
- **Core plumbing:** a layer's fixed mechanics that have one implementation by design (such as the HTTP server loop,
  settings reader, or database pool), the only code permitted to be concrete under pluggable by injection.
- **Generated fixture:** deterministic test data generated from a contract or schema rather than hand-written domain
  records, proving agnostic layers work for any valid input shape.
- **Governance root (`$GOV_DIR`):** the local checkout of the private `capstone-governance-logs` repository holding AI
  working records (`.governance/` by default, overridable via `CAPSTONE_GOVERNANCE_DIR`).
- **Option registry:** a composition module's keyed table of interchangeable implementations; selection keys are derived
  directly from its keys ([ADR 0081](adrs/records/agent-chat-and-ai/0081-pluggable-by-injection.md)).
- **Pluggable by injection:** the repository's first design rule (Constitution Principle VII,
  [ADR 0081](adrs/records/agent-chat-and-ai/0081-pluggable-by-injection.md)): every replaceable capability is an
  interface with self-contained injected implementations; generic code never branches on a concrete option name.
- **SBOM (software bill of materials):** the CycloneDX package inventory (`dist/reports/sbom.cdx.json`) generated and
  uploaded by the deploy workflow.
- **Spec Kit:** the specification workflow (`specify`, `clarify`, `plan`, `tasks`, `analyze`, `implement`) under
  `specs/`.
- **Tools project:** a workspace project under `tools/*` that encapsulates build, lint, test, schema, deploy, or review
  tooling; projects invoke its bins and never import underlying tool libraries directly
  ([ADR 0004](adrs/records/tooling-and-build/0004-tooling-through-tool-projects.md)).
- **Walking skeleton:** the thinnest end-to-end deployed version of the platform built early so real features fill in
  behind working delivery and observability.

---

## Web apps

- **Contrast pair:** a foreground-and-background token pair checked mathematically against WCAG 2.2 AA contrast ratios
  (4.5:1 for normal text, 3:1 for large text and UI components).
- **Design token:** a named visual value (colour, spacing, typography) authored in DTCG JSON and compiled into code so
  every component shares one visual source of truth.
- **Design-system option:** a runtime-selectable visual theme or component implementation registered behind the design
  system's shared interface ([ADR 0092](adrs/records/frontend-and-federation/0092-design-system-options-chosen-at-run-time.md)).
- **DTCG (Design Tokens Community Group):** the W3C community specification format used to author the repository's
  design token files.
- **Host app:** the React shell application (`apps/web/ui/host/app`) that reads the release registry, routes URLs, and
  mounts micro-frontends at runtime ([ADR 0019](adrs/records/frontend-and-federation/0019-host-react-tanstack-router.md)).
- **Micro-frontend:** an independently built and published web application loaded and mounted into the host app at
  runtime through Module Federation ([ADR 0015](adrs/records/frontend-and-federation/0015-micro-frontend-contract.md)).
- **Module Federation:** the runtime module-loading mechanism allowing the host app and micro-frontends to share
  singleton libraries (React, React DOM, TanStack Router) while deploying independently
  ([ADR 0017](adrs/records/frontend-and-federation/0017-module-federation.md)).
- **Pointer rollback:** reverting a micro-frontend release by pointing its entry in `registry.json` back to a previous
  immutable version folder, with no rebuild required
  ([ADR 0018](adrs/records/frontend-and-federation/0018-registry-and-immutable-releases.md)).
- **Registry (`registry.json`):** the validated JSON manifest on the CDN mapping each micro-frontend ID to its active
  immutable release URL and mount path ([ADR 0018](adrs/records/frontend-and-federation/0018-registry-and-immutable-releases.md)).
- **Terrazzo:** the build tool (`tools/design-tokens`) that compiles DTCG design-token JSON into TypeScript and CSS
  artifacts.
- **WCAG 2.2 AA:** Level AA of the Web Content Accessibility Guidelines 2.2, the mandatory accessibility baseline for
  every UI component and view.

---

## Chat agent

- **A2UI:** the declarative UI message format in which the chat service emits validated component trees (`DataTable`,
  `Card`, `Form`) for the web page to render ([ADR 0074](adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md)).
- **Action (A2UI):** a user interaction event sent from a rendered A2UI component back to the chat service; distinct
  from a data **published action** ([ADR 0069](adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md)).
- **Agent host:** the chat service process (`apps/platform/chat/app`) that owns the model loop, invokes read-only MCP
  data tools, validates presentation plans, and streams SSE responses
  ([ADR 0041](adrs/records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md)).
- **Catalog (A2UI):** the fixed registry of UI components (`DataTable`, `Card`, `Form`) and schemas that a presentation
  plan is allowed to reference ([ADR 0074](adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md)).
- **Compromised model:** the adversarial threat assumption that a model may ignore its system prompt due to prompt
  injection, so security boundaries (read-only tools, RLS, schema validation) are enforced in code rather than prompts
  ([ADR 0078](adrs/records/agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md)).
- **Converse API:** Amazon Bedrock's unified chat-and-tool-calling HTTP API used by the Bedrock provider adapter
  ([ADR 0076](adrs/records/agent-chat-and-ai/0076-one-model-client-with-ollama-and-bedrock-adapters.md)).
- **Daily model-call cap:** the per-user daily limit (`MODEL_CALLS_PER_DAY`) enforced before starting a chat turn to
  bound live LLM spend ([ADR 0093](adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md)).
- **Eval set:** the committed suite of recorded chat prompts and expected structural assertions replayed offline against
  the agent loop to catch regressions ([ADR 0078](adrs/records/agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md)).
- **Harness:** the agent execution loop driving a model across tool calls and plan generation.
- **MCP (Model Context Protocol):** the open protocol by which an AI model or coding agent discovers and invokes
  external tools; in the product runtime, `platform-data-mcp-app` serves read-only data tools over MCP
  ([ADR 0041](adrs/records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md)).
- **Model call:** one outbound request to a configured LLM provider within a chat turn, counted against the daily
  model-call cap and recorded for audit ([ADR 0093](adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md)).
- **Presentation plan:** the model's structured choice of catalog components and data/action bindings for an answer,
  validated by code before A2UI messages are built and streamed
  ([ADR 0074](adrs/records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md)).
- **Provider adapter:** a self-contained AI provider integration (Claude API, Amazon Bedrock, Ollama) registered in
  `platform-shared-service-providers` that declares the model modules it serves
  ([ADR 0088](adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md),
  [ADR 0107](adrs/records/agent-chat-and-ai/0107-single-service-providers-library-and-registry.md)).
- **Red-team suite:** automated adversarial tests verifying that prompt-injection payloads, cross-tenant probes, and
  disallowed tool or action requests fail closed ([ADR 0078](adrs/records/agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md)).
- **Shape-only reply:** an answer constructed purely from validated tool results and catalog component bindings, never
  free-form model prose claiming unverified numbers
  ([ADR 0078](adrs/records/agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md)).

---

## Data

- **Action (unit of work):** a named write operation declared on a data table in the schema DSL and executed atomically
  through the orchestrator; see also **Published action**
  ([ADR 0070](adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md)).
- **Database per tenant:** the multi-tenant isolation model where each tenant owns a dedicated PostgreSQL database
  rather than sharing tables across tenants ([ADR 0036](adrs/records/data-platform-and-schema/0036-database-per-tenant.md)).
- **Domain schema:** the short PostgreSQL schema (`iam`, `fin`, `chat`, `sys`) isolating one business domain's tables
  inside each tenant database ([ADR 0037](adrs/records/data-platform-and-schema/0037-domain-schemas.md)).
- **Group role:** a PostgreSQL `NOLOGIN` role declared in the schema DSL that holds table/column grants and is assumed
  by a per-service login (`SET LOCAL ROLE`) for a single transaction
  ([ADR 0038](adrs/records/data-governance-and-audit/0038-roles-and-row-level-security.md)).
- **Orchestrator:** the unit-of-work coordinator that executes a user-submitted write action and its accompanying audit
  or turn event inside one database transaction on a dedicated orchestrator login
  ([ADR 0070](adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md)).
- **`pg_trgm`:** PostgreSQL's trigram similarity extension backing opt-in fuzzy text search behind a swappable matcher
  interface ([ADR 0049](adrs/records/data-platform-and-schema/0049-swappable-fuzzy-matcher.md)).
- **pgAudit:** the PostgreSQL auditing extension recording DDL and sensitive database statements (such as `DROP
  DATABASE`) into the database audit log.
- **Published action:** a schema-declared write action exposed to the chat UI as a form so users—never the model—submit
  validated writes ([ADR 0069](adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md)).
- **RLS (row-level security):** PostgreSQL row-level policies enforcing that each signed-in user reads, edits, and
  soft-deletes only rows they are permitted to access
  ([ADR 0038](adrs/records/data-governance-and-audit/0038-roles-and-row-level-security.md)).
- **Schema DSL:** the TypeScript schema-as-code definitions in each domain library from which SQL migrations, RLS
  policies, roles, column metadata, and ERDs are generated
  ([ADR 0035](adrs/records/data-platform-and-schema/0035-schema-as-code.md)).
- **`schema-sync`:** the Nx target on domain data libraries that generates pending migrations and ERDs from the schema
  DSL and is enforced by the pre-commit hook ([ADR 0046](adrs/records/data-platform-and-schema/0046-schema-sync-names-migrations.md)).
- **Unit of work:** one atomic database transaction pairing a domain write with its audit/turn-event record so partial
  writes cannot persist ([ADR 0070](adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md)).
- **Writer group:** the schema-declared PostgreSQL group role granted write privileges on one domain's tables, kept
  separate from read-only roles ([ADR 0038](adrs/records/data-governance-and-audit/0038-roles-and-row-level-security.md)).

---

## AWS: secrets and access

- **Live setting:** a runtime operational parameter (such as `MODEL_CALLS_PER_DAY`) read through the injected parameter
  source so it can be tuned without redeploying ([ADR 0094](adrs/records/cloud-and-delivery/0094-live-settings-through-a-parameter-source.md)).
- **OIDC (OpenID Connect):** the identity layer over OAuth 2.0 used both for user sign-in (Cognito) and for short-lived,
  secretless GitHub Actions deployments to AWS ([ADR 0064](adrs/records/cloud-and-delivery/0064-deploy-role-and-oidc-stack-protection.md)).
- **Parameter source:** the injected interface through which services read non-secret live settings (environment locally,
  SSM Parameter Store on AWS) ([ADR 0094](adrs/records/cloud-and-delivery/0094-live-settings-through-a-parameter-source.md)).
- **PKCE (Proof Key for Code Exchange):** the OAuth 2.0 extension protecting public browser sign-in flows against
  authorization-code interception without storing a client secret in the browser.
- **Secret source:** the single injected interface through which runtime secrets are loaded by `*_SECRET` names
  (Bitwarden Secrets Manager locally, AWS Secrets Manager on AWS; never files or committed values)
  ([ADR 0089](adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)).
- **Signed internal context:** the HMAC-signed header bundle (carrying caller identity, tenant, trace ID, nonce, and
  request body hash) sent from `platform-chat-app` to `platform-data-mcp-app` so downstream services verify user context
  cryptographically ([ADR 0077](adrs/records/security-and-auth/0077-signed-internal-context-between-services.md)).
- **SigV4 (Signature Version 4):** AWS's cryptographic request-signing protocol used by CloudFront OAC and AWS SDK
  calls to authenticate requests to IAM-protected endpoints.
- **SSM Parameter Store:** AWS Systems Manager Parameter Store, backing non-secret runtime live settings on AWS
  ([ADR 0094](adrs/records/cloud-and-delivery/0094-live-settings-through-a-parameter-source.md)).

---

## AWS: compute and networking

- **EGW (Egress-Only Internet Gateway):** an IPv6-only AWS VPC gateway that allows private-subnet Lambdas outbound
  internet egress (e.g., to Claude API) while blocking unsolicited inbound connections.
- **LWA (Lambda Web Adapter):** the AWS Lambda layer that adapts a standard HTTP server process to Lambda's invocation
  and response-streaming runtime with minimal handler glue.

---

## AWS: web delivery

- **OAC (Origin Access Control):** CloudFront's SigV4 signing feature that authenticates requests to private S3 buckets
  and IAM-authenticated Lambda Function URLs so origins remain inaccessible directly from the public internet.

---

## Observability

- **ADOT (AWS Distro for OpenTelemetry):** AWS's supported OpenTelemetry distribution and Lambda layer used to collect
  and export spans to X-Ray/CloudWatch.
- **Attribute allowlist:** the strict list of browser telemetry attributes permitted through the trace relay so
  sensitive or high-cardinality user data never enters traces
  ([ADR 0079](adrs/records/observability/0079-browser-web-vitals-and-gen-ai-spans.md)).
- **CWV (Core Web Vitals):** Google's real-user page-experience metrics—LCP (load), INP (responsiveness), and CLS
  (layout stability)—captured from browsers and checked in CI via Lighthouse CI.
- **OTLP (OpenTelemetry Protocol):** the standard wire protocol for exporting OpenTelemetry traces, metrics, and logs.
- **Trace relay:** the browser span buffer (`web-shared-telemetry`) and chat-service endpoint (`POST /traces`) that
  validate and forward browser OpenTelemetry spans into AWS X-Ray
  ([ADR 0063](adrs/records/observability/0063-tracing-manual-spans-and-browser-relay.md)).
- **Transaction Search:** CloudWatch / X-Ray's indexed span ingestion mode that stores OTLP spans in CloudWatch Logs
  for trace querying and correlation.
- **W3C Trace Context:** the standard `traceparent` HTTP header format propagating one trace ID from the browser across
  every backend service, model call, and SQL statement.

---

## Domain glossaries

Domain-scoped terms live once in their hub rather than here:

| Domain | Hub | Covers |
|---|---|---|
| AI-assisted engineering workflow | [AI-assisted workflow](ai-workflow/README.md#terms) | Agent hooks, skills, exchanges, turn files, gates, critiques, consults, approval codes, governance records |
| Architecture decision records | [ADR index](adrs/README.md#terms) | Topics, topic entry files, decision threads, effective rules, supersessions, amendments |
| System architecture overview | [Architecture overview](architecture/README.md#terms) | Cross-service architecture terms not repeated globally |
| Agent chat & A2UI | [Agent chat architecture](architecture/agent-chat.md#terms) | Two-phase turns, tool phase, turn events, message descriptors, column metadata, result placeholders |
| Micro-frontends & design system | [Micro-frontends architecture](architecture/micro-frontends.md#terms) | Pre-release snapshots, module-federation contract terms, runtime theming details |
| Demo sign-in & Cognito | [Demo sign-in architecture](architecture/demo-sign-in.md#terms) | Host sign-in options, personas, Managed Login v2, pre-token-generation triggers, redirect loop guard |
| Secrets & database protection | [Secrets architecture](architecture/secrets.md#terms) | Break-glass functions, go-live records, Compliance-mode vault lock, local Bitwarden tooling |
| Audit & data governance | [Audit standard](architecture/audit-standard.md#terms) | Append-only tables, change tables, soft delete, request context (`ctx.*`) |
