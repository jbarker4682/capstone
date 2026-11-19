# Contract: A2UI messages and chat's metadata-driven catalog

A2UI **v0.9.1**. Defined in `runtime-agnostic-chat-contracts` as Zod schemas with inferred types. `platform-chat-app` builds these messages generically from a validated presentation plan, MCP tool results and the published actions its composition point hands in; `chat-page` validates every message it receives and renders only catalog components (`FR-004`, `FR-022`, `FR-023`). The catalog registry and the message descriptors are recorded in `ADR 0074`.

## Terms

- **A2UI, catalog (A2UI), surface (A2UI), action (A2UI), JSON Pointer, SSE, MCP, client mode, change table:** see [docs/glossary.md](../../../docs/glossary.md).
- **Zod:** the schema library the messages and components are defined in.
- **Catalog registry (`chatCatalog`):** the lookup from a component name to its entry, in `libs/runtime-agnostic/chat/contracts/src/catalog.ts`; the service's builders and the page's views are keyed by the same names, so no layer branches on a component name.
- **Catalog entry:** one component's A2UI properties as a schema, what it shows (`shows`), the schema of its state if it has one, and the line the plan prompt tells the model about it.
- **Shows:** what a component displays: other components (`layout`), one tool result of a kind it accepts (`result`), or one published action of a kind it shows (`action`).
- **Binding:** a property whose value is `{ path }`, a JSON Pointer into the surface's data model.
- **Structural part:** a binding, a state binding, a children list, or an action; each is found by which shared schema it uses (`a2ui.ts`), not by its name.
- **Published action:** an action a dataset declares for users (`DatasetMetadata.actions`, kind `create`), with its dataset and columns; a `system-create` action is never published (`ADR 0070`).
- **Composition point:** `apps/platform/chat/app/src/cli.ts`, the one chat-service module that names a domain; it hands the routes the datasets and their published actions.
- **Message descriptor:** user-facing text as data: a message key (`id`), optional `values`, and, for labels made from a schema only, `defaultMessage` (its `en-US` text); the page turns it into words (`#239`).
- **Value set:** the fixed list of values a column or field takes (`values`), or null for an open set.
- **URN:** a name in the form `urn:<namespace>:<name>` that identifies something without being a web address.
- **View-only Form:** a Form shown read-only after the user acted on it.

## Server → client messages (subset used)

Each message has `"version": "v0.9.1"` and exactly one of:

| Message | Fields sent |
|---|---|
| `createSurface` | `surfaceId` (the turn id), `catalogId: "urn:jrb-capstone:a2ui:catalog:chat:v1"` (`CHAT_CATALOG_ID`) |
| `updateComponents` | `surfaceId`, `components` (flat list; one has id `root`) |
| `updateDataModel` | `surfaceId`, `path` (JSON Pointer), `value` |
| `deleteSurface` | `surfaceId` (accepted by the renderer) |

Not supported (listed in library README, `FR-023`): `theme`, `sendDataModel`, list templates, function calls, and the basic catalog.

A component's bound data lives at `/components/<id>/<binding>`; the currency every amount is formatted with lives at `/currency`.

## Client → server action

Submit and cancel payloads (`A2uiAction`) both carry the action name:

```json
{
  "name": "addExpense",
  "kind": "submit",
  "surfaceId": "<turn id>",
  "sourceComponentId": "c1",
  "timestamp": "2026-11-13T12:00:00Z",
  "context": { "spentOn": "2026-11-12", "description": "Lunch", "categoryId": "Food", "amount": "12.50" }
}
```

For `cancel`, `"kind": "cancel"` and `"context": {}` (preserving `"name"` so `chat.turn_events` records `action_name` even when the `Form` is omitted from `chat.turns.messages`). Validation uses schema-derived field constraints and action-level programmatic rules (`ADR 0069`, removing legacy `addExpenseValues`). The action must be one of the published actions the composition point hands in. `POST /actions` derives each plan component's server ID by its position in `turns.presentation_plan.components` (`c1`, `c2`, ...) and rejects (`400`/`404`) any `sourceComponentId` or `name` that does not match a component in that turn's plan whose entry shows that action's kind and names that action. Its result records a `chat.turn_events` `submitted` snapshot (or `cancelled` on cancel) and returns `updateDataModel` messages for the Form's `state` path plus every sibling path in the surface that changed (`DataTable` rows and `Card` values, `FR-005`).

`FormState` at `Form.state.path` (`/components/<id>/state`): `{ status: 'pending' } | { status: 'submitted', values: Record<string, string | number> } | { status: 'cancelled' }`. Interactive `Form` components are sent on the live SSE stream only. On `GET /conversations/:id` and `POST /turns/:id/refresh`, `platform-chat-app` drops every live component and puts back each one the user acted on as a view-only Form at its place in the plan, with the state its `chat.turn_events` row left (`submitted` with its values, or `cancelled`); a Form the user never acted on is left out. Empty `Column` shells are omitted when a Form-only turn has no `turn_events` row yet, and `chat-page` renders an `answered` turn with `messages: []` as prompt-only with no error alert.

## Catalog `urn:jrb-capstone:a2ui:catalog:chat:v1` & `accepts` rules (`ADR 0042`, `ADR 0074`)

The entries as `chatCatalog` declares them. A plan names every entry that is not a layout; an entry that shows a result needs a `resultId`, and one that shows an action needs an `action`.

| Component | Shows | Properties | Rendered with |
|---|---|---|---|
| `Column` | layout: other components, through its children | `children: string[]` (one or more component ids) | layout element in `chat-page` |
| `DataTable` | result: `kind: 'rows'`, or `kind: 'summary'` with groups | `title: string`; `historySource: string \| null`; `columns: { key, label, type, role, measure }[]` (one or more, from `ToolResult.columns` metadata, `T017`; a grouped summary's group columns, then one column per measure); bindings `rows`, `totalRows`, `asOf` | `design-system` `Table` (presentational, client mode up to `TABLE_ROW_LIMIT`); row history details when `historySource` is not null and every row carries its `ref` |
| `Card` | result: `kind: 'summary'` without groups | `title: string`; `measures: { key, label, type, measure }[]` (one or more: every measure the summary query asked for, keyed `<fn>_<column>`; a `count` is an integer with no unit, any other measure takes its column's type and unit); bindings `values` (each measure's value by `key`, null when the query has no row) and `asOf` | `design-system` `Card` |
| `Form` | action: a published action of kind `create` | `title: string`; `fields: { key, label, type, constraints, values }[]` (one or more: the action's columns in `fieldKeys` order, each field's constraints fitting its type); `rules` (the action's rules, such as `maxDate: 'today'`); `timeZone: string` (owner `TIME_ZONE`); `state` (its state binding, holding a `FormState`); `action: { event: { name } }` | generic `FormView` (`design-system` `Form`, `TextField`, `NumberField`, `Select`; default `"Submit"` / `"Cancel"` labels with override props) |

- **`historySource`:** an opaque id, set only for a rows result of a dataset whose metadata has `history: true` (the table has a change table), else null. The page hands it back to `GET /datasets/{historySource}/rows/{ref}/history` without reading it.
- **Labels are message descriptors:** a column's or a field's `label` is `{ id: 'data.<dataset>.<column>', defaultMessage }`, the default made from the column key; a measure's `label` is `{ id: 'components.chat.a2ui.measure', values: { fn, column } }` (`en-US`: `{fn} of {column}`). Titles are written by the model and stay plain strings.
- **Value sets:** a field's `values` is null for an open set, or a list of one or more values, each non-empty and listed once (`columnMetadata.values`), since `FormView` uses each value as a choice's id.
- **Structural parts:** `catalogEntryParts` finds each entry's bindings, state binding, children and action by the shared schemas `dataBinding`, `stateBinding`, `childList` and `componentAction`. The surface check follows every entry's children part, and a component with a state binding is live: only the live answer shows it editable.
