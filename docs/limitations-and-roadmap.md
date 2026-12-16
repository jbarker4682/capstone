# Limitations and roadmap

What version 1 (v1) of the capstone leaves out, for reviewers and maintainers: the limits it accepts, what it does in
their place, and the work that comes after it. What is built is in the [competency register](competencies.md).

---

## v1 scope

v1 is the first complete version of the capstone: a live demo on AWS, shown on request, in which a visitor signs in as
one of the predefined persona users and gets the full experience, built as a walking skeleton. What v1 had to
contain, its definition of done, is the v1 issue (#115).

Anything that issue does not list is one of two things:

- **A Planned item in the register.** The register holds what it is, why, and its target. It also says what exists today in its
  place ([the list below](#limitations-that-are-register-items)).
- **A known limitation.** Recorded below by area, with the issue that owns it; "no issue yet" means none exists.

---

## Known limitations

### Data

| Item | Owning issue | What it is, and why it is out of v1 |
|---|---|---|
| Erasure and retention path | sign-up and personal data (#263), with audit level 2 (#95); purge of deleted conversations after a retention window (#327) | An audited way to erase a person's data and to purge old content, around the triggers that refuse hard deletes. The demo holds only the personas' sample data, so no real personal data needs erasing. |
| Migration baseline or squash | no issue yet | Folding a domain's migration history into one starting migration. Before go-live the migrations are regenerated instead; a baseline matters once live tenants carry a long history. |
| One service for many tenants; `SET LOCAL ROLE` versus a login per role | no issue yet | One running service serving many tenant databases, and the choice between switching role inside a transaction and one database login per role. The demo has one tenant and one database. |
| Audit level 2 | audit standard level 2 (#95) | Hash-chained and write-once audit copies, retention and disposal policies, crypto-shredding, alerts when audit recording fails. Level 1 (append-only change rows with the actor and trace) covers the demo. |
| Data backlog | backfills on user-data tables after go-live, an audited path under forced row-level security, designed when the first one is needed (#372); custom date buckets in summaries, such as every 10 days or ranges a user names (#373); recording the pre-go-live data exemption in the constitution (#147) | Data-layer improvements that matter once tenants are live or the data grows. Helper function replacement and lookup value diffs after go-live are built ([ADR 0097](adrs/records/data-platform-and-schema/0097-lookup-value-upgrade-migrations.md), #120), and so are grouping by ISO week and exclusive range bounds (#123); relative date ranges are turned into dates by the chat agent (#326). |

### Sign-in and identity

| Item | Owning issue | What it is, and why it is out of v1 |
|---|---|---|
| Login beyond predefined users | sign-up, personal data and a signed service identity (#263) | Sign-up, personal data kept apart and encrypted, and a signed identity passed between services. The demo signs in only as predefined personas: no sign-up, no password change. |

### Web front end

| Item | Owning issue | What it is, and why it is out of v1 |
|---|---|---|
| `registry.json` refresh in long-lived tabs | no issue yet | An open browser tab picking up a new release without a reload. A reload picks up the new release; demo sessions are short. |
| Shadow DOM style isolation | no issue yet | Each micro-frontend's styles kept inside its own shadow root, so no two apps' styles can collide. Every v1 micro-frontend uses the one design system. |

### Agent chat

| Item | Owning issue | What it is, and why it is out of v1 |
|---|---|---|
| Health streams | health and model thinking streams (#98) | Pushing service and model health to the user, and streaming the model's thinking to the page. The demo shows progress events and a heartbeat. |

### Limitations that are register items

Each of these is an item in the register with the status Planned. The item says what it is, what exists today in its
place, why, and its target.

- Data: [backup and restore, connection pooler](competencies.md#backup-and-restore-connection-pooler) ·
  [retrieval over user text](competencies.md#retrieval-over-user-text-pgvector)
- Delivery: [CalVer app releases](competencies.md#calver-app-releases) ·
  [installer, tenant-by-tenant rollout, secret rotation](competencies.md#installer-tenant-by-tenant-rollout-secret-rotation)
- Security: [dependency vulnerability handling](competencies.md#dependency-vulnerability-handling-dependabot-alerts) ·
  [permissions and sharing](competencies.md#permissions-and-sharing-csp)
- Web front end: [internationalization](competencies.md#internationalization) · [Storybook](competencies.md#storybook) ·
  [server-side table paging and virtualization](competencies.md#server-side-table-paging-and-virtualization)
- Agent chat: [request lifecycle](competencies.md#request-lifecycle)
- Operations: [SLOs, runbooks, load and failure tests](competencies.md#slos-runbooks-load-and-failure-tests) ·
  [SLOs, dashboards, collector, sampling](competencies.md#slos-dashboards-collector-sampling)

---

## Post-v1 roadmap

Every item planned after v1 that the register tracks is listed there with the status Planned and, where one is set,
a target: see the [competency register](competencies.md). The following register items are to be reviewed after the
repository is published, each for a possible public Backlog issue:

- [Content Security Policy](competencies.md#content-security-policy)
- [Idempotency keys, OpenAPI from zod](competencies.md#idempotency-keys-openapi-from-zod)
- [CalVer app releases](competencies.md#calver-app-releases)
- [Dependency vulnerability handling (Dependabot alerts)](competencies.md#dependency-vulnerability-handling-dependabot-alerts)
- [Model token or cost cap (in place of calls)](competencies.md#model-token-or-cost-cap-in-place-of-calls)
- [Amazon Bedrock as a second service provider behind ServiceProviderClient](competencies.md#amazon-bedrock-as-a-second-service-provider-behind-serviceproviderclient)

The work below is no register item.

### Demo sign-in work in Backlog

The demo login spec (spec 014) moved two of its phases to Backlog. The demo signs in without them.

- **Auditor read-only access across users (#316).** The Auditor persona reading every persona's expenses and
  changing none, through a read pool of its own. Until then the Auditor sees only her own rows, and she owns none.
- **Sign-in browser tests (#318).** The end-to-end browser suite for sign-in, sign-out and the signed-out redirect.
  The host's and the chat service's sign-in code has unit tests.

### Cleanup

The cleanup spec (#13) is the final pass after the feature specs: documentation and the workaround register.

### Documentation

Post-v1 documentation tooling follow-ups spun out from Spec 015 (#111, #399):

- **Front-matter linting and CI link/anchor checks (`tools-lint`):** optional structured front matter (audience,
  competencies, project) linting and wiring repo-wide relative Markdown link and heading-anchor checks into CI; today
  `tools-lint:check-links` is run by hand and ADR topic structure runs in CI.
- **Milestone contract promotion (`milestone finish`):** automatically promoting lasting spec contracts into the
  owning project's docs when a spec finishes so specs stay frozen change records.
- **Generated static docs site evaluation:** evaluating a hosted static documentation site after the remaining
  documentation pass (#14, #194) while keeping repository docs pure GitHub-Flavored Markdown.

---

Shared repository concepts and domain acronyms are defined in the [glossary](glossary.md).
