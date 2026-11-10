> **Draft carried from spec 011, 2026-10-30 (#90).** Unchanged from spec 011's contract; revised when spec 012 starts
> (research R14–R20 replace the answer plan with MCP tools and a presentation plan).

# Contract: A2UI messages and the expenses catalog

A2UI **v0.9.1** ([research.md](../research.md) R1). Defined in `runtime-agnostic-chat-contracts` as zod schemas
with inferred types. The platform app builds these messages from a validated answer plan; the page validates every
message it receives and renders only catalog components.

## Server → client messages (subset used)

Each message has `"version": "v0.9.1"` and exactly one of:

| Message | Fields we send |
|---|---|
| `createSurface` | `surfaceId` (the turn id), `catalogId: "urn:jrb-capstone:a2ui:catalog:expenses:v1"` |
| `updateComponents` | `surfaceId`, `components` (flat list; one has id `root`) |
| `updateDataModel` | `surfaceId`, `path` (JSON Pointer), `value` |
| `deleteSurface` | `surfaceId` (not sent in this spec; accepted by the renderer) |

An answer is, in order: `createSurface`, `updateComponents`, then one `updateDataModel` per data path. Not supported
(listed in the library README, FR-023): `theme`, `sendDataModel`, list templates, function calls, the basic catalog.

## Client → server action

```json
{ "name": "addExpense", "surfaceId": "<turn id>", "sourceComponentId": "form-1",
  "timestamp": "2026-10-28T12:00:00Z",
  "context": { "spentOn": "2026-10-27", "description": "Lunch", "category": "food", "amount": "12.50" } }
```

The only action name in this spec is `addExpense`. Its result is `updateDataModel` messages for every path in the
surface that changed (the table rows and the card totals), so the components update together (FR-005).

## Catalog `urn:jrb-capstone:a2ui:catalog:expenses:v1`

| Component | Properties | Rendered with |
|---|---|---|
| `Column` | `children: string[]` | layout element in `chat-page` |
| `Card` | `title: string`, `count: { path }`, `total: { path }`, `asOf: { path }` | `design-system` `Card` |
| `DataTable` | `title: string`, `columns: { key, label, kind: 'date' \| 'text' \| 'money' \| 'count' }[]`, `rows: { path }`, `totalRows: { path }` | `design-system` `Table`; empty rows show the empty state |
| `Form` | `title: string`, `fields: { key, label, kind: 'date' \| 'text' \| 'money' \| 'category' }[]`, `categories: { path }`, `action: { event: { name: 'addExpense' } }` | `design-system` `Form`, `TextField` (date, text), `NumberField` (money), `Select` (category) |

Data paths are fixed per component: `/components/<id>/rows`, `/components/<id>/totalRows`, `/components/<id>/count`,
`/components/<id>/total`, `/components/<id>/asOf`, plus `/categories` and `/currency` (the ISO 4217 code from the
`CURRENCY` setting, used to format every amount in the surface). A component type or property outside this table
fails validation and the answer is not rendered (FR-004).
