# platform-shared-chat-data

The `chat` domain library: the tables that record conversations, turns, agent steps, tool calls, saved results and
what the user did with each Form (turn events) under the audit standard, plus the operations `platform-chat-app` uses
on them (spec 012 data-model.md).

- **Schema:** The schema is written with the schema helpers from `platform-shared-iam-data/schema`, as `fin`'s is.
- **Transactions:** Every function takes the transaction `withDataContext` gives (`Queryable`) and never opens its
  own, so the request context, row-level security and triggers decide what a call sees and who it is recorded as.
- **Layer:** It is an adapter (`scope:shared`, `type:adapters`, `runtime:node`): browsers never import it.

Built in spec 012 Phase 2 (T005, T006). `platform-chat-app` writes turns with it since T014, and since T021 (Phase 5)
lists, reopens, soft-deletes and refreshes conversations with it; since #222 it records a turn event for each Form
submit or cancel. `platform-db-migrate-app` installs the schema, and `platform-audit-app` exports it.

---

## Diagrams

The module flow: the schema modules, the operations, and the apps that call them.

[View in Mermaid Chart](https://mermaid.ai/d/1fe0d7a5-03a7-4470-a2e4-e087ddfbc909)

```mermaid
flowchart TD
  domainTs["chat = domain('chat', dependsOn iam, reads CONTEXT_READS)<br/>CHAT_WRITER = chat_wrtr_grp<br/>src/schema/domain.ts"] --> columns["CHAT_GRANTS, traceIdColumn, spanIdColumn<br/>src/schema/columns.ts"]
  domainTs --> conversations["conversations = table() with soft delete<br/>conversationChanges = changesOf()<br/>src/schema/conversations.ts"]
  columns --> appendOnly["turns, agentSteps, toolCalls, turnResults, turnEvents<br/>table() with appendOnly<br/>src/schema/"]
  conversations -->|"turns.conversation_id"| appendOnly
  conversations --> schemaIndex["the schema entry<br/>src/schema/index.ts"]
  appendOnly --> schemaIndex
  schemaIndex -->|"schema sync (tools-schema)"| migrations["migrations/, tables.json, erd.md"]
  schemaIndex --> descriptor["chatDomain = describeDomain(chat, migrations/, schema)<br/>src/index.ts"]
  migrations --> descriptor
  bundle["turnBundle (zod)<br/>src/operations/turn-bundle.ts"] --> record["recordTurn()<br/>src/operations/record-turn.ts"]
  record -->|"insertRow(), parents first"| schemaIndex
  summary["summaries, summaryRow, dateTime, iso<br/>src/operations/conversation-summary.ts"] --> list["listConversations()<br/>src/operations/list-conversations.ts"]
  summary --> get["getConversation()<br/>src/operations/get-conversation.ts"]
  summary --> source["turnSource()<br/>src/operations/turn-source.ts"]
  get -->|"turnEventRow"| source
  get --> errors["ConversationNotFoundError<br/>src/operations/errors.ts"]
  softDelete["softDeleteConversation()<br/>src/operations/soft-delete-conversation.ts"] --> errors
  calls["modelCallsToday()<br/>src/operations/model-calls-today.ts"]
  list & get & source & softDelete & calls -->|"run(): SQL in the caller's transaction"| schemaIndex
  auditChat["auditChat()<br/>src/audit-chat.ts"] -->|"auditDomain()"| iamSchema(["platform-shared-iam-data/schema"])
  auditChat --> schemaIndex
  turnsApi(["platform-chat-app api/turns.ts<br/>POST /turns"]) --> record
  turnsApi --> title["conversationTitle()<br/>src/operations/conversation-title.ts"]
  turnsApi --> get
  turnsApi -->|"the daily model-call cap"| calls
  convApi(["platform-chat-app api/conversations.ts<br/>GET and DELETE /conversations"]) --> list
  convApi --> get
  convApi --> softDelete
  replayApi(["platform-chat-app api/actions.ts, api/refresh.ts<br/>POST /actions, POST /turns/:id/refresh"]) --> source
  replayApi -->|"actions.ts: withUnitOfWork, action recordTurnEvent"| appendOnly
  chatCli(["platform-chat-app cli.ts<br/>its logins"]) -->|"CHAT_WRITER"| domainTs
  chatCli -->|"chatDomain.name"| descriptor
  dbMigrate(["platform-db-migrate-app<br/>REGISTERED_DOMAINS"]) -->|"installs the schema"| descriptor
  auditApp(["platform-audit-app<br/>exportTrail"]) --> auditChat
```

- No function here writes a turn event: `recordTurnEvent` is an action declared on `turnEvents`, which the chat
  service's `POST /actions` runs through `withUnitOfWork` (`platform-shared-iam-data`), in the same unit of work as
  the Form's own action.
- The callers are the only modules outside this library that import it: the chat service's routes and `cli.ts`, the
  migration job's domain list, and the audit export.

The generated ERD, [erd.md](erd.md), shows the seven tables and their links. Schema sync writes it from
`src/schema/`; never edit it by hand. Its copy in Mermaid Chart:
[View in Mermaid Chart](https://mermaid.ai/d/a2540933-592f-4ec9-a37d-cd2e4ac0d021)
(uploaded from erd.md as generated; upload it again when schema sync changes it).

---

## Interface

`platform-shared-chat-data` (`src/index.ts`), the only entry point:

| Export | Purpose |
|---|---|
| `chatDomain` | `DomainDescriptor` for `chat` (`dependsOn: ['iam']`, source `migrations/` folder, group roles, user-data tables) |
| `CHAT_WRITER` | `'chat_wrtr_grp'`, the chat service's group, which reads and inserts its owner's rows, built by `platform-shared-postgres`'s name builder (ADR 0070) |
| `recordTurn(tx, bundle)` | writes one finished turn; returns `{ conversationId, turnId }` (see below) |
| `turnBundle`, `TurnBundle` | the zod schema of what one turn writes, checked before any SQL |
| `listConversations(tx)` | the acting user's live conversations, newest activity first: `ConversationRow[]` |
| `getConversation(tx, id)` | one conversation and its turns, oldest first, each with its result snapshots and its turn events: `{ conversation, turns: TurnRow[] }` |
| `turnSource(tx, turnId)`, `TurnSource` | an answered turn of the acting user's in a live conversation: its `prompt`, `createdAt` (ISO with an offset), stored plan, messages, the tool calls that produced results (`toolName`, `arguments`, `resultId`), in the order they ran, and its turn events; `undefined` for any other turn, so a caller cannot tell why. Used to replay a turn's reads (`POST /actions`, `POST /turns/:id/refresh`); Refresh answers with the turn's prompt and creation time |
| `modelCallsToday(tx, { now, timeZone })`, `ModelCallsTodayOptions` | the acting user's model calls (`chat.agent_steps` rows, whatever their outcome) since midnight of `now`'s day in `timeZone`; the chat service's daily model-call cap counts with it (#164, [ADR 0093](../../../../docs/adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md)); `now` is a parameter, so a test never depends on the hour |
| `softDeleteConversation(tx, id)` | sets `deleted_at` on a live conversation of the acting user; the change table records it |
| `ConversationRow`, `TurnRow` | `{ id, title, createdAt, lastActivityAt }`; a turn's columns plus `results` (`resultId`, `toolResult`, `fingerprint`, `asOf`) and `events` (`componentId`, `kind`, `actionName`, `payload`, `createdAt`), oldest first |
| `ConversationNotFoundError` | a conversation that is unknown, another user's, or soft-deleted; one error for all three, and it never names the id |
| `conversationTitle(prompt)`, `TITLE_MAX_LENGTH` | a prompt as a title, trimmed and cut to 80 characters, for a turn with no valid plan title |
| `auditChat(tx, query)`, `ChatAuditQuery` | `chat`'s audit events for `{ recordId }`, `{ userId }`, `{ traceId }`, or `{ conversationId }`; run as `audit_rdr_grp` |
| `conversations`, `conversationChanges`, `turns`, `agentSteps`, `toolCalls`, `turnResults`, `turnEvents` | the Drizzle tables |

Last activity is a conversation's newest turn, else its creation. Timestamps come back as ISO text with an offset.

---

## Schema

Every table is user data: `owner_user_id` references `iam.users`, and row-level security is forced, so each login
sees and inserts only the acting user's rows. `chat_wrtr_grp` reads and inserts; `audit_rdr_grp` reads every row.
No role may delete a row.

`chat_wrtr_grp` also reads `iam`'s `CONTEXT_READS` (`iam.users` `id`, `kind`, `deleted_at`; `iam.apps` `id`,
`deleted_at`), the columns `withDataContext` checks: `chat`'s `domain()` (`src/schema/domain.ts`) declares them in
its `reads`, so their column grants and `USAGE` on `iam` are in `chat`'s own `0000` migration, and `iam` names no
`chat` group ([ADR 0073](../../../../docs/adrs/records/data-governance-and-audit/0073-dependent-domains-declare-their-reads.md)).

- `chat.conversations`: soft delete, and a change table, `chat.conversation_changes`, that records the create and
  the soft delete in the same transaction. Columns `id` (uuid), `title` (1 to 80 characters after trimming,
  `pii: 'possible'`), `title_source` (`agent` or `prompt`). `chat_wrtr_grp` may also soft-delete.
- Five append-only tables (`appendOnly: true`, [ADR 0067](../../../../docs/adrs/records/data-governance-and-audit/0067-append-only-user-data-tables.md)):
  rows are inserted once and never changed, so they have no `updated_*` columns and no change table. Triggers refuse
  `UPDATE`, `DELETE` and `TRUNCATE` for every role, the migrator included. Each row carries its own `trace_id`.
  - `chat.turns`: one prompt and its outcome, inserted once at its terminal `status` (`answered`, `refused`, `failed`,
    `timed_out`, `aborted`), with `reason`, `section_title`, `presentation_plan` and `messages`. Its id is also the
    A2UI surface id.
  - `chat.agent_steps`: one model call of a turn: `step_number` (1 or more), `provider` (free text, never empty: the
    `AI_PROVIDER` key that made the call, so a new provider needs no migration,
    [ADR 0088](../../../../docs/adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md)), `model`,
    `messages_sent`, `raw_reply` (null when the call failed before a reply), `tool_calls_requested`,
    `validation_outcome`, `validation_errors`, `duration_ms`, `span_id`.
  - `chat.tool_calls`: one tool call a step asked for: `tool_name`, `arguments`, `outcome` (`ok`, `refused`, `error`),
    `result_id`, `error_code` (a safe code only), `duration_ms`, `span_id`.
  - `chat.turn_results`: a turn's first answer snapshot per result: `result_id` (unique within the turn, the unique
    key `turn_results_turn_id_result_id_key`), `reason` (`answer`), `tool_result`, `fingerprint` (64 hex),
    `as_of`, `span_id`.
  - `chat.turn_events` (#222, [ADR 0069](../../../../docs/adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md)): what the
    user did with one Form of a turn: `turn_id`, `component_id`, `kind` (`submitted` or `cancelled`), `action_name`,
    `payload` (the values as sent on a submit, null on a cancel, `pii: 'possible'`), `span_id`. One per Form: the
    unique key `(turn_id, component_id)` refuses a second event (`23505`), which the chat service answers with `409`.
    It is indexed by `trace_id`, as `turn_results` is. The table declares the action `recordTurnEvent`
    (`system-create`), which the chat service runs in the same unit of work as the Form's own action, as
    `chat_wrtr_grp` ([ADR 0070](../../../../docs/adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md)).
- `trace_id` is 32 lowercase hex and `span_id` 16; the CHECK constraints refuse anything else.

---

## Writing a turn

`recordTurn` checks the whole bundle with `turnBundle` before any SQL: every child names this turn, every tool call
names one of its steps, result ids do not repeat, and a new conversation's id is the turn's. Issues name the field,
never a value.

It then inserts the new conversation (when the turn starts one), the turn, its steps, tool calls and results, parents
first, in the caller's one transaction, so a failing row rolls the whole turn back. The database fills the owner and
identity columns from the request context.

---

## Audit trail

`auditChat` reads through `auditDomain` from `platform-shared-iam-data/schema`, as `auditFin` does. Change rows give
`created` and `soft_deleted` events; each append-only row is one `created` event with its own trace and span ids
(`turns` has no `span_id`, so its span id is null).

For `{ conversationId }` it reads the conversation's owner, takes that owner's trail, and keeps only the
conversation's events and its turns' records (steps, tool calls, results and turn events): every chat row is written
in its owner's request context. An unknown conversation gives an empty list.

---

## Settings

None. The library reads no environment variables; the caller supplies the transaction.

---

## How to run and test

```bash
pnpm nx run platform-shared-chat-data:lint
pnpm nx run platform-shared-chat-data:typecheck              # also writes .out-tsc/, the types consumers resolve
pnpm nx run platform-shared-chat-data:typecheck-unit
pnpm nx run platform-shared-chat-data:unit                   # src/**/tests/*.unit.ts, no database
pnpm nx run platform-shared-chat-data:typecheck-functional
pnpm nx run platform-shared-chat-data:functional             # tests/functional/*.test.ts; needs Docker Desktop running
pnpm nx run platform-shared-chat-data:schema-sync            # uncached; brings migrations/, tables.json, erd.md up to date
```

`migrations/` holds chat's pre-live baseline, one file written by schema sync from the current schema before go-live
([ADR 0100](../../../../docs/adrs/records/data-platform-and-schema/0100-pre-live-baseline-migrations.md)): `0000_update_chat_6_tables.sql`, with:

- the tables (`chat.turn_events` among them, #222);
- their helper objects (the triggers record the group a write ran as,
  [ADR 0070](../../../../docs/adrs/records/data-governance-and-audit/0070-unit-of-work-orchestrator.md));
- no trigram index and no `USAGE` on `sys` for `chat_wrtr_grp`: chat marks no column searchable
  ([ADR 0099](../../../../docs/adrs/records/data-platform-and-schema/0099-opt-in-fuzzy-search-indexes.md)).

Never edit it by hand; from go-live on, migrations are only appended.

Unit tests cover the domain descriptor, the turn bundle and the title.

Functional tests share `tests/functional/chat-test-tenant.ts`, which migrates `iam` then `chat` into a throwaway
tenant, adds a second user, and opens a database per login (`db_mgrtr_lgn`, `chat_wrtr_lgn`, `audit_rdr_lgn`). The
files cover:

- writing a turn, append-only refusals (turn events included), the conversation change table, isolation between users
  (including a row inserted for another owner, refused by `WITH CHECK`), the audit reader, the turn source;
- `turn-events.test.ts`: the history read returns each turn's events with the values as sent, and a second event for
  the same Form is refused by the unique key;
- `model-calls-today.test.ts`: each user counts only their own model calls of the day, and none from a later day's
  start.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: the module flow in [Diagrams](#diagrams), [erd.md](erd.md) and the overview
in that file.

- **Decisions:** [ADR 0067](../../../../docs/adrs/records/data-governance-and-audit/0067-append-only-user-data-tables.md) ·
  [ADR 0073](../../../../docs/adrs/records/data-governance-and-audit/0073-dependent-domains-declare-their-reads.md) (read declarations)

### Implemented

- **[Generated replies versioned under the audit standard](../../../../docs/competencies.md#generated-replies-versioned-under-the-audit-standard):**
  - the `chat` tables, their operations and `auditChat`, the data part of the register's audit item (spec 012).
    Diagrams: the module flow and [erd.md](erd.md).
  - end to end: the chat service writes turns through these operations (spec 012, #216). Diagram: the module flow
    (the chat service's routes).
- **[Database per tenant, one schema per domain, dependencies point to iam](../../../../docs/competencies.md#database-per-tenant-one-schema-per-domain-dependencies-point-to-iam):**
  `chat_wrtr_grp`'s reads of `iam` declared in `chat`'s own `domain()` (#231). Diagram: the module flow
  (`src/schema/domain.ts`).
- **[Conversation history: reopen, refresh stale data, delete, row history](../../../../docs/competencies.md#conversation-history-reopen-refresh-stale-data-delete-row-history):**
  - `turnSource`, the read that replays a turn's tool calls for a user action (spec 012, #217), and for Refresh with
    the turn's `prompt` and `createdAt` (#218). Diagram: the module flow (`turnSource()` and its callers).
  - end to end: the chat service lists, reopens and soft-deletes conversations through these operations (#218).
    Diagram: the module flow (the chat service's routes).
- **[Turn events: an append-only record of what the user did with each Form](../../../../docs/competencies.md#turn-events-an-append-only-record-of-what-the-user-did-with-each-form)**
  and, for the write, **[Atomic writes across domains (unit of work)](../../../../docs/competencies.md#atomic-writes-across-domains-unit-of-work):**
  `chat.turn_events` and its `recordTurnEvent` action, read with each turn (`getConversation`, `turnSource`) and in
  the audit trail (spec 012, #222). Diagrams: [erd.md](erd.md) and the module flow (the action run through
  `withUnitOfWork`).
- **[Model cost cap for the live demo](../../../../docs/competencies.md#model-cost-cap-for-the-live-demo):**
  `modelCallsToday`, the count behind the chat service's daily model-call cap (#164). Diagram: the module flow
  (`modelCallsToday()` and `POST /turns`).
- **[Docs by competency, kept current per spec](../../../../docs/competencies.md#docs-by-competency-kept-current-per-spec):**
  the module flow drawn from the code, and the ERD's copy in Mermaid Chart (spec 012).
- **[A live tenant is never dropped by our tooling](../../../../docs/competencies.md#a-live-tenant-is-never-dropped-by-our-tooling):**
  chat's pre-live baseline, one migration written from the current schema, with no searchable column and so no
  trigram index (#366, [ADR 0099](../../../../docs/adrs/records/data-platform-and-schema/0099-opt-in-fuzzy-search-indexes.md),
  [ADR 0100](../../../../docs/adrs/records/data-platform-and-schema/0100-pre-live-baseline-migrations.md)). Diagram:
  [erd.md](erd.md).

### Planned

Nothing open for this project.

---

## Terms

- **Domain library:** a library owning one business area's database schema, migrations, and data operations (`chat`
  here; ADRs 0035, 0046).
- **Helpers-only migration:** a `schema-sync` migration changing only triggers, grants, or policies rather than table
  DDL.

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md),
[agent chat architecture](../../../../docs/architecture/agent-chat.md#terms), and the
[audit standard](../../../../docs/architecture/audit-standard.md#terms).
