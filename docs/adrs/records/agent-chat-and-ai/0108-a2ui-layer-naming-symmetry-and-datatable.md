# 0108. A2UI names matched across three layers, direction and constant naming, and DataTable with Column

- Status: Accepted
- Date: 2026-12-16
- Source: Batch G (#19, Wave 2, owner, 2026-12-15 and 2026-12-16); amends
  [ADR 0074](0074-chat-catalog-registry-and-message-descriptors.md) and
  [ADR 0042](../frontend-and-federation/0042-generic-results-and-presentational-table.md)

## Context

- **One component, three names:** an A2UI component passes through three layers, each with its own name for it:
  - the design system's React primitive (`libs/design-system`)
  - the wire contract the chat service sends (`runtime-agnostic-chat-contracts`)
  - the view in `chat-page` that maps one onto the other (`libs/web/pages/chat`)

  The table was `Table`, a `DataTable` registry entry typed `CatalogComponentOf<'DataTable'>`, and `DataTableView`.
  The column layout had no design-system primitive at all.
- **"Catalog" meant three things:** in [ADR 0074](0074-chat-catalog-registry-and-message-descriptors.md) the word
  named:
  - the registry, `chatCatalog`
  - its entries, `CatalogEntry`
  - a parsed component, `CatalogComponent`

  A2UI itself uses "catalog" only for the catalog id a surface declares (`CHAT_CATALOG_ID`).
- **Naming habits did not match:** the runtime-agnostic libraries mixed camelCase and ALL_CAPS for read-only
  constants, such as `catalogMessages` next to `FIELD_MESSAGES`. Their types carried no sign of which way the data
  travels.
- **One files layout:** Wave 2 moved each runtime-agnostic library to one files layout by role: `constants.ts`,
  `types.ts`, `zod-schemas/`, and `functions/` with one exported function per file. This record names the rules the
  renames follow.

## Decision

1. **A2UI names match across the three layers.** Each A2UI component has one base name, used in each layer as
   follows:

   | Layer | Project | Naming | Table | Column |
   |---|---|---|---|---|
   | Design-system primitive | `design-system` | the base name; domain-blind, no A2UI in it | `DataTable` | `Column` |
   | Wire contract | `runtime-agnostic-chat-contracts` | `A2UI<Base>Response`, in the union `A2UIResponse`, registered in `A2UI_REGISTRY` | `A2UIDataTableResponse` | `A2UIColumnResponse` |
   | View | `chat-page` | `A2UI<Base>View`, in `components/views/A2UI<Base>View.tsx` | `A2UIDataTableView` | `A2UIColumnView` |

   `Card` and `Form` follow the same pattern: `Card` / `A2UICardResponse` / `A2UICardView` and `Form` /
   `A2UIFormResponse` / `A2UIFormView`. "Catalog" is kept only for A2UI's catalog id (`CHAT_CATALOG_ID`).
2. **Direction in the name.**
   - `Payload` or `Request` names data sent to the back end: `tracePayload`, `PostTurnRequest`,
     `PostActionRequest`.
   - `Response` or `Result` names data the back end returns: `A2UI*Response`, `MeResponse`, `ToolResult`.
3. **Domain-meaningful names.** A name says what the thing is in the domain, not its kind of code:
   - no Hungarian-style prefixes or suffixes
   - no `Entry`, `Parts` or `Shows`, where `A2UIMetadata`, `A2UIBindings` or `A2UIDisplayRole` say what is meant
   - a function's name says what it returns or checks (`bindingsFor`, `displaysAs`, `isA2UIName`)
4. **ALL_CAPS for read-only constants.** Exported read-only constants, registries and message maps are ALL_CAPS:
   `A2UI_REGISTRY`, `A2UI_MESSAGES`, `PRESENTATION_PLAN_FORMAT`. Zod schema values stay camelCase (`a2uiResponse`,
   `columnMetadata`), so each pairs with its inferred PascalCase type (`A2UIResponse`, `ColumnMetadata`).
5. **`Table` becomes `DataTable`, and `Column` is added to the design system.**
   - `Table` and its types become `DataTable`, `DataTableColumn`, `DataTablePage`, `DataTableProps`, `DataTableRow` and
     `DataTableSort`.
   - Its style sheet becomes `DATA_TABLE_CSS` (style id `data-table`), and its CSS classes `.ds-data-table*`. It stays
     presentational, as ADR 0042 decided.
   - `Column` is a vertical flex layout with a required `gap` space token. It is a separate component from `Stack`,
     which stays, so the design-system name matches `A2UIColumnResponse` and `A2UIColumnView`.
6. **Wave 2 rename map.**
   - **`runtime-agnostic-shared-data-contracts`:**
     - `fieldMessageKeys`, `fieldMessages` → `FIELD_MESSAGE_KEYS`, `FIELD_MESSAGES`
     - `ruleMessageKeys`, `ruleMessages` → `RULE_MESSAGE_KEYS`, `RULE_MESSAGES`
   - **`runtime-agnostic-chat-contracts`:**

     | Before | After |
     |---|---|
     | `chatCatalog` | `A2UI_REGISTRY` |
     | `CatalogEntry`, `CatalogShows`, `CatalogEntryParts` | `A2UIMetadata`, `A2UIDisplayRole`, `A2UIBindings` |
     | `catalogComponent`, `catalogComponents` | `a2uiResponse`, `a2uiResponses` |
     | `CatalogComponent`, `CatalogComponentOf<'Name'>` | `A2UIResponse`, `A2UIResponseOf<'Name'>`, plus `A2UIColumnResponse`, `A2UIDataTableResponse`, `A2UICardResponse`, `A2UIFormResponse` |
     | `CatalogName`, `CatalogNameShowing`, `CatalogBindingName` | `A2UIName`, `A2UINameForRole`, `A2UIBindingName` |
     | `catalogEntryParts`, `partsOf`, `isCatalogName`, `isShowing` | `extractA2UIBindings`, `bindingsFor`, `isA2UIName`, `displaysAs` |
     | `catalogMessageKeys`, `catalogMessages`, `measureMessageKeys` | `A2UI_MESSAGE_KEYS`, `A2UI_MESSAGES`, `MEASURE_MESSAGE_KEYS` |
     | `presentationPlanFormat` | `PRESENTATION_PLAN_FORMAT` |
     | `A2uiAction`, `A2uiClientMessage`, `A2uiServerMessage` | `A2UIAction`, `A2UIClientMessage`, `A2UIServerMessage` |

   - **`chat-page` views:** `CardView`, `DataTableView` and `FormView` → `A2UICardView`, `A2UIDataTableView` and
     `A2UIFormView`, plus the new `A2UIColumnView`.
   - **`design-system`:** as item 5.
   - **AI libraries:** the `platform-shared-service-providers` renames are in
     [ADR 0107](0107-single-service-providers-library-and-registry.md).
7. **Unchanged.** The following stay as they were:
   - the A2UI wire format and the component names in it (`Column`, `DataTable`, `Card`, `Form`)
   - the stored turns and turn events
   - the message keys and their text
   - the accessible names the e2e suites select by

## Consequences

- **Finding one component's code:** a reader can find every layer from one base name. A new A2UI component adds a
  `<Base>` primitive if it needs one, an `A2UI<Base>Response` registry entry, and an `A2UI<Base>View`.
- **No A2UI in `design-system`:** it names no A2UI type, so it still serves pages that have nothing to do with chat.
- **`Column` duplicates `Stack`:** both are the same vertical flex layout. They differ only in name, which the
  owner chose for the match between layers.
- **The CSS class prefix changed:** any style or test that selected `.ds-table*` must use `.ds-data-table*`. None
  outside `design-system` did.
- **Earlier records keep the old names:** ADR 0042's and ADR 0074's text keep `Table`, `chatCatalog` and the
  `Catalog*` names; this record maps them.

## Alternatives considered

- **Reuse `Stack` for A2UI's Column:**
  - It needs no new component.
  - The owner rejected it: a different name in one layer breaks the match.
- **Keep the `.ds-table*` CSS classes after renaming the component:**
  - It saves no work, since no consumer outside `design-system` selects the classes.
  - It leaves DOM class names that do not match the component's name; rejected by the owner.
- **Keep "catalog" in the contract names:**
  - The names would not change, so no consumer would need edits.
  - "Catalog" would stay overloaded: it is A2UI's term for the catalog id, not for the registry or a parsed component.

Shared repository terms are defined in the [glossary](../../../glossary.md).
