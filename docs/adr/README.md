# Architecture decision records

Each significant architecture or workflow decision in this repository is recorded here, with its
context, the alternatives considered, and its consequences ([0001](0001-record-architecture-decisions.md)).

## When to write one

Write an ADR when a spec or change makes or reverses a decision that shapes the repository: project
layout, tooling, build or test strategy, runtime architecture, dependencies policy, workflow, or
licensing. Copy [the template](0000-template.md), take the next number, and add a row below.

Records are not rewritten to change a decision. A new record supersedes the old one, and the old
one's status becomes `Superseded by NNNN`.

Records 0002 to 0024 were backfilled on 2026-10-23 from specs 001 to 008, the constitution, and the
commit history; each is dated when its decision was made. Where the source did not record the
alternatives, the record says so.

Statuses: `Proposed`, `Accepted`, `Superseded by NNNN`, `Deprecated`.

## Terms

- **ADR:** see the [glossary](../glossary.md).
- **Supersede:** a new record replaces an old one's decision entirely; the old one's status becomes
  `Superseded by NNNN`.
- **Amend / refine:** a new record changes or narrows part of an old one's decision; the old one stays `Accepted`
  and links the new one.

## Index

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions as ADRs | Accepted | 2026-10-23 |
| [0002](0002-nx-monorepo-on-pnpm.md) | Nx monorepo on pnpm workspaces | Accepted | 2026-10-14 |
| [0003](0003-no-nx-plugins.md) | No Nx plugins; targets come from package.json scripts | Accepted; refined by 0028 | 2026-10-14 |
| [0004](0004-tooling-through-tool-projects.md) | Tooling only through tool projects | Accepted | 2026-10-14 |
| [0005](0005-tools-hold-tooling-only.md) | Tool projects hold tooling only | Accepted | 2026-10-17 |
| [0006](0006-spec-driven-workflow.md) | Spec-driven workflow with an operating contract and approval gates | Accepted | 2026-10-14 |
| [0007](0007-one-version-per-dependency.md) | One version per dependency: pnpm catalog and overrides | Accepted | 2026-10-14 |
| [0008](0008-workspace-generators.md) | Workspace generators, and libraries consumed from source | Accepted | 2026-10-14 |
| [0009](0009-test-tools-by-execution-model.md) | Test tools split by execution model | Accepted | 2026-10-15 |
| [0010](0010-one-accessibility-engine.md) | One accessibility engine at every test level | Accepted | 2026-10-14 |
| [0011](0011-output-locations.md) | Build and test output locations | Accepted; partly superseded by 0027 | 2026-10-15 |
| [0012](0012-e2e-not-cached.md) | End-to-end results are not cached | Accepted | 2026-10-15 |
| [0013](0013-only-apps-are-built.md) | Only apps are built, with a transform-only Vite build | Accepted; partly superseded by 0027 | 2026-10-17 |
| [0014](0014-web-output-javascript-only.md) | Web builds emit JavaScript only; styles come from tokens in code | Accepted | 2026-10-17 |
| [0015](0015-micro-frontend-contract.md) | Micro-frontend contract: mount and unmount | Accepted | 2026-10-18 |
| [0016](0016-design-system.md) | Design system on React Aria Components and design tokens | Accepted | 2026-10-17 |
| [0017](0017-module-federation.md) | Module Federation for shared libraries; build plugins only for build or deploy needs | Accepted | 2026-10-18 |
| [0018](0018-registry-and-immutable-releases.md) | Static registry, immutable versioned publish, release by registry change | Accepted | 2026-10-18 |
| [0019](0019-host-react-tanstack-router.md) | Host on React and TanStack Router, isolated by container | Accepted | 2026-10-18 |
| [0020](0020-app-layout.md) | App layout: apps/web/ui/\<name\>/{app,e2e} | Accepted; extended by 0025 | 2026-10-20 |
| [0021](0021-milestone-workflow.md) | Milestone workflow: issues, branches, and pull requests | Accepted; refined by 0045; amended by 0060 and 0065 | 2026-10-23 |
| [0022](0022-cross-family-ai-review.md) | Cross-family AI review of plans and pull requests | Accepted; partly superseded by 0044; amended by 0047 and 0053 | 2026-10-21 |
| [0023](0023-nx-cloud-remote-cache.md) | Nx Cloud remote cache | Accepted; amended by 0065 | 2026-10-19 |
| [0024](0024-repository-license.md) | Repository license: UNLICENSED | Accepted; partly superseded by 0027 | 2026-10-21 |
| [0025](0025-project-layout.md) | Project layout: families, groups, layers, and app → page → features | Accepted | 2026-10-23 |
| [0026](0026-module-boundaries.md) | Module boundaries: tags, a rule table, and cycle checks in lint | Accepted | 2026-10-23 |
| [0027](0027-package-standards-and-license.md) | Package standards: built output, checks, dry-run release, and MIT | Accepted | 2026-10-23 |
| [0028](0028-nx-packages-as-tooling-libraries.md) | Nx packages as libraries inside tool projects | Accepted | 2026-10-26 |
| [0029](0029-unit-tests-in-tests-folder.md) | Unit tests in a tests folder next to the file they test | Accepted | 2026-10-26 |
| [0030](0030-runtime-tag-declares-environment.md) | The runtime tag declares where a project runs: browser, node, or agnostic | Accepted | 2026-10-26 |
| [0031](0031-postgresql.md) | PostgreSQL as the platform database | Accepted | 2026-10-27 |
| [0032](0032-data-access-and-migrations.md) | Data access through pg with our own interface; consumer-owned, forward-only SQL migrations | Accepted; partly superseded by 0035 | 2026-10-28 |
| [0033](0033-test-database-testcontainers.md) | Functional-test database through Testcontainers in tools-test-isolated | Accepted | 2026-10-28 |
| [0034](0034-audit-standard.md) | Adopt an audit standard as a project-wide target | Accepted | 2026-10-30 |
| [0035](0035-schema-as-code.md) | One schema module per data domain is the source of truth | Accepted; partly superseded by 0046; refined by 0048; amended by 0055 | 2026-10-30 |
| [0036](0036-database-per-tenant.md) | One database per tenant | Accepted | 2026-10-30 |
| [0037](0037-domain-schemas.md) | One schema per domain, references point toward identity | Accepted; refined by 0048; amended by 0073 | 2026-10-30 |
| [0038](0038-roles-and-row-level-security.md) | Least-privilege logins and row-level security | Accepted; partly superseded by 0056; amended by 0070 and 0073 | 2026-10-30 |
| [0039](0039-identity-history-and-log-links.md) | Identity on every row, history, personal data, and log links | Accepted; amended 2026-11-01; refined by 0048; amended by 0056 | 2026-10-30 |
| [0040](0040-migration-job.md) | Migrations are applied by a dedicated job | Accepted; partly superseded by 0057 | 2026-10-30 |
| [0041](0041-mcp-tools-through-an-agent-host.md) | The model chooses operations as read-only MCP tools through an agent host | Accepted | 2026-10-30 |
| [0042](0042-generic-results-and-presentational-table.md) | Generic tool results, catalog accepts rules, and a presentational table | Accepted | 2026-10-30 |
| [0043](0043-secrets-injected-as-files.md) | Secrets are injected as files; the store owns them | Superseded by 0089 | 2026-10-30 |
| [0044](0044-critique-covers-design-documents.md) | The plan critique covers a spec's design documents | Accepted | 2026-10-31 |
| [0045](0045-side-issues-branch-from-the-spec-branch.md) | Side issues branch from the spec branch in progress | Accepted; refined by 0054 | 2026-10-31 |
| [0046](0046-schema-sync-names-migrations.md) | Schema sync writes migrations named after the change; a pre-commit hook enforces it | Accepted; amended by 0055 | 2026-10-31 |
| [0047](0047-two-plan-reviewers-through-their-apis.md) | Grok and Gemini review each plan, through their APIs | Accepted; amended by 0053 and 0104 | 2026-11-03 |
| [0048](0048-column-roles-and-value-resolution.md) | Column roles and value resolution from metadata | Accepted; amended 2026-11-28 (#326) | 2026-11-04 |
| [0049](0049-swappable-fuzzy-matcher.md) | Fuzzy matching through a swappable matcher (pg_trgm) | Accepted; amended by 0055, 0096 and 0099 | 2026-11-04 |
| [0050](0050-file-names-follow-primary-export.md) | Source file names take the hyphenated name of their primary export | Accepted | 2026-11-05 |
| [0051](0051-multi-model-design-consult.md) | A design consult: three models answer blind, then cross-examine | Accepted; refined by 0052; amended by 0053 | 2026-11-05 |
| [0052](0052-gemini-consult-thinking-level.md) | The Gemini consult seat thinks at medium and steps down when cut | Superseded by 0053 | 2026-11-06 |
| [0053](0053-consult-and-critique-seats-follow-provider-docs.md) | Consult and critique seats follow provider documentation | Accepted; amended by 0104 | 2026-11-07 |
| [0054](0054-hand-off-per-branch.md) | One hand-off per branch; issue branches stack on their parent | Accepted | 2026-11-06 |
| [0055](0055-helper-objects-keyed-and-fingerprinted.md) | Helper SQL as keyed, fingerprinted objects; every migration file recorded | Accepted; amended by 0097 | 2026-11-08 |
| [0056](0056-records-updated-in-place.md) | Records are updated in place, and each update is recorded | Accepted | 2026-11-04 |
| [0057](0057-migration-job-history-and-secrets-layout.md) | The migration job owns the history table and reads the secrets layout | Accepted; amended by 0062; secrets layout superseded by 0089 | 2026-11-09 |
| [0058](0058-repo-agent-settings-tracked.md) | Repo-specific agent settings are tracked; one hook script per guard serves every agent | Accepted | 2026-11-11 |
| [0059](0059-agent-exchange-through-watched-files.md) | Claude Code and Gemini trade review turns through watched files; the owner is pushed only for judgment | Accepted; amended by 0060, 0061 and 0066 | 2026-11-11 |
| [0060](0060-one-spec-workflow.md) | One spec workflow: Gemini authors the spec, Claude Code plans and implements each phase | Accepted; amended by 0066 and 0103 | 2026-11-11 |
| [0061](0061-exchange-standby-and-hand-over.md) | Agents stay on standby after an exchange; a moved turn hands the next one over | Accepted | 2026-11-11 |
| [0062](0062-aws-demo-hosting.md) | AWS demo hosting: CloudFront in front, the chat API behind OAC, an IPv6-only VPC, and passwords from SSM | Accepted; partly superseded by 0068; amended by 0089 | 2026-11-10 |
| [0063](0063-tracing-manual-spans-and-browser-relay.md) | Tracing: manual OpenTelemetry spans, a SigV4-signed OTLP exporter to X-Ray, and a same-origin browser relay | Accepted; partly superseded by 0068; refined by 0079 | 2026-11-11 |
| [0064](0064-deploy-role-and-oidc-stack-protection.md) | The GitHub deploy role, the OIDC stack's protection, and owner-only secret and data writes | Accepted; amended by 0089, 0095 and 0098 | 2026-11-11 |
| [0065](0065-github-actions-ci-and-cd.md) | CI and CD on GitHub Actions: a hand-started PR gate, a required `verify` status, and a two-job deploy | Accepted; amended by 0084 and 0102 | 2026-11-11 |
| [0066](0066-agent-gates-and-rules-card.md) | Agents stop at open gates: a gate hook, a rules card after every reset, and tracked reporting rules | Accepted; amended by 0072 | 2026-11-12 |
| [0067](0067-append-only-user-data-tables.md) | Append-only user-data tables are a schema-helpers option, with no change table | Accepted | 2026-11-14 |
| [0068](0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) | Chat in the VPC with Bedrock and X-Ray endpoints, a data-mcp service behind an `AWS_IAM` URL, and secrets by name | Accepted; amended by 0070 and 0089 | 2026-11-15 |
| [0069](0069-action-driven-forms-and-turn-events.md) | Action-driven forms and append-only turn events | Accepted; amended by 0070 and 0074 | 2026-11-16 |
| [0070](0070-unit-of-work-orchestrator.md) | Unit-of-work orchestrator for atomic cross-domain writes | Accepted | 2026-11-17 |
| [0071](0071-owner-decides-issue-branches.md) | The owner decides whether an issue found mid-work gets its own branch | Accepted | 2026-11-17 |
| [0072](0072-owner-approval-records.md) | Owner approval records checked by the gate hook, and exchange gates on issue branches | Accepted; amended by 0087 | 2026-11-17 |
| [0073](0073-dependent-domains-declare-their-reads.md) | Dependent domains declare their reads; the platform groups belong to platform-shared-postgres | Accepted | 2026-11-17 |
| [0074](0074-chat-catalog-registry-and-message-descriptors.md) | Chat's catalog registry, domain metadata handed in, message descriptors, and tests on generated data | Accepted | 2026-11-18 |
| [0075](0075-chat-turns-stream-as-server-sent-events.md) | Chat turns stream as server-sent events: friendly progress, a heartbeat, and one final event | Accepted | 2026-11-13 |
| [0076](0076-one-model-client-with-ollama-and-bedrock-adapters.md) | One model client interface, with an Ollama adapter and an Amazon Bedrock Converse adapter | Accepted; amended by 0081 and 0088 | 2026-11-13 |
| [0077](0077-signed-internal-context-between-services.md) | A signed internal context between the chat and data services: HMAC headers checked before any tool runs | Accepted; amended by 0089; amended 2026-11-24 (role key, spec 014) | 2026-11-13 |
| [0078](0078-shape-only-replies-red-team-and-eval-set.md) | Shape-only tool replies, bounded steps, a red-team suite per service, and a recorded eval set | Accepted | 2026-11-13 |
| [0079](0079-browser-web-vitals-and-gen-ai-spans.md) | Browser Web Vitals and turn spans through the relay, and gen_ai model spans with no text | Accepted | 2026-11-13 |
| [0080](0080-code-analysis-next-to-greptile.md) | Code analysis next to Greptile: complexity limits in lint, type-aware rules in typecheck, recorded suppressions, coverage, knip and SonarQube Cloud | Accepted; amended by 0084, 0085 and 0101 | 2026-11-19 |
| [0081](0081-pluggable-by-injection.md) | Pluggable by injection: interfaces with injected options, one composition module per layer, AI paths as provider, harness and model | Accepted; amended by 0088 | 2026-11-21 |
| [0083](0083-dependents-fingerprint-tools-through-tool-inputs.md) | Dependents fingerprint tools through tool inputs, not tool source | Accepted | 2026-11-22 |
| [0084](0084-split-ci-sonar-gate-and-verified-merges.md) | Split CI jobs, SonarQube Cloud's gate in verify, and deploys that skip already-verified files | Accepted | 2026-11-22 |
| [0085](0085-coverage-counts-code-with-logic.md) | Coverage counts code with logic: entry points, launchers and tool configs are left out | Accepted | 2026-11-22 |
| [0086](0086-login-check-before-commands.md) | A login check before commands that need an account: account options, an agent hook, a per-terminal cache | Accepted | 2026-11-22 |
| [0087](0087-approve-lines-and-approval-queue.md) | Approve lines in a longer message, several in order through an approval queue | Accepted | 2026-11-22 |
| [0088](0088-ai-library-providers-and-models.md) | One AI library, provider adapters that declare their models, and provider-then-model selection | Accepted | 2026-11-23 |
| [0089](0089-secrets-off-the-file-system.md) | Secrets off the file system: one secret source, Bitwarden locally, AWS Secrets Manager on AWS | Accepted; amended by 0098 | 2026-11-23 |
| [0090](0090-roles-declared-in-the-schema-dsl.md) | Roles declared once in the schema DSL: `iam.roles` says which roles exist, each domain's `domain()` says what they may do | Accepted | 2026-11-24 |
| [0091](0091-demo-domain-and-cognito-sign-in.md) | The demo on its own domain, and Cognito password sign-in with the self-service scope removed by a trigger | Accepted | 2026-11-24 |
| [0092](0092-design-system-options-chosen-at-run-time.md) | Design-system options chosen at run time | Accepted | 2026-11-25 |
| [0093](0093-daily-model-call-cap.md) | A daily model-call cap per user, counted from the stored model calls | Accepted | 2026-11-26 |
| [0094](0094-live-settings-through-a-parameter-source.md) | Live settings through an injected parameter source: Parameter Store on AWS | Accepted | 2026-11-26 |
| [0095](0095-per-tenant-go-live-flag.md) | Per-tenant go-live flag | Accepted; amended by 0098 and 0100 | 2026-12-01 |
| [0096](0096-word-similarity-fuzzy-matching.md) | Fuzzy matching by word similarity, with a pinned threshold | Accepted | 2026-12-01 |
| [0097](0097-lookup-value-upgrade-migrations.md) | Lookup value changes after go-live are generated upgrade migrations | Accepted | 2026-12-02 |
| [0098](0098-protect-live-tenant-databases.md) | Protecting live tenant databases: a break-glass admin function, locked backups and a drop audit | Accepted | 2026-12-02 |
| [0099](0099-opt-in-fuzzy-search-indexes.md) | Fuzzy-search indexes only on columns marked searchable | Accepted | 2026-12-02 |
| [0100](0100-pre-live-baseline-migrations.md) | Pre-live baseline migrations, built from each domain's current schema | Accepted | 2026-12-02 |
| [0101](0101-duplication-leaves-out-generated-migrations.md) | Duplication leaves out generated migrations: migration SQL is not counted by copy-paste detection | Accepted | 2026-12-02 |
| [0102](0102-greptile-five-summary-counts-as-answered.md) | A 5/5 Greptile summary counts as answered; each inline comment still needs an answer | Accepted | 2026-12-03 |
| [0103](0103-finish-ticks-phase-tasks.md) | `milestone finish` ticks a phase's tasks in the phase's commit; ticks in `tasks.md` need no skip | Accepted | 2026-12-03 |
| [0104](0104-critique-rubric-notes-prior-resolutions-and-cap.md) | Critique seats apply the four-test triage rule, list notes, see earlier resolutions, and keep at most 5 critical or high findings each | Accepted | 2026-12-03 |
