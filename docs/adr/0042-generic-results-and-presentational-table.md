# 0042. Generic tool results, catalog accepts rules, and a presentational table

- Status: Proposed (accepted with spec 012)
- Date: 2026-10-30
- Source: spec 011 amendment (#90); research R17

## Context

Columns, tables, and cards were hard-coded per operation in the first design, coupling the UI to the data. The
owner's goal is a UI that shows any dataset from metadata, and a table that can sort, filter, and page either in the
browser or on the server.

## Decision

- Every data tool returns one result envelope (`runtime-agnostic-shared-data-contracts`): the replayable query, the
  columns with their metadata, the rows, the total, a keyset cursor, and the time.
- Each catalog component declares which result shapes it accepts; the model's presentation plan binds components to
  result ids and is validated against those rules.
- `design-system` `Table` is presentational: it shows what it is given and reports sort, filter, and page changes; a
  data container owns the state and a user-chosen mode. Spec 012 builds client mode; server mode, streaming rows, and
  virtualization are a backlog spec built on the same contract.

## Consequences

- New datasets display with no UI code; forms validate from metadata constraints, with the server re-validating.

## Alternatives considered

- Per-operation columns and components (the first design).
- A table that fetches its own data: couples the component to the API.
