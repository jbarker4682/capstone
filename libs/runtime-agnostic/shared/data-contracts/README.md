# runtime-agnostic-shared-data-contracts

Zod schemas, and the TypeScript types inferred from them, for data that crosses a boundary: a dataset's column
metadata, list and summary queries, their results, a record's history, and the audit export's events. It is a
contracts library (`type:contracts`, `runtime:agnostic`): it uses no Node or browser API, only `zod`, so platform and
browser code can share it. Each contract is a schema value (`datasetQuery`) with a type of the same name
(`DatasetQuery`); a caller validates with the schema and writes code against the type. The library holds no logic
beyond validation. Decisions: [ADR 0042](../../../../docs/adr/0042-generic-results-and-presentational-table.md),
[ADR 0048](../../../../docs/adr/0048-column-roles-and-value-resolution.md).

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/019e3fa3-491a-446d-95a4-a2e6bb9aab67/diagrams/97c4a3f3-7a9e-4278-879a-d89e0491cd83/version/v0.1/edit)

```mermaid
flowchart LR
  subgraph contracts["runtime-agnostic-shared-data-contracts (src/)"]
    metadata["metadata.ts<br/>columnMetadata, columnRole, columnType,<br/>fieldConstraints, filterOperator, aggregate"]
    query["query.ts<br/>datasetQuery, summaryQuery, filter"]
    result["result.ts<br/>rowsResult, summaryResult, toolResult"]
    history["history.ts<br/>historyEvent"]
    audit["audit.ts<br/>auditEvent, auditAction"]
  end
  metadata -.-> query
  metadata -.-> result
  query -.-> result
  result -.-> history
  audit -.-> history
  iam["platform-shared-iam-data<br/>(helpers: column, roles, metadata,<br/>history, audit-domain; audit-iam.ts)"]
  fin["platform-shared-fin-data<br/>(operations: list, summary, filters,<br/>datasets, row-by-key, record-history; audit-fin.ts)"]
  auditApp["platform-audit-app<br/>(export-trail.ts)"]
  metadata --> iam
  audit --> iam
  metadata --> fin
  query --> fin
  result --> fin
  history --> fin
  audit --> fin
  iam -->|"auditIam events"| auditApp
  fin -->|"auditFin events"| auditApp
```

Dotted arrows are imports inside the library; solid arrows show which projects import which contracts.
`platform-audit-app` does not import this library: it writes the `AuditEvent` objects that `auditIam` and `auditFin`
return.

## Exports

Everything is exported from the entry (`src/index.ts`); there are no deep imports.

| File | Schemas (each with its type) | What they describe |
|---|---|---|
| `metadata.ts` | `columnType`, `columnRole`, `filterOperator`, `aggregate`, `datePart`, `measureUnit`, `fieldConstraints`, `columnMetadata` | One visible column of a dataset as plain data: key, role, type, allowed filters, sorting, grouping, aggregates, value set, measure unit, `pii`, and form constraints. Roles `key` and `internal` are never in `columnMetadata` |
| `query.ts` | `filter`, `sortKey`, `datasetQuery`, `measure`, `groupKey`, `summarySortKey`, `summaryQuery` | A replayable list query (`dataset`, `filters`, `sort`, `page: { size, after }`) and a summary query, which adds `measures`, an optional `groupBy`, and sorting by a measure |
| `result.ts` | `rowRef`, `rowsResult`, `measureValue`, `summaryResult`, `toolResult` | A list or summary result: the query, the rows, the columns' metadata, `totalRows`, `nextCursor`, `asOf`, and a `resultId`. `toolResult` is either one, told apart by `kind` |
| `history.ts` | `historyEvent` | One change to one record: when, what kind, by whom (display name), the row handle, and each visible column's before and after |
| `audit.ts` | `auditAction`, `auditValue`, `auditEvent` | One event of the audit export: when, schema, table, record id, action, the actor's identity (`userId`, `userName`, `appId`, `appVersion`, `dbRole`), trace and span ids, and the stored values |

Rules the schemas enforce:

- Every object is strict: an unknown key fails validation.
- No money, date, or large integer passes through a JavaScript number. Decimals, dates, and timestamps travel as
  strings; `integer` columns and counts are numbers. Audit values hold no numbers at all: a decimal is exported
  exactly as stored.
- A row handle (`rowRef`) is the base64url of the row's primary key. It is not signed; row-level security guards
  access.
- A `range` filter needs `from`, `to`, or both. Which operators a column allows comes from its metadata and is
  checked by the domain library, not here.
- Ids are checked by shape: `userId` is a uuid, `traceId` is 32 lowercase hex characters, `spanId` is 16 or null,
  and an audit event's `schema` is 3 or 4 lowercase letters.

```ts
import { datasetQuery, type RowsResult } from 'runtime-agnostic-shared-data-contracts';

// parse throws a ZodError when the input does not match; the result is typed DatasetQuery
const query = datasetQuery.parse(input);
```

## Settings

None.

## How to run and test

```bash
pnpm nx run runtime-agnostic-shared-data-contracts:lint
pnpm nx run runtime-agnostic-shared-data-contracts:typecheck
pnpm nx run runtime-agnostic-shared-data-contracts:typecheck-unit
pnpm nx run runtime-agnostic-shared-data-contracts:unit
```

The unit tests sit in `src/tests/`, one file per contract file (`audit.unit.ts`, `history.unit.ts`,
`metadata.unit.ts`, `query.unit.ts`, `result.unit.ts`). The library has no build target: consumers import its
source through the workspace (`exports` points at `src/index.ts`).

## What it does not do

- No database access, formatting, or labels: the domain libraries fill these shapes, and the UI owns labels.
- No checks that need a dataset's metadata (for example, whether a column can be filtered with `like`): the domain
  library that owns the dataset does those.
