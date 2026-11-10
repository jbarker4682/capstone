# platform-shared-fin-data

The `fin` domain (spec 011): the `expenses` and `categories` tables, defined with the schema helpers from
`platform-shared-iam-data/schema`, and the operations on them. It lists and summarizes any `fin` dataset from its
metadata, adds, updates, and soft-deletes expenses, reads a record's change history, and reads `fin`'s part of an
audit trail. Every function takes the transaction `withDataContext` gives (`Queryable`) and never opens its own, so
the request context, row-level security, and triggers decide what a call sees and who it is recorded as. It is an
adapter (`scope:shared`, `type:adapters`, `runtime:node`): browsers never import it.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/019e3fa3-491a-446d-95a4-a2e6bb9aab67/diagrams/3b1d33c5-25ff-427d-88ea-e1e9b4939004/version/v0.1/edit)

```mermaid
flowchart TD
  domainTs["fin = domain('fin', dependsOn iam)<br/>src/schema/domain.ts"] --> categories["categories = lookup()<br/>src/schema/categories.ts"]
  domainTs --> expenses["expenses = table() user-data<br/>src/schema/expenses.ts"]
  categories --> changeTables["categoryChanges / expenseChanges<br/>changesOf()"]
  expenses --> changeTables
  expenses --> plans["datasetPlan() per record table<br/>src/operations/datasets.ts"]
  categories -->|"joined for categoryId's value"| plans
  plans --> list["listDataset()<br/>src/operations/list.ts"]
  plans --> summary["summarizeDataset()<br/>src/operations/summary.ts"]
  list --> filters["whereClause()<br/>src/operations/filters.ts"]
  summary --> filters
  list --> paging["keyset cursor<br/>src/operations/paging.ts"]
  summary --> paging
  plans --> commands["addExpense / updateExpense / softDeleteExpense<br/>src/operations/expense-commands.ts"]
  commands --> recordCommands["addRecord / updateRecord / softDeleteRecord<br/>src/operations/record-commands.ts"]
  changeTables --> history["recordHistory / changesSince<br/>src/operations/record-history.ts"]
  plans --> history
  list --> encoding["asText / wireValue / toRow<br/>src/operations/row-by-key.ts"]
  summary --> encoding
  recordCommands -->|"rowByKey()"| encoding
  history --> encoding
  encoding --> refs["encodeRowRef / decodeRowRef<br/>src/operations/row-ref.ts"]
  encoding -->|"RowsResult / SummaryResult / HistoryEvent"| contracts(["runtime-agnostic-shared-data-contracts"])
  changeTables --> auditFin["auditFin()<br/>src/audit-fin.ts"]
  auditFin -->|"auditDomain()"| iamSchema(["platform-shared-iam-data/schema"])
```

`QueryRefusedError` and `NotFoundError` (`src/operations/errors.ts`) are raised along the way, before any SQL where
the input is at fault.

## Interface

`platform-shared-fin-data` (`src/index.ts`), the only entry point:

| Export | Purpose |
|---|---|
| `finDomain` | `DomainDescriptor` for `fin` (`dependsOn: ['iam']`, source `migrations/` folder, group roles, user-data tables, matched columns) |
| `finDatasets` | each dataset's `ColumnMetadata[]` by name, as plain data; datasets are the record tables (`expenses`), not lookups or change tables |
| `listDataset(tx, query, { maxPageSize? })` | one page of rows: `RowsResult` |
| `summarizeDataset(tx, query, { maxPageSize? })` | groups and totals: `SummaryResult` |
| `ReadOptions` | `{ maxPageSize? }`; default 200 |
| `addExpense(tx, values, { timeZone, now? })` | inserts one expense for the acting user; returns `{ ref, values }` |
| `updateExpense(tx, ref, values, { timeZone, now? })` | changes at least one value of a live expense; returns `{ ref, values }` |
| `softDeleteExpense(tx, ref)` | sets `deleted_at`; the trigger fills the other `deleted_*` columns |
| `CommandOptions` | `timeZone` (IANA name, required: the caller's `TIME_ZONE` setting) and `now` (for tests) |
| `expenseValues` | the expense value schema, from the schema module's rules and value sets |
| `recordHistory(tx, { dataset, ref })` | a record's `HistoryEvent[]`, oldest first |
| `changesSince(tx, { dataset, since })` | every event of the acting user's records after `since` (ISO with offset) |
| `auditFin(tx, query)` | `fin`'s audit events for `{ recordId }`, `{ userId }`, or `{ traceId }`; run as `audit_reader` |
| `QueryRefusedError`, `RefusalReason` | a refused query or command: `dataset`, `field` (e.g. `filters[0]`, `values.amount`), `reason`, `allowed` |
| `NotFoundError` | a row that is unknown, another user's, or soft-deleted; one error for all three |
| `expenses`, `expenseChanges`, `categories`, `categoryChanges` | the Drizzle tables |

## Schema

- `fin.categories`: a lookup with seven declared rows (`food` → `Food`, …, `other` → `Other`), soft delete, and a
  unique `label`. A reference to it shows, filters, and sorts by `label`.
- `fin.expenses`: user data with soft delete. Columns `id` (identity), `spentOn`, `description` (1–200 characters
  after trimming, `pii: 'possible'`), `categoryId` (references `categories`), and `amount` (`numeric(12, 2)`, greater
  than 0, USD). `fin_reader` reads; `fin_writer` reads, inserts, updates, and soft-deletes; `audit_reader` reads.

## Reads, commands, and history

- Queries are checked against the metadata before SQL: unknown columns, operators a column does not allow
  (`eq`, `in`, `range`, `contains`, `like`), bad values, groups, measures, page sizes, and cursors are refused.
  Messages name the field and what is allowed, never a value the caller sent.
- Rows are ordered by the requested sort, then `created_at`, then the primary key; soft-deleted rows are left out.
  `nextCursor` is bound to a hash of the query, so another query's cursor is refused.
- Commands check values with `expenseValues` (unknown keys refused) and refuse a `spentOn` after today in
  `timeZone`. A reference is written by its value (`Food`); SQL resolves it to the key among live rows.
- History runs under row-level security, so it works on a `fin_reader` login. Another user's record gives an empty
  list. Each event has `at`, `kind` (`created`, `updated`, `soft_deleted`), `by` (display name), `ref`, and
  `changes` with `before` and `after` per changed data column.

## Wire encoding

Values are read as text in SQL (`to_jsonb(...) #>> '{}'`), so no money, date, or large integer passes through a
JavaScript number.

| Column type | On the wire |
|---|---|
| `text` | the string as stored |
| `date` | `YYYY-MM-DD`; `YYYY-MM` or `YYYY` when grouped by `month` or `year` |
| `timestamp` | ISO text with an offset |
| `decimal` | a string, digit for digit (`"12.50"`) |
| `integer` | a JSON number when it is a safe integer, else a string |
| reference | the referenced value (`Food`), never the key |
| row handle `ref` | base64url of the primary key as text; `null` on summary rows |

Summary `measures`: `sum`, `min`, and `max` are exact numeric text, `avg` drops trailing zeros (`trim_scale`), and
`count` is an integer.

## Settings

None. The library reads no environment variables; the caller supplies the transaction and, for commands,
`timeZone`. The functional test `migration-candidate.test.ts` reads `SCHEMA_CANDIDATE_MIGRATIONS`, which only
`schema add-sql` sets.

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
([tools/schema/README.md](../../../../tools/schema/README.md)). `migrations/` holds
`0000_create_fin_categories_and_expenses_tables.sql`, written by schema sync; never edit it by hand.

Functional tests share `tests/functional/fin-test-tenant.ts`: `finTestTenant()` bootstraps a throwaway tenant with
`groupsOf(orderDomains([iamDomain, finDomain]))`, migrates `iam` then `fin`, adds a second user, and opens a database
per login (migrator, `fin_writer`, `fin_reader`, `audit_reader`); `as(db, userId, work)` runs `work` in
`withDataContext`. The files cover datasets, expense commands, record history, identity columns, isolation between
users, logging, the audit reader, and the `schema add-sql` candidate.
