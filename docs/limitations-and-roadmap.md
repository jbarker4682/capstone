# Limitations and roadmap

Version 1 (v1) of the capstone is the public live demo due on 2026-12-01: a visitor opens
`https://<demo-domain>`, signs in as one of the predefined persona users, and gets the full experience, built
as a walking skeleton. What v1 must contain, its definition of done, is the v1 issue: definition of done and demo
(#115). Anything that issue does not list is recorded here instead of being built.

This page lists what v1 does not build, in four parts: the items the v1 definition of done (#115) marks as documented only, every row the
[competency register](competencies.md) marks Later, the demo login work moved to Backlog, and the documentation work
left for after v1. Each item names
the GitHub issue that owns it; "no issue yet" means none exists. What is built, and its evidence, is in the register
and the [executive view](README.md).

## Documented only (from #115)

The v1 definition of done (#115) lists these as known limitations, recorded and not built for the demo.

| Item | Owning issue | What it is, and why it is out of v1 |
|---|---|---|
| Erasure and retention path | sign-up and personal data (#263), with audit level 2 (#95); purge of deleted conversations after a retention window (#327) | An audited way to erase a person's data and to purge old content, around the triggers that refuse hard deletes. The demo holds only the personas' sample data, so no real personal data needs erasing. |
| Migration baseline or squash | no issue yet | Folding a domain's migration history into one starting migration. Before go-live the migrations are regenerated instead; a baseline matters once live tenants carry a long history. |
| One service for many tenants; `SET LOCAL ROLE` versus a login per role; connection pooler | the pooler: deployment and tenant installer (#92); the other two: no issue yet | One running service serving many tenant databases, the choice between switching role inside a transaction and one database login per role, and a pooler as the tenant count grows. The demo has one tenant and one database. |
| Backup and restore | deployment and tenant installer (#92, as the register's data row records) | Planned backups of a tenant database and a tested restore. The demo's data is sample data that the owner can reset on demand. |
| `registry.json` refresh in long-lived tabs | no issue yet | An open browser tab picking up a new release without a reload. A reload picks up the new release; demo sessions are short. |
| Shadow DOM style isolation | no issue yet | Each micro-frontend's styles kept inside its own shadow root, so no two apps' styles can collide. Every v1 micro-frontend uses the one design system. |
| CalVer app releases | a comment on the CI spec (#18, closed); no open issue | Apps versioned by date and commit (for example `2026.11.3+abc1234`), so each stored row records which build wrote it. The owner moved it after v1; apps record `0.0.1` until then. |
| Dependabot alert handling | auto-pin versions from Dependabot alerts (#31, closed) | A repeatable process for new dependency alerts. 38 of 40 alerts were cleared once (#202); the ongoing process is after v1. |
| Full deployment beyond the one demo environment: installer, tenant-by-tenant rollout, secret rotation | deployment and tenant installer (#92) | Installing the whole system per customer, migrating tenants one by one, and rotating secrets on a schedule. v1 runs one AWS demo environment with one tenant. |
| Login beyond predefined users | demo login with persona users (#93, closed as spec 014); the rest in sign-up, personal data and a signed service identity (#263) | Sign-up, personal data kept apart and encrypted, and a signed identity passed between services. The demo signs in only as predefined personas: no sign-up, no password change. |
| Permissions | permissions and sharing (#94) | Per-user action permissions and sharing records with others. In v1 every user creates records and views, edits and deletes only their own. |
| Audit level 2 | audit standard level 2 (#95) | Hash-chained and write-once audit copies, retention and disposal policies, crypto-shredding, alerts when audit recording fails. Level 1 (append-only change rows with the actor and trace) covers the demo. |
| Request lifecycle | request lifecycle (#96) | One set of request states (accepted, working, done, failed, cancelled, timed out) and cancellation carried through every layer. A demo turn runs to its answer or its error. |
| Table server mode | table server mode, paging and virtualization (#97) | Paging, sorting and filtering in the database, and drawing only the visible rows. The browser pages up to `TABLE_ROW_LIMIT` rows (200), enough for the sample sets. |
| Health streams | health and model thinking streams (#98) | Pushing service and model health to the user, and streaming the model's thinking to the page. The demo shows progress events and a heartbeat. |
| Retrieval | retrieval over user text, pgvector under row-level security (#113) | Answering from stored free text by similarity search. Demo questions are answered by metadata-checked reads. |
| i18n | internationalization and multi-currency research (#99) | Locales, translated text and more than one currency. User-facing text already crosses layers as message descriptors with `en-US` messages. |
| Storybook | Storybook spec (#11) | A browsable catalog of the design system's components. The components are tested in real browsers without it. |
| Full Operability | operability: OpenTelemetry backend, SLOs, dashboards, runbooks, load and failure tests (#112) | Service level objectives, dashboards, runbooks and load and failure tests. v1 sends traces to X-Ray and has a post-deploy smoke test. |
| Cleanup | cleanup spec (#13) | The final pass after the feature specs: documentation and the workaround register. |
| Data backlog | backfills on user-data tables after go-live, an audited path under forced row-level security, designed when the first one is needed (#372); custom date buckets in summaries, such as every 10 days or ranges a user names (#373); recording the pre-go-live data exemption in the constitution (#147) | Data-layer improvements that matter once tenants are live or the data grows; the demo database is recreated before go-live. Helper function replacement and lookup value diffs after go-live are built ([ADR 0097](adr/0097-lookup-value-upgrade-migrations.md), #120), and so are grouping by ISO week and exclusive range bounds (#123); relative date ranges are turned into dates by the chat agent (#326). |

## Later in the competency register

Every register row with the status Later (21 rows), by register section. Each links to its section.

### [1. System design and architecture](competencies.md#1-system-design-and-architecture)
- Agnostic layers outside the Form path: the data service's datasets handed in at start-up and the query engine moved
  out of the finance library, tested on generated data (#241).

### [2. Frontend](competencies.md#2-frontend)
- Internationalization: formatjs's `formatMessage` in place of the stand-in, and locales (#239).
- A2UI views in a shared web UI library, only if a second app needs them (#240).
- Storybook (#11).
- Content Security Policy: a stretch item of the v1 definition of done (#115).

### [3. Backend and API](competencies.md#3-backend-and-api)
- Idempotency keys and OpenAPI from zod: a stretch item of the v1 definition of done (#115).
- Request lifecycle (#96).

### [4. Data](competencies.md#4-data)
- Scheduled demo data reset: a schedule that runs the migration job's `reset`; today the owner resets on demand
  (demo hardening follow-up, #164).
- Backup and restore, connection pooler (#92).
- Retrieval over user text with pgvector (#113).

### [5. Cloud, CI and CD](competencies.md#5-cloud-ci-and-cd)
- CalVer app releases (a comment on the CI spec, #18).
- Installer, tenant-by-tenant rollout, secret rotation (#92).

### [6. Reliability (SRE)](competencies.md#6-reliability-sre)
- SLOs, runbooks, load and failure tests (#112).

### [7. Observability](competencies.md#7-observability)
- SLOs, dashboards, an OpenTelemetry collector and sampling (the telemetry stack choice, #50; operability, #112).

### [8. Security](competencies.md#8-security)
- Dependency vulnerability handling (Dependabot alerts): documented only in the v1 definition of done (#115); the
  auto-pin issue (#31) is closed. See "Dependabot alert handling" above.
- Permissions and sharing, Content Security Policy (#94).

### [9. Performance and cost](competencies.md#9-performance-and-cost)
- Model token or cost cap in place of the call cap: needs token counts from each provider adapter and a column to
  store them (demo hardening follow-up, #164).
- Server-side table paging and virtualization (#97).

### [11. AI systems](competencies.md#11-ai-systems)
- Amazon Bedrock as a second model provider on the live demo: the adapter is built and its invoke grant is in the
  deployed stack behind a deploy flag, off; no live Bedrock call yet, since the AWS account's verification is pending
  (Bedrock access for the demo account, #261). The owner moved it to after 12-1 on 2026-11-26; the demo runs on the
  Claude API.
- Regenerate a reply from a reviewer's note, cut from spec 012 (#249).
- Retrieval (RAG) (#113).

Sections 10 (Testing) and 12 (Leadership and process) have no Later rows.

## Demo login work moved to Backlog

The demo login spec (spec 014, PR #321) moved two of its phases to Backlog on 2026-11-26 (owner). The demo signs in
without them.

- Auditor read-only access across users (#316): the Auditor persona (`riley.morgan`) reading every persona's
  expenses and changing none, through a read pool of its own. Until then the Auditor sees only her own rows, and she
  owns none.
- Sign-in browser tests (#318): the end-to-end browser suite for sign-in, sign-out and the signed-out redirect. The
  host's and the chat service's sign-in code has unit tests, and the owner checked the sign-in live on 2026-11-25 (#307).

## Docs by competency after v1

The docs-by-competency issue (#111) delivers four docs for v1: the [executive view](README.md), the
[architecture overview](architecture/README.md), the [walkthrough](walkthrough/README.md) and this page. The rest of
its body comes after v1:

- Topic folders `docs/architecture/<topic>/README.md`, with today's `docs/architecture/*.md` files moved into them.
- Front matter (audience, competencies, project) on every doc.
- A `docs/` folder per project for detail, cross-linked with the global docs.
- Specs kept as frozen change records: a milestone's finish moves a spec's lasting contracts into the owning
  project's docs.
- A markdown link and front-matter check in `tools-lint`, run in CI.
- An AGENTS.md rule for where each kind of document lives.
- A generated docs site, decided after the documentation pass (#14).

## Terms
- **v1**: the first complete version of the capstone, the public demo of 2026-12-01.
- **Definition of done**: the list of what must be true for v1 to count as finished (#115).
- **Documented only**: an item v1 records here as a limitation or roadmap entry instead of building it.
- **Walking skeleton**: the thinnest version of the whole system, deployed end to end early; features fill in after.
- **Persona user**: one of the predefined demo users a visitor signs in as.
- **Competency register**: [competencies.md](competencies.md), one row per item with its status (Built, 12-1,
  Later) and evidence. **Later**: built after the 12-1 demo.
- **Executive view**: a short top-level doc for a reader who will not open the code, one section per competency.
- **Tenant**: one customer, with a database of its own. **Migration**: a versioned change to a database's structure.
  **Baseline (squash)**: one migration that replaces a long history of them. **Backfill**: a migration that updates
  existing rows after a schema change. **Forced row-level security**: row-level security that applies to a table's
  owner too. **Lookup value diff**, **ISO week**, **exclusive bound**: see the [glossary](glossary.md).
- **`SET LOCAL ROLE`**: a PostgreSQL command that switches the database role for one transaction only.
  **Connection pooler**: a process that shares a few database connections among many clients.
- **`registry.json`**: the file that tells the web host which release of each micro-frontend to load.
  **Micro-frontend**: a separately built and deployed web app loaded into one host page at run time.
- **Shadow DOM**: a browser feature that keeps a component's markup and styles apart from the rest of the page.
- **CalVer**: calendar versioning, version numbers made from the release date.
- **Dependabot**: GitHub's service that reports libraries with known vulnerabilities.
- **Secret rotation**: replacing a password or key with a new one on a schedule, without downtime.
- **Crypto-shredding**: erasing data by destroying the key it was encrypted with. **WORM**: write once, read many.
- **Row-level security**: PostgreSQL rules limiting each user to their own rows. **pgvector**: a PostgreSQL
  extension for similarity search. **RAG** (retrieval-augmented generation): a model answering from text retrieved
  for the question.
- **i18n** (internationalization): making the product work in other languages and regions.
- **Storybook**: a tool that shows each UI component on its own page.
- **SLO** (service level objective): a target such as "99% of requests answer in under 2 seconds". **Runbook**: the
  written steps for handling an incident.
- **Content Security Policy** (CSP): a browser rule set limiting where a page may load code and data from.
- **Idempotency key**: a request id that lets a server run a repeated request only once. **OpenAPI**: a standard
  description of an HTTP API. **zod**: the TypeScript library our shared contracts are written in.
- **Design system**: the shared library of UI components and design tokens every web app uses.
- **A2UI**, **migration job**, **lookup**, **OpenTelemetry**, **X-Ray**: see the [glossary](glossary.md).
- **Spec**: a written feature specification with its plan and tasks, under `specs/`. **AGENTS.md**: the operating
  contract the AI coding agents follow in this repo. **SRE**: site reliability engineering.
- **Front matter**: a short block of fields (audience, competencies, project) at the top of a markdown file.
