# Architecture decision records

Each significant architecture or workflow decision in this repository is recorded here, with its
context, the alternatives considered, and its consequences
([0001](records/workspace-and-boundaries/0001-record-architecture-decisions.md)).

The records are grouped into 11 topics. Each topic has an entry file, `<topic>-000.md`, that states the rules in force
today and lists the topic's records; the records themselves are in `records/<topic>/`. Start from the
[topics](#topics) to see what is in force, or from the [chronological index](#chronological-index) to find a record by
its number.

---

## When to write one

Write an ADR when a spec or change makes or reverses a decision that shapes the repository: project
layout, tooling, build or test strategy, runtime architecture, dependencies policy, workflow, or
licensing. Take the next number, copy [the template](0000-template.md) into the topic's folder as
`records/<topic>/NNNN-title.md`, add the record to the topic's entry file (a row in its records table, and its thread
in its current decisions), and add a row to the chronological index below.

Records are not rewritten to change a decision. A new record supersedes the old one, and the old
one's status becomes `Superseded by NNNN`.

Records 0002 to 0024 were backfilled on 2026-10-23 from specs 001 to 008, the constitution, and the
commit history; each is dated when its decision was made. Where the source did not record the
alternatives, the record says so.

Statuses: `Proposed`, `Accepted`, `Superseded by NNNN`, `Deprecated`.

Spec 015 made one editorial change to the existing records, as an exception the owner approved on 2026-12-04. The
records moved into `records/<topic>/`, and the folder was renamed from `adr` to `adrs`; a `## Terms` section was
added to the 44 records, among 0001 to 0056, that had none; relative links were re-pointed for the new folders; links
to files that are no longer in this repository became plain text; and the AWS account ID in 0062 and the demo's
domain in 0091 were replaced by placeholders. No decision text changed, which is why record 0001 still names the old
folder in its file name pattern.

---

## Topics

| Topic | Records | What it covers |
|---|---:|---|
| [Workspace and Boundaries](workspace-and-boundaries-000.md) | 13 | How the repository is organized: the monorepo and its package manager, dependency versions, where projects and files live and how they are named, licenses, and which projects may import which. It also holds the decision to keep these records. |
| [Tooling and Build](tooling-and-build-000.md) | 9 | Decisions about how lint, build, test and deploy tooling is held in tool projects and kept out of runtime output, what gets built and where build and test output goes. They also cover how Nx is used inside tools and how its cache is shared and fingerprinted. |
| [Frontend and Federation](frontend-and-federation-000.md) | 7 | Decisions about the web front end: the contract between the host and its micro-frontends, how apps share libraries and are published and released, and how the host routes to and isolates them. It also holds the design system, its run-time options and its presentational table. |
| [Testing and Quality](testing-and-quality-000.md) | 9 | Decisions about how tests are run and where they live: the test tool projects, the accessibility engine, the test database, the unit test folder and whether end-to-end results are cached. Also the code analysis checks: lint limits, type-aware rules, coverage, knip and SonarQube Cloud with its exclusions. |
| [Data Platform and Schema](data-platform-and-schema-000.md) | 15 | Decisions about the PostgreSQL database the platform stores its data in: one database per tenant, one schema per domain, and how code reaches it. They also cover how each domain's schema is written as code and turned into generated migrations, column metadata, lookup values and fuzzy-search indexes. |
| [Data Governance and Audit](data-governance-and-audit-000.md) | 10 | Decisions on how stored data is protected and traced: the audit standard, database roles and row-level security, and the identity and change history kept for every row. It also holds the rules that guard a live tenant's database. |
| [Agent Chat and AI](agent-chat-and-ai-000.md) | 10 | Decisions about the chat agent: how the model reaches data through MCP tools, how Forms, the component catalog and the turn's event stream work, and how model output is bounded, tested and capped. It also holds the pluggable-by-injection rule and how AI providers and models are selected. |
| [Security and Auth](security-and-auth-000.md) | 5 | How secrets are stored and read, how the chat and data services prove to each other which user a request is for, and how the demo's visitors sign in. Also the login check that runs before commands that need a signed-in account. |
| [Cloud and Delivery](cloud-and-delivery-000.md) | 6 | How the demo is hosted on AWS (CloudFront, the Lambdas, the VPC, live settings) and how changes reach it: the GitHub Actions gate, the deploy workflow and the role it deploys with. |
| [Observability](observability-000.md) | 2 | How a request is traced from the browser through the services to the model and SQL: where spans are made, how they reach X-Ray, and what a browser or model-call span may carry. |
| [AI-Assisted Workflow](ai-assisted-workflow-000.md) | 24 | How AI agents plan, review and change this repository: the spec and milestone workflow, the hand-offs and exchanges between agents, and the owner's approval gates. It also holds the model reviews of plans and pull requests (critique, consult, Greptile) and the tracked agent settings and hooks. |

---

## Chronological Index

| ADR | Decision | Topic | Status | Date |
|---|---|---|---|---|
| [0001](records/workspace-and-boundaries/0001-record-architecture-decisions.md) | Record architecture decisions as ADRs | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted | 2026-10-23 |
| [0002](records/workspace-and-boundaries/0002-nx-monorepo-on-pnpm.md) | Nx monorepo on pnpm workspaces | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted | 2026-10-14 |
| [0003](records/workspace-and-boundaries/0003-no-nx-plugins.md) | No Nx plugins; targets come from package.json scripts | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted; refined by 0028 | 2026-10-14 |
| [0004](records/tooling-and-build/0004-tooling-through-tool-projects.md) | Tooling only through tool projects | [Tooling and Build](tooling-and-build-000.md) | Accepted | 2026-10-14 |
| [0005](records/tooling-and-build/0005-tools-hold-tooling-only.md) | Tool projects hold tooling only | [Tooling and Build](tooling-and-build-000.md) | Accepted | 2026-10-17 |
| [0006](records/ai-assisted-workflow/0006-spec-driven-workflow.md) | Spec-driven workflow with an operating contract and approval gates | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; amended by 0060 and 0111 | 2026-10-14 |
| [0007](records/workspace-and-boundaries/0007-one-version-per-dependency.md) | One version per dependency: pnpm catalog and overrides | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted | 2026-10-14 |
| [0008](records/workspace-and-boundaries/0008-workspace-generators.md) | Workspace generators, and libraries consumed from source | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted | 2026-10-14 |
| [0009](records/testing-and-quality/0009-test-tools-by-execution-model.md) | Test tools split by execution model | [Testing and Quality](testing-and-quality-000.md) | Accepted | 2026-10-15 |
| [0010](records/testing-and-quality/0010-one-accessibility-engine.md) | One accessibility engine at every test level | [Testing and Quality](testing-and-quality-000.md) | Accepted | 2026-10-14 |
| [0011](records/tooling-and-build/0011-output-locations.md) | Build and test output locations | [Tooling and Build](tooling-and-build-000.md) | Accepted; partly superseded by 0027 | 2026-10-15 |
| [0012](records/testing-and-quality/0012-e2e-not-cached.md) | End-to-end results are not cached | [Testing and Quality](testing-and-quality-000.md) | Accepted | 2026-10-15 |
| [0013](records/tooling-and-build/0013-only-apps-are-built.md) | Only apps are built, with a transform-only Vite build | [Tooling and Build](tooling-and-build-000.md) | Accepted; partly superseded by 0027 | 2026-10-17 |
| [0014](records/tooling-and-build/0014-web-output-javascript-only.md) | Web builds emit JavaScript only; styles come from tokens in code | [Tooling and Build](tooling-and-build-000.md) | Accepted | 2026-10-17 |
| [0015](records/frontend-and-federation/0015-micro-frontend-contract.md) | Micro-frontend contract: mount and unmount | [Frontend and Federation](frontend-and-federation-000.md) | Accepted | 2026-10-18 |
| [0016](records/frontend-and-federation/0016-design-system.md) | Design system on React Aria Components and design tokens | [Frontend and Federation](frontend-and-federation-000.md) | Accepted | 2026-10-17 |
| [0017](records/frontend-and-federation/0017-module-federation.md) | Module Federation for shared libraries; build plugins only for build or deploy needs | [Frontend and Federation](frontend-and-federation-000.md) | Accepted | 2026-10-18 |
| [0018](records/frontend-and-federation/0018-registry-and-immutable-releases.md) | Static registry, immutable versioned publish, release by registry change | [Frontend and Federation](frontend-and-federation-000.md) | Accepted | 2026-10-18 |
| [0019](records/frontend-and-federation/0019-host-react-tanstack-router.md) | Host on React and TanStack Router, isolated by container | [Frontend and Federation](frontend-and-federation-000.md) | Accepted | 2026-10-18 |
| [0020](records/workspace-and-boundaries/0020-app-layout.md) | App layout: apps/web/ui/\<name\>/{app,e2e} | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted; extended by 0025 | 2026-10-20 |
| [0021](records/ai-assisted-workflow/0021-milestone-workflow.md) | Milestone workflow: issues, branches, and pull requests | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; refined by 0045; amended by 0060, 0065 and 0108 | 2026-10-23 |
| [0022](records/ai-assisted-workflow/0022-cross-family-ai-review.md) | Cross-family AI review of plans and pull requests | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; partly superseded by 0044; amended by 0047 and 0053 | 2026-10-21 |
| [0023](records/tooling-and-build/0023-nx-cloud-remote-cache.md) | Nx Cloud remote cache | [Tooling and Build](tooling-and-build-000.md) | Accepted; amended by 0065 | 2026-10-19 |
| [0024](records/workspace-and-boundaries/0024-repository-license.md) | Repository license: UNLICENSED | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted; partly superseded by 0027 | 2026-10-21 |
| [0025](records/workspace-and-boundaries/0025-project-layout.md) | Project layout: families, groups, layers, and app → page → features | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted | 2026-10-23 |
| [0026](records/workspace-and-boundaries/0026-module-boundaries.md) | Module boundaries: tags, a rule table, and cycle checks in lint | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted | 2026-10-23 |
| [0027](records/workspace-and-boundaries/0027-package-standards-and-license.md) | Package standards: built output, checks, dry-run release, and MIT | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted; amended by 0110 | 2026-10-23 |
| [0028](records/tooling-and-build/0028-nx-packages-as-tooling-libraries.md) | Nx packages as libraries inside tool projects | [Tooling and Build](tooling-and-build-000.md) | Accepted | 2026-10-26 |
| [0029](records/testing-and-quality/0029-unit-tests-in-tests-folder.md) | Unit tests in a tests folder next to the file they test | [Testing and Quality](testing-and-quality-000.md) | Accepted | 2026-10-26 |
| [0030](records/workspace-and-boundaries/0030-runtime-tag-declares-environment.md) | The runtime tag declares where a project runs: browser, node, or agnostic | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted | 2026-10-26 |
| [0031](records/data-platform-and-schema/0031-postgresql.md) | PostgreSQL as the platform database | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted | 2026-10-27 |
| [0032](records/data-platform-and-schema/0032-data-access-and-migrations.md) | Data access through pg with our own interface; consumer-owned, forward-only SQL migrations | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted; partly superseded by 0035 | 2026-10-28 |
| [0033](records/testing-and-quality/0033-test-database-testcontainers.md) | Functional-test database through Testcontainers in tools-test-isolated | [Testing and Quality](testing-and-quality-000.md) | Accepted | 2026-10-28 |
| [0034](records/data-governance-and-audit/0034-audit-standard.md) | Adopt an audit standard as a project-wide target | [Data Governance and Audit](data-governance-and-audit-000.md) | Accepted | 2026-10-30 |
| [0035](records/data-platform-and-schema/0035-schema-as-code.md) | One schema module per data domain is the source of truth | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted; partly superseded by 0046; refined by 0048; amended by 0055 | 2026-10-30 |
| [0036](records/data-platform-and-schema/0036-database-per-tenant.md) | One database per tenant | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted | 2026-10-30 |
| [0037](records/data-platform-and-schema/0037-domain-schemas.md) | One schema per domain, references point toward identity | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted; refined by 0048; amended by 0073 | 2026-10-30 |
| [0038](records/data-governance-and-audit/0038-roles-and-row-level-security.md) | Least-privilege logins and row-level security | [Data Governance and Audit](data-governance-and-audit-000.md) | Accepted; partly superseded by 0056; amended by 0070 and 0073 | 2026-10-30 |
| [0039](records/data-governance-and-audit/0039-identity-history-and-log-links.md) | Identity on every row, history, personal data, and log links | [Data Governance and Audit](data-governance-and-audit-000.md) | Accepted; amended 2026-11-01; refined by 0048; amended by 0056 | 2026-10-30 |
| [0040](records/data-platform-and-schema/0040-migration-job.md) | Migrations are applied by a dedicated job | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted; partly superseded by 0057 | 2026-10-30 |
| [0041](records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md) | The model chooses operations as read-only MCP tools through an agent host | [Agent Chat and AI](agent-chat-and-ai-000.md) | Accepted | 2026-10-30 |
| [0042](records/frontend-and-federation/0042-generic-results-and-presentational-table.md) | Generic tool results, catalog accepts rules, and a presentational table | [Frontend and Federation](frontend-and-federation-000.md) | Accepted | 2026-10-30 |
| [0043](records/security-and-auth/0043-secrets-injected-as-files.md) | Secrets are injected as files; the store owns them | [Security and Auth](security-and-auth-000.md) | Superseded by 0089 | 2026-10-30 |
| [0044](records/ai-assisted-workflow/0044-critique-covers-design-documents.md) | The plan critique covers a spec's design documents | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted | 2026-10-31 |
| [0045](records/ai-assisted-workflow/0045-side-issues-branch-from-the-spec-branch.md) | Side issues branch from the spec branch in progress | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; refined by 0054 | 2026-10-31 |
| [0046](records/data-platform-and-schema/0046-schema-sync-names-migrations.md) | Schema sync writes migrations named after the change; a pre-commit hook enforces it | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted; amended by 0055 | 2026-10-31 |
| [0047](records/ai-assisted-workflow/0047-two-plan-reviewers-through-their-apis.md) | Grok and Gemini review each plan, through their APIs | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; amended by 0053 and 0104 | 2026-11-03 |
| [0048](records/data-platform-and-schema/0048-column-roles-and-value-resolution.md) | Column roles and value resolution from metadata | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted; amended 2026-11-28 (#326) | 2026-11-04 |
| [0049](records/data-platform-and-schema/0049-swappable-fuzzy-matcher.md) | Fuzzy matching through a swappable matcher (pg_trgm) | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted; amended by 0055, 0096 and 0099 | 2026-11-04 |
| [0050](records/workspace-and-boundaries/0050-file-names-follow-primary-export.md) | Source file names take the hyphenated name of their primary export | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted; amended by 0107 | 2026-11-05 |
| [0051](records/ai-assisted-workflow/0051-multi-model-design-consult.md) | A design consult: three models answer blind, then cross-examine | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; refined by 0052; amended by 0053 | 2026-11-05 |
| [0052](records/ai-assisted-workflow/0052-gemini-consult-thinking-level.md) | The Gemini consult seat thinks at medium and steps down when cut | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Superseded by 0053 | 2026-11-06 |
| [0053](records/ai-assisted-workflow/0053-consult-and-critique-seats-follow-provider-docs.md) | Consult and critique seats follow provider documentation | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; amended by 0104 | 2026-11-07 |
| [0054](records/ai-assisted-workflow/0054-hand-off-per-branch.md) | One hand-off per branch; issue branches stack on their parent | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; amended by 0060, 0071 and 0109 | 2026-11-06 |
| [0055](records/data-platform-and-schema/0055-helper-objects-keyed-and-fingerprinted.md) | Helper SQL as keyed, fingerprinted objects; every migration file recorded | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted; amended by 0097 | 2026-11-08 |
| [0056](records/data-governance-and-audit/0056-records-updated-in-place.md) | Records are updated in place, and each update is recorded | [Data Governance and Audit](data-governance-and-audit-000.md) | Accepted | 2026-11-04 |
| [0057](records/data-platform-and-schema/0057-migration-job-history-and-secrets-layout.md) | The migration job owns the history table and reads the secrets layout | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted; amended by 0062; secrets layout superseded by 0089 | 2026-11-09 |
| [0058](records/ai-assisted-workflow/0058-repo-agent-settings-tracked.md) | Repo-specific agent settings are tracked; one hook script per guard serves every agent | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; amended by 0111 | 2026-11-11 |
| [0059](records/ai-assisted-workflow/0059-agent-exchange-through-watched-files.md) | Claude Code and Gemini trade review turns through watched files; the owner is pushed only for judgment | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; amended by 0060, 0061, 0066 and 0108 | 2026-11-11 |
| [0060](records/ai-assisted-workflow/0060-one-spec-workflow.md) | One spec workflow: Gemini authors the spec, Claude Code plans and implements each phase | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; amended by 0066, 0103 and 0108 | 2026-11-11 |
| [0061](records/ai-assisted-workflow/0061-exchange-standby-and-hand-over.md) | Agents stay on standby after an exchange; a moved turn hands the next one over | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted | 2026-11-11 |
| [0062](records/cloud-and-delivery/0062-aws-demo-hosting.md) | AWS demo hosting: CloudFront in front, the chat API behind OAC, an IPv6-only VPC, and passwords from SSM | [Cloud and Delivery](cloud-and-delivery-000.md) | Accepted; partly superseded by 0068; amended by 0089 | 2026-11-10 |
| [0063](records/observability/0063-tracing-manual-spans-and-browser-relay.md) | Tracing: manual OpenTelemetry spans, a SigV4-signed OTLP exporter to X-Ray, and a same-origin browser relay | [Observability](observability-000.md) | Accepted; partly superseded by 0068; refined by 0079 | 2026-11-11 |
| [0064](records/cloud-and-delivery/0064-deploy-role-and-oidc-stack-protection.md) | The GitHub deploy role, the OIDC stack's protection, and owner-only secret and data writes | [Cloud and Delivery](cloud-and-delivery-000.md) | Accepted; amended by 0089, 0095 and 0098 | 2026-11-11 |
| [0065](records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) | CI and CD on GitHub Actions: a hand-started PR gate, a required `verify` status, and a two-job deploy | [Cloud and Delivery](cloud-and-delivery-000.md) | Accepted; amended by 0084 and 0102 | 2026-11-11 |
| [0066](records/ai-assisted-workflow/0066-agent-gates-and-rules-card.md) | Agents stop at open gates: a gate hook, a rules card after every reset, and tracked reporting rules | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; amended by 0072, 0108, 0109 and 0111 | 2026-11-12 |
| [0067](records/data-governance-and-audit/0067-append-only-user-data-tables.md) | Append-only user-data tables are a schema-helpers option, with no change table | [Data Governance and Audit](data-governance-and-audit-000.md) | Accepted | 2026-11-14 |
| [0068](records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) | Chat in the VPC with Bedrock and X-Ray endpoints, a data-mcp service behind an `AWS_IAM` URL, and secrets by name | [Cloud and Delivery](cloud-and-delivery-000.md) | Accepted; amended by 0070 and 0089 | 2026-11-15 |
| [0069](records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md) | Action-driven forms and append-only turn events | [Agent Chat and AI](agent-chat-and-ai-000.md) | Accepted; amended by 0070 and 0074 | 2026-11-16 |
| [0070](records/data-governance-and-audit/0070-unit-of-work-orchestrator.md) | Unit-of-work orchestrator for atomic cross-domain writes | [Data Governance and Audit](data-governance-and-audit-000.md) | Accepted | 2026-11-17 |
| [0071](records/ai-assisted-workflow/0071-owner-decides-issue-branches.md) | The owner decides whether an issue found mid-work gets its own branch | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted | 2026-11-17 |
| [0072](records/ai-assisted-workflow/0072-owner-approval-records.md) | Owner approval records checked by the gate hook, and exchange gates on issue branches | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; amended by 0087 and 0109 | 2026-11-17 |
| [0073](records/data-governance-and-audit/0073-dependent-domains-declare-their-reads.md) | Dependent domains declare their reads; the platform groups belong to platform-shared-postgres | [Data Governance and Audit](data-governance-and-audit-000.md) | Accepted | 2026-11-17 |
| [0074](records/agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md) | Chat's catalog registry, domain metadata handed in, message descriptors, and tests on generated data | [Agent Chat and AI](agent-chat-and-ai-000.md) | Accepted | 2026-11-18 |
| [0075](records/agent-chat-and-ai/0075-chat-turns-stream-as-server-sent-events.md) | Chat turns stream as server-sent events: friendly progress, a heartbeat, and one final event | [Agent Chat and AI](agent-chat-and-ai-000.md) | Accepted | 2026-11-13 |
| [0076](records/agent-chat-and-ai/0076-one-model-client-with-ollama-and-bedrock-adapters.md) | One model client interface, with an Ollama adapter and an Amazon Bedrock Converse adapter | [Agent Chat and AI](agent-chat-and-ai-000.md) | Accepted; amended by 0081 and 0088 | 2026-11-13 |
| [0077](records/security-and-auth/0077-signed-internal-context-between-services.md) | A signed internal context between the chat and data services: HMAC headers checked before any tool runs | [Security and Auth](security-and-auth-000.md) | Accepted; amended by 0089; amended 2026-11-24 (role key, spec 014) | 2026-11-13 |
| [0078](records/agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md) | Shape-only tool replies, bounded steps, a red-team suite per service, and a recorded eval set | [Agent Chat and AI](agent-chat-and-ai-000.md) | Accepted | 2026-11-13 |
| [0079](records/observability/0079-browser-web-vitals-and-gen-ai-spans.md) | Browser Web Vitals and turn spans through the relay, and gen_ai model spans with no text | [Observability](observability-000.md) | Accepted | 2026-11-13 |
| [0080](records/testing-and-quality/0080-code-analysis-next-to-greptile.md) | Code analysis next to Greptile: complexity limits in lint, type-aware rules in typecheck, recorded suppressions, coverage, knip and SonarQube Cloud | [Testing and Quality](testing-and-quality-000.md) | Accepted; amended by 0084, 0085, 0101 and 0105 | 2026-11-19 |
| [0081](records/agent-chat-and-ai/0081-pluggable-by-injection.md) | Pluggable by injection: interfaces with injected options, one composition module per layer, AI paths as provider, harness and model | [Agent Chat and AI](agent-chat-and-ai-000.md) | Accepted; amended by 0088 | 2026-11-21 |
| [0083](records/tooling-and-build/0083-dependents-fingerprint-tools-through-tool-inputs.md) | Dependents fingerprint tools through tool inputs, not tool source | [Tooling and Build](tooling-and-build-000.md) | Accepted | 2026-11-22 |
| [0084](records/cloud-and-delivery/0084-split-ci-sonar-gate-and-verified-merges.md) | Split CI jobs, SonarQube Cloud's gate in verify, and deploys that skip already-verified files | [Cloud and Delivery](cloud-and-delivery-000.md) | Accepted | 2026-11-22 |
| [0085](records/testing-and-quality/0085-coverage-counts-code-with-logic.md) | Coverage counts code with logic: entry points, launchers and tool configs are left out | [Testing and Quality](testing-and-quality-000.md) | Accepted; amended by 0106 and 0110 | 2026-11-22 |
| [0086](records/security-and-auth/0086-login-check-before-commands.md) | A login check before commands that need an account: account options, an agent hook, a per-terminal cache | [Security and Auth](security-and-auth-000.md) | Accepted | 2026-11-22 |
| [0087](records/ai-assisted-workflow/0087-approve-lines-and-approval-queue.md) | Approve lines in a longer message, several in order through an approval queue | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; amended by 0109 | 2026-11-22 |
| [0088](records/agent-chat-and-ai/0088-ai-library-providers-and-models.md) | One AI library, provider adapters that declare their models, and provider-then-model selection | [Agent Chat and AI](agent-chat-and-ai-000.md) | Accepted; amended by 0110 | 2026-11-23 |
| [0089](records/security-and-auth/0089-secrets-off-the-file-system.md) | Secrets off the file system: one secret source, Bitwarden locally, AWS Secrets Manager on AWS | [Security and Auth](security-and-auth-000.md) | Accepted; amended by 0098 | 2026-11-23 |
| [0090](records/data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md) | Roles declared once in the schema DSL: `iam.roles` says which roles exist, each domain's `domain()` says what they may do | [Data Governance and Audit](data-governance-and-audit-000.md) | Accepted | 2026-11-24 |
| [0091](records/security-and-auth/0091-demo-domain-and-cognito-sign-in.md) | The demo on its own domain, and Cognito password sign-in with the self-service scope removed by a trigger | [Security and Auth](security-and-auth-000.md) | Accepted | 2026-11-24 |
| [0092](records/frontend-and-federation/0092-design-system-options-chosen-at-run-time.md) | Design-system options chosen at run time | [Frontend and Federation](frontend-and-federation-000.md) | Accepted | 2026-11-25 |
| [0093](records/agent-chat-and-ai/0093-daily-model-call-cap.md) | A daily model-call cap per user, counted from the stored model calls | [Agent Chat and AI](agent-chat-and-ai-000.md) | Accepted | 2026-11-26 |
| [0094](records/cloud-and-delivery/0094-live-settings-through-a-parameter-source.md) | Live settings through an injected parameter source: Parameter Store on AWS | [Cloud and Delivery](cloud-and-delivery-000.md) | Accepted | 2026-11-26 |
| [0095](records/data-governance-and-audit/0095-per-tenant-go-live-flag.md) | Per-tenant go-live flag | [Data Governance and Audit](data-governance-and-audit-000.md) | Accepted; amended by 0098 and 0100 | 2026-12-01 |
| [0096](records/data-platform-and-schema/0096-word-similarity-fuzzy-matching.md) | Fuzzy matching by word similarity, with a pinned threshold | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted | 2026-12-01 |
| [0097](records/data-platform-and-schema/0097-lookup-value-upgrade-migrations.md) | Lookup value changes after go-live are generated upgrade migrations | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted | 2026-12-02 |
| [0098](records/data-governance-and-audit/0098-protect-live-tenant-databases.md) | Protecting live tenant databases: a break-glass admin function, locked backups and a drop audit | [Data Governance and Audit](data-governance-and-audit-000.md) | Accepted | 2026-12-02 |
| [0099](records/data-platform-and-schema/0099-opt-in-fuzzy-search-indexes.md) | Fuzzy-search indexes only on columns marked searchable | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted | 2026-12-02 |
| [0100](records/data-platform-and-schema/0100-pre-live-baseline-migrations.md) | Pre-live baseline migrations, built from each domain's current schema | [Data Platform and Schema](data-platform-and-schema-000.md) | Accepted | 2026-12-02 |
| [0101](records/testing-and-quality/0101-duplication-leaves-out-generated-migrations.md) | Duplication leaves out generated migrations: migration SQL is not counted by copy-paste detection | [Testing and Quality](testing-and-quality-000.md) | Accepted | 2026-12-02 |
| [0102](records/ai-assisted-workflow/0102-greptile-five-summary-counts-as-answered.md) | A 5/5 Greptile summary counts as answered; each inline comment still needs an answer | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted | 2026-12-03 |
| [0103](records/ai-assisted-workflow/0103-finish-ticks-phase-tasks.md) | `milestone finish` ticks a phase's tasks in the phase's commit; ticks in `tasks.md` need no skip | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted | 2026-12-03 |
| [0104](records/ai-assisted-workflow/0104-critique-rubric-notes-prior-resolutions-and-cap.md) | Critique seats apply the four-test triage rule, list notes, see earlier resolutions, and keep at most 5 critical or high findings each | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted | 2026-12-03 |
| [0105](records/tooling-and-build/0105-editor-source-resolution-via-custom-conditions.md) | Editor source resolution through `@capstone/source` and split project tsconfigs | [Tooling and Build](tooling-and-build-000.md) | Accepted; amended by 0110 | 2026-12-12 |
| [0106](records/testing-and-quality/0106-coverage-leaves-out-mocks-and-sample-app.md) | Coverage leaves out mock-data folders and the design-system showcase app | [Testing and Quality](testing-and-quality-000.md) | Accepted | 2026-12-15 |
| [0107](records/workspace-and-boundaries/0107-react-component-and-icon-filenames.md) | React component modules use `PascalCase.tsx` and icon modules use `<Name>Icon.tsx`; all other source files stay kebab-case | [Workspace and Boundaries](workspace-and-boundaries-000.md) | Accepted; amended by 0110 | 2026-12-17 |
| [0108](records/ai-assisted-workflow/0108-gemini-led-phase-plans-and-pre-pr-branch-review.md) | Gemini leads three-agent phase plans, Claude Code implements delegated steps, and Gemini, Claude Code and Grok CLI review the branch before `milestone pr` | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted; amended by 0109 | 2026-12-17 |
| [0109](records/ai-assisted-workflow/0109-consensus-auto-approval-and-handoff-disambiguation.md) | Three-agent consensus approves unprotected changes, phases run on, a ledger records them, and the hand-off pieces get distinct names | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted | 2026-12-18 |
| [0110](records/agent-chat-and-ai/0110-shared-ai-models-package-and-language-model-contract.md) | Language models in a published `@jrb-capstone/ai-models` package, packages read from source in the workspace, and `tools/review`'s entry module named `review-cli.ts` | [Agent Chat and AI](agent-chat-and-ai-000.md) | Accepted | 2026-12-19 |
| [0111](records/ai-assisted-workflow/0111-self-fix-target-failures-narrow-stops-and-claude-stop-hook.md) | Self-fix own-branch target failures up to 3 attempts, narrow ambiguity stops, relax property JSDoc, and add a Claude Code Stop hook | [AI-Assisted Workflow](ai-assisted-workflow-000.md) | Accepted | 2026-12-22 |

---

## Terms

- **Amend / refine:** a new record narrows or adjusts part of an earlier decision; the earlier record stays `Accepted`
  and links the new one.
- **Decision thread:** an original record together with every later record that amends, refines, or supersedes it.
- **Effective rule:** the current active rule for a decision thread once its amendments and supersessions are applied.
- **Supersede:** a new record replaces an earlier decision completely; the old record's status becomes
  `Superseded by NNNN`.
- **Topic:** one of the 11 concept groups listed under [Topics](#topics); every record belongs to exactly one.
- **Topic entry file:** `<topic>-000.md` in this folder, summarizing each decision thread's effective rule and listing
  every record in that topic.

Shared repository terms are defined in the [glossary](../glossary.md). Historical records' `## Terms` sections predate
the current terminology rule (`AGENTS.md` §5) and may point here or to `docs/glossary.md` for baseline terms that are
no longer listed.
