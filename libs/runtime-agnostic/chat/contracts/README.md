# runtime-agnostic-chat-contracts

The shapes the chat page and the chat service share, as zod schemas with inferred types (spec 011): A2UI v0.9.1
messages, the expenses catalog, the HTTP API bodies, and the add-expense form values. Both sides validate with the same
schema. It runs in the browser and in Node (`type:contracts`, `runtime:agnostic`); `zod` is its only dependency.
`platform-chat-app` uses `ErrorBody` (`src/api/body.ts`); `chat-page` lists it as a dependency. The catalog and the
add-expense values are reworked in spec 012.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/ffa512e8-402c-428a-a06d-b5115cf1525b/diagrams/25f0e50f-d02b-423e-b5ca-e5520f63475c/version/v0.1/edit)

```mermaid
flowchart LR
  a2ui["a2ui.ts<br/>(a2uiServerMessage, a2uiAction, jsonPointer, dataBinding)"]
  catalog["catalog.ts<br/>(catalogComponent, catalogComponents, data paths)"]
  api["api.ts<br/>(turnView, postTurnRequest, errorBody, ...)"]
  expense["expense.ts<br/>(addExpenseValues, expenseCategory)"]
  index["index.ts"]
  a2ui -->|"dataBinding"| catalog
  a2ui -->|"a2uiServerMessage, a2uiAction"| api
  a2ui --> index
  catalog --> index
  api --> index
  expense --> index
  index --> service(["platform-chat-app"])
  index --> page(["chat-page"])
```

## Exports

Each object or union schema `x` has its type `X` (e.g. `turnView` and `TurnView`; `jsonPointer` is `string` and `catalogComponents` is `CatalogComponent[]`).

| File | Exports | Purpose |
|---|---|---|
| `a2ui.ts` | `A2UI_VERSION` (`'v0.9.1'`), `a2uiServerMessage`, `a2uiAction`, `a2uiClientMessage`, `jsonPointer`, `dataBinding` | A2UI server messages (`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`), each a strict object with exactly one message key; `version` accepts `v0.9` and `v0.9.1`; the client's action and its envelope; JSON Pointer paths and `{ path }` bindings |
| `catalog.ts` | `EXPENSES_CATALOG_ID`, `ROOT_COMPONENT_ID`, `catalogComponent`, `catalogComponents`, `componentDataPath`, `CATEGORIES_PATH`, `CURRENCY_PATH`, `ComponentDataField` | the expenses catalog (`urn:jrb-capstone:a2ui:catalog:expenses:v1`): `Column`, `Card`, `DataTable`, `Form`; a component list is valid only with unique ids, exactly one `root`, and every `Column` child defined; data paths `/components/<id>/<field>`, `/categories`, `/currency` |
| `api.ts` | `conversationSummary`, `turnStatus`, `turnView`, `postTurnRequest`, `postTurnResponse`, `listConversationsResponse`, `getConversationResponse`, `refreshTurnResponse`, `postActionRequest`, `postActionResponse`, `errorBody` | HTTP API bodies; `turnStatus` is `answered`, `failed`, or `timed_out`; `errorBody.error` is `invalid_prompt`, `invalid_input`, `not_found`, or `internal`, with optional `fieldErrors` |
| `expense.ts` | `addExpenseValues`, `expenseCategory`, `AMOUNT_PATTERN`, `DESCRIPTION_MAX_LENGTH` | add-expense form values: `spentOn` ISO date; `description` 1 to 200 characters after trimming; `category` one of `food`, `transport`, `housing`, `utilities`, `entertainment`, `health`, `other`; `amount` a decimal string with at most 10 whole digits and 2 decimals, greater than zero |

Checks that need the server stay on the server: the prompt length limit (`PROMPT_MAX_LENGTH`) and "not after today"
for `spentOn`.

Not supported (FR-023): `theme` and `sendDataModel` (the `createSurface` schema accepts both, nothing reads them),
list templates, function calls, and the basic catalog (only the four components above pass `catalogComponent`).

```ts
import { catalogComponents } from 'runtime-agnostic-chat-contracts';

// Fails on an unknown component or property, a repeated id, a missing or second root, or an undefined child
const result = catalogComponents.safeParse(components);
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

Unit tests are in `src/tests/`. The A2UI tests also parse published v0.9.1 examples copied from the A2UI repository
(`src/tests/fixtures/a2ui-v0.9.1/`, Apache 2.0, test use only; source and commit in that folder's README).

Contracts (written in spec 011, kept as spec 012 drafts):
[`a2ui-catalog.md`](../../../../specs/012-agent-chat-mcp/contracts/a2ui-catalog.md),
[`http-api.md`](../../../../specs/012-agent-chat-mcp/contracts/http-api.md).
