# chat-page

The UI of [`chat-app`](../../../../apps/web/ui/chat/app), shown by the host at
`/capstone/chat`. The app only mounts this page; everything the user sees starts here.

## Features

Put each feature of this app in its own folder: `src/features/<feature>/`, with its unit tests in
`src/features/<feature>/tests/`. The page composes them.

- Layer rules (feature, ui, data-access, util) apply between projects, not between folders inside this
  page, so features here may use each other.
- Import cycles between files still fail lint.
- When a second app needs a feature, move it, with every library it depends on, to
  `libs/web/shared/<name>` (`scope:shared`), created with
  `pnpm nx g tools-workspace-generators:create-library`. Features never import another app's page.

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/12477b8d-7bf0-4e96-ab83-ebecb76e0444/diagrams/82bcdf41-c9bc-4682-a50f-b2315e58cb9a/version/v0.1/edit)

```mermaid
flowchart LR
  app(["chat-app mount<br/>(config.apiUrl, basePath, path, onUnauthorized)"]) --> page["ChatPage.tsx<br/>(sidebar, prompt form, turns, Resend, Refresh, delete)"]
  page -->|"the given fetch, wrapped once"| session["features/session/session-fetch.ts<br/>(sessionFetch: the fetch of every client below)"]
  session -->|"a 401: onUnauthorized,<br/>the host signs out"| app
  page --> check["features/turns/prompt-issue.ts"]
  page -->|"startSpan chat.turn.submit,<br/>chat.action.submit (session.id)"| tel["web-shared-telemetry<br/>(startSpan, sessionId, bodyHash)"]
  page --> client["features/turns/turn-client.ts<br/>(POST /turns, postHeaders)"]
  client --> sse["features/turns/sse-parser.ts"]
  client -->|"progress, answer, error<br/>checked with chat contracts"| page
  client -->|"session fetch: credentials same-origin, 401 to the host;<br/>traceparent, x-amz-content-sha256"| api(["platform-chat-app<br/>/api/chat/turns"])
  page --> convPath["features/conversations/conversation-path.ts<br/>(basePath/conversation id, pushState, popstate)"]
  page --> convs["features/conversations/conversation-client.ts<br/>(list, open, delete, refresh)"]
  convs -->|"session fetch: credentials same-origin, 401 to the host;<br/>refresh with x-amz-content-sha256"| convApi(["platform-chat-app<br/>/api/chat/conversations, /turns/:id/refresh"])
  page --> surface["features/a2ui/Surface.tsx<br/>(view registry, one view per catalog entry;<br/>bindings resolved by the entry's parts)"]
  surface --> read["features/a2ui/read-surface.ts<br/>(a2uiServerMessage, catalogComponents, CHAT_CATALOG_ID)"]
  surface --> table["features/a2ui/DataTableView.tsx<br/>(client mode: view-rows.ts)"]
  surface --> card["features/a2ui/CardView.tsx"]
  surface --> form["features/a2ui/FormView.tsx<br/>(fields by metadata: action-context.ts;<br/>checks before sending: form-errors.ts)"]
  form -->|"fieldSchema, checkActionRules"| contracts(["runtime-agnostic-chat-contracts"])
  form -->|"onAction"| page
  page -->|"chatPageMessages, overridden by the messages prop"| messages["features/a2ui/messages.ts<br/>(formatMessage stand-in, MessagesProvider)"]
  surface -->|"useFormatMessage"| messages
  page --> actions["features/actions/action-client.ts<br/>(POST /actions)"]
  actions -->|"session fetch: credentials same-origin, 401 to the host;<br/>traceparent, x-amz-content-sha256"| actionsApi(["platform-chat-app<br/>/api/chat/actions"])
  actions -->|"updateDataModel messages,<br/>appended to the turn's"| page
  page -->|"span.end: chat.turn.outcome or<br/>chat.action.outcome, http.response.status_code"| relay["traceRelay(apiUrl/traces)<br/>(web-shared-telemetry, or the telemetry prop)"]
  relay -->|"POST, keepalive;<br/>its own fetch (a public route)"| tracesApi(["platform-chat-app<br/>/api/chat/traces"])
  table -->|"rows with a ref, when the table has a historySource"| rowHistory["features/history/RowHistory.tsx<br/>(the selected row's edit history)"]
  page -->|"loadHistory"| historyClient["features/history/history-client.ts<br/>(GET /datasets/:historySource/rows/:ref/history)"]
  rowHistory -.->|"loadHistory, from the page"| historyClient
  historyClient -->|"session fetch: credentials same-origin,<br/>401 to the host"| historyApi(["platform-chat-app<br/>/api/chat/datasets/:historySource/rows/:ref/history"])
  table --> ds["design-system<br/>Table, Card, Alert"]
  card --> ds
  form --> dsForm["design-system<br/>Form, TextField, NumberField, Select"]
  page --> dsNav["design-system<br/>NavList, ConfirmDialog"]
```

- `turns`: sends one question at a time to `POST {apiUrl}/turns`, reads the event stream from the `fetch` body
  (`EventSource` can only GET), and checks every event against `runtime-agnostic-chat-contracts` before the page
  sees it. Only the prompt's length is ever logged.
- `a2ui`: renders an answer only through chat's catalog (`CHAT_CATALOG_ID`, from `runtime-agnostic-chat-contracts`).
  Every message is checked, the catalog id must match, each component must be reached exactly once from `root`, and
  an answer that fails any check shows an error in its place and nothing else. `Surface.tsx` holds the view registry:
  one design-system-based view per catalog entry, typed so an entry with no view fails to compile. It resolves each
  component's bindings through its entry's parts before the view gets them, as A2UI's renderers do, so no view checks
  a component name or reads a data path of its own (#222). A component whose state fails its schema shows "can't be
  shown" in its place; no state is made up.
- `a2ui` forms (`FormView`, #222): a generic Form for any published action. It gets one control per field, chosen by
  its metadata: a `Select` for a field with a value set, a `NumberField` for a decimal or integer, a `TextField`
  otherwise, with a text field capped at its `maxLength`. Each filled field goes in the action's context under its
  column key (a decimal as text; an empty field, or a number field's NaN, left out). Before sending it checks every
  field with the shared `fieldSchema` and the action's rules with `checkActionRules`, today in the Form's time zone
  (`form-errors.ts`), and shows each refusal on its field; a field's refusal clears when its value changes. The
  service's `fieldErrors` show the same way, as message descriptors. Submit and Cancel are its default labels, which
  props or an app's messages override. Cancelling a changed Form asks first (`ConfirmDialog`). A Form the user sent or
  cancelled shows read-only, with the values as sent; a `409` says the Form was already completed and takes nothing
  more; any other failure shows an alert and keeps what was typed.
- Messages (`features/a2ui/messages.ts`, #222): every user-facing text is a message descriptor (a key and its values)
  formatted by `formatMessage`, a stand-in with react-intl's shape until #239. Each view exports its `messageKeys` and
  `en-US` `messages`; `ChatPage` merges them, with the shared checks' and the catalog's, into `chatPageMessages`, and
  an app's `messages` prop overrides any of them by spread. A key with no message falls back to the descriptor's
  `defaultMessage` (a label derived from the schema), then to the key itself.
- `actions`: sends a form's action to `POST {apiUrl}/actions` and checks the reply against the chat contracts. Its
  `updateDataModel` messages are appended to the turn's own, so `read-surface.ts` applies them in order and the
  answer's table and card update in place, without a new turn (live sync).
- Tables run in client mode: the container holds the sort, filter and page over the rows it was given; the
  design-system `Table` only shows them and reports changes (ADR 0042).
- `conversations`: the sidebar lists the owner's conversations (`NavList` "Conversations", most recent first) with a
  "New chat" button. The open conversation is in the URL, `<basePath>/<conversation id>` (FR-008,
  `conversation-path.ts`): picking one, or the first answer of a new chat, calls `history.pushState`, and `popstate`
  (back and forward) opens the conversation the address names. All of it stays inside the app's base path, since the
  host mounts the app once and passes the current `path`. A reopened conversation shows each answer as it was saved.
  A "Delete conversation" button by the open conversation's title asks first in the design-system `ConfirmDialog`.
- Stale answers and Refresh: an answer whose data changed since it was saved says "This data may have changed since
  <asOf>." with a `Refresh` button, which asks the service to read the data again (`POST /turns/:id/refresh`, no
  model call) and replaces the answer with the fresh one. A failure says "The data couldn't be refreshed. Try
  again." and keeps the saved answer.
- `history`: a table whose `historySource` is set (the service sets it only for a dataset whose metadata keeps a
  history), every row with a `ref`, offers row selection, and the selected row's edit history (`RowHistory`, from
  `GET {apiUrl}/datasets/{historySource}/rows/{ref}/history`) shows in the table's details panel: each change event
  with who made it, when, and each changed column's old and new value, oldest first. The page hands the
  `historySource` back as the service sent it and never compares a dataset name. Summary tables have no `ref` on their
  rows, so they offer no selection. A history that fails to load shows an error in the panel only.
- Tracing (spec 012 T031, through [`web-shared-telemetry`](../../shared/telemetry/README.md)): `ChatPage.tsx` starts a
  `chat.turn.submit` span before each `POST /turns` and a `chat.action.submit` span before each `POST /actions`, each
  with the page load's `session.id`, and passes the span's `traceparent` to the client, so the chat service's spans join
  the same trace. A turn span ends with `chat.turn.outcome` (the result kind, turn status or failure code), an action
  span with `chat.action.outcome` (the result kind or failure code; its own key, so a query for turn outcomes never
  counts a Form's Submit or Cancel), and each with `http.response.status_code` when a response arrived; an action span
  also names the action (`chat.action.name`) and its kind (`chat.action.kind`, `submit` or `cancel`). Never the
  prompt or the values typed. Finished spans go to the relay at
  `<apiUrl>/traces`; tests pass their own through the `telemetry` prop. A failed relay post shows the user nothing.
- `session` (spec 014 Phase 3, T010): `sessionFetch` wraps the page's `fetch` (the `fetch` prop, else the browser's)
  once, and every chat API call goes through it: turns, conversations (list, open, delete), Refresh, row history and
  actions. It sends each call with `credentials: 'same-origin'`, over whatever the caller set, so the browser sends the
  session cookie, and on a `401` it calls the `onUnauthorized` prop: the session ended, and the host signs out. The
  response still reaches its client, so the page shows its own plain-words failure too. The page reads the callback
  through a ref, so a host that passes a new one on each render never makes it fetch again. A host with no sign-in
  passes none, and a `401` then only shows the failure. The trace relay keeps its own `fetch`: `/traces` is a public
  route and needs no session.
- Every chat `POST` (`/turns`, `/actions`, and Refresh, whose body is empty) sends `x-amz-content-sha256`, the SHA-256
  of the exact body (`postHeaders` in `turn-client.ts`, `conversation-client.ts` for Refresh), which CloudFront's origin access control needs to sign a POST to the
  chat service's Function URL ([ADR 0062](../../../../docs/adr/0062-aws-demo-hosting.md)).
- Web Vitals are not recorded here: `host-app` records them once per page load, and since the host shares
  `web-shared-telemetry` as a singleton, its Web Vitals spans and this page's spans carry the same `session.id`.
- Layout (#309): the page's columns are the design system's `Stack`, with gaps from its space tokens. The page adds no
  padding at its outer edge: the host's `Page` container pads its sides.

## Tests

- Unit: `pnpm nx run chat-page:unit` (`src/tests/`, `src/features/*/tests/`): `ChatPage.unit.tsx`; in `a2ui`,
  `DataTableView`, `action-context`, `form-errors`, `messages`, `read-surface` and `view-rows`; `action-client`;
  `conversation-client` and `conversation-path`; `history-client`; `session-fetch` (the credentials added and the
  caller's other options kept, a `401` calls `onUnauthorized` once, any other status does not); `prompt-issue`,
  `sse-parser` and `turn-client`.
- Functional, in real Chromium: `pnpm nx run chat-page:functional`:
  - `tests/functional/form-view.test.tsx` (#222): the generic Form on a generated action: a control per field and
    exactly a value set's values, labels from props or an app's messages, every field refusal and the date rule before
    sending, what is sent under each key, cancel at once or after confirming, the service's refusals, a failed send, a
    `409`, and the submitted and cancelled views, read-only. They are functional, not unit, because the unit runner is
    Node with no DOM.
  - `tests/functional/chat-page.test.tsx`: the page end to end on generated surfaces. Its "trace correlation (SC-008,
    browser hop)" tests check that the `traceparent` sent on `POST /turns` and `POST /actions` equals the relayed
    span's, the body hash header equals the SHA-256 of the body sent, every relayed body passes `tracePayload`, no
    relayed body holds the prompt or the typed value, and a failed relay post shows no alert. Its session tests
    (spec 014 T010) check that a `401` from the conversation list calls `onUnauthorized` once and shows the list's
    failure, and that every request the page sends (list, open, row history, Refresh, turn, action, delete) carries
    `credentials: 'same-origin'`.
- Test data (#222): the tests use generated data, never expenses. `tests/support/answer-fixture.ts` builds surfaces
  for generated results and actions through the catalog's own shapes (with `tools-test-isolated/generate`), and
  `tests/support/form-input.ts` fills a generated Form by its generated labels. Each test puts its seed in its name.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md) (section 2, Frontend; section 7, Observability;
section 8, Security, "Login as a predefined demo user (Amazon Cognito)"; section 10, Testing, "Generated test data from a contract's own schema"; section 11, AI systems, "Conversation
history"); diagrams: the one above, the browser-to-SQL trace in the
[web-shared-telemetry README](../../shared/telemetry/README.md#how-it-fits-together), and the architecture overview in
docs/competencies.md; decisions:
[ADR 0042](../../../../docs/adr/0042-generic-results-and-presentational-table.md) (presentational table),
[ADR 0063](../../../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md) (browser relay),
[ADR 0069](../../../../docs/adr/0069-action-driven-forms-and-turn-events.md) (action-driven Forms).

- Implemented:
  - Generic results rendering (presentational table), with client-mode sort, filter and paging: Built, spec 012
    Phase 3 (#216). Diagram: `DataTableView.tsx` above. Row: "Generic results rendering (presentational table)" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - A2UI messages rendered in chat, streamed over SSE: the page side is built in spec 012 Phase 3 (#216): progress,
    answer and error events, catalog-only rendering of `DataTable` and `Card`, one turn at a time, Resend; 12-1 until
    spec 012 is deployed. Diagram: `turn-client.ts`, `sse-parser.ts` and `Surface.tsx` above. Row: the same name in
    [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - Interactive `Form` with live component sync: fields from column metadata, field errors from the service, and the
    action's data applied to the same answer (spec 012 Phase 4, #217). Diagram: `FormView.tsx` and `action-client.ts`
    above. Row: "A2UI messages rendered in chat, streamed over SSE" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - Conversation history: the conversation list, the open conversation in the URL, delete after confirmation, the
    stale notice with `Refresh`, and a row's edit history beside its table: Built (spec 012 Phase 5, #218); since #222
    for any table whose `historySource` is set. Diagram: `conversation-path.ts`, `conversation-client.ts` and
    `RowHistory.tsx` above. Row: "Conversation history: reopen a conversation from its URL, ..." in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems).
  - OpenTelemetry traces from browser to chat API to model and SQL, the page's part: a span for each turn and action,
    its `traceparent` and the body hash on each `POST`, tested in real Chromium: 12-1, spec 012 Phase 7 (#221), on the
    spec branch; since #222 an action's span also names its kind, and since Phase 9 (#248) it ends with its own
    `chat.action.outcome`. Web Vitals for the page are `host-app`'s. Diagrams: `web-shared-telemetry` and `traceRelay`
    above, and the browser-to-SQL trace. Row: "OpenTelemetry traces from browser to chat API to model and SQL, in
    X-Ray/CloudWatch" in [7. Observability](../../../../docs/competencies.md#7-observability).
  - Generic metadata-driven Form: the checks before sending, the service's descriptor refusals, default and
    overridable labels, the confirm before discarding, the read-only sent and cancelled views, and the `409` notice:
    Built (spec 012 Phase 4a, #222). Diagram: `FormView.tsx` above. Rows: "Generic metadata-driven Form" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend); "Action rules declared once on the schema"
    (`checkActionRules` before sending) in [4. Data](../../../../docs/competencies.md#4-data).
  - The view registry in `Surface.tsx`, on chat's catalog registry: Built (#222). Diagram: `Surface.tsx` above. Row:
    "Chat catalog registry" in [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - User-facing text as message descriptors, formatted by the `formatMessage` stand-in, with app overrides: Built
    (#222). Diagram: `messages.ts` above. Row: "User-facing text as message descriptors" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - Tests on generated data, never expenses, and a page that names no domain: Built (#222). Diagram: the one above
    (no domain module in it). Rows: "Generated test data from a contract's own schema" in
    [10. Testing](../../../../docs/competencies.md#10-testing); "Domain metadata handed in at one composition point" in
    [1. System design and architecture](../../../../docs/competencies.md#1-system-design-and-architecture).
  - Browser-to-database e2e through the host: Built, spec 012 T033, Phase 8 (#246), in `chat-e2e`. Diagram:
    `chat-e2e`'s [How the stack is built](../../../../apps/web/ui/chat/e2e/README.md#how-the-stack-is-built). Row: "E2e
    through the deployed host" in [10. Testing](../../../../docs/competencies.md#10-testing).
  - Login as a predefined demo user (Amazon Cognito), the page's part: `credentials: 'same-origin'` on every
    `/api/chat` call and the `401` signal to the host (`onUnauthorized`): Built, spec 014 Phase 3, T010 (#308), on the
    spec branch; its plain-words `unauthorized`, `forbidden` and `unavailable` messages are in since Phase 1 (#270).
    Diagram: `session-fetch.ts` above. Row: the same name in
    [8. Security](../../../../docs/competencies.md#8-security).
- Planned:
  - Login as a predefined demo user (Amazon Cognito), live: the host's sign-in, which signs out on the page's `401`
    signal (spec 014 Phase 4), then the demo deploy: 12-1, #93. Diagram: `session-fetch.ts` above. Row: the same name
    in [8. Security](../../../../docs/competencies.md#8-security).
  - One turn's trace seen in CloudWatch Transaction Search: 12-1, after the merge deploys spec 012 Phase 7. Diagram:
    the browser-to-SQL trace. Row: "OpenTelemetry traces from browser to chat API to model and SQL, in X-Ray/CloudWatch"
    in [7. Observability](../../../../docs/competencies.md#7-observability).
  - A sent Form's amounts in the surface currency (they show raw today): Later, #243. Diagram: `FormView.tsx` above.
    Row: "Generic metadata-driven Form" in [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - formatjs's `formatMessage` in place of the stand-in, and locales: Later, #239. Diagram: `messages.ts` above. Row:
    "Internationalization" in [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - The A2UI views in a shared web UI library, if a second app needs them: Later, #240. Diagram: the `features/a2ui`
    modules above. Row: "A2UI views in a shared web UI library" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - Nx's unit-test inputs miss `tests/support/`, which the unit tests import: Later, #244 (Batch H). No diagram or
    row of its own.
  - Regenerate a reply from a reviewer's note, the page's part: Later, #249. Diagram: `ChatPage.tsx` above. Row:
    "Regenerate a reply from a reviewer's note (first to cut)" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems).

## Terms

- **A2UI:** the message format an answer's components and data arrive in (version `v0.9.1`); the page renders only
  the components of its catalog.
- **Catalog:** the fixed list of components an answer may use (`Column`, `DataTable`, `Card`, `Form`), with the
  properties each may have. **Catalog registry, view registry:** the lookup from each catalog component's name to its
  entry (in `runtime-agnostic-chat-contracts`), and the page's lookup from that name to the view that renders it.
- **Surface:** one answer's components and its data model; its id is the turn id.
- **SSE (server-sent events):** the server streams a reply in pieces over one response.
- **JSON Pointer:** a path into JSON data, such as `/components/c1/rows` (RFC 6901).
- **Client mode:** the page sorts, filters and pages rows it already holds, in the browser.
- **Action:** what a component sends the service when the user acts on it: a Form's submit or cancel of one published
  action.
- **Live sync:** an action's reply updates the other components of the same answer in place.
- **Message descriptor, `formatMessage` stand-in, published action, action rule, form state, generated fixture:** see
  [docs/glossary.md](../../../../docs/glossary.md). **react-intl:** the React library for formatjs's message
  formatting, whose shape the stand-in copies.
- **Binding:** a component property that points into the surface's data model (`{ path }`).
- **Micro-frontend, registry, Cognito (Amazon Cognito):** see [docs/glossary.md](../../../../docs/glossary.md).
  **`401`, `403`, `503`:** HTTP's "not signed in", "not allowed" and "service unavailable" statuses.
- **Session cookie (`HttpOnly`):** see [docs/glossary.md](../../../../docs/glossary.md).
  **`credentials: 'same-origin'`:** the `fetch` option that has the browser send the site's cookies, the session
  cookie among them, on a request to the page's own origin (scheme, host and port), and never to another one.
- **The `401` signal (`onUnauthorized`):** the callback the host hands the page; the page calls it when a chat API
  call answers `401`, meaning the session ended, so the host can sign out.
- **Ref (React `useRef`):** a value a component keeps between renders without rendering again when it changes.
- **Stale (answer), Refresh, row selection details, change event, client-side navigation, soft delete:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **`Stack`, `Page` (design system):** a vertical column with a gap from a space token, and a centred page container
  of limited width with padding at its sides; see the [design-system README](../../../design-system/README.md).
  **Design token:** see [docs/glossary.md](../../../../docs/glossary.md).
- **Base path:** the address the host mounts the app under (`/capstone/chat`); the page's own addresses start with it.
- **Span, trace, `traceparent` (W3C Trace Context), OAC, Lambda Function URL, CloudFront:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **OpenTelemetry, X-Ray, Transaction Search (CloudWatch's trace search):** see
  [docs/glossary.md](../../../../docs/glossary.md). **E2e (end-to-end) test:** a test that drives the built apps and
  services from outside, as a user does.
- **`session.id`, body hash (`x-amz-content-sha256`), relay, shared singleton:** see the
  [web-shared-telemetry README](../../shared/telemetry/README.md#terms).
