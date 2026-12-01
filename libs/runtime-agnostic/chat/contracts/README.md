# runtime-agnostic-chat-contracts

The shapes the chat page and the chat service share, as zod schemas with inferred types (spec 011, reworked in spec
012): A2UI v0.9.1 messages, chat's catalog registry (which components chat offers and what each shows), the
presentation plan the model answers with, the HTTP API bodies, and the `POST /turns` stream events. Both sides
validate with the same schema. It runs in the browser and in Node (`type:contracts`, `runtime:agnostic`); its
dependencies are `zod` and `runtime-agnostic-shared-data-contracts` (column and action metadata, tool results,
history events, message descriptors), whose field and rule checks it re-exports for the page. It names no domain:
since #222 no schema here mentions a dataset, an action or a table by name. `platform-chat-app` and `chat-page` both
depend on it.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/25f0e50f-d02b-423e-b5ca-e5520f63475c/version/v0.1/edit)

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

## Exports

Each object or union schema `x` has its type `X` (e.g. `turnView` and `TurnView`; `jsonPointer` is `string` and `catalogComponents` is `CatalogComponent[]`).

| File | Exports | Purpose |
|---|---|---|
| `a2ui.ts` | `A2UI_VERSION` (`'v0.9.1'`), `a2uiServerMessage`, `a2uiAction`, `a2uiClientMessage`, `formAction`, `jsonPointer`, `componentId`, `dataBinding`, `stateBinding`, `childList`, `componentAction` | A2UI server messages (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`), each a strict object with exactly one message key; `version` accepts `v0.9` and `v0.9.1`; the client's action and its envelope as A2UI publishes them, and `formAction`, the same action with `kind` (`submit` or `cancel`) as `POST /actions` takes it. The shared structural schemas every catalog entry uses: a `{ path }` binding to the data model, a binding to the component's own state, a layout's children, and the action a component sends |
| `catalog.ts` | `chatCatalog`, `CatalogEntry`, `CatalogShows`, `CatalogName`, `CHAT_CATALOG_ID`, `ROOT_COMPONENT_ID`, `CURRENCY_PATH`, `catalogComponent`, `catalogComponents`, `catalogEntryParts`, `partsOf`, `isCatalogName`, `isShowing`, `childrenOf`, `bindingOf`, `stateBindingOf`, `actionOf`, `stateSchemaOf`, `planComponentName`, `planNeedOf`, `planComponentDescriptions`, `componentDataPath`, `stateDataPath`, `formState`, `catalogMessageKeys`, `catalogMessages`, `measureMessageKeys` | chat's catalog registry (`urn:jrb-capstone:a2ui:catalog:chat:v1`), see below; a component list is valid only with unique ids, exactly one `root`, and every child an entry's children part names defined; data paths `/components/<id>/<binding>` and `/currency` |
| `presentation-plan.ts` | `presentationPlan`, `presentationPlanFormat`, `PlanComponent`, `PresentationPlan`, `PLAN_TITLE_MAX_LENGTH` (80), `PLAN_MAX_COMPONENTS` (4) | the model's answer in a turn's second phase (see below) |
| `catalog-accepts.ts` | `checkPlanAccepts(plan, context)`, `PlanAcceptsContext` | what each component accepts, from what its entry shows (see below) |
| `api.ts` | `conversationSummary`, `turnStatus`, `turnView`, `postTurnRequest`, `postTurnResponse`, `listConversationsResponse`, `getConversationResponse`, `refreshTurnResponse`, `rowHistoryResponse`, `postActionRequest`, `postActionResponse`, `meResponse`, `sessionRequest`, `errorBody`, `DEFAULT_PROMPT_MAX_LENGTH` | HTTP API bodies; `postTurnRequest`'s prompt is non-blank storable text (no NUL, no lone surrogate), so the chat service stores it as sent; `turnStatus` is `answered`, `failed`, `timed_out`, `refused`, or `aborted`; `turnView.stale` is true when the data changed after `asOf`; `rowHistoryResponse` is `GET /datasets/{historySource}/rows/{ref}/history`'s `{ events }`, each a `historyEvent` from `runtime-agnostic-shared-data-contracts`, oldest first; `postActionRequest` is `{ action: formAction }`; `meResponse` is `GET /me`'s signed-in user `{ userId, login, firstName, lastName, role, title }`, `role` a role key with access in `fin` as text, checked by the chat service, not a list of role names, since the roles are declared in the database schema, which this library cannot import ([ADR 0090](../../../../docs/adr/0090-roles-declared-in-the-schema-dsl.md)); `sessionRequest` is `POST /session`'s `{ code, codeVerifier, redirectUri }`, the PKCE callback the chat service trades for the session cookie (spec 014); `errorBody.error` is `invalid_prompt`, `invalid_input`, `not_found`, `conflict` (the component's action was already taken, `409`), `rate_limit_exceeded`, `daily_limit_reached` (the user's model calls today reached the daily cap, `429`, #164), `internal`, `unauthorized` (no valid session, `401`), `forbidden` (an Auditor's finance write, `403`), or `unavailable` (the sign-in checks cannot run, `503`), with optional `fieldErrors`: each refused field's message descriptor |
| `storable-text.ts` | `storableText(text)`, `storableValue(value)` | text as PostgreSQL can store it: each NUL and each lone surrogate becomes U+FFFD, anything else is kept; `storableValue` does it to every string in a JSON-like value, keys too. `postTurnRequest` refuses a prompt `storableText` would change, and the chat service stores a refused turn's model calls through both (ADR 0093, PR #341 review) |
| `events.ts` | `progressEvent`, `answerEvent`, `errorEvent` | the `POST /turns` stream events: `progress` has only `phase` (`thinking`, `querying_data`, `validating_view`), no tool names or data; `answer` has the `conversation` and an `answered` turn; `error` has the `conversation` and a turn in any other status, since the turn is recorded either way |
| `index.ts` (re-exported from `runtime-agnostic-shared-data-contracts`) | `checkActionRules`, `fieldSchema`, `fieldRefusal`, `formatDefault`, `messageDescriptor`, `todayIn`, `fieldMessageKeys`, `fieldMessages`, `ruleMessageKeys`, `ruleMessages`, and the types `ActionRule`, `FieldMetadata`, `MessageDescriptor`, `Messages`, `MessageValue` | the checks a Form runs before sending, the same the server runs ([ADR 0069](../../../../docs/adr/0069-action-driven-forms-and-turn-events.md)), and the messages of their refusals, so the browser takes them from here |

Spec 012 removed `expense.ts` (`addExpenseValues`, `expenseCategory`, `AMOUNT_PATTERN`, `DESCRIPTION_MAX_LENGTH`):
the form's fields now come from column metadata. #222 removed `EXPENSES_CATALOG_ID`, `expenseHistoryResponse`,
`CATEGORIES_PATH`, `ComponentDataField` and `PLAN_COMPONENT_NEEDS`: the registry replaces the hand lists.

### The catalog registry (#222)

`chatCatalog` has one entry per component chat offers. Each entry holds the component's A2UI properties (`schema`),
what it shows (`shows`), the schema of its own state for a component that has one (`state`), and the line the plan
prompt gives the model (`description`, model-facing English). The contracts, the service's builders and the page's
views all read it; none checks a component name. This follows A2UI's renderer catalog, which pairs each component
schema with its implementation.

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

## Settings

None.

## Tests

```bash
pnpm nx run runtime-agnostic-chat-contracts:lint
pnpm nx run runtime-agnostic-chat-contracts:typecheck
pnpm nx run runtime-agnostic-chat-contracts:typecheck-unit
pnpm nx run runtime-agnostic-chat-contracts:unit
```

Unit tests are in `src/tests/`. Since #222 they run on generated data: results, actions and components drawn from the
contracts' own schemas by `tools-test-isolated/generate`, over a fixed list of seeds, each seed in its test's name, so
the plan checks, the catalog parsing and the registry's parts hold for any data that fits, not for expenses. The A2UI
tests also parse published v0.9.1 examples copied from the A2UI repository (`src/tests/fixtures/a2ui-v0.9.1/`, Apache
2.0, test use only; source and commit in that folder's README); they are upstream examples, not domain data.

Contracts (written in spec 011, revised in spec 012):
[`a2ui-catalog.md`](../../../../specs/012-agent-chat-mcp/contracts/a2ui-catalog.md),
[`http-api.md`](../../../../specs/012-agent-chat-mcp/contracts/http-api.md); the plan:
[`answer-plan.md`](../../../../specs/012-agent-chat-mcp/contracts/answer-plan.md).

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md); diagrams: the one above and the overview in that
file; decisions: [ADR 0042](../../../../docs/adr/0042-generic-results-and-presentational-table.md) (accepts rules),
[ADR 0069](../../../../docs/adr/0069-action-driven-forms-and-turn-events.md) (action-driven Forms).

- Implemented:
  - Shared validated contracts (zod) across browser and server: Built. Diagram: the one above. Row: the same name in
    [3. Backend and API](../../../../docs/competencies.md#3-backend-and-api).
  - The presentation plan, the catalog's accepts rules, metadata-driven `DataTable` and `Form`, and the stream
    events (spec 012 Phase 2, T008): the contracts part of "A2UI messages rendered in chat, streamed over SSE" (12-1).
    Diagram: `presentation-plan.ts`, `catalog-accepts.ts` and `events.ts` above. Row: the same in
    [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - The row history body and the conversation and Refresh bodies the page and the service both check: the contracts
    part of "Conversation history" (Built, spec 012 Phase 5, #218); since #222 the history body is
    `rowHistoryResponse`, for any dataset that keeps a history. Diagram: `api.ts` above. Row: "Conversation history:
    reopen a conversation from its URL, ..." in [11. AI systems](../../../../docs/competencies.md#11-ai-systems).
  - The chat catalog registry (`chatCatalog`, `catalogEntryParts`, and everything derived from it): Built (#222).
    Diagram: `catalog.ts` above. Row: "Chat catalog registry" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - The Form's contract: an action entry for published `create` actions, `formState`, `formAction`, the action rules
    and time zone on the component, `conflict` and descriptor `fieldErrors`: Built (#222). Diagram: `catalog.ts` and
    `a2ui.ts` above. Rows: "Generic metadata-driven Form" in [2. Frontend](../../../../docs/competencies.md#2-frontend);
    "Published actions" in [4. Data](../../../../docs/competencies.md#4-data).
  - Labels and refusals as message descriptors, and the shared checks re-exported for the page: Built (#222).
    Diagram: `index.ts` above (the re-exports). Row: "User-facing text as message descriptors" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - Measure labels as one message per aggregate, naming the column's own label as a nested descriptor
    (`measureMessageKeys`, `catalogMessages`): Built (#328 part 1). Diagram: `catalog.ts` above. Row: "Column labels
    from domain message files" in [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - A sent Form's amounts in the surface currency: the Form's fields carry the column's `measure`, optional so saved
    Forms still read: the contracts part is Built (#243). Diagram: `catalog.ts` above. Row: "Generic metadata-driven
    Form" in [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - Tests on generated data, and no schema that names a domain: Built (#222). Diagram: the one above (no domain
    module in it). Rows: "Generated test data from a contract's own schema" in
    [10. Testing](../../../../docs/competencies.md#10-testing); "Domain metadata handed in at one composition point"
    in [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture).
  - The sign-in bodies (`meResponse`, `sessionRequest`, and the `unauthorized`, `forbidden` and `unavailable` codes):
    the contracts part of "Login as a predefined demo user (Amazon Cognito)", spec 014 Phase 1 (#270); since Phase 2
    (#271) `meResponse` has `firstName` and `lastName` in place of `displayName`, and `role` is text, not a closed
    list of role names. The login itself is 12-1. Diagram: `api.ts` above. Row: the same name in
    [8. Security](../../../../docs/competencies.md#8-security).
  - The `daily_limit_reached` code, the chat service's refusal at the daily model-call cap: Built (#164); since the
    PR #341 review a prompt must be storable text, and `storableText` and `storableValue` let the chat service keep a
    refused turn's model calls, so every call counts. Diagram: `api.ts` and `storable-text.ts` above. Row: "Model cost
    cap for the public demo" in
    [9. Performance and cost](../../../../docs/competencies.md#9-performance-and-cost).
- Planned:
  - Locales and formatjs over the descriptors: Later, #239 and #352. Diagram: `index.ts` above. Row:
    "Internationalization" in [2. Frontend](../../../../docs/competencies.md#2-frontend).

## Terms

- **zod:** the TypeScript library the schemas are written in; each schema also gives its type.
- **A2UI:** the format in which the model describes UI for the chat page to render. **Surface:** one area of the page
  a turn's messages fill. **Catalog:** the list of components a surface may use.
- **JSON Pointer:** a path into a JSON document, such as `/components/table/rows`.
- **JSON Schema:** a standard JSON description of what a JSON value may hold.
- **Presentation plan:** the model's description of which components show the answer, checked before any UI is
  built.
- **Structured output:** a model provider's mode that makes the reply follow a given JSON Schema.
- **Column metadata:** the description of a dataset's column (type, role, constraints) that the data tools return.
- **SSE (server-sent events):** the server streams a reply in pieces over one response.
- **URN:** a name in `urn:` form that is not a web address.
- **Stale (answer), Refresh, change event:** see [docs/glossary.md](../../../../docs/glossary.md); a history event is
  one change event of a record.
- **Catalog registry, schema identity:** the registry is the lookup from each catalog component's name to its entry;
  schema identity means finding a property by the very schema object it uses (`dataBinding`), not by its name.
- **Binding, state binding:** a property whose value is `{ path }`, a JSON Pointer into the surface's data model; a
  state binding points at the component's own state, which the user changes and the server records.
- **Published action, action metadata, action rule, form state, message descriptor, generated fixture:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **Layout component:** a component that shows other components (`Column`), through its children.
- **Cognito, PKCE (code verifier), redirect URI:** see [docs/glossary.md](../../../../docs/glossary.md); the session
  cookie is the one the chat service sets after it trades the sign-in code.
- **Role key, role access:** see [docs/glossary.md](../../../../docs/glossary.md) (Data).
- **NUL, lone surrogate, storable text:** see [docs/glossary.md](../../../../docs/glossary.md); in short, the two
  characters PostgreSQL cannot store, and text without them.
- **Message key, nested descriptor:** a message key is the stable id of one user-facing text
  (`components.chat.a2ui.measure.sum`); a nested descriptor is a descriptor given as another's value, formatted first,
  as the column in "Total {column}".
- **Aggregate:** the function a measure applies to a column: sum, average, minimum, maximum or count.
