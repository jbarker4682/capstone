# Contract: data access

Research R16, R17, R20. Two paths share these libraries: the user path (`platform-chat-app`) and, in spec 012, the
model path (`data-mcp`); each connects with its own login.

## platform-shared-postgres (changed)

Existing exports stay ([spec 010](../../010-data-platform/contracts/)). Added:

| Export | Contract |
|---|---|
| `withSettings(db, settings, work)` | Runs `work(tx)` in a transaction that first runs `SET LOCAL` for each setting (`ctx.user_id`, …). Setting names match `^ctx\.[a-z_]+$`; values are parameters (`set_config(name, value, true)`). `withSettings` opens a transaction and calls `setSettings`. |
| `setSettings(tx, settings)` | Sets every `ctx.*` key in one `SELECT set_config(...)` statement inside a transaction already open, with the same name rule. |
| `run(tx, query, parse)` | Runs a query built with Drizzle's builder, compiled inside the library with `PgDialect`: a Drizzle `SQL`, `select`, `insert`, or `update` query (`PgSelectQueryBuilderBase`, `PgInsertBase`, `PgUpdateBase`); `delete` queries and anything else, including strings, are refused. Rows go through `parse` as with `query`. Commands also build `INSERT` and `UPDATE` with the `sql` tag over Drizzle table and column objects. |
| `migrate(db, { folder, domain, identity, extensions })` | As before (lock, checksums, forward only), with history in `sys.schema_migrations` filtered by `domain` (`^[a-z]{3,4}$`), each run inside `withSettings` from `identity` (`userId`, `appId`, `appVersion`, `traceId`). `extensions: readonly string[]` is required (pass `[]` for none). Inside the advisory lock, before applying pending files, it creates `sys.schema_migrations` (with its refusal triggers and `created_at` index) when missing and installs each extension (`CREATE EXTENSION IF NOT EXISTS <ext> SCHEMA sys`). |
| `bootstrapTenant(admin, options)` | [roles.md](./roles.md). `admin` is a `DatabaseConfig` (URL and optional `passwordFile`), not a `Database`: step 4 connects to the new tenant database, which a pool for the maintenance database cannot. |
| `DB_MIGRATOR_GROUP` | `'db_migrator'`. |
| `DatabaseConfig.passwordFile?` | Path of a file holding the login's password (ADR 0043, FR-059). The library reads it, removing one trailing newline only. A URL that already holds a password together with `passwordFile` is refused (`DatabaseConfigError`); no error names the file's contents. |

The `sql` tag and `json()` are unchanged; raw SQL text is still never accepted from callers.

## platform-shared-iam-data (new)

| Export | Contract |
|---|---|
| `withDataContext(db, context, work)` | Validates `context` (`userId`, `appId`, `appVersion`, `traceId`, `spanId?`; data-model.md "Validation rules"), checks in one query that the user (`iam.users`) and app (`iam.apps`) exist and are not soft-deleted, then calls `setSettings(tx, ...)` in a second statement (two round trips before `work(tx)`), inside `platform-shared-logging`'s `withRequestContext(traceId, …)` so log lines in the unit of work carry the same trace id. Unknown user or app → `RequestContextError` (exported); nothing runs. (Named apart from the logging library's `withRequestContext`, which only tags log lines.) |
| `orderDomains`, `groupsOf`, `REQUIRED_EXTENSIONS` | `orderDomains(domains)` orders `DomainDescriptor`s by `dependsOn`; `groupsOf(domains)` returns their group roles, deduplicated (#142); `REQUIRED_EXTENSIONS` lists the extensions `migrate()` installs into `sys` (`pg_trgm`). Canonical runtime exports; `orderDomains` and `groupsOf` are also exported from `./schema` for schema authoring. |
| Drizzle table objects | `users`, `userProfiles`, `apps`, `userChanges`, `userProfileChanges`, `appChanges`. |
| `LOCAL_USER_ID`, `SYSTEM_DB_MIGRATE_USER_ID`, `SYSTEM_AUDIT_USER_ID` | The seeded fixed ids. |
| `iamDomain` | A `DomainDescriptor` (`{ name, migrations, dependsOn, groups, userDataTables, matchedColumns }`, built by `describeDomain`); `migrations` is the source folder, for build configs and tests only; the built job reads `migrations/iam` beside `main.js` (critique R3-C4). |
| `./schema` subpath | The schema and domain helpers used by every domain module ([schema-dsl.md](./schema-dsl.md)): `domain`, `table`, `lookup`, `column`, `changesOf`, `requiredTables`, `helperObjects`, `domainHelperObjects`, `lookupRows`, `lookupSql`, `describeDomain`, `orderDomains`, `groupsOf`, `datasetMetadata`, `columnRoles`, `recordInfo`, `valueSchema`, `writableColumns`, `matcher`, `auditDomain`, `auditQuery`, `AuditQueryError`, and others, plus Drizzle's column builders. |
| `auditIam(tx, query)` | The `iam` trail reader (`libs/platform/shared/iam-data/src/audit-iam.ts`), delegating to `auditDomain` in `./schema`. Returns `AuditEvent`s (shape in `runtime-agnostic-shared-data-contracts`) for `{ recordId } \| { userId } \| { traceId }` over `iam` records and their change rows (each with its trace and span ids), soft-deleted rows included; "by user" means `created_by_user_id`, `updated_by_user_id`, or `deleted_by_user_id`; each event's identity carries `userId` and `userName` (amended 2026-11-04). Each domain library exports its own reader (`fin`: `auditFin(tx, query)` in `libs/platform/shared/fin-data/src/audit-fin.ts`, also delegating to `auditDomain`); `platform-audit-app` composes them, so no domain library depends on another (critique R3-C6). |

## platform-shared-fin-data (new)

| Export | Contract |
|---|---|
| `finDomain` | A `DomainDescriptor` (`describeDomain`; its `groups` are `fin_reader` and `fin_writer`); `migrations` is the source folder, for build configs and tests only; the built job reads `migrations/fin` beside `main.js` (critique R3-C4). |
| Drizzle table objects | `categories`, `expenses`, `categoryChanges`, `expenseChanges`. |
| `finDatasets` | Metadata per dataset as plain data ([schema-dsl.md](./schema-dsl.md)); amended 2026-11-04: datasets are domain record tables only (`expenses`), and only visible columns are listed. |
| `listDataset(tx, query, options?)` | Generic list; `query`: `{ dataset, filters, sort, page: { size, after } }`. References are selected, filtered, and sorted by their value (a join from the foreign key metadata). `options?: ReadOptions` (`{ maxPageSize?: number }`). |
| `summarizeDataset(tx, query, options?)` | Generic summary; `query` adds `groupBy` and `measures` (`{ column, fn }`). Group keys on a reference group by its value. `options?: ReadOptions`, as for `listDataset`. |
| `expenseValues` | The expense value schema, derived from the schema module (`drizzle-zod` plus the column rules and value sets), so its rules exist once; "not after today" is the one rule added in code, as it depends on the clock. Values are keyed by column key: `categoryId` takes a lookup value (`'Food'`), so a listed row's `values` can be passed back to `updateExpense`. Built with `valueSchema(table)` and `writableColumns(table)` from `platform-shared-iam-data/schema`. |
| `addExpense(tx, values, { timeZone, now? })` | Validates `values` with `expenseValues`, resolves references to keys in SQL, and inserts; `timeZone` is required (no library default; callers pass their `TIME_ZONE` setting); `now` in `CommandOptions` is optional (defaults to the clock); returns the stored row as `{ ref, values }`. |
| `updateExpense(tx, ref, values, { timeZone, now? })` (added 2026-11-04) | Validates each given value with `expenseValues` (at least one); updates only dimension and measure columns; refuses an unknown, another user's, or soft-deleted row (`NotFoundError`); returns the row as `{ ref, values }`. |
| `softDeleteExpense(tx, ref): Promise<void>` | Sets only `deleted_at` (the trigger fills the rest); refuses an already deleted or unknown row (`NotFoundError`). Takes the row handle, not an id (amended 2026-11-04). |
| `NotFoundError { dataset }` | Thrown by the commands for an unknown, another user's, or already soft-deleted row, never revealing whether another user's row exists. |
| `recordHistory(tx, { dataset, ref })` (added 2026-11-04) | The record's change events in time order: `{ at, kind, by, ref, changes: [{ column, before, after }] }`, `by` the user's display name, values resolved (category `Food` → `Transport`); `changes` lists only changed dimension and measure columns, so a `soft_deleted` event has `changes: []`. Another user's or an unknown record returns `[]`, never `NotFoundError`. |
| `changesSince(tx, { dataset, since })` (added 2026-11-04) | The same events (`ref` included on each) for every accessible record of the dataset after `since` (an ISO timestamp with offset); the "what changed since the last snapshot" view. |
| `QueryRefusedError` | `{ dataset, field, reason, allowed }` (with `type RefusalReason` exported): a column, operator, sort, group, measure, or cursor the metadata does not allow; names it; raised before SQL runs. The commands reuse it for `malformed-ref`, `no-values`, and `after-today` (`field: 'ref'` or `'values.<key>'`). |

Every function takes the transaction `withDataContext` gives; none opens its own. Soft-deleted rows are left out of
`listDataset` and `summarizeDataset`. Errors and refusals name fields only, never values.

## Operators (added 2026-11-04)

| Operator | Types | Meaning |
|---|---|---|
| `eq` | every filterable type | exact match of one value (`category eq Food`) |
| `in` | text, numbers | exact match of any value in a non-empty list (`category in [Food, Transport]`) |
| `contains` | text | case-insensitive substring match; `%`, `_`, and `\` the user types are literal (`description contains lunch` matches `Team lunch`) |
| `like` | text | fuzzy match by the selected matcher (`pg_trgm`, schema-dsl.md "Matcher"); `grocries` matches `Groceries` |
| `range` | dates, timestamps, numbers | between `from` and `to`, inclusive, either optional; timestamps take ISO values with an offset |

A filter on a reference compares the referenced value (`Food`), never the key.

## Row handle (added 2026-11-04)

Each row carries `ref`, the base64url of its primary key, unsigned: row-level security already refuses a row the
acting user may not access, whatever `ref` names. A client never shows, filters, or sorts it; it sends it back to
`updateExpense`, `softDeleteExpense`, and `recordHistory`. A malformed `ref` is refused before SQL.

## Generic result (research R17)

Both operations return `toolResult`, defined as zod schemas in a new library,
`runtime-agnostic-shared-data-contracts` (`libs/runtime-agnostic/shared/data-contracts`, `scope:shared
type:contracts runtime:agnostic`): the `fin` library (`scope:shared`) may not import the chat contracts library
(`scope:chat`), and the browser (spec 012) needs the same shapes. It holds only shapes that are the same for every
dataset: the result envelope, the column metadata type (which is also the result's column type; `ResultColumn` is
merged into it, amended 2026-11-04), the field constraint type, and the history event type of `recordHistory` and
`changesSince`. Value rules for a dataset
never live there; they are derived in its domain library, and the browser learns them from the column metadata
(owner decision 2026-10-30). `runtime-agnostic-chat-contracts`' `addExpenseValues` is left as built and removed in
spec 012, when the form validates from metadata.

```ts
type ToolResult = RowsResult | SummaryResult;

interface RowsResult {
  kind: 'rows';
  resultId: string;               // uuid
  query: DatasetQuery;            // replayable: dataset, filters, sort, page { size, after }
  columns: ColumnMetadata[];      // amended 2026-11-04: { key, role, type, filters, sortable, group, aggregates, values, measure, pii, constraints }, no label; constraints: FieldConstraints { required, minLength, maxLength, trim, minValue, maxValue, pattern }
  rows: { ref: string | null; values: Record<string, string | number | null> }[]; // money, dates, timestamps, bigint, numeric as strings; references as values; ref null in summaries
  totalRows: number;              // all matches
  nextCursor: string | null;      // keyset cursor; null on the last page
  asOf: string;                   // ISO timestamp with offset
}

interface SummaryResult extends Omit<RowsResult, 'kind' | 'query'> {
  kind: 'summary';
  query: DatasetQuery & {
    groupBy?: { column: string; part?: 'month' | 'year' }[];
    sort: ({ column: string; direction: 'asc' | 'desc' } | { measure: { column: string; fn: Fn }; direction: 'asc' | 'desc' })[];
    measures: { column: string; fn: Fn }[];
  };
  rows: { ref: null; values: Record<string, string | number | null>; measures: { column: string; fn: Fn; value: string | number }[] }[];
}

type Fn = 'sum' | 'avg' | 'min' | 'max' | 'count';
```

- Filter operators: only `eq`, `in`, `contains`, `like`, `range` ("Operators" above), each where the column's
  metadata allows it (amended 2026-11-04).
- Summary rows carry `ref: null`: a group is not one record. `values` holds the group keys and `measures` the
  aggregate values (`sum`, `min`, and `max` as exact strings, `avg` trimmed with `trim_scale`, `count` as an integer).
- Order: the requested sort, then `created_at` ascending, then the primary key ascending (unique tiebreak for keyset
  paging; FR-053).
- Errors and log lines never include bound parameters, row values, or values of `pii: 'possible'` columns: refusals
  name the field, database errors keep only their code and constraint name (FR-052).
- Keyset cursor: base64url of the last row's sort values and id, bound to a hash of the query; a cursor from another
  query is refused. Sorting on a reference sorts by its value.
- Sums and averages are computed in SQL on `numeric` and returned as strings.
- `maxPageSize` (default 200) caps `page.size`; client mode in spec 012 uses the same cap.
