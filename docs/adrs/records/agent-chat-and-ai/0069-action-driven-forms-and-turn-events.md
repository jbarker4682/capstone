# 0069. Action-driven forms and append-only turn events

- Status: Accepted (2026-11-19: built in #222); amended by [ADR 0070](../data-governance-and-audit/0070-unit-of-work-orchestrator.md) and
  [ADR 0074](0074-chat-catalog-registry-and-message-descriptors.md)
- Date: 2026-11-16
- Source: Issue #223 (`specs/012-agent-chat-mcp/issues/222-form-in-turn-plans/issues/223-form-design-spike/design.md`), Spec 012

## Terms

- **A2UI**: The JSON UI message protocol (`createSurface`, `updateComponents`, `updateDataModel`) used between `platform-chat-app` and `chat-page`.
- **Action metadata**: Plain-data description of a user action (`name`, `kind`, `fieldKeys`, and programmatic validation rules) derived from table schema metadata and action definitions.
- **Turn event**: An append-only user-side record (`submitted` or `cancelled`) in `chat.turn_events` attached to an existing `chat.turns` row.
- **Unit of work, orchestrator**: see the [glossary](../../../glossary.md) and [ADR 0070](../data-governance-and-audit/0070-unit-of-work-orchestrator.md).
- **Trigger**: SQL that PostgreSQL runs on each insert or update of a table's rows; here a generated `BEFORE INSERT OR UPDATE` trigger refuses a value an action rule forbids.
- **`ctx.time_zone`**: the transaction setting that carries the request's IANA time zone name (such as `America/New_York`), set from the service's `TIME_ZONE`.
- **View-only Form**: a Form shown read-only after the user acted on it: `submitted` with the values sent, or `cancelled`.

## Context

In Spec 012's initial design, presentation plans named a `dataset` for `Form` components, the A2UI catalog hard-coded `action: { event: { name: 'addExpense' } }` and an expense-specific `categories` binding, `FormView` hard-coded expense-specific labels (`"Add"`, `"Expense added."`), programmatic validation rules (such as `notAfterToday` in `expense-commands.ts`) were invisible to metadata and UI, and `POST /actions` wrote nothing to the `chat` schema—causing reopened conversations to render submitted forms as empty and submittable again.

We need a design that:
- Keeps forms decoupled from database table and dataset names.
- Derives form fields, constraints, and programmatic validation rules from a single metadata source.
- Separates agent-owned turn responses from user-owned form outcomes (`submit` / `cancel`) while preserving `chat.turns` as insert-only (`ADR 0067`) and avoiding cross-domain queries on history load.

## Decision

1. **Forms name actions, not datasets**:
   - A `PresentationPlan` `Form` names an `action` rather than a `dataset` (what each plan component names now comes from its catalog entry, `ADR 0074`).
   - `ActionMetadata[]` is a property on the table / dataset schema (`DatasetMetadata.actions`): each action's `name`, `kind`, programmatic rules such as `maxDate: 'today'`, and `fieldKeys`, derived from the table's writable columns and referencing `DatasetMetadata.columns` by `key`, rather than a separate `fields` array. `describe_datasets` returns `{ datasets }` with each dataset carrying both `columns` and `actions`.
   - A `maxDate: 'today'` rule is checked in the browser, by the service, and by a generated trigger that reads today's date in the request's time zone (`ctx.time_zone`, UTC when unset); an update that leaves the date unchanged passes.
   - The A2UI `Form` component carries `fields` (resolved from the action's columns), the action's `rules`, the owner's `timeZone`, a `state` data binding, and a generic `action: { event: { name } }`, with no dataset name or `categories` binding.
   - `POST /actions` dispatches via an action registry keyed by `action.name`, and `FormView` renders generically with default `"Submit"` / `"Cancel"` labels and optional label-override props.
2. **Interactive Forms are not persisted in `chat.turns`; user outcomes live in append-only `chat.turn_events`**:
   - `chat.turns` remains agent-owned and insert-only (`ADR 0067`), recording the activating prompt, audit rows (`agent_steps`, `tool_calls`, `traceId`), and any non-Form components (`DataTable`, `Card`). Interactive `Form` components are delivered on the live SSE `answer` stream only—never persisted as active forms in `chat.turns.messages`.
   - A new append-only table `chat.turn_events` (owner-scoped RLS, `traceId`, `payload` marked `meta: { pii: 'possible' }`) records user-initiated `submitted` (with an as-submitted field snapshot) and `cancelled` events.
   - Failed submissions display a retry error inside `FormView` (logged on the server) and write nothing to `chat.turn_events`.
   - On `POST /actions` submit, the domain write and the `chat.turn_events` row run in one unit of work on the orchestrator login, so both commit or neither does (`ADR 0070`); a cancel records its event alone on the chat writer login. On `GET /conversations/:id` and `POST /turns/:id/refresh`, each Form the user acted on comes back as a view-only Form at its place in the answer, `submitted` with the values sent or `cancelled`; a Form the user never acted on is left out. History never shows two Form items or an active Form.

## Consequences

- **Easier**: Adding new forms or actions without coupling `chat-page` or `PresentationPlan` to DB tables; rendering submitted and cancelled forms in history with zero cross-domain joins; sharing programmatic validation rules between server and browser.
- **Harder**: A submit writes two domains, so it runs as one unit of work on an orchestrator login that may switch to each domain's writer group (`ADR 0070`); a second event for the same Form breaks the `UNIQUE (turn_id, component_id)` key and is answered `409`, so a double submit saves nothing twice.
- **Follow-up**: Amend Spec 012 contracts and `tasks.md` for `#222` and `chat.turn_events`; defer column-level `UPDATE` grants, edit/delete forms, and `getConversation` pagination to Backlog.

## Alternatives considered

- **Updating `chat.turns.messages` in place**: Rejected; breaks `chat.turns` being `appendOnly: true` (`ADR 0067`, FR-027) and mixes agent and user ownership.
- **A Form-specific `submissions` table**: Rejected; a one-off table for a single component rather than a general turn-event log.
- **Re-reading `fin.expense_changes` on every `GET /conversations/:id`**: Rejected; introduces cross-domain coupling and N+1 reads as chat history grows.
