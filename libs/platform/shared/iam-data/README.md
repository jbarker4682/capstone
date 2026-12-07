# platform-shared-iam-data

The `iam` domain and the schema helpers every domain library is built with (spec 011).

- **`iam` domain:** It defines the `iam` tables (`users`, `user_profiles`, `apps`, and since spec 014 the lookups
  `roles` and `titles`, each with its change table), runs a unit of work in a checked request context
  (`withDataContext`), reads `iam`'s part of an audit trail, and signs and checks the internal context one service
  sends another (spec 012).
- **Schema helpers:** Its `./schema` subpath holds the helpers a domain's schema module uses: `domain()`, `table()`,
  `lookup()`, `column()`, `changesOf()`, and what is derived from them (column roles, metadata, value schemas, and
  the helper objects drizzle-kit cannot write).
- **Layer:** It is an adapter (`scope:shared`, `type:adapters`, `runtime:node`): browsers never import it.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/e2c203c7-218e-4745-a2d3-238b352e7141)

```mermaid
flowchart TD
  module["domain schema module<br/>src/schema/*.ts"] --> defs["domain() / table() / lookup() / column()<br/>helpers/domain.ts, table.ts, lookup.ts, column.ts"]
  module --> changes["changesOf()<br/>helpers/history.ts"]
  defs --> roles["columnRoles()<br/>helpers/roles.ts"]
  roles --> meta["datasetMetadata(): columns, actions, history<br/>helpers/metadata.ts"]
  roles --> values["valueSchema()<br/>helpers/value-schema.ts"]
  roles --> helperSql["helperObjects() / domainHelperObjects()<br/>helpers/helper-sql.ts"]
  checks(["fieldSchema, checkActionRules<br/>runtime-agnostic-shared-data-contracts"]) --> values
  changes --> helperSql
  helperSql -->|"HelperObject { key, sql }"| sync(["tools-schema: schema sync<br/>writes migrations/"])
  helperSql --> describe["describeDomain()<br/>helpers/describe-domain.ts"]
  describe --> iamDomain["iamDomain<br/>src/index.ts"]
  iamDomain --> order["orderDomains() / groupsOf()<br/>helpers/describe-domain.ts"]
  order --> migrate(["migration job or test tenant:<br/>bootstrapTenant, migrate() per domain"])
  migrate --> tenant[("tenant database<br/>iam.users, iam.apps, triggers")]
  service([service code]) --> context["withDataContext()<br/>src/context.ts"]
  context -->|"checks user and app, sets ctx.*"| tenant
  changes --> audit["auditDomain()<br/>helpers/audit-domain.ts"]
  auditIam["auditIam()<br/>src/audit-iam.ts"] --> audit
  audit -->|"AuditEvent[]"| auditApp([platform-audit-app])
  meta --> planOf["datasetPlanOf() / isRecordTable()<br/>src/operations/datasets.ts"]
  values --> planOf
  changes --> planOf
  finOps(["reads and expense commands<br/>platform-shared-fin-data"]) --> planOf
  finOps --> recordCmds["addRecord / updateRecord / softDeleteRecord / checkedValues<br/>src/operations/record-commands.ts"]
  planOf --> recordCmds
  recordCmds -->|"rowByKey()"| rowEnc["asText / rowFields / toRow / wireValue<br/>src/operations/row-by-key.ts"]
  rowEnc --> rowRefs["encodeRowRef / decodeRowRef<br/>src/operations/row-ref.ts"]
  recordCmds --> opErrors["QueryRefusedError (with a message descriptor) / NotFoundError<br/>src/operations/errors.ts"]
  rowRefs --> opErrors
  opErrors --> failure["failureFields()<br/>src/operations/failure-fields.ts"]
  chatOps(["recordTurn()<br/>platform-shared-chat-data"]) --> insertOp["insertRow()<br/>src/operations/insert-row.ts"]
  recordCmds --> tenant
  insertOp --> tenant
  defs -->|"actions: name, kind, rules, writer group"| registry["action registry<br/>helpers/records.ts"]
  registry -->|"create actions and their rules"| meta
  registry -->|"rules: one table_validate trigger"| helperSql
  values --> insertSchemaFn["insertSchema()<br/>helpers/value-schema.ts"]
  caller(["POST /actions (platform-chat-app):<br/>a Form's action and its turn event"]) --> unitOfWork["withUnitOfWork()<br/>src/unit-of-work.ts"]
  unitOfWork -->|"resolves each action"| registry
  unitOfWork -->|"action rules, before SQL"| checks
  unitOfWork -->|"create"| planOf
  unitOfWork -->|"system-create"| insertSchemaFn
  unitOfWork -->|"SET LOCAL ROLE first group: check and ctx.*"| context
  unitOfWork -->|"SET LOCAL ROLE each item's group"| recordCmds
  unitOfWork -->|"SET LOCAL ROLE each item's group"| insertOp
```

---

## Interface

`platform-shared-iam-data` (`src/index.ts`):

| Export | Purpose |
|---|---|
| `withDataContext(db, context, work)` | runs `work(tx)` in one transaction for a `RequestContext` (see below) |
| `withUnitOfWork(db, context, operations)`, `UnitOfWorkOperation` | runs named actions (`{ action, values }[]`) from any domains in one transaction, each under its own writer group (see "Unit of work" below); one entry per operation: the stored row of a `create`, `undefined` for a `system-create` |
| `UnknownActionError` | an operation named an action no loaded schema module declares (`action`); refused before any SQL |
| `RequestContext`, `RequestContextError` | the context type; the error names the bad field (`field`), never its value |
| `iamDomain` | `DomainDescriptor` for `iam`: `name`, `dependsOn`, `migrations` (source folder), `groups`, `writeGroups`, `userDataTables`, `matchedColumns`, `access` (empty: `iam` declares no role access) |
| `orderDomains(domains)`, `groupsOf(domains)`, `DomainDescriptor` | dependency order (`iam` first; refuses duplicates, unknown dependencies, cycles); the sorted union of group roles |
| `orchestrationsOf(domains, domainSets)`, `Orchestration` | for each set of two or more domains (`[['chat', 'fin']]`), the orchestrator's `base` (`chat_fin_orc`), `group` (`chat_fin_orc_grp`) and `members`: the sorted union of those domains' `writeGroups` ([ADR 0070](../../../../docs/adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md)) |
| `CONTEXT_READS` | the `iam` columns the context check reads (`users` `id`, `kind`, `deleted_at`; `apps` `id`, `deleted_at`), as `TableRead[]`; a domain whose groups open request contexts lists them in `domain()`'s `reads` ([ADR 0073](../../../../docs/adrs/records/data-governance-and-audit/0073-dependent-domains-declare-their-reads.md)) |
| `USER_NAME_READS` | the `iam` columns a user column's shown value reads (`user_profiles` `user_id`, `display_name`), for a domain that shows user names (ADR 0073) |
| `LOGIN_READS` | the `iam` columns the sign-in lookup reads to resolve a login to an active person, their role key and title (`users` `id`, `kind`, `deleted_at`; `user_profiles` `user_id`, `login`, `first_name`, `last_name`, `role_id`, `title_id`, `deleted_at`; `titles` `id`, `label`, `deleted_at`), for the domain whose reader runs that lookup (spec 014; `fin` grants it to `fin_rdr_grp`). Not `iam.roles`: a domain's declared role access, not the table, decides whether a role may sign in |
| `roles`, `roleChanges`, `RoleKey`, `ROLE_KEY_RULE` | the `iam.roles` lookup (`member`, `auditor`, `system`), the one list of roles; `RoleKey`, the type of its keys, derived from its rows; and the pattern a role key matches (`^[a-z][a-z0-9_]{1,31}$`), on `roles.id` and in the signed context ([ADR 0090](../../../../docs/adrs/records/data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md)) |
| `titles`, `titleChanges` | the `iam.titles` lookup: the job title shown with a user's name (`ceo`, `business_manager`, `auditor`, `developer`, `service_account`); it says nothing about what a user may do |
| `LOGIN_RULE` | the pattern a profile's `login` matches (`^[a-z][a-z0-9._-]{1,62}$`) |
| `REQUIRED_EXTENSIONS` | extensions every tenant needs (`pg_trgm`, from the selected matcher); callers pass them to `migrate()` |
| `auditIam(tx, query)` | `iam`'s audit events for `{ recordId }`, `{ userId }`, or `{ traceId }`; run as `audit_rdr_grp` |
| `auditMessageKeys`, `auditDefaultMessages` | the shared label message keys of the audit columns the helpers add to every table (`data.audit.createdAt`, `createdByUserId`, `updatedAt`, `updatedByUserId`, `deletedAt`, `deletedByUserId`), and their `en-US` text ("Created", "Created by", "Updated", "Updated by", "Deleted", "Deleted by"), which a consuming app registers with its domains' messages (#328) |
| `LOCAL_USER_ID`, `SYSTEM_DB_MIGRATE_USER_ID`, `SYSTEM_AUDIT_USER_ID` | fixed ids the seed migration inserts |
| `DEMO_CEO_USER_ID`, `DEMO_MANAGER_USER_ID`, `DEMO_AUDITOR_USER_ID` | the demo personas' fixed ids (`avery.collins`, `jordan.patel`, `riley.morgan`), inserted by the users seed (`0001_seed_users.sql`), their profiles by `0003_seed_profiles_and_apps.sql` |
| `users`, `userProfiles`, `apps`, `userChanges`, `userProfileChanges`, `appChanges` | the `iam` Drizzle tables and their change tables; since spec 014 a profile has `login` (unique), `roleId` (an FK to `iam.roles`), `titleId` (an FK to `iam.titles`), `firstName` and `lastName` |
| `signInternalContext(request, { secret, now?, nonce? })`, `SignedRequest`, `InternalContextHeaders` | the two headers of a signed internal context for one request (see below) |
| `verifyInternalContext(headers, request, { secrets, replayCache, now? })` | the `{ userId, role, traceparent }` a request's signed context names, or `InternalContextError`; `secrets` is a list of keys, and a signature made with any of them passes |
| `createReplayCache({ maxEntries?, windowMs? })`, `ReplayCache` | the nonces seen within the window; `maxEntries` defaults to 10000 |
| `readContextSecret(secrets, name)` | the signing secret `name` read from the secret source `secrets`, as its UTF-8 bytes |
| `InternalContextError`, `InternalContextReason` | a refused context: `reason` and `status` (401 or 403); it never repeats a header |
| `CONTEXT_HEADER`, `SIGNATURE_HEADER`, `CONTEXT_WINDOW_MS`, `MIN_SECRET_BYTES`, `CONTEXT_SECRET_SETTING` | `x-capstone-context`, `x-capstone-sig`, 60000, 32, `INTERNAL_CONTEXT_CURRENT_SECRET` (the secret-name setting for the current key) |

The platform groups (`AUDIT_READER`, `DB_MIGRATOR_GROUP`) come from `platform-shared-postgres`, not from this library
(ADR 0073).

`src/operations/` holds the generic dataset and write path, exported from the same entry point. It moved here from
`platform-shared-fin-data` and `platform-shared-chat-data` (#231), so the unit of work runs the same write code for any
domain without importing one; each domain library keeps only what names its own tables. Every function takes the
caller's transaction (`Queryable`) and never opens its own.

| Export | Purpose |
|---|---|
| `datasetPlanOf(table)`, `DatasetPlan`, `DatasetColumn`, `WritableColumn`, `ValueReference` | a record table's dataset plan, built from its schema metadata alone: visible columns, the joins that show a reference's value, writable columns, value schema, change table |
| `isRecordTable(value)` | whether a schema export is a record table, not a change table or a lookup; a domain builds a plan for each |
| `addRecord(tx, plan, values)`, `updateRecord(tx, plan, key, values)` | inserts a row, or changes the given columns of a live row; returns the stored row (`DatasetRow`). A reference is written by its value and resolved to its key in SQL among live rows |
| `softDeleteRecord(tx, plan, key)` | sets `deleted_at` on a live row; the trigger fills the other `deleted_*` columns |
| `checkedValues(plan, schema, input)`, `RecordValues` | the values as the schema checks them, or a `QueryRefusedError` naming the first failing field (never its value), before any SQL |
| `asText(expr)`, `wireValue(meta, value)` | a value as text in SQL, so no money, date, or large integer passes through a JavaScript number; an integer's text as a JSON number when it is safe |
| `rowFields(plan)`, `rawRow`, `RawRow`, `toRow(columns, row)`, `DatasetRow` | a row's select fields (primary key and each visible column as text), the selected row's shape, and that row as `{ ref, values }` |
| `encodeRowRef(key)`, `decodeRowRef(plan, ref)` | a row handle: the base64url of the primary key as text; decoding refuses (`malformed-ref`) a handle this library could not have issued |
| `QueryRefusedError`, `RefusalReason` | a refused query or command: `dataset`, `field` (e.g. `filters[0]`, `values.amount`), `reason` (`action-rule` for a broken action rule), `allowed`, and `descriptor`: for a refusal a user can fix in a form (a value or a rule), the message descriptor of the shared check's refusal (#222). The message stays the English for the model and the logs (`formatDefault` of the descriptor) |
| `NotFoundError` | a row that is unknown, another user's, or soft-deleted; one error for all three |
| `failureFields(error)`, `FailureFields` | what a service may log about a caught data error (spec 012 FR-020): `errorName`, `errorCode` (a `DatabaseQueryError`'s SQLSTATE or a `QueryRefusedError`'s `reason`, else `null`) and `constraintName`; never the message, which may quote a value. It covers `DatabaseQueryError` and `RequestContextError` too. Moved here from `platform-shared-fin-data` in #222, beside the errors it reads, so the chat service logs without importing a domain; fin-data re-exports it |
| `insertRow(tx, table, values)` | inserts one row by column key, without a dataset plan (JSON values cast from text); the database fills the owner and identity columns |

`platform-shared-iam-data/schema` (`src/helpers/index.ts`):

| Export | Purpose |
|---|---|
| `bigint`, `boolean`, `date`, `integer`, `jsonb`, `numeric`, `smallint`, `text`, `timestamp`, `uuid`, `PgColumn` | Drizzle's column builders, so a schema module imports from one place |
| `domain(name, { dependsOn?, reads?, access? })`, `Domain` | one domain: a PostgreSQL schema per tenant; names match `^[a-z]{3,4}$`. `reads` maps a group of the domain's own (`^[a-z][a-z0-9_]*$`) to the columns it reads from tables of the domains in `dependsOn` ([ADR 0073](../../../../docs/adrs/records/data-governance-and-audit/0073-dependent-domains-declare-their-reads.md)). `access` (`{ roles, by }`) declares what each role may do in the domain: `roles` is iam's `roles` lookup, and `by` maps a role key to its `RoleAccess`; the role keys are inferred from `roles` alone, so a key with no role row fails typecheck, and each group is checked like a `reads` group when the schema loads. `Domain.access` is a `ReadonlyMap<string, RoleAccess>`, empty when the option is absent. It writes no SQL ([ADR 0090](../../../../docs/adrs/records/data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md)) |
| `RoleAccess` | `{ read, write? }`: the group a role's reads use in a domain, and the group its writes use, absent when it has none (ADR 0090) |
| `table(domain, name, options)` and its option types | a record table: `kind` `user-data` (needs `owner`) or `system`; `softDelete`, `appendOnly` (user data only), `grants`, `columns`, `indexes`, `unique`, `actions` |
| `ActionDeclaration` | one of `table()`'s `actions`: `{ name, kind, rules? }`, `kind` `create` or `system-create`. Names are global across domains (a repeat is refused), and a table that declares any needs exactly one group granted `insert`, its writer group. `rules` (#222, [ADR 0069](../../../../docs/adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md)) are the action rules a column CHECK cannot hold, such as `{ field, kind: 'maxDate', bound: 'today' }`, on a `create` action's writable `date` columns only |
| `lookup(domain, name, { columns, value, values, grants })`, `lookupRows`, `lookupSql(table, diff?)` | shared rows declared in code; their seed `INSERT`, or, given schema sync's `LookupDiff`, the upgrade: soft deletes, ordered updates, then one `INSERT` ([ADR 0097](../../../../docs/adrs/records/data-platform-and-schema/0097-lookup-value-upgrade-migrations.md)). The returned table carries its declared keys as a type: a phantom type property (`LookupKeys<TKey>`), inferred from `values` with no `as const` |
| `LookupKey<typeof table>`, `LookupKeys` | the declared keys of a lookup as a union of literal types (iam's `RoleKey` is `LookupKey<typeof roles>`), and the phantom property that carries them (ADR 0090) |
| `column(builder, { meta, rules, searchable })` and `ColumnMeta`, `ColumnRules`, `ColumnOptions`, `ValueBound` | attaches metadata (`pii`, `measure`, `role`), value rules, and `searchable: true`, which opts a text dimension into the matcher's index and the `like` filter (ADR 0099); returns the builder unchanged |
| `changesOf(table)`, `isChangeTable`, `requiredTables` | a record table's `<record>_changes` table; which tables an entry must export (none for an append-only table) |
| `helperObjects(table)`, `domainHelperObjects(tables)`, `HelperObject`, `HelperKey` | the keyed SQL objects schema sync writes; `domainHelperObjects` takes one domain's tables and adds that domain's `reads` |
| `readHelperObjects(group, reads)` | one group's grants on tables it reads from another domain: a column grant per column, `USAGE` on each read table's schema, and on `sys` when the matcher indexes that table |
| `describeDomain(domain, migrations, exported)`, `orderDomains`, `groupsOf`, `DomainDescriptor` | a domain descriptor from its schema module; `writeGroups` lists the groups granted `insert`, `update` or `soft-delete` on any of its tables; `access` is the domain's declared role access, so a composition module holding descriptors derives from every domain's access without naming one (ADR 0090) |
| `orchestrationsOf`, `Orchestration` | as in the entry point above |
| `columnRoles(table)`, `ColumnInfo`, `recordInfo(table)` | each column's role; a table's primary key and soft-delete flag |
| `datasetMetadata(table)` | the dataset as plain `DatasetMetadata` (#222): its visible columns as `ColumnMetadata`, each with the label message key `table()` or `lookup()` gave it (#328), its published actions (each `create` action with its `fieldKeys`, the writable columns, and its `rules`; a `system-create` is never listed), and `history`, whether the table has a change table |
| `valueSchema(table)`, `writableColumns(table)`, `ValueSchema` | the zod schema of the values a user may write; each field is checked by the shared `fieldSchema` (`runtime-agnostic-shared-data-contracts`), the same check the browser's Form runs |
| `insertSchema(table)` | the zod schema of a `system-create` action's values: every column the domain declared except the primary key, `traceId` and `spanId`, by the same rules; a reference by its key, a `jsonb` column any JSON value |
| `matcher`, `Matcher`, `matchedColumns(exported)` | the `like` matcher (`pg_trgm`, word similarity `%>`; ADR 0049, ADR 0096) and the columns it indexes, the text dimensions marked `searchable: true` (ADR 0099; a mark on any other column is refused); `matcher.prepare?.(tx)` pins its threshold (0.45) for the caller's transaction, run before a query that uses it |
| `auditDomain(tx, source, input)`, `auditQuery`, `AuditQuery`, `AuditQueryError`, `AuditSource`, `AuditProfiles` | one domain's part of an audit trail |
| `Grants`, `Privilege` | `select`, `insert`, `update`, `soft-delete`, or `{ select: [column keys] }` |
| `TableRead` | `{ table, select: [column keys] }`: columns read from a table of another domain |

`src/schema/index.ts` is the schema entry tools-schema and drizzle-kit read by path; it is not a package export.
`compareDecimal`, which this subpath exported before #222, moved to `runtime-agnostic-shared-data-contracts`, so the
browser's Form compares a bound the same way.

---

## What the helpers add

- Every table: the five `created_*` identity columns, the five `updated_*` columns, a `created_at` index, a CHECK
  constraint per column with rules, and the matcher's index on each text dimension marked `searchable: true` (ADR
  0099); the metadata offers `like` on exactly those, and on a reference that shows one.
- `softDelete: true`: the five `deleted_*` columns. `kind: 'user-data'`: `owner_user_id` with its index, row-level
  security policies built from the grants, and `FORCE ROW LEVEL SECURITY`.
- `indexes: [['a'], ['a', 'b']]`: one index per entry, named `<table>_<columns>_idx`. `unique: [['a', 'b']]`: one
  unique key per entry, named `<table>_<columns>_key`.
- `appendOnly: true` on a user-data table ([ADR 0067](../../../../docs/adrs/records/data-governance-and-audit/0067-append-only-user-data-tables.md)):
  rows are only inserted. The table has the identity and owner columns but no `updated_*` columns, no update trigger,
  and no change table (`changesOf` refuses one, and `requiredTables` asks for none). Two triggers on
  `sys.refuse_change()` refuse `UPDATE` and `DELETE` (per row) and `TRUNCATE` for every role, the owning migrator
  included. The table must declare a `traceId` column, since each row is its own audit record. It may not grant
  `update`, and the types refuse `softDelete` with it.
- Helper objects (`helperObjects`): triggers that fill identity, update, and soft-delete columns from the request
  context; `BEFORE DELETE` and `BEFORE TRUNCATE` refusals for every role; one grant per role, privilege, and column;
  and a `SECURITY DEFINER` trigger that writes each change row. `domainHelperObjects` adds `USAGE` on the domain's
  schema, and on `sys` for roles that read a table the matcher indexes (one with a searchable column).
- A `DELETE` or `UPDATE` whose rows no policy shows is a silent no-op (#148): on a table that forces row-level
  security, PostgreSQL filters the rows through the policies before any row trigger runs, so a role that sees no row,
  such as the owning migrator, matches none and succeeds with nothing changed. The refusal triggers act on the rows a
  role does see; `helpers.test.ts` proves they fire by lifting `FORCE` inside the refused statement's transaction,
  which the refusal rolls back.
- Who acted ([ADR 0070](../../../../docs/adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md)): `created_by_db_role`,
  `updated_by_db_role` and `deleted_by_db_role` record `current_user`, the role acting; a change row records
  `coalesce(nullif(current_setting('role'), 'none'), session_user)`, because inside the `SECURITY DEFINER` trigger
  `current_user` is the function's owner. A service login's sessions start as its group (login default role) and the
  unit of work switches to each item's group, so both record the group (`fin_wrtr_grp`); the migrator acts as itself,
  so its writes record its login.
- `actions: [{ name, kind }]`: the table's named writes, which the unit of work runs under the one group granted
  `insert`. `table()` refuses a table with actions where no group, or more than one, holds `insert`, and an action name
  any loaded table already declared.
- Action rules (`actions: [{ ..., rules }]`, #222): a `<table>_validate` trigger (`BEFORE INSERT OR UPDATE`) with one
  check per rule kind and column, named `<table>_<column>_<kind suffix>`, in the request's time zone (`ctx.time_zone`,
  UTC when unset). A CHECK constraint cannot hold such a rule, since its answer changes from day to day. The trigger
  compiles each rule through a table with one entry per rule kind the contract declares, so a new kind cannot be
  compiled as another. The same declaration is checked before SQL by every write path (`checkActionRules`).
- Read declarations (`domain()`'s `reads`, [ADR 0073](../../../../docs/adrs/records/data-governance-and-audit/0073-dependent-domains-declare-their-reads.md)):
  `domainHelperObjects` adds `readHelperObjects` for each group the domain's `reads` lists, so the grants on a
  dependency's tables land in the reading domain's migrations, and the dependency names no other domain's group. It
  refuses (`TypeError`) a read of a table whose domain is not in `dependsOn`, and tables of more than one domain.
- Rules are declared once: the same `rules` give the CHECK constraint, the metadata constraints, and `valueSchema`.
- Label message keys (#328): `table()` and `lookup()` give each column its label's key as they define the table: a
  domain column `data.<table>.<column>` (`data.expenses.spentOn`), and each audit column they add the shared
  `data.audit.<column>` (`auditMessageKeys`). `datasetMetadata` copies the key into the column's metadata, so no code
  picks a key by a column's name or role when it reads one, and no label is derived from a column key.
- `auditDomain` gives one event per change row of each change table, and one `created` event per row of each
  append-only table: identity from its `created_*` columns, trace and span from its own `trace_id` and `span_id`
  (span null when it has none), and every column's value as text. `{ userId }` matches an append-only row's creator.
- Role access (`domain()`'s `access`, [ADR 0090](../../../../docs/adrs/records/data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md)):
  nothing in SQL. Grants stay on the tables; the declaration is read in code, through `Domain.access` and
  `DomainDescriptor.access`.

---

## Roles, titles and personas

Spec 014 Phase 2 (#271). Roles are declared once, in the schema DSL
([ADR 0090](../../../../docs/adrs/records/data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md)):

- Which roles exist: the rows of `iam.roles` (`member`, `auditor`, `system`). `user_profiles.role_id` is an FK to
  it, so the database refuses a role with no row. `system` is held only by the two system users.
- What each role may do in a domain: that domain's `domain()` call (`access`), typed against `roles`' keys. `fin`
  declares `member` (reads as `fin_rdr_grp`, writes as `fin_wrtr_grp`) and `auditor` (reads as `audit_rdr_grp`, no
  writes); `iam` declares none.
- Everything else is derived: `fin`'s role accessor (`roleAccessOf`, in `platform-shared-fin-data`), the
  person-assignable roles (a role with access in at least one domain) and the data service's role check. No list of
  roles is written anywhere else.
- `iam.titles` holds the job titles shown in the header (`CEO`, `Business Manager`, `Auditor`, `Developer`,
  `Service Account`). A title says nothing about what a user may do.

The six identity rows, as the baseline's seeds (`0001` and `0003`) insert them:

| Id constant | Kind | Login | Name | Role | Title |
|---|---|---|---|---|---|
| `SYSTEM_DB_MIGRATE_USER_ID` | system | `system.db-migrate` | none | `system` | `service_account` |
| `SYSTEM_AUDIT_USER_ID` | system | `system.audit` | none | `system` | `service_account` |
| `LOCAL_USER_ID` | person | `local.developer` | Local Developer | `member` | `developer` |
| `DEMO_CEO_USER_ID` | person | `avery.collins` | Avery Collins | `member` | `ceo` |
| `DEMO_MANAGER_USER_ID` | person | `jordan.patel` | Jordan Patel | `member` | `business_manager` |
| `DEMO_AUDITOR_USER_ID` | person | `riley.morgan` | Riley Morgan | `auditor` | `auditor` |

iam's pre-live baseline ([ADR 0100](../../../../docs/adrs/records/data-platform-and-schema/0100-pre-live-baseline-migrations.md)) seeds the users before
the tables whose lookup rows reference them, and the profiles after the roles and titles they reference. The
migration job runs it with its own identity, one transaction per file. Spec 014 first added the personas as an
expand/contract migration; the baseline replaced that history before go-live:

[View in Mermaid Chart](https://mermaid.ai/d/8abc378c-6acb-4248-a1a0-647993441329)

```mermaid
---
title: "[Data - Identity] iam baseline migration order · ADR 0100"
---
flowchart TD
  ctx["platform-db-migrate-app commands.ts runMigrate<br/>identity: SYSTEM_DB_MIGRATE_USER_ID + run trace id<br/>platform-shared-postgres migrate(): one transaction per file"]
  a["iam 0000 (schema sync) create_iam_users_table<br/>iam.users + iam.user_changes, their helper objects"]
  b["iam 0001 (schema add-sql) seed_users<br/>the 2 system users, the local developer, the 3 personas"]
  c["iam 0002 (schema sync) create_iam_apps_and_roles_and_titles_and_user_profiles_tables<br/>iam.apps, iam.roles, iam.titles, iam.user_profiles + change tables<br/>login, role_id (FK), title_id (FK) NOT NULL; UNIQUE(login)<br/>helper objects, then the 3 role rows and 5 title rows (lookupSql)"]
  d["iam 0003 (schema add-sql) seed_profiles_and_apps<br/>the 6 profiles with login, role and title<br/>the 4 apps"]
  f["fin 0000 (schema sync) create_fin_categories_and_expenses_tables<br/>fin_rdr_grp column grants from LOGIN_READS<br/>(fin's access declaration writes no SQL)"]
  ch["triggers write user_changes, role_changes, title_changes,<br/>user_profile_changes, app_changes rows with that identity"]
  ctx --> a --> b
  b -- "the lookup rows' created_by_user_id references iam.users" --> c
  c -- "role_id and title_id FKs need its rows" --> d
  d -. "iam's folder, then fin's" .-> f
  b -.-> ch
  c -.-> ch
  d -.-> ch
```

How the role declaration reaches each project:

[View in Mermaid Chart](https://mermaid.ai/d/7abd41b9-04b1-4f03-b4d6-a058dc7981c3)

```mermaid
---
title: "[Data - Identity] Roles declared in the schema DSL · spec-014"
---
flowchart LR
  subgraph iam["platform-shared-iam-data"]
    dsl["helpers: lookup() carries its keys as a type (LookupKeys, LookupKey)<br/>domain() option access: by role key, read and write group<br/>describeDomain() passes access to DomainDescriptor"]
    roles["src/schema/roles.ts<br/>iam.roles lookup: member, auditor, system<br/>RoleKey = LookupKey of roles"]
    profiles["user_profiles.role_id<br/>FK to iam.roles"]
    ctx["signInternalContext / verifyInternalContext<br/>carry role (ROLE_KEY_RULE)"]
    dsl --> roles
    roles --> profiles
  end
  subgraph fin["platform-shared-fin-data"]
    decl["src/schema/domain.ts<br/>access: member reads FIN_READER, writes FIN_WRITER<br/>auditor reads AUDIT_READER, no writes"]
    acc["src/role-access-of.ts (derived)<br/>ROLE_KEYS, isRoleKey, roleAccessOf"]
    decl --> acc
  end
  roles -- "keys typed: a typo fails typecheck" --> decl
  chat["platform-chat-app cli.ts<br/>personRole(fin_rdr_lgn, userId)<br/>signs userId + role"]
  mcp["platform-data-mcp-app main.ts<br/>mcpRoute roleAccess: roleAccessOf<br/>no access: 403 unknown_role"]
  dbm["platform-db-migrate-app<br/>install test: role rows vs access of every domain<br/>login-secrets test: each role's read login has a secret"]
  later["Phase 5 (T016, T017)<br/>one read pool per login base, in a loop over ROLE_KEYS"]
  profiles --> chat
  chat -- "x-capstone-context" --> mcp
  ctx --> chat
  ctx --> mcp
  acc --> mcp
  acc --> dbm
  roles --> dbm
  acc -.-> later
```

A new role is a row in `roles` plus access in at least one domain; `platform-db-migrate-app`'s install test fails
until both exist. After go-live, adding, renaming or retiring a role is a change to its declared rows: schema sync
writes it as an upgrade migration that each change row records
([ADR 0097](../../../../docs/adrs/records/data-platform-and-schema/0097-lookup-value-upgrade-migrations.md), #120).

---

## Request context

`withDataContext(db, context, work)` checks `context` before connecting: `userId` (UUID), `appId`
(`^[a-z][a-z0-9-]*$`), `appVersion` (semver), `traceId` (32 lowercase hex, not all zero), optional `spanId` (16 hex),
optional `timeZone` (an IANA name such as `Europe/Paris` that `Intl` knows; an offset such as `+01:00` is refused).
A malformed field throws `RequestContextError`.

It then opens a transaction, checks that the user and app exist and are not soft-deleted (else `RequestContextError`
and a rollback before `work` runs), and sets `ctx.user_id`, `ctx.app_id`, `ctx.app_version`, `ctx.trace_id`,
`ctx.span_id`, and `ctx.time_zone` for that transaction only. The triggers read these settings; `ctx.time_zone` is
for rules that compare a date with the caller's today.

It all runs inside `platform-shared-logging`'s `withRequestContext(traceId, …)`, so log lines carry the trace id.
`work` gets the transaction; it commits when `work` resolves.

The calling login's group must be able to read `CONTEXT_READS`, the columns `withDataContext` checks.

`iam` grants them to no other domain's group: each domain grants them to its own groups through `domain()`'s
`reads`, as `fin` does for `fin_rdr_grp` and `fin_wrtr_grp` and `chat` for `chat_wrtr_grp`
([ADR 0073](../../../../docs/adrs/records/data-governance-and-audit/0073-dependent-domains-declare-their-reads.md)).
`iam`'s own tables grant only `audit_rdr_grp`, so `iamDomain.groups` is `['audit_rdr_grp']`.

---

## Unit of work

`withUnitOfWork(db, context, operations)` writes to several domains in one transaction without any domain importing
another ([ADR 0070](../../../../docs/adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md)).

For a unit across domains, `db` is the orchestrator login's pool (`<tenant>_chat_fin_orc_lgn`, which every install
provisions), which holds no table privileges of its own and may only switch to the domains' writer groups; for
actions of one group alone it may be that group's service login.

`tests/functional/unit-of-work.test.ts` proves it against PostgreSQL, through an orchestrator for two domains
generated from its seed: the login is refused before it switches and after it switches back, a failing item leaves
nothing behind, each write records its own writer group, a pooled connection is back to the login with role `none`
after a failure, and the `<table>_validate` trigger refuses a date after today in the context's time zone.

1. Before connecting: the context is checked as above; each `action` is looked up in the action registry
   (`UnknownActionError`); each item's `values` are checked, a `create` by its table's dataset plan value schema, a
   `system-create` by `insertSchema` (`QueryRefusedError`, naming the field, never the value); a `create`'s action
   rules are checked with `checkActionRules`, today being the date in the context's `timeZone` (UTC when it names
   none), and the first broken one is a `QueryRefusedError` with reason `action-rule` and the rule's message
   descriptor; an empty list is a `TypeError`.
2. `SET LOCAL ROLE <first item's group>`, the user and app check and the `ctx.*` settings, `SET LOCAL ROLE NONE`: the
   group can read the columns the check reads, the login cannot.
3. Each item in order: `SET LOCAL ROLE <its group>`; `addRecord` for a `create` (the stored row is returned), or
   `insertRow` for a `system-create`, with `traceId` and `spanId` from the context for a table that has those columns;
   `SET LOCAL ROLE NONE`.
4. Any error propagates. The reset is not in a `finally`: after a failed statement PostgreSQL refuses every further
   command until the rollback, so a reset would replace the real error; the rollback ends the role switch.

`platform-chat-app`'s `POST /actions` uses it since #222 (T041): a Form's submit runs the published action and the
`recordTurnEvent` system action in one unit of work on the orchestrator login, and a cancel runs `recordTurnEvent`
alone on the chat writer login.

---

## Signed internal context

Built in spec 012 T010 and in use since Phase 3 (#216): `platform-chat-app` signs (T014), and `platform-data-mcp-app`
checks (T012), the user a call to the MCP service is for (spec 012 contracts/mcp-server.md "Transport & Security").
The MCP service trusts only a user id and role signed for that exact request, within a short window, once.

- `signInternalContext` writes `x-capstone-context`, the base64url JSON of `{ userId, role, traceparent, ts, nonce,
  method, path, bodyHash }` (`bodyHash` is the SHA-256 of the body bytes; `nonce` a random UUID unless given), and
  `x-capstone-sig`, its HMAC-SHA256 in hex. `role` is the acting user's role key, which the chat service reads from
  that user's profile, never from a tool argument or the client (spec 014,
  [ADR 0077](../../../../docs/adrs/records/security-and-auth/0077-signed-internal-context-between-services.md) as amended 2026-11-24). This
  library checks only its shape (`ROLE_KEY_RULE`), since it cannot import the domains that declare role access; the
  consumer checks the key (`platform-data-mcp-app` refuses a role with no access in `fin`, 403 `unknown_role`).
- `verifyInternalContext` checks, in order: both headers (401 `missing_header`), the signature in constant time
  against each key in `secrets` (401 `bad_signature` when none matches), the payload (403 `malformed_context`, which
  includes a missing role or one breaking `ROLE_KEY_RULE`), that `ts` is within 60 s of the clock either way
  (403 `expired`), the method, path and body (403 `request_mismatch`), and last the nonce (403 `replayed`, or 403
  `replay_cache_full`), so a refused request never uses one up.
- The replay cache keeps each nonce until its own `ts` plus the window, and when full of live nonces it refuses new
  ones rather than drop one that could then be replayed.
- `readContextSecret` reads the named secret through the secret source it is given and refuses one under 32 bytes,
  naming the secret, never the value. A service names its current key in `INTERNAL_CONTEXT_CURRENT_SECRET`, a
  secret-name setting ([ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md)).

### Two keys, so the secret can rotate

`signInternalContext` signs with one key; `verifyInternalContext` takes a list (spec 012 Phase 7, #221). Every key
in the list is compared with `timingSafeEqual`, even after one matches, so the time taken does not say which key
matched.

The list lets the key change without a refused request while the two services update one after the other.

On AWS the key has two slots, the AWS Secrets Manager secrets `capstone/demo/context/current` (chat signs with it,
data-mcp accepts it) and `capstone/demo/context/previous` (data-mcp still accepts it). Secrets Manager generates both
values when the stack creates them, so no value is in the template.

`platform-data-mcp-app` reads the secret `INTERNAL_CONTEXT_CURRENT_SECRET` names and, when set, the one
`INTERNAL_CONTEXT_PREVIOUS_SECRET` names, and passes both keys; the second is unset locally, so local runs have one
key.

To rotate: put the new key into `previous`, update data-mcp, swap the slots, then update chat. The steps are in
[tools/infra/README.md](../../../../tools/infra/README.md#rotating-the-context-secret) and the decision in
[ADR 0068](../../../../docs/adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) item 5. The slots and the
functions that read them are in the demo's CDK stack, which is deployed.

---

## Settings

None. The library reads no environment variables; callers pass a `Database` from `platform-shared-postgres`, and the
secret source and secret name of the context key. The functional test `migration-candidate.test.ts` reads
`SCHEMA_CANDIDATE_MIGRATIONS`, which only `schema add-sql` sets.

---

## Migrations

`migrations/` is written by tools-schema, never by hand. It holds iam's pre-live baseline
([ADR 0100](../../../../docs/adrs/records/data-platform-and-schema/0100-pre-live-baseline-migrations.md)), four files written again from the current
schema before go-live (diagram in "Roles, titles and personas" above):

- `0000_create_iam_users_table.sql` (schema sync, run with only `users` and `user_changes` in the schema entry);
- `0001_seed_users.sql` (`schema add-sql`: the two system users, the local developer and the three personas);
- `0002_create_iam_apps_and_roles_and_titles_and_user_profiles_tables.sql` (schema sync: the other tables and their
  change tables, the profiles' `login`, `role_id` and `title_id` required and `login` unique, and the role and title
  rows, whose `created_by_user_id` needs the users);
- `0003_seed_profiles_and_apps.sql` (`schema add-sql`: the six profiles, and the four apps, `platform-data-mcp-app`
  among them, since `withDataContext` refuses an app that is not there).

`0002` grants the audit group `USAGE` on `sys`, for the matcher's operator on the searchable `display_name`
(ADR 0099); `migrate()` grants the same group its `sys` reads (`platform-shared-postgres`). From go-live on,
migrations are only appended.

`migrations/tables.json` records each file's sha256 and each helper object; `erd.md` is the generated diagram. Usage:
[tools/schema/README.md](../../../../tools/schema/README.md).

---

## How to run and test

```bash
pnpm nx run platform-shared-iam-data:lint
pnpm nx run platform-shared-iam-data:typecheck              # also writes .out-tsc/, the types consumers resolve
pnpm nx run platform-shared-iam-data:typecheck-unit
pnpm nx run platform-shared-iam-data:unit                   # src/**/tests/*.unit.ts, no database
pnpm nx run platform-shared-iam-data:typecheck-functional
pnpm nx run platform-shared-iam-data:functional             # tests/functional/*.test.ts; needs Docker Desktop running
pnpm nx run platform-shared-iam-data:schema-sync            # uncached; brings migrations/, tables.json, erd.md up to date
```

The `schema-add-sql` target runs `schema add-sql`, which takes `--name <words> --file <path>`.

The functional run uses `tools-test-isolated` with `database: 'postgres'`. Test files make a throwaway tenant with
`createTestTenant` and `bootstrapTenant`, then `migrate()`:

- `context.test.ts` and `audit-iam.test.ts` use the real `iam` migrations; `context.test.ts` runs its checks as a
  test-only group (`ctx_rdr_grp`) granted exactly `CONTEXT_READS` through `readHelperObjects` and `migrate()`, so it
  also proves those columns are enough for the context check;
- `helpers.test.ts` uses a domain generated from its seed (`tests/functional/support/generated-domain.ts`) to run the
  helpers' generated SQL as the migrator, reader, writer, and auditor logins, and proves each refusal trigger fires by
  its message, on rows the migrator sees (#148);
- `matcher.test.ts` runs the shared matcher suite against the selected matcher;
- `schema-upgrade.test.ts` adds a column to a table that already has rows, through `schema sync` and `migrate()`;
- `persona-migration.test.ts` (spec 014) migrates each case from an empty database: the six identity rows resolve
  with their logins, roles and titles, every change row is the migration job's, `0005` runs after the lookup rows,
  and a profile left without a login stops `0006` with nothing recorded for it.

`src/helpers/tests/domain.unit.ts` checks `domain()`'s `access` on a generated lookup, and
`src/schema/tests/roles.unit.ts` that every role key matches `ROLE_KEY_RULE`. `src/helpers/tests/metadata.unit.ts`
checks the columns' label message keys on generated tables, each audit column's shared key among them, and the
`en-US` text of every shared audit key.

Unit tests include `src/helpers/tests/append-only.unit.ts` (the option's columns, triggers, refusals, and audit
events) and `src/tests/internal-context.unit.ts` (every refusal and its status, the window, replays, a full cache,
reading the key from an in-memory secret source with generated names and values, and with two keys: a context
signed with either is accepted, one signed with a key in neither slot is refused 401 `bad_signature`).

`platform-shared-chat-data`'s functional tests run the append-only refusals in PostgreSQL.

Since #222 the helpers' and the unit of work's tests use generated data, not a real domain: `generated-domain.ts`
builds domains, tables, columns of every type with their rules and value sets, and actions with their rules from a
seed (`randomSource` from `tools-test-isolated/generate`).

Domain names are `t` plus two or three letters, so none can be a real domain; action names carry the seed, since a
process registers each name once. Each test puts its seed in its `describe` name, so a failure replays.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: the one above and the overview in that file.

- **Decisions:** [ADR 0037](../../../../docs/adrs/records/data-platform-and-schema/0037-domain-schemas.md) ·
  [ADR 0038](../../../../docs/adrs/records/data-governance-and-audit/0038-roles-and-row-level-security.md) ·
  [ADR 0039](../../../../docs/adrs/records/data-governance-and-audit/0039-identity-history-and-log-links.md) ·
  [ADR 0067](../../../../docs/adrs/records/data-governance-and-audit/0067-append-only-user-data-tables.md) (append-only tables) ·
  [ADR 0068](../../../../docs/adrs/records/cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) (the context secret's two
  keys) · [ADR 0069](../../../../docs/adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md) (action rules) ·
  [ADR 0073](../../../../docs/adrs/records/data-governance-and-audit/0073-dependent-domains-declare-their-reads.md) (read declarations) ·
  [ADR 0089](../../../../docs/adrs/records/security-and-auth/0089-secrets-off-the-file-system.md) (the context key read through the secret
  source) · [ADR 0090](../../../../docs/adrs/records/data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md) (roles declared in the schema
  DSL)

### Implemented

- **[Database per tenant, one schema per domain, dependencies point to iam](../../../../docs/competencies.md#database-per-tenant-one-schema-per-domain-dependencies-point-to-iam):**
  - since #231, `iam` names no other domain's group; it publishes `CONTEXT_READS` and `USER_NAME_READS`, and each
    dependent grants them to its own groups through `domain()`'s `reads`. Diagram: the one above (`describeDomain`,
    `orderDomains`).
  - the generic dataset plans and write path any domain uses (`datasetPlanOf`, `addRecord`, `updateRecord`,
    `softDeleteRecord`, `insertRow`, the row encoding, row handles and the two errors), moved here from
    `platform-shared-fin-data` and `platform-shared-chat-data` (#231), so the unit of work can write any domain's
    tables without importing a domain. Diagram: the one above (`src/operations/`).
- **[Schema as code, generated and fingerprinted migrations](../../../../docs/competencies.md#schema-as-code-generated-and-fingerprinted-migrations):**
  the helpers. Diagram: the one above (`helperObjects` to schema sync).
- **[Roles and row-level security per user](../../../../docs/competencies.md#roles-and-row-level-security-per-user)**
  and **[Tenant and user isolation in the database](../../../../docs/competencies.md#tenant-and-user-isolation-in-the-database):**
  the row-level security policies and grants the helpers add, and the checked request context (`withDataContext`).
  Diagram: the one above (`withDataContext`).
- **[Audit trail, identity history, records updated in place](../../../../docs/competencies.md#audit-trail-identity-history-records-updated-in-place):**
  the change tables (`changesOf()`) and the reader of `iam`'s part of an audit trail. Diagram: the one above
  (`auditDomain` to `platform-audit-app`).
- **[Generated replies versioned under the audit standard](../../../../docs/competencies.md#generated-replies-versioned-under-the-audit-standard):**
  append-only user-data tables, read by the audit trail (spec 012). Diagram: the one above (`auditDomain`).
- **[Login as a predefined demo user (Amazon Cognito)](../../../../docs/competencies.md#login-as-a-predefined-demo-user-amazon-cognito)**
  and **[Signed internal context; prompt-injection threat model](../../../../docs/competencies.md#signed-internal-context-prompt-injection-threat-model):**
  - signing and checking the internal context (spec 012), in use between the chat and MCP services since #216.
    Diagram: `platform-data-mcp-app`'s
    [How it fits together](../../../../apps/platform/data-mcp/app/README.md#how-it-fits-together)
    (`verifyInternalContext`).
  - checking a context against two keys (current and previous), so the secret can rotate without a refused request
    (spec 012, #221). Diagram: `platform-data-mcp-app`'s
    [How it fits together](../../../../apps/platform/data-mcp/app/README.md#how-it-fits-together).
  - the demo personas, roles and titles (spec 014, #271): `iam.roles` and `iam.titles` as lookups, each profile's
    login, role key and title, the three persona users (seeded by the pre-live baseline since ADR 0100; spec 014 first
    added them by an expand/contract migration), roles declared once in the schema DSL (`lookup()`'s key type,
    `domain()`'s `access`,
    [ADR 0090](../../../../docs/adrs/records/data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md)),
    `LOGIN_READS`, and the acting user's role inside the signed internal context. Diagrams: "Roles, titles and
    personas" above (iam baseline migration order; roles declared in the schema DSL).
  - the sign-in lookup reading `LOGIN_READS` (spec 014, #93, #122). Diagram: the overview in
    [docs/competencies.md](../../../../docs/competencies.md#architecture-overview-c4-container-level) (Cognito).
- **[Agent host with MCP tools over deterministic operations](../../../../docs/competencies.md#agent-host-with-mcp-tools-over-deterministic-operations):**
  the `platform-data-mcp-app` row in `iam.apps` (migration 0002), so the MCP service reads under its own app id
  (spec 012, #216). Diagram: the one above (`withDataContext` checks the app).
- **[Chat in the VPC with Bedrock and X-Ray interface endpoints](../../../../docs/competencies.md#chat-in-the-vpc-with-bedrock-and-x-ray-interface-endpoints):**
  the context secret's two slots on AWS, the Secrets Manager secrets `capstone/demo/context/current` and `/previous`
  (generated by Secrets Manager when the stack creates them), and the rotation steps in use, in the deployed CDK stack
  (ADR 0068). Diagram: `tools-infra`'s [Chat in the VPC](../../../../tools/infra/README.md#chat-in-the-vpc).
- **[Secrets read through one injected secret source](../../../../docs/competencies.md#secrets-read-through-one-injected-secret-source):**
  the context key read by name through the secret source (`readContextSecret`, `CONTEXT_SECRET_SETTING`), never from
  a file (#272). Diagram: `platform-data-mcp-app`'s
  [How it fits together](../../../../apps/platform/data-mcp/app/README.md#how-it-fits-together).
- **[Atomic writes across domains (unit of work)](../../../../docs/competencies.md#atomic-writes-across-domains-unit-of-work):**
  - the unit of work (`withUnitOfWork`), actions declared on `table()`, `writeGroups` and `orchestrationsOf` (#231),
    and triggers that record the group a write ran as
    ([ADR 0070](../../../../docs/adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md)). Diagram: the one above (`withUnitOfWork`).
  - the privilege-boundary tests against PostgreSQL, on the orchestrator each tenant gets (`chat_fin_orc_grp`,
    `<tenant>_chat_fin_orc_lgn`, provisioned by `platform-shared-postgres` and `platform-db-migrate-app`) (#231).
  - the unit of work in use: `POST /actions` writes a Form's action and its turn event through it (#222). Diagram:
    the one above (the `POST /actions` caller).
- **[Action rules declared once on the schema](../../../../docs/competencies.md#action-rules-declared-once-on-the-schema):**
  action rules on `table()`'s actions, compiled into a `<table>_validate` trigger and checked by the unit of work
  before SQL (#222). Diagram: the one above (the action registry's edges).
- **[Published actions](../../../../docs/competencies.md#published-actions):** published actions and history in
  `datasetMetadata` (#222). Diagram: the one above (`datasetMetadata`).
- **[User-facing text as message descriptors](../../../../docs/competencies.md#user-facing-text-as-message-descriptors)**
  and **[Failed data commands logged with the request's trace, never values](../../../../docs/competencies.md#failed-data-commands-logged-with-the-requests-trace-never-values):**
  `QueryRefusedError`'s message descriptor, and `failureFields` moved here (#222). Diagram: the one above
  (`QueryRefusedError`, `failureFields`).
- **[Generated test data from a contract's own schema](../../../../docs/competencies.md#generated-test-data-from-a-contracts-own-schema):**
  tests on generated domains, not a real one (#222).
- **[Column labels from domain message files](../../../../docs/competencies.md#column-labels-from-domain-message-files):**
  `table()` and `lookup()` give each column its label's message key, the audit columns a shared one, and
  `auditMessageKeys` and `auditDefaultMessages` hold the audit columns' keys and `en-US` text (#328 part 1, #317).
  Diagram: "What the helpers add" above (label message keys).
- **[Upgrade migrations after go-live: helper functions and lookup values](../../../../docs/competencies.md#upgrade-migrations-after-go-live-helper-functions-and-lookup-values):**
  adding a role after go-live (#120, #198): `lookupSql(table, diff)` writes a lookup's added, changed and retired rows
  as an upgrade migration, each change recorded with the migration's identity
  ([ADR 0097](../../../../docs/adrs/records/data-platform-and-schema/0097-lookup-value-upgrade-migrations.md)). Diagram: "Roles declared in the
  schema DSL" above (`iam.roles`).
- **[Swappable fuzzy matcher (pg_trgm)](../../../../docs/competencies.md#swappable-fuzzy-matcher-pg_trgm):** searchable
  columns (#366, #198): `column(builder, { searchable: true })` decides the matcher's index, the readers' `USAGE` on
  `sys` and where the metadata offers `like`; `matchColumns` refuses a mark on a column it cannot index
  ([ADR 0099](../../../../docs/adrs/records/data-platform-and-schema/0099-opt-in-fuzzy-search-indexes.md)). Diagram:
  "What the helpers add" above.
- **[A live tenant is never dropped by our tooling](../../../../docs/competencies.md#a-live-tenant-is-never-dropped-by-our-tooling):**
  iam's pre-live baseline (#366): four migrations written again from the current schema
  ([ADR 0100](../../../../docs/adrs/records/data-platform-and-schema/0100-pre-live-baseline-migrations.md)). Diagram: "Roles, titles and personas"
  above (iam baseline migration order).

### Planned

- **[Internationalization](../../../../docs/competencies.md#internationalization):** locale files for the audit
  columns' labels, loaded by the browser, #352.
- **[Agnostic layers outside the Form path](../../../../docs/competencies.md#agnostic-layers-outside-the-form-path):**
  the query engine may move here from `platform-shared-fin-data` (this library or a new one, chosen in its plan),
  #241.
- **[Task caching (Nx)](../../../../docs/competencies.md#task-caching-nx):** Nx's unit-test inputs miss
  `tests/functional/support/`, which the unit tests import, so a cached unit run can miss a change there, #244.

---

## Terms

- **Schema helpers & record table:** the DSL builders (`table()`, `domain()`) that attach audit columns, RLS policies,
  refusal/validate triggers, and grants to every domain record table.
- **Dataset plan (`DatasetPlan`) & generic write path:** the schema-derived metadata (`datasetPlanOf`) used by
  `addRecord`, `updateRecord`, and `softDeleteRecord` across all domains.
- **Action registry:** the map from each declared action name to its table, kind (`create` or `system-create`), rules,
  and writer group, populated as domain schemas load.
- **Refusal trigger:** a generated trigger calling `sys.refuse_change()` to block forbidden updates or deletes on
  append-only and protected tables.
- **Helper objects:** the triggers, grants, and `FORCE ROW LEVEL SECURITY` policies generated alongside Drizzle DDL and
  tracked by `schema-sync`.

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and the
[audit standard](../../../../docs/architecture/audit-standard.md#terms).
