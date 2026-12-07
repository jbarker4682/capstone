# 0042. Generic tool results, catalog accepts rules, and a presentational table

- Status: Accepted (2026-11-19: built in spec 012)
- Date: 2026-10-30
- Source: spec 011 amendment (#90); research R17

## Terms

- **Catalog (A2UI), catalog registry, presentation plan, published action, presentational component, client mode,
  shape-only reply:** see the [glossary](../../../glossary.md).
- **Result envelope (tool result):** what a data tool that reads rows returns (`toolResult`): the query that made it,
  its columns, its rows and the counts.
- **Keyset cursor:** a page marker made from the last row's sort key, so the next page starts after it
  (`nextCursor`).
- **Data container:** the component that holds a table's rows and its sort, filter and page state, and hands them to
  the presentational table.
- **Server mode:** the server sorts, filters and pages, and the table shows one page at a time.
- **Virtualization:** drawing only the rows on screen, so a long table stays fast.

## Context

Columns, tables, and cards were hard-coded per operation in the first design, coupling the UI to the data. The
owner's goal is a UI that shows any dataset from metadata, and a table that can sort, filter, and page either in the
browser or on the server.

## Decision

- `query_dataset` and `aggregate_dataset` return one result envelope (`runtime-agnostic-shared-data-contracts`): the
  replayable query, the columns with their metadata, the rows, the total, a keyset cursor, and the time.
  `describe_datasets` returns `{ datasets }`, the metadata itself. The model reads only each result's shape, never its
  rows (`apps/platform/data-mcp/app/src/data-tools.ts` 50, 64-68;
  [ADR 0078](../agent-chat-and-ai/0078-shape-only-replies-red-team-and-eval-set.md)).
- Each catalog entry declares what it shows: a result of the kinds it accepts or, for a `Form`, a published action,
  not a result id ([ADR 0069](../agent-chat-and-ai/0069-action-driven-forms-and-turn-events.md),
  [ADR 0074](../agent-chat-and-ai/0074-chat-catalog-registry-and-message-descriptors.md)). The model's presentation plan names a result id
  or an action for each component and is validated against those rules.
- `design-system` `Table` is presentational: it shows what it is given and reports sort, filter, and page changes; a
  data container owns the state. Spec 012 builds client mode only. Server mode, paging and virtualization stay in
  #97, and streaming rows is later work, all on the same contract.

## Consequences

- New datasets display with no UI code; forms validate from metadata constraints, with the server re-validating.

## Alternatives considered

- Per-operation columns and components (the first design).
- A table that fetches its own data: couples the component to the API.
