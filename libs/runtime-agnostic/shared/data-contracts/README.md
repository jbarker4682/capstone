# runtime-agnostic-shared-data-contracts

Zod schemas, and the TypeScript types inferred from them, for data that crosses a boundary: a dataset's metadata
(its columns, the actions it publishes and whether it keeps a history), list and summary queries, their results, a
record's history, and the audit export's events. It is a contracts library (`type:contracts`, `runtime:agnostic`): it
uses no Node or browser API, only `zod`, so platform and browser code can share it.

- **Contracts:** Each contract is a schema value (`datasetQuery`) with a type of the same name (`DatasetQuery`); a
  caller validates with the schema and writes code against the type.
- **Shared checks:** Besides the schemas it holds only the checks the browser and the server must run the same way
  (#222): a form field's check, an action's rules, exact decimal comparison, today in a time zone, the user-facing
  text of their refusals as message descriptors, and the shape of a result a model may read.
- **Decisions:**
  [ADR 0042](../../../../docs/adrs/records/frontend-and-federation/0042-generic-results-and-presentational-table.md),
  [ADR 0048](../../../../docs/adrs/records/data-platform-and-schema/0048-column-roles-and-value-resolution.md),
  [ADR 0069](../../../../docs/adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md) (action
  rules, checked on both sides).

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/97c4a3f3-7a9e-4278-879a-d89e0491cd83)

```mermaid
flowchart LR
  subgraph contracts["runtime-agnostic-shared-data-contracts (src/)"]
    metadata["zod-schemas/metadata.ts, field-constraints.ts<br/>columnMetadata, actionRule, actionMetadata,<br/>datasetMetadata, fieldConstraints, filterOperator"]
    query["zod-schemas/query.ts<br/>datasetQuery, summaryQuery, filter"]
    result["zod-schemas/result.ts, functions/result-shape.ts<br/>rowsResult, summaryResult, toolResult, resultShape"]
    history["zod-schemas/history.ts<br/>historyEvent"]
    audit["zod-schemas/audit.ts<br/>auditEvent, auditAction"]
    messages["zod-schemas/message-descriptor.ts,<br/>functions/format-default.ts<br/>messageDescriptor, formatDefault"]
    decimal["functions/compare-decimal.ts<br/>compareDecimal"]
    fields["functions/field-schema.ts, field-refusal.ts<br/>fieldSchema, fieldRefusal, FIELD_MESSAGE_KEYS"]
    rules["functions/check-action-rules.ts, today-in.ts<br/>checkActionRules, todayIn, RULE_MESSAGE_KEYS"]
  end
  metadata -.-> query
  metadata -.-> result
  query -.-> result
  result -.-> history
  audit -.-> history
  metadata -.-> fields
  decimal -.-> fields
  messages -.-> fields
  metadata -.-> rules
  messages -.-> rules
  iam["platform-shared-iam-data<br/>(helpers: column, roles, metadata, value-schema,<br/>history, audit-domain; unit-of-work.ts)"]
  fin["platform-shared-fin-data<br/>(operations: list, summary, filters,<br/>datasets, expense-commands, record-history; audit-fin.ts)"]
  auditApp["platform-audit-app<br/>(export-trail.ts)"]
  chatContracts["runtime-agnostic-chat-contracts<br/>(catalog, api; re-exports the checks for chat-page)"]
  services["platform-chat-app, platform-data-mcp-app"]
  metadata --> iam
  audit --> iam
  fields --> iam
  rules --> iam
  metadata --> fin
  query --> fin
  result --> fin
  history --> fin
  audit --> fin
  rules --> fin
  metadata --> chatContracts
  messages --> chatContracts
  fields --> chatContracts
  rules --> chatContracts
  result -->|"resultShape"| services
  messages -->|"FIELD_MESSAGE_KEYS, MessageDescriptor"| services
  iam -->|"auditIam events"| auditApp
  fin -->|"auditFin events"| auditApp
```

Dotted arrows are imports inside the library; solid arrows show which projects import which contracts.
`platform-audit-app` does not import this library: it writes the `AuditEvent` objects that `auditIam` and `auditFin`
return. `chat-page` takes the checks and their messages through `runtime-agnostic-chat-contracts`, which re-exports
them, so a Form refuses in the browser what the server refuses.

---

## Exports

Everything is exported from the entry (`src/index.ts`); there are no deep imports. Paths below are under `src/`:
`zod-schemas/` holds the schemas, `functions/` one function per file, `constants.ts` the read-only constants and
`types.ts` the types zod does not infer.

| File | Schemas (each with its type) | What they describe |
|---|---|---|
| `zod-schemas/field-constraints.ts`, `zod-schemas/metadata.ts`, `functions/constraints-fit-type.ts`, `constants.ts` | `columnType`, `columnRole`, `filterOperator`, `aggregate`, `datePart`, `measureUnit`, `fieldConstraints`, `columnMetadata`, `actionRule`, `actionMetadata`, `datasetMetadata`; `constraintsFitType`, `DECIMAL_PATTERN` | One visible column of a dataset as plain data: key, `messageKey` (its label's message key, which the schema helpers set: `data.<dataset>.<column>`, or `data.audit.<column>` for the audit columns; never label text, #328), role, type, allowed filters, sorting, grouping, aggregates, value set, measure unit, `pii`, and form constraints; roles `key` and `internal` are never in `columnMetadata`. An action rule (`{ field, kind: 'maxDate', bound: 'today' }`), a check a column CHECK cannot make. An action's metadata: a published `create` action's `name`, its `fieldKeys` (the dataset's writable columns) and its `rules`. A dataset's metadata: `columns`, `actions`, and `history` (whether its rows keep a change history) |
| `zod-schemas/query.ts` | `filter`, `sortKey`, `datasetQuery`, `measure`, `groupKey`, `summarySortKey`, `summaryQuery` | A replayable list query (`dataset`, `filters`, `sort`, `page: { size, after }`) and a summary query, which adds `measures`, an optional `groupBy`, and sorting by a measure |
| `zod-schemas/result.ts`, `functions/result-shape.ts`, `types.ts` | `rowRef`, `rowsResult`, `measureValue`, `summaryResult`, `toolResult`; `resultShape`, `ResultShape` | A list or summary result: the query, the rows, the columns' metadata, `totalRows`, `nextCursor`, `asOf`, and a `resultId`. `toolResult` is either one, told apart by `kind`. `resultShape(result)` is what a model may read of one: its id, kind, dataset, column keys and types, `rowCount`, `totalRows` and `asOf`, never a row value (#222; spec 012 threat model 9) |
| `zod-schemas/history.ts` | `historyEvent` | One change to one record: when, what kind, by whom (display name), the row handle, and each visible column's before and after |
| `zod-schemas/audit.ts`, `types.ts` | `auditAction`, `auditValue`, `auditEvent`; `AuditValue` | One event of the audit export: when, schema, table, record id, action, the actor's identity (`userId`, `userName`, `appId`, `appVersion`, `dbRole`), trace and span ids, and the stored values |
| `zod-schemas/message-descriptor.ts`, `functions/format-default.ts`, `types.ts` | `messageDescriptor`, `MessageDescriptor`, `MessageValue`, `Messages`, `formatDefault` | User-facing text as data: a scoped message key (`id`), optional `values`, and a `defaultMessage`, the `en-US` text for a key the browser has no message for yet (the chat service fills a column label's from the domains' registered messages until #352); the fields of formatjs's `MessageDescriptor`, so #239 can pass one to `formatMessage` unchanged. A value (`MessageValue`) is text, a number, or another descriptor, such as the column a measure's label names (#328). `formatDefault(descriptor, messages)` fills in the `en-US` text, formatting a nested descriptor first from the same messages, for the English the services write for the model and the logs |
| `functions/compare-decimal.ts` | `compareDecimal` | -1, 0 or 1 as one decimal string is below, equal to or above another, digit by digit, never through a JavaScript number (moved here from `platform-shared-iam-data` in #222) |
| `functions/field-schema.ts`, `functions/field-refusal.ts`, `constants.ts`, `types.ts` | `fieldSchema`, `fieldRefusal`, `FIELD_MESSAGE_KEYS`, `FIELD_MESSAGES`, `FieldMetadata` | The check of one form field from its column metadata (type, value set, constraints), the same rules as the column's CHECK, so the browser and the server refuse the same values. Each refusal (missing, wrong type, not listed, length, bound, pattern) is a zod issue carrying its message descriptor, which `fieldRefusal(issue)` reads back. The keys sit under `contracts.data.fields.*`, with their `en-US` text |
| `functions/check-action-rules.ts`, `functions/today-in.ts`, `constants.ts`, `types.ts` | `checkActionRules`, `ACTION_RULE_KINDS`, `todayIn`, `RuleContext`, `RULE_MESSAGE_KEYS`, `RULE_MESSAGES` | `checkActionRules(rules, values, { today })` returns each field whose value breaks a rule, with its refusal's descriptor (`contracts.data.rules.maxDate.afterToday`, "must not be after today"); a missing or null value breaks no rule. One definition per rule kind the contract declares, so a new kind cannot be checked as another. `todayIn(timeZone, now)` is today's date in an IANA time zone |

Rules the schemas enforce:

- Every object is strict: an unknown key fails validation.
- No money, date, or large integer passes through a JavaScript number. Decimals, dates, and timestamps travel as
  strings; `integer` columns and counts are numbers. Audit values hold no numbers at all: a decimal is exported
  exactly as stored.
- A row handle (`rowRef`) is the base64url of the row's primary key. It is not signed; row-level security guards
  access.
- A `range` filter needs `from`, `to`, or both, and includes each bound unless `fromExclusive` or `toExclusive` is
  `true`; each flag needs its bound (#123). Which operators a column allows comes from its metadata and is checked by
  the domain library, not here.
- `datePart` is `week` (the ISO week, Monday to Sunday), `month` or `year`; a date column's metadata lists them all
  as its `group`.
- Ids are checked by shape: `userId` is a uuid, `traceId` is 32 lowercase hex characters, `spanId` is 16 or null,
  and an audit event's `schema` is 3 or 4 lowercase letters.
- A column's options fit its type: constraints (`constraintsFitType`), and summary options (a sum, an average or a
  unit only for numbers, a date part only for dates and times). A value set lists each value once and none is empty,
  since a Form uses each value as a choice's id. Generated test data found these gaps, and the contract was tightened
  rather than the tests (#222).
- User-facing refusals are message descriptors, never English in a consumer: a refusal names the rule, never the
  value, which may be personal.

```ts
import { datasetQuery, type RowsResult } from 'runtime-agnostic-shared-data-contracts';

// parse throws a ZodError when the input does not match; the result is typed DatasetQuery
const query = datasetQuery.parse(input);
```

---

## Settings

None.

---

## How to run and test

```bash
pnpm nx run runtime-agnostic-shared-data-contracts:lint
pnpm nx run runtime-agnostic-shared-data-contracts:typecheck
pnpm nx run runtime-agnostic-shared-data-contracts:typecheck-unit
pnpm nx run runtime-agnostic-shared-data-contracts:unit
```

The unit tests sit beside the code they test, in `src/zod-schemas/tests/` (`audit`, `history`, `message-descriptor`,
`metadata`, `query`, `result`) and `src/functions/tests/` (`check-action-rules`, `compare-decimal`, `field-refusal`,
`field-schema`, `format-default`, `result-shape`, `today-in`), each `.unit.ts`; the generated results both result tests
use are in `src/zod-schemas/tests/mocks/tool-results.mock.ts`. Since #222 they run
on generated data: values drawn from the contracts' own schemas by `tools-test-isolated/generate`, over a fixed list
of seeds, each seed in its test's name, with expected values derived from the generated input; no expense data.

The library has no build target: consumers import its source through the workspace (`exports` points at
`src/index.ts`).

---

## What it does not do

- No database access and no display formatting: the domain libraries fill these shapes, and the display layer formats
  labels and message descriptors in the user's locale. `formatDefault` gives only the English the services write for
  the model and their logs.
- No checks that need the database or a dataset's query rules (for example, whether a column can be filtered with
  `like`): the domain library that owns the dataset does those.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: "How it fits together" above and the
[architecture overview](../../../../docs/competencies.md#architecture-overview-c4-container-level).

- **Decisions:** ADR 0042, 0048 and 0069 above

### Implemented

- **[Shared validated contracts (zod) across browser and server](../../../../docs/competencies.md#shared-validated-contracts-zod-across-browser-and-server):**
  the shared schemas (spec 011); dataset, action and result metadata added in spec 012. Diagram: "How it fits
  together" above.
- **[Action rules declared once on the schema](../../../../docs/competencies.md#action-rules-declared-once-on-the-schema):** checked in the
  browser and on the server: `actionRule`, `checkActionRules` and `todayIn` (#222). Diagram: `check-action-rules.ts`
  above.
- **[Published actions](../../../../docs/competencies.md#published-actions)** and
  **[Domain metadata handed in at one composition point](../../../../docs/competencies.md#domain-metadata-handed-in-at-one-composition-point):**
  `actionMetadata` and `datasetMetadata`'s `actions` and `history`, the shape of the domain metadata the chat service
  is handed at its one composition point (#222). Diagram: `metadata.ts` above.
- **[Generic metadata-driven Form](../../../../docs/competencies.md#generic-metadata-driven-form):** the generic Form's checks: `fieldSchema` and
  `fieldRefusal`, shared by `chat-page` and the server's value schemas (#222). Diagram: `field-schema.ts` above.
- **[User-facing text as message descriptors](../../../../docs/competencies.md#user-facing-text-as-message-descriptors):** `messageDescriptor`,
  `formatDefault`, and the field and rule refusals' keys with their `en-US` text (#222); nested descriptors, formatted
  first, for labels that name another label (#328). Diagram: `message-descriptor.ts` above.
- **[Column labels from domain message files](../../../../docs/competencies.md#column-labels-from-domain-message-files):** column labels as
  message keys: `columnMetadata.messageKey`, set by the schema helpers, so no consumer derives a label from a column
  key (#328, #317). Diagram: `metadata.ts` above.
- **[Shape-only tool replies](../../../../docs/competencies.md#shape-only-tool-replies):** `resultShape`, which the data service's tools and the
  chat service's eval fakes both answer with (#222). Diagram: `result.ts` above (`resultShape` to the services).
- **[Generated test data from a contract's own schema](../../../../docs/competencies.md#generated-test-data-from-a-contracts-own-schema):** tests
  on generated data, and the contract gaps they found tightened in the contracts (#222). No diagram of its own.
- **[Metadata-driven reads and summaries (any column)](../../../../docs/competencies.md#metadata-driven-reads-and-summaries-any-column):**
  grouping by ISO week and exclusive range bounds: `datePart`'s `week`, and `range`'s `fromExclusive` and
  `toExclusive` (#123, #198). Diagram: `metadata.ts` and `query.ts` above.

### Planned

- **[Metadata-driven reads and summaries (any column)](../../../../docs/competencies.md#metadata-driven-reads-and-summaries-any-column):** custom
  date buckets (a span such as 10 days, or ranges a user names), #373.
- **[Internationalization](../../../../docs/competencies.md#internationalization):** locales and formatjs's `formatMessage` over these
  descriptors (#239). Diagram: `message-descriptor.ts` above.

---

## Terms

- **Row handle (`rowRef`):** a record's primary key encoded as base64url text for opaque round-tripping between client
  and server.
- **Nested descriptor:** a message descriptor passed as a value inside another descriptor (such as a column label inside
  "Total {column}") and formatted first.

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and
[agent chat architecture](../../../../docs/architecture/agent-chat.md#terms).
