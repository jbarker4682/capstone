# runtime-agnostic-chat-contracts

The shapes the chat page and the chat service share, as zod schemas with inferred types (spec 011, reworked in spec
012): A2UI v0.9.1 messages, chat's catalog registry (which components chat offers and what each shows), the
presentation plan the model answers with, the HTTP API bodies, and the `POST /turns` stream events. Both sides
validate with the same schema.

- **Runtime and dependencies:** It runs in the browser and in Node (`type:contracts`, `runtime:agnostic`); its
  dependencies are `zod` and `runtime-agnostic-shared-data-contracts` (column and action metadata, tool results,
  history events, message descriptors), whose field and rule checks it re-exports for the page.
- **No domain:** It names no domain: since #222 no schema here mentions a dataset, an action or a table by name.
- **Consumers:** `platform-chat-app` and `chat-page` both depend on it.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/25f0e50f-d02b-423e-b5ca-e5520f63475c)

```mermaid
flowchart LR
  a2ui["a2ui.ts<br/>(a2uiServerMessage, a2uiAction, formAction,<br/>dataBinding, stateBinding, childList, componentAction)"]
  catalog["catalog.ts: chatCatalog registry<br/>(entries: schema, shows, state, description;<br/>catalogEntryParts, planComponentName, formState)"]
  plan["presentation-plan.ts<br/>(presentationPlan, presentationPlanFormat)"]
  accepts["catalog-accepts.ts<br/>(checkPlanAccepts)"]
  api["api.ts<br/>(turnView, postActionRequest, rowHistoryResponse, errorBody, ...)"]
  events["events.ts<br/>(progressEvent, answerEvent, errorEvent)"]
  storable["storable-text.ts<br/>(storableText, storableValue)"]
  data(["runtime-agnostic-shared-data-contracts"])
  index["index.ts"]
  a2ui -->|"shared schemas, found by identity"| catalog
  data -->|"columnMetadata, actionRule, messageDescriptor"| catalog
  catalog -->|"planComponentName, planNeedOf"| plan
  plan --> accepts
  catalog -->|"shows"| accepts
  data -->|"ToolResult, ActionMetadata"| accepts
  a2ui -->|"a2uiServerMessage, formAction"| api
  data -->|"historyEvent, messageDescriptor"| api
  storable -->|"storableText: the prompt check"| api
  api -->|"conversationSummary, turnView, turnStatus"| events
  a2ui --> index
  catalog --> index
  plan --> index
  accepts --> index
  api --> index
  events --> index
  storable --> index
  data -->|"fieldSchema, checkActionRules, messages (re-exported)"| index
  index --> service(["platform-chat-app: builder registry"])
  index --> page(["chat-page: view registry"])
```

---

## Exports

Each object or union schema `x` has its type `X` (e.g. `turnView` and `TurnView`; `jsonPointer` is `string` and `catalogComponents` is `CatalogComponent[]`).

| File | Exports | Purpose |
|---|---|---|
| `a2ui.ts` | `A2UI_VERSION` (`'v0.9.1'`), `a2uiServerMessage`, `a2uiAction`, `a2uiClientMessage`, `formAction`, `jsonPointer`, `componentId`, `dataBinding`, `stateBinding`, `childList`, `componentAction` | A2UI server messages (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`), each a strict object with exactly one message key; `version` accepts `v0.9` and `v0.9.1`; the client's action and its envelope as A2UI publishes them, and `formAction`, the same action with `kind` (`submit` or `cancel`) as `POST /actions` takes it. The shared structural schemas every catalog entry uses: a `{ path }` binding to the data model, a binding to the component's own state, a layout's children, and the action a component sends |
| `catalog.ts` | `chatCatalog`, `CatalogEntry`, `CatalogShows`, `CatalogName`, `CHAT_CATALOG_ID`, `ROOT_COMPONENT_ID`, `CURRENCY_PATH`, `catalogComponent`, `catalogComponents`, `catalogEntryParts`, `partsOf`, `isCatalogName`, `isShowing`, `childrenOf`, `bindingOf`, `stateBindingOf`, `actionOf`, `stateSchemaOf`, `planComponentName`, `planNeedOf`, `planComponentDescriptions`, `componentDataPath`, `stateDataPath`, `formState`, `catalogMessageKeys`, `catalogMessages`, `measureMessageKeys` | chat's catalog registry (`urn:jrb-capstone:a2ui:catalog:chat:v1`), see below; a component list is valid only with unique ids, exactly one `root`, and every child an entry's children part names defined; data paths `/components/<id>/<binding>` and `/currency` |
| `presentation-plan.ts` | `presentationPlan`, `presentationPlanFormat`, `PlanComponent`, `PresentationPlan`, `PLAN_TITLE_MAX_LENGTH` (80), `PLAN_MAX_COMPONENTS` (4) | the model's answer in a turn's second phase (see below) |
| `catalog-accepts.ts` | `checkPlanAccepts(plan, context)`, `PlanAcceptsContext` | what each component accepts, from what its entry shows (see below) |
| `api.ts` | `conversationSummary`, `turnStatus`, `turnView`, `postTurnRequest`, `postTurnResponse`, `listConversationsResponse`, `getConversationResponse`, `refreshTurnResponse`, `rowHistoryResponse`, `postActionRequest`, `postActionResponse`, `meResponse`, `sessionRequest`, `errorBody`, `DEFAULT_PROMPT_MAX_LENGTH` | HTTP API bodies; `postTurnRequest`'s prompt is non-blank storable text (no NUL, no lone surrogate), so the chat service stores it as sent; `turnStatus` is `answered`, `failed`, `timed_out`, `refused`, or `aborted`; `turnView.stale` is true when the data changed after `asOf`; `rowHistoryResponse` is `GET /datasets/{historySource}/rows/{ref}/history`'s `{ events }`, each a `historyEvent` from `runtime-agnostic-shared-data-contracts`, oldest first; `postActionRequest` is `{ action: formAction }`; `meResponse` is `GET /me`'s signed-in user `{ userId, login, firstName, lastName, role, title }`, `role` a role key with access in `fin` as text, checked by the chat service, not a list of role names, since the roles are declared in the database schema, which this library cannot import ([ADR 0090](../../../../docs/adrs/records/data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md)); `sessionRequest` is `POST /session`'s `{ code, codeVerifier, redirectUri }`, the PKCE callback the chat service trades for the session cookie (spec 014); `errorBody.error` is `invalid_prompt`, `invalid_input`, `not_found`, `conflict` (the component's action was already taken, `409`), `rate_limit_exceeded`, `daily_limit_reached` (the user's model calls today reached the daily cap, `429`, #164), `internal`, `unauthorized` (no valid session, `401`), `forbidden` (an Auditor's finance write, `403`), or `unavailable` (the sign-in checks cannot run, `503`), with optional `fieldErrors`: each refused field's message descriptor |
| `storable-text.ts` | `storableText(text)`, `storableValue(value)` | text as PostgreSQL can store it: each NUL and each lone surrogate becomes U+FFFD, anything else is kept; `storableValue` does it to every string in a JSON-like value, keys too. `postTurnRequest` refuses a prompt `storableText` would change, and the chat service stores a refused turn's model calls through both (ADR 0093, PR #341 review) |
| `events.ts` | `progressEvent`, `answerEvent`, `errorEvent` | the `POST /turns` stream events: `progress` has only `phase` (`thinking`, `querying_data`, `validating_view`), no tool names or data; `answer` has the `conversation` and an `answered` turn; `error` has the `conversation` and a turn in any other status, since the turn is recorded either way |
| `index.ts` (re-exported from `runtime-agnostic-shared-data-contracts`) | `checkActionRules`, `fieldSchema`, `fieldRefusal`, `formatDefault`, `messageDescriptor`, `todayIn`, `FIELD_MESSAGE_KEYS`, `FIELD_MESSAGES`, `RULE_MESSAGE_KEYS`, `RULE_MESSAGES`, and the types `ActionRule`, `FieldMetadata`, `MessageDescriptor`, `Messages`, `MessageValue` | the checks a Form runs before sending, the same the server runs ([ADR 0069](../../../../docs/adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md)), and the messages of their refusals, so the browser takes them from here |

Spec 012 removed `expense.ts` (`addExpenseValues`, `expenseCategory`, `AMOUNT_PATTERN`, `DESCRIPTION_MAX_LENGTH`):
the form's fields now come from column metadata. #222 removed `EXPENSES_CATALOG_ID`, `expenseHistoryResponse`,
`CATEGORIES_PATH`, `ComponentDataField` and `PLAN_COMPONENT_NEEDS`: the registry replaces the hand lists.

### The catalog registry (#222)

`chatCatalog` has one entry per component chat offers. Each entry holds the component's A2UI properties (`schema`),
what it shows (`shows`), the schema of its own state for a component that has one (`state`), and the line the plan
prompt gives the model (`description`, model-facing English). The contracts, the service's builders and the page's
views all read it; none checks a component name.

This follows A2UI's renderer catalog, which pairs each component schema with its implementation.

| Entry | Shows | Properties |
|---|---|---|
| `Column` | layout: other components | `children` |
| `DataTable` | a result: a rows result, or a summary grouped by at least one column | `title`, `historySource` (the dataset whose rows keep a history, which the page hands back to the history route unread; null for none), `columns` (`key`, `label`, `type`, `role`, `measure`), and bindings `rows`, `totalRows`, `asOf` |
| `Card` | a result: a summary with no groups | `title`, `measures` (`key`, `label`, `type`, `measure`: whatever measures the query asked for), and bindings `values`, `asOf` |
| `Form` | an action: one published action of kind `create` | `title`, `fields` (`key`, `label`, `type`, `constraints`, `values`, and an optional `measure`, the unit a sent amount is formatted in, #243; a Form saved before it had one still reads), `rules`, `timeZone`, the `state` binding, and the `action` it sends |

- **Parts by schema identity:** an entry's bindings, state, children and action are the properties that use the
  shared schemas of `a2ui.ts` (`dataBinding`, `stateBinding`, `childList`, `componentAction`).
  `catalogEntryParts(entry)` finds them by that identity, as A2UI's validators find structural links "by looking for
  these specific schema references", so no code names a property or a component to find them.
- **Derived from the registry:** `catalogComponent` (the union of the entries' schemas), `planComponentName` (every
  entry that is not a layout), what a plan component must name (`planNeedOf`: `resultId` for a result entry, `action`
  for an action entry), `checkPlanAccepts`, the children check, `componentDataPath` (typed to the catalog's binding
  names), `stateDataPath`, and the plan prompt's component lines (`planComponentDescriptions`).
- **Form state:** `formState` is what a Form's state binding holds: `pending` (editable, live answers only),
  `submitted` with the values sent, or `cancelled`. History shows the last two, read-only.
- **Labels are message descriptors:** a column's, field's or measure's `label` is a `messageDescriptor`, which the
  page formats (#239). A column's or field's label is its metadata's `messageKey`, with the domain's registered
  `en-US` text as `defaultMessage` until the browser loads the domains' messages (#352). A measure's label is its
  aggregate's own key (`measureMessageKeys`, one per aggregate: `components.chat.a2ui.measure.sum` and so on), whose
  `column` value is the measured column's own label, a nested descriptor formatted first (`catalogMessages`: "Total
  {column}", "Average {column}", "Minimum {column}", "Maximum {column}", "Count of {column}"; #328). Plan and
  component titles are the model's own words, so they stay plain strings.
- One fixed catalog per surface (`CHAT_CATALOG_ID`), since a surface's catalog id never changes once created.

The columns', fields' and measures' `type`, `role`, `measure`, `constraints` and `values` are those of
`columnMetadata` from `runtime-agnostic-shared-data-contracts`, so they come from a tool result's or a published
action's metadata, not from a list in this library.

### Presentation plan

`presentationPlan` is either `{ outcome: 'answered', title, sectionTitle?, components }` or
`{ outcome: 'refused', title, refusalReason }`. Each component is `{ component, resultId?, action?, title? }`. Its
checks:

- `title`, and a component's own `title`, are 1 to 80 characters.
- An answered plan has 1 to 4 components.
- Each component names what its catalog entry needs (`planNeedOf`): a `resultId` for `DataTable` and `Card`, an
  `action` for `Form`.

`presentationPlanFormat` is the JSON Schema of the same shape without those limits. It is what the chat service sends
as the model's `format`. Amazon Bedrock's structured output refuses length and count limits in a schema, so zod
checks them on the reply instead.

### What each component accepts (ADR 0042)

`checkPlanAccepts(plan, { results, actions })` returns one issue per component that does not fit, and none for a
refusal. It reads each entry's `shows`:

- A result entry: the `resultId` must be one this turn's tool calls produced, of a kind its `accepts` takes, else the
  issue says what it `needs` (for `DataTable`, "a rows result or a grouped summary").
- An action entry: the `action` must be one the datasets publish (`describe_datasets`'s actions, by name) and of a kind
  the entry shows (`create` for `Form`), else "names action '...', which is not offered".

The issues are model-facing English: the plan is retried with them.

### Checks on both sides

A Form checks each field with `fieldSchema` and the action's rules with `checkActionRules` before it sends, and the
server checks the same declarations again; both are re-exported here from `runtime-agnostic-shared-data-contracts`.
The prompt length limit (`PROMPT_MAX_LENGTH`) stays on the server.

Not supported (FR-023): `theme` and `sendDataModel` (the `createSurface` schema accepts both, nothing reads them),
list templates, function calls, and the basic catalog (only the four entries above pass `catalogComponent`).

```ts
import { catalogComponents, checkPlanAccepts, presentationPlan } from 'runtime-agnostic-chat-contracts';

// Fails on an unknown component or property, a repeated id, a missing or second root, or an undefined child
const result = catalogComponents.safeParse(components);

// A plan within its limits, then checked against this turn's results and the published actions
const plan = presentationPlan.parse(JSON.parse(reply));
const issues = checkPlanAccepts(plan, { results, actions });
```

---

## Settings

None.

---

## Tests

```bash
pnpm nx run runtime-agnostic-chat-contracts:lint
pnpm nx run runtime-agnostic-chat-contracts:typecheck
pnpm nx run runtime-agnostic-chat-contracts:typecheck-unit
pnpm nx run runtime-agnostic-chat-contracts:unit
```

Unit tests are in `src/tests/`. Since #222 they run on generated data: results, actions and components drawn from the
contracts' own schemas by `tools-test-isolated/generate`, over a fixed list of seeds, each seed in its test's name, so
the plan checks, the catalog parsing and the registry's parts hold for any data that fits, not for expenses.

The A2UI tests also parse published v0.9.1 examples copied from the A2UI repository
(`src/tests/fixtures/a2ui-v0.9.1/`, Apache 2.0, test use only; source and commit in that folder's README); they are
upstream examples, not domain data.

Contracts (written in spec 011, revised in spec 012):
[`a2ui-catalog.md`](../../../../specs/012-agent-chat-mcp/contracts/a2ui-catalog.md),
[`http-api.md`](../../../../specs/012-agent-chat-mcp/contracts/http-api.md); the plan:
[`answer-plan.md`](../../../../specs/012-agent-chat-mcp/contracts/answer-plan.md).

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: the one above and the
[architecture overview](../../../../docs/competencies.md#architecture-overview-c4-container-level).

- **Decisions:**
  [ADR 0042](../../../../docs/adrs/records/frontend-and-federation/0042-generic-results-and-presentational-table.md)
  (accepts rules) ·
  [ADR 0069](../../../../docs/adrs/records/agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md)
  (action-driven Forms)

### Implemented

- **[Shared validated contracts (zod) across browser and server](../../../../docs/competencies.md#shared-validated-contracts-zod-across-browser-and-server):**
  the zod schemas the chat page and the chat service share. Diagram: the one above.
- **[A2UI messages rendered in chat, streamed over SSE](../../../../docs/competencies.md#a2ui-messages-rendered-in-chat-streamed-over-sse):** its
  contracts: the presentation plan, the catalog's accepts rules, metadata-driven `DataTable` and `Form`, and the
  stream events (spec 012). Diagram: `presentation-plan.ts`, `catalog-accepts.ts` and `events.ts` above.
- **[Conversation history: reopen, refresh stale data, delete, row history](../../../../docs/competencies.md#conversation-history-reopen-refresh-stale-data-delete-row-history):**
  the row history body and the conversation and Refresh bodies the page and the service both check (spec 012, #218);
  since #222 the history body is `rowHistoryResponse`, for any dataset that keeps a history. Diagram: `api.ts` above.
- **[Chat catalog registry](../../../../docs/competencies.md#chat-catalog-registry):** `chatCatalog`, `catalogEntryParts`, and everything derived
  from it (#222). Diagram: `catalog.ts` above.
- **[Generic metadata-driven Form](../../../../docs/competencies.md#generic-metadata-driven-form):**
  - the Form's contract, which also serves [Published actions](../../../../docs/competencies.md#published-actions): an action entry for
    published `create` actions, `formState`, `formAction`, the action rules and time zone on the component,
    `conflict` and descriptor `fieldErrors` (#222). Diagram: `catalog.ts` and `a2ui.ts` above.
  - a sent Form's amounts in the surface currency: the Form's fields carry the column's `measure`, optional so saved
    Forms still read (#243). Diagram: `catalog.ts` above.
- **[User-facing text as message descriptors](../../../../docs/competencies.md#user-facing-text-as-message-descriptors):** labels and refusals as
  message descriptors, and the shared checks re-exported for the page (#222). Diagram: `index.ts` above (the
  re-exports).
- **[Column labels from domain message files](../../../../docs/competencies.md#column-labels-from-domain-message-files):** measure labels as one
  message per aggregate, naming the column's own label as a nested descriptor (`measureMessageKeys`,
  `catalogMessages`, #328). Diagram: `catalog.ts` above.
- **[Generated test data from a contract's own schema](../../../../docs/competencies.md#generated-test-data-from-a-contracts-own-schema)** and
  **[Domain metadata handed in at one composition point](../../../../docs/competencies.md#domain-metadata-handed-in-at-one-composition-point):**
  tests on generated data, and no schema that names a domain (#222). Diagram: the one above (no domain module in it).
- **[Login as a predefined demo user (Amazon Cognito)](../../../../docs/competencies.md#login-as-a-predefined-demo-user-amazon-cognito):** the
  sign-in bodies (`meResponse`, `sessionRequest`, and the `unauthorized`, `forbidden` and `unavailable` codes), spec
  014 (#270); since #271 `meResponse` has `firstName` and `lastName` in place of `displayName`, and `role` is text,
  not a closed list of role names. Diagram: `api.ts` above.
- **[Model cost cap for the live demo](../../../../docs/competencies.md#model-cost-cap-for-the-live-demo):** the `daily_limit_reached` code, the
  chat service's refusal at the daily model-call cap (#164); since the PR #341 review a prompt must be storable text,
  and `storableText` and `storableValue` let the chat service keep a refused turn's model calls, so every call counts.
  Diagram: `api.ts` and `storable-text.ts` above.

### Planned

- **[Internationalization](../../../../docs/competencies.md#internationalization):** locales and formatjs over the descriptors (#239, #352).
  Diagram: `index.ts` above.

---

## Terms

- **Catalog registry & schema identity:** the registry mapping each A2UI catalog component name to its entry, and
  identifying data-bound properties by their exact schema object (`dataBinding`) rather than by property name.
- **Binding & state binding:** a `{ path }` JSON Pointer referencing the surface's data model; a state binding points
  at mutable component state recorded as a turn event.
- **Nested descriptor:** a message descriptor passed as a parameter value inside another descriptor (such as a column
  label inside "Total {column}") and formatted recursively.

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and
[agent chat architecture](../../../../docs/architecture/agent-chat.md#terms).
