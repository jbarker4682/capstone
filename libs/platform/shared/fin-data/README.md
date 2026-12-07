# platform-shared-fin-data

The `fin` domain (spec 011): the `expenses` and `categories` tables, defined with the schema helpers from
`platform-shared-iam-data/schema`, and the operations on them. It lists and summarizes any `fin` dataset from its
metadata, adds, updates, and soft-deletes expenses, reads a record's change history, and reads `fin`'s part of an
audit trail.

- **Transactions:** Every function takes the transaction `withDataContext` gives (`Queryable`) and never opens its
  own, so the request context, row-level security, and triggers decide what a call sees and who it is recorded as.
- **Layer:** It is an adapter (`scope:shared`, `type:adapters`, `runtime:node`): browsers never import it.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/3b1d33c5-25ff-427d-88ea-e1e9b4939004)

```mermaid
flowchart TD
  domainTs["fin = domain('fin', dependsOn iam, reads, access)<br/>src/schema/domain.ts"] --> categories["categories = lookup()<br/>src/schema/categories.ts"]
  iamRoles(["iam.roles: the role keys, typed<br/>platform-shared-iam-data"]) -->|"access: member, auditor"| domainTs
  domainTs -->|"access, derived"| roleAccess["ROLE_KEYS / isRoleKey / roleAccessOf<br/>src/role-access-of.ts"]
  domainTs --> expenses["expenses = table() user-data<br/>src/schema/expenses.ts"]
  categories --> changeTables["categoryChanges / expenseChanges<br/>changesOf()"]
  expenses --> changeTables
  expenses --> plans["datasetPlan() per record table<br/>src/operations/datasets.ts"]
  planOf["datasetPlanOf()<br/>platform-shared-iam-data"] --> plans
  categories -->|"joined for categoryId's value"| plans
  plans --> list["listDataset()<br/>src/operations/list.ts"]
  plans --> summary["summarizeDataset()<br/>src/operations/summary.ts"]
  list --> filters["whereClause()<br/>src/operations/filters.ts"]
  summary --> filters
  list --> paging["keyset cursor<br/>src/operations/paging.ts"]
  summary --> paging
  plans --> commands["addExpense / updateExpense / softDeleteExpense<br/>src/operations/expense-commands.ts"]
  commands --> recordCommands["addRecord / updateRecord / softDeleteRecord<br/>platform-shared-iam-data"]
  expenses -->|"action addExpense, rule: spentOn not after today"| rules["checkActionRules / todayIn<br/>runtime-agnostic-shared-data-contracts"]
  commands --> rules
  expenses -->|"schema sync"| validate["expenses_validate trigger<br/>migrations/0002"]
  changeTables --> history["recordHistory / changesSince<br/>src/operations/record-history.ts"]
  plans --> history
  list --> encoding["asText / wireValue / toRow<br/>platform-shared-iam-data"]
  summary --> encoding
  recordCommands -->|"rowByKey()"| encoding
  history --> encoding
  encoding --> refs["encodeRowRef / decodeRowRef<br/>platform-shared-iam-data"]
  encoding -->|"RowsResult / SummaryResult / HistoryEvent"| contracts(["runtime-agnostic-shared-data-contracts"])
  changeTables --> auditFin["auditFin()<br/>src/audit-fin.ts"]
  auditFin -->|"auditDomain()"| iamSchema(["platform-shared-iam-data/schema"])
  commands -->|"refuses with"| errors["QueryRefusedError / NotFoundError, failureFields (re-exported)<br/>platform-shared-iam-data"]
```

The boxes marked `platform-shared-iam-data` come from that library since #231: the dataset plan builder
(`datasetPlanOf`), the generic write path (`addRecord`, `updateRecord`, `softDeleteRecord`), the row encoding, row
handles, and the errors `QueryRefusedError` and `NotFoundError`.

The unit of work (#231) runs the same code for every domain, so this library keeps only what names `fin`'s tables.
The two errors are raised along the way, before any SQL where the input is at fault.

`failureFields`, which turns any of the four data errors into the fields a log line may show, moved to
`platform-shared-iam-data` in #222; this library re-exports it for the data service until #241 hands that service its
domains.

---

## Interface

`platform-shared-fin-data` (`src/index.ts`), the only entry point:

| Export | Purpose |
|---|---|
| `finDomain` | `DomainDescriptor` for `fin` (`dependsOn: ['iam']`, source `migrations/` folder, group roles, user-data tables, matched columns) |
| `FIN_READER`, `FIN_WRITER` | `'fin_rdr_grp'` and `'fin_wrtr_grp'`, the group that reads and the group that also writes, built by `platform-shared-postgres`'s name builder (ADR 0070) |
| `ROLE_KEYS`, `isRoleKey(value)` | the role keys with access in `fin`, in declared order, and whether a text is one; derived from the `domain()` call's `access` ([ADR 0090](../../../../docs/adrs/records/data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md)), typed as iam's `RoleKey` |
| `roleAccessOf(role)`, `ResolvedAccess` | what a role may do in `fin`: `{ readGroup, readLogin, writes }` (its read group, that group's login base, which also keys the login's secret setting, and whether it may write); `undefined` for a role with no access here. The data service checks a signed role with it (ADR 0090) |
| `finDatasets` | each dataset's `DatasetMetadata` by name, as plain data: its columns (each with its label's message key, `data.expenses.<column>` or the shared `data.audit.<column>`), its published actions (`addExpense` with its fields and rule) and whether it keeps a history; datasets are the record tables (`expenses`), not lookups or change tables. The chat service's composition point hands it to the routes (#222) |
| `finMessageKeys`, `finDefaultMessages` | the label message keys of fin's visible columns, in a hierarchy that matches the dotted key (`finMessageKeys.Data.Expenses.SpentOn` is `data.expenses.spentOn`), and their `en-US` text: "Spent on", "Description", "Category", "Amount", and the categories lookup's "Label". The audit columns' come from `platform-shared-iam-data`'s `auditDefaultMessages`. The chat service registers both with one line (#328, #317) |
| `listDataset(tx, query, { maxPageSize? })` | one page of rows: `RowsResult` |
| `summarizeDataset(tx, query, { maxPageSize? })` | groups and totals: `SummaryResult` |
| `ReadOptions` | `{ maxPageSize? }`; default 200 |
| `addExpense(tx, values, { timeZone, now? })` | inserts one expense for the acting user, after the values and the `addExpense` action's rules pass; returns `{ ref, values }` |
| `updateExpense(tx, ref, values, { timeZone, now? })` | changes at least one value of a live expense; returns `{ ref, values }` |
| `softDeleteExpense(tx, ref)` | sets `deleted_at`; the trigger fills the other `deleted_*` columns |
| `CommandOptions` | `timeZone` (IANA name, required: the caller's `TIME_ZONE` setting) and `now` (for tests) |
| `expenseValues` | the expense value schema, from the schema module's rules and value sets |
| `recordHistory(tx, { dataset, ref })` | a record's `HistoryEvent[]`, oldest first |
| `changesSince(tx, { dataset, since })` | every event of the acting user's records after `since` (ISO with offset) |
| `auditFin(tx, query)` | `fin`'s audit events for `{ recordId }`, `{ userId }`, or `{ traceId }`; run as `audit_rdr_grp` |
| `failureFields(error)`, `FailureFields` | re-exported from `platform-shared-iam-data`, where it moved in #222 ([its Interface](../iam-data/README.md#interface)), for the data service until #241 |
| `expenses`, `expenseChanges`, `categories`, `categoryChanges` | the Drizzle tables |

`QueryRefusedError`, `RefusalReason` and `NotFoundError`, which these functions throw, are exported by
`platform-shared-iam-data` since #231 ([its Interface](../iam-data/README.md#interface)); this library no longer
re-exports them.

---

## Schema

- `fin.categories`: a lookup with seven declared rows (`food` → `Food`, …, `other` → `Other`), soft delete, and a
  unique `label`. A reference to it shows, filters, and sorts by `label`.
- `fin.expenses`: user data with soft delete. Columns `id` (identity), `spentOn`, `description` (1–200 characters
  after trimming, `pii: 'possible'`), `categoryId` (references `categories`), and `amount` (`numeric(12, 2)`, greater
  than 0, USD). `fin_rdr_grp` reads; `fin_wrtr_grp` reads, inserts, updates, and soft-deletes; `audit_rdr_grp` reads.
  It declares the action `addExpense` (`create`), which `platform-shared-iam-data`'s unit of work runs under
  `fin_wrtr_grp`, the one group granted insert ([ADR 0070](../../../../docs/adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md)),
  with one action rule (#222, T038, [ADR 0069](../../../../docs/adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md)):
  `spentOn` may not be after today in the owner's time zone (`{ field: 'spentOn', kind: 'maxDate', bound: 'today' }`).
  A column CHECK cannot hold it, since its answer changes every day. Schema sync compiles it into the
  `expenses_validate` trigger (migration 0002), which reads `ctx.time_zone`, and every write path checks the same
  declaration before SQL (`checkActionRules`).
- Reads of `iam` ([ADR 0073](../../../../docs/adrs/records/data-governance-and-audit/0073-dependent-domains-declare-their-reads.md)): `fin`'s
  `domain()` (`src/schema/domain.ts`) declares, for both `fin_rdr_grp` and `fin_wrtr_grp`, `iam`'s `CONTEXT_READS`
  (`iam.users` `id`, `kind`, `deleted_at`; `iam.apps` `id`, `deleted_at`: what `withDataContext` checks) and
  `USER_NAME_READS` (`iam.user_profiles` `user_id`, `display_name`: the names user columns show). Their column
  grants and `USAGE` on `iam` are in `fin`'s own `0000` migration; `iam` names no `fin` group. Since spec 014
  `fin_rdr_grp` also reads `LOGIN_READS` (a profile's login, names, role key and title, and the title's label), since
  the reader resolves a sign-in's login before any request context exists; those grants are migration `0003`.
- Role access ([ADR 0090](../../../../docs/adrs/records/data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md)): the same `domain()` call
  declares what each of iam's roles may do in `fin`:
  `access: { roles, by: { member: { read: FIN_READER, write: FIN_WRITER }, auditor: { read: AUDIT_READER } } }`.
  A `member` reads as `fin_rdr_grp` and writes as `fin_wrtr_grp`; an `auditor` reads as `audit_rdr_grp` and never
  writes; `system` has no access. The keys are typed against `iam.roles`' rows, so a key with no row fails
  typecheck. It writes no SQL. `src/role-access-of.ts` derives `ROLE_KEYS`, `isRoleKey` and `roleAccessOf` from it,
  and no role name is written anywhere else in this library.

---

## Reads, commands, and history

- Queries are checked against the metadata before SQL: unknown columns, operators a column does not allow
  (`eq`, `in`, `range`, `contains`, `like`), bad values, groups, measures, page sizes, and cursors are refused.
  Messages name the field and what is allowed, never a value the caller sent.
- Rows are ordered by the requested sort, then `created_at`, then the primary key; soft-deleted rows are left out.
  `nextCursor` is bound to a hash of the query, so another query's cursor is refused.
- Commands check values with `expenseValues` (unknown keys refused), then the table's action rules with
  `checkActionRules`: a `spentOn` after today in `timeZone` is a `QueryRefusedError` with reason `action-rule` and the
  rule's message descriptor. A reference is written by its value (`Food`); SQL resolves it to the key among live rows.
- History runs under row-level security, so it works on a `fin_rdr_lgn` login. Another user's record gives an empty
  list. Each event has `at`, `kind` (`created`, `updated`, `soft_deleted`), `by` (display name), `ref`, and
  `changes` with `before` and `after` per changed data column.

---

## Wire encoding

Values are read as text in SQL (`to_jsonb(...) #>> '{}'`), so no money, date, or large integer passes through a
JavaScript number.

| Column type | On the wire |
|---|---|
| `text` | the string as stored |
| `date` | `YYYY-MM-DD`; `YYYY-Www` (the ISO week, `2026-W41`), `YYYY-MM` or `YYYY` when grouped by `week`, `month` or `year` |
| `timestamp` | ISO text with an offset |
| `decimal` | a string, digit for digit (`"12.50"`) |
| `integer` | a JSON number when it is a safe integer, else a string |
| reference | the referenced value (`Food`), never the key |
| row handle `ref` | base64url of the primary key as text; `null` on summary rows |

Summary `measures`: `sum`, `min`, and `max` are exact numeric text, `avg` drops trailing zeros (`trim_scale`), and
`count` is an integer.

---

## Settings

None. The library reads no environment variables; the caller supplies the transaction and, for commands,
`timeZone`. The functional test `migration-candidate.test.ts` reads `SCHEMA_CANDIDATE_MIGRATIONS`, which only
`schema add-sql` sets.

---

## How to run and test

```bash
pnpm nx run platform-shared-fin-data:lint
pnpm nx run platform-shared-fin-data:typecheck              # also writes .out-tsc/, the types consumers resolve
pnpm nx run platform-shared-fin-data:typecheck-unit
pnpm nx run platform-shared-fin-data:unit                   # src/**/tests/*.unit.ts, no database
pnpm nx run platform-shared-fin-data:typecheck-functional
pnpm nx run platform-shared-fin-data:functional             # tests/functional/*.test.ts; needs Docker Desktop running
pnpm nx run platform-shared-fin-data:schema-sync            # uncached; brings migrations/, tables.json, erd.md up to date
```

The `schema-add-sql` target runs `schema add-sql`, which takes `--name <words> --file <path>`
([tools/schema/README.md](../../../../tools/schema/README.md)).

`migrations/` holds fin's pre-live baseline, one file written by schema sync from the current schema before go-live
([ADR 0100](../../../../docs/adrs/records/data-platform-and-schema/0100-pre-live-baseline-migrations.md)):
`0000_create_fin_categories_and_expenses_tables.sql`, with:

- the tables;
- their helper objects (among them the `expenses_validate` trigger for `addExpense`'s rule, #222, and `fin_rdr_grp`'s
  column grants for `LOGIN_READS`, spec 014);
- the matcher's two indexes on the searchable `expenses.description` and `categories.label`
  ([ADR 0099](../../../../docs/adrs/records/data-platform-and-schema/0099-opt-in-fuzzy-search-indexes.md));
- the categories' rows.

Never edit it by hand; from go-live on, migrations are only appended.

Functional tests share `tests/functional/fin-test-tenant.ts`: `finTestTenant()` bootstraps a throwaway tenant with
`groupsOf(orderDomains([iamDomain, finDomain]))`, migrates `iam` then `fin`, adds a second user, and opens a database
per login (`db_mgrtr_lgn`, `fin_wrtr_lgn`, `fin_rdr_lgn`, `audit_rdr_lgn`); `as(db, userId, work)` runs `work` in
`withDataContext`.

The files cover datasets, expense commands, record history, identity columns, isolation between users, logging, the
audit reader, the `schema add-sql` candidate, and `LOGIN_READS` (`login-reads.test.ts`: the reader may select each
column it lists, and the writer is refused the ones it adds). `datasets.test.ts` tests grouping by ISO week and each
exclusive range bound (`fromExclusive`, `toExclusive`) on PostgreSQL (#123).

The unit test `src/tests/role-access-of.unit.ts` derives every expectation from `fin.access` and the tables' grants:
each role key is an `iam.roles` row, each read group may select every `fin` record table, each write group is one of
`fin`'s writer groups, and a role without writes reads through a group with no insert or update.

They are composition tests of the concrete domain, so they keep real expense data; `failureFields`'s tests moved with
it to `platform-shared-iam-data`.

The unit test `src/tests/fin-messages.unit.ts` reads every visible column of every `fin` table from its own metadata
and checks that each has `en-US` text (fin's or the shared audit text), that no message names a column no table
shows, and that `finMessageKeys` lists exactly the keys `finDefaultMessages` has.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: "How it fits together" above and the overview in that file.

- **Decisions:** [ADR 0036](../../../../docs/adrs/records/data-platform-and-schema/0036-database-per-tenant.md) and
  [ADR 0037](../../../../docs/adrs/records/data-platform-and-schema/0037-domain-schemas.md) (a schema per domain in each tenant database) ·
  [ADR 0048](../../../../docs/adrs/records/data-platform-and-schema/0048-column-roles-and-value-resolution.md) (column roles and value resolution) ·
  [ADR 0049](../../../../docs/adrs/records/data-platform-and-schema/0049-swappable-fuzzy-matcher.md) (the fuzzy matcher) and
  [ADR 0096](../../../../docs/adrs/records/data-platform-and-schema/0096-word-similarity-fuzzy-matching.md) (its word similarity and pinned threshold) ·
  [ADR 0041](../../../../docs/adrs/records/agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md) (MCP tools through an agent host) ·
  [ADR 0073](../../../../docs/adrs/records/data-governance-and-audit/0073-dependent-domains-declare-their-reads.md) (read declarations) ·
  [ADR 0090](../../../../docs/adrs/records/data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md) (role access declared in `domain()`)

### Implemented

- **[Database per tenant, one schema per domain, dependencies point to iam](../../../../docs/competencies.md#database-per-tenant-one-schema-per-domain-dependencies-point-to-iam):**
  the `fin` domain depends on `iam`, and grants its own groups the `iam` columns they read through `domain()`'s
  `reads` (#231); its reads and commands run on `iam`'s generic dataset plans and write path (#231). Diagram: "How it
  fits together" above (`domain()`, `datasetPlanOf`).
- **[Metadata-driven reads and summaries (any column)](../../../../docs/competencies.md#metadata-driven-reads-and-summaries-any-column):**
  `listDataset` and `summarizeDataset`; grouping by ISO week (`to_char` with `IYYY-"W"IW`) and exclusive range
  bounds (`>` and `<`) (#123, #198). Diagram: "How it fits together" above.
- **[Swappable fuzzy matcher (pg_trgm)](../../../../docs/competencies.md#swappable-fuzzy-matcher-pg_trgm):** on the two
  columns fin marks `searchable: true`, `expenses.description` and `categories.label` (ADR 0099).
- **[Schema as code, generated and fingerprinted migrations](../../../../docs/competencies.md#schema-as-code-generated-and-fingerprinted-migrations):**
  `fin`'s schema module and `migrations/`. Diagram: "How it fits together" above (`src/schema/`, schema sync).
- **[Agent host with MCP tools over deterministic operations](../../../../docs/competencies.md#agent-host-with-mcp-tools-over-deterministic-operations)**
  and **[Model decides, deterministic operations run through MCP tools](../../../../docs/competencies.md#model-decides-deterministic-operations-run-through-mcp-tools):**
  the metadata-checked reads behind `platform-data-mcp-app`'s tools (spec 012, #216), and the `addExpense` action
  that `POST /actions` runs through the unit of work (#222). Diagram: `platform-data-mcp-app`'s
  [How it fits together](../../../../apps/platform/data-mcp/app/README.md#how-it-fits-together) (`listDataset`,
  `summarizeDataset`).
- **[Failed data commands logged with the request's trace, never values](../../../../docs/competencies.md#failed-data-commands-logged-with-the-requests-trace-never-values):**
  `failureFields`, first built here and used by both chat services' catches (spec 012, #219); it moved to
  `platform-shared-iam-data` in #222. Diagram: "How it fits together" above (`failureFields (re-exported)`).
- **[Atomic writes across domains (unit of work)](../../../../docs/competencies.md#atomic-writes-across-domains-unit-of-work):**
  `expenses` declares `addExpense` for the unit of work, and its rows and change rows record `fin_wrtr_grp` however
  they are written (#231). Diagram: `platform-shared-iam-data`'s
  [How it fits together](../iam-data/README.md#how-it-fits-together) (`withUnitOfWork`).
- **[Action rules declared once on the schema](../../../../docs/competencies.md#action-rules-declared-once-on-the-schema):**
  `addExpense`'s "not after today" rule, checked by the commands and the unit of work before SQL and by the generated
  `expenses_validate` trigger (#222). Diagram: "How it fits together" above (`checkActionRules`,
  `expenses_validate`).
- **[Published actions](../../../../docs/competencies.md#published-actions):** `finDatasets` lists `addExpense` with its
  fields and rule, and says the dataset keeps a history (#222). Diagram: `platform-shared-iam-data`'s
  [How it fits together](../iam-data/README.md#how-it-fits-together) (`datasetMetadata`, which builds each entry).
- **[Login as a predefined demo user (Amazon Cognito)](../../../../docs/competencies.md#login-as-a-predefined-demo-user-amazon-cognito)**
  and **[Signed internal context; prompt-injection threat model](../../../../docs/competencies.md#signed-internal-context-prompt-injection-threat-model):**
  role access declared in `fin`'s `domain()` call, typed against `iam.roles`, with `ROLE_KEYS`, `isRoleKey` and
  `roleAccessOf` derived from it, and `LOGIN_READS` granted to `fin_rdr_grp` (spec 014, #271). Diagrams: "How it fits
  together" above (`access`, `src/role-access-of.ts`) and `platform-shared-iam-data`'s
  [Roles, titles and personas](../iam-data/README.md#roles-titles-and-personas).
- **[Column labels from domain message files](../../../../docs/competencies.md#column-labels-from-domain-message-files):**
  `finMessageKeys` and `finDefaultMessages`, the labels of `fin`'s columns ("Category", not "Category id"),
  registered by the chat service (#328 part 1, #317). Diagram: `platform-shared-iam-data`'s
  [What the helpers add](../iam-data/README.md#what-the-helpers-add) (label message keys).

### Planned

- **[Metadata-driven reads and summaries (any column)](../../../../docs/competencies.md#metadata-driven-reads-and-summaries-any-column):**
  custom date buckets in summaries (a span such as 10 days, or ranges a user names), #373. Diagram: "How it fits
  together" above (`summarizeDataset`).
- **[Internationalization](../../../../docs/competencies.md#internationalization):** `fin`'s locale files, extracted
  from `finDefaultMessages` and loaded by the browser, #352.
- **[Login as a predefined demo user (Amazon Cognito)](../../../../docs/competencies.md#login-as-a-predefined-demo-user-amazon-cognito):**
  each role reads through its own read group's pool, and a role without writes is refused every finance write
  (spec 014, #316). Diagram: `platform-shared-iam-data`'s
  [Roles, titles and personas](../iam-data/README.md#roles-titles-and-personas) (one read pool per login base).
- **[Agnostic layers outside the Form path](../../../../docs/competencies.md#agnostic-layers-outside-the-form-path):**
  the query engine (`listDataset`, `summarizeDataset`, the filters and paging) moves out of this library into a
  generic layer, and the data service gets its datasets handed in, #241. Diagram: "How it fits together" above
  (`listDataset`, `summarizeDataset`, `whereClause`, keyset cursor).

---

## Terms

- **Dataset & dataset plan:** a record table exposed for reads and summaries (`expenses`), and the schema-derived plan
  (visible columns, reference joins, writable columns, value schema, change table) driving generic reads and writes.
- **Row handle (`ref`):** a record's primary key encoded as base64url text for opaque round-tripping through chat tools.
- **Validate trigger (`<table>_validate`):** a `schema-sync`-generated trigger enforcing a table's declared action rules
  in the request's IANA time zone.
- **Fuzzy matcher (`pg_trgm`):** the swappable `Matcher` behind `like` filters, scoring word similarity (`%>`) with a
  transaction-local threshold of 0.45 (ADR 0096).

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and the
[audit standard](../../../../docs/architecture/audit-standard.md#terms).
