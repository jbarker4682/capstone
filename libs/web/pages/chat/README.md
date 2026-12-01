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
  app(["chat-app mount, DesignSystemRoot fill<br/>(config.apiUrl, basePath, path, onUnauthorized,<br/>suggestions)"]) --> page["ChatPage.tsx<br/>(page row: history panel and chat pane, turns and<br/>their times, AnswerBlock, Resend, Refresh,<br/>delete after confirm, the history drawer's state)"]
  page --> chatLayout["chat-layout.ts<br/>(named rem lengths and tier thresholds,<br/>HISTORY_TIERS, HISTORY_PANEL)"]
  page -->|"useStyles"| pageCss["chat-page-css.ts<br/>(chatPageCss: tiers by container query,<br/>--chat-gutter, the column, slots and transition,<br/>keyboard-only focus ring; CHAT_CLASS)"]
  pageCss --> chatLayout
  page --> welcome["features/welcome/Welcome.tsx, greeting.ts<br/>(no conversation open: greeting h1;<br/>SuggestedQuestions under the box)"]
  page --> header["features/conversations/ConversationHeader.tsx<br/>(the pane's top row: the history button,<br/>then a conversation's h1 and summary)"]
  header --> historyButton["features/conversations/HistoryButton.tsx<br/>(Chat history: opens the drawer where<br/>the row has no room for the panel or rail)"]
  page --> historyList["features/conversations/HistoryList.tsx<br/>(Recent Conversations: each link with<br/>its start time as its description)"]
  page --> box["features/turns/QuestionBox.tsx<br/>(one raised frame: the field and Ask in a row,<br/>one element across both views; Enter sends)"]
  box --> dsBox["design-system<br/>TextArea (bare, hideLabel), Button"]
  page --> textResponse["features/turns/TextResponse.tsx<br/>(TextResponse, TEXT_BLOCK: text responses<br/>at the column's start, at most 85% wide)"]
  page --> overflowHook["features/layout/use-overflow.ts<br/>(useOverflow: the A2UI block is a tab stop<br/>only while it overflows)"]
  page --> me["features/me/me-client.ts<br/>(GET /me: the first name)"]
  me -->|"session fetch: credentials same-origin,<br/>401 to the host"| meApi(["platform-chat-app<br/>/api/chat/me"])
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
  page --> dsNav["design-system<br/>CollapsiblePanel (resizable, tiers, drawer,<br/>New Chat in its bar), ConfirmDialog"]
  historyList --> dsList["design-system<br/>NavList (raised blocks, descriptions,<br/>trash actions)"]
  table --> renderers["features/a2ui/value-renderers.tsx<br/>(VALUE_RENDERERS by value kind:<br/>data, time or span; '-' for none)"]
  card --> renderers
  form --> renderers
  rowHistory --> renderers
  renderers --> fmt["features/a2ui/format-value.ts<br/>(valueKindOf; VALUE_TEXT: money, dates and<br/>times in the reader's locale; the filter's text)"]
  table --> comparators["features/a2ui/value-comparators.ts<br/>(VALUE_COMPARATORS: the sort by kind,<br/>timestamps by instant)"]
  table --> hints["features/a2ui/table-column-hints.ts<br/>(TABLE_COLUMN_HINTS: numeric, nowrap)"]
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
  cancelled shows read-only, with the values as sent, each shown by its kind as the table shows it: an amount in the
  surface's currency, else its field's own unit (#243; see Values below); a `409` says the Form was already completed
  and takes nothing more; any other failure shows an alert and keeps what was typed.
- Messages (`features/a2ui/messages.ts`, #222): every user-facing text is a message descriptor (a key and its values)
  formatted by `formatMessage`, a stand-in with react-intl's shape until #239. Each view exports its `messageKeys` and
  `en-US` `messages`; `ChatPage` merges them, with the shared checks' and the catalog's, into `chatPageMessages`, and
  an app's `messages` prop overrides any of them by spread. A key with no message falls back to the descriptor's
  `defaultMessage` (a column label's English, which the chat service fills from the domain's registered messages
  until #352), then to the key itself. A value may itself be a descriptor, formatted first in the same messages: a
  measure's label is its aggregate's key ("Total {column}") with the measured column's label nested in it (#328), so
  the page's text for either key wins over its default. `formatMessageParts` formats a message whose values are
  elements, as a row's history places each value's element in its line.
- `actions`: sends a form's action to `POST {apiUrl}/actions` and checks the reply against the chat contracts. Its
  `updateDataModel` messages are appended to the turn's own, so `read-surface.ts` applies them in order and the
  answer's table and card update in place, without a new turn (live sync).
- Tables run in client mode: the container holds the sort, filter and page over the rows it was given; the
  design-system `Table` only shows them and reports changes (ADR 0042).
- `conversations`: the history panel (#325), the design system's `CollapsiblePanel` "Chat history", open by default,
  with no heading in its bar, lists the owner's conversations (`HistoryList.tsx`: `NavList` "Past conversations",
  most recent first, each title on one line in its own raised block, with when the conversation was started under it
  as a `<time>`, which the link reads as its description, so the link's name stays its title) under an h2 "Recent
  Conversations" at `font.size.lg`. Its bar holds the "Hide chat history" toggle, then a "New Chat" button (a plus
  icon and the text) filling the rest of the line (the panel's `action`). Hidden, it closes to a rail with the show
  toggle and an icon-only New Chat button under it. Its edge resizes it (`resizable`, the widths in
  `chat-layout.ts`: 13.75rem to 33rem, 21.5rem at first): drag it or use the arrow keys; dragged past the minimum the
  panel closes to the rail. Where the page row has no room for the open panel, the panel's own `tiers` show only its
  rail, whose button opens the history as a drawer (a modal dialog from the starting edge); with no room for the rail
  either, the rail goes too and the page's own "Chat history" button (`HistoryButton.tsx`) opens the drawer (see
  Layout below). Picking a conversation or New Chat in the drawer closes it, and focus returns to the button that
  opened it; a trash button keeps it open while its dialog asks. The
  open conversation is in the URL, `<basePath>/<conversation id>` (FR-008, `conversation-path.ts`): picking one, or
  the first answer of a new chat, calls `history.pushState`, and `popstate` (back and forward) opens the conversation
  the address names. All of it stays inside the app's base path, since the host mounts the app once and passes the
  current `path`. A reopened conversation shows each answer as it was saved.
- Delete (#325): each conversation has a trash button ("Delete conversation <title>", 44px, shown on hover or focus
  where the screen has hover), disabled for the open conversation while its turn runs. It asks first in one
  design-system `ConfirmDialog` ("Delete this conversation?", naming it; Delete or Keep it). Deletes stay soft: the
  chat service keeps the record for audit. Only deleting the open conversation opens a new chat; any other leaves the
  open one open. After a delete, focus moves to New Chat, since the deleted row's button is gone; Keep it returns
  focus to the trash button. A failed delete shows an alert.
- Stale answers and Refresh: an answer whose data changed since it was saved says "This data may have changed since
  <asOf>." with a `Refresh` button, which asks the service to read the data again (`POST /turns/:id/refresh`, no
  model call) and replaces the answer with the fresh one. A failure says "The data couldn't be refreshed. Try
  again." and keeps the saved answer.
- `history`: a table whose `historySource` is set (the service sets it only for a dataset whose metadata keeps a
  history), every row with a `ref`, offers row selection, and the selected row's edit history (`RowHistory`, from
  `GET {apiUrl}/datasets/{historySource}/rows/{ref}/history`) shows in the table's details panel, which appears once a
  row is selected (#349): each change event with who made it, when, and each changed column's old and new value,
  each shown by its kind as the table shows it, oldest first. The page hands the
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
  once, and every chat API call goes through it: turns, conversations (list, open, delete), Refresh, row history,
  actions and the welcome's first name (`GET /me`). It sends each call with `credentials: 'same-origin'`, over whatever the caller set, so the browser sends the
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
- Layout (#309, #325), the full-height layout: the app's root sets `fill`, so the history panel and the chat area
  each take the whole height the host gives the page under its header and scroll on their own. The chat area is one
  of two views:
  - `welcome`, with no conversation open and no question sent: a centred h1 greeting by the browser's clock ("Good
    morning", "Good afternoon" from noon, "Good evening" from 6 PM), with the signed-in person's first name from
    `GET {apiUrl}/me` (`me-client.ts`, checked with the chat contracts' `meResponse` schema), and without it until it loads or when the call
    fails; then the question box and the suggested questions as buttons that send that question. The questions come
    from the app (`suggestions`), so the page names no data of its own.
  - A conversation (open, or a new chat's first question): a one-line header across the chat area
    (`ConversationHeader.tsx`, as tall as the history panel's bar), whose h1 is the title cut with an ellipsis (its
    full text in `title`; "New Chat" for a first question still running), with "N questions · last answer <date>" at
    its end; the answers' cards are h2 below it. The answers scroll in a region named "Conversation" that a keyboard
    can focus, and sending a question scrolls to it. Each turn is its question, then its text responses, then its
    A2UI answer, each a block of its own (see [Layout and style rules](#layout-and-style-rules)), then when the
    service recorded it, a muted `<time>` outside the A2UI block (a failed turn the service recorded shows it too).
    The question box (`QuestionBox.tsx`) is docked below: one rounded frame holding the text area, with no visible
    label but the placeholder "Your question", the words that also name it, which grows to 8 lines (Enter sends,
    Shift+Enter adds a line), and Ask beside it at the row's bottom end; then the line "Answers can be wrong. Check
    important figures." Its text is the page's messages (`questionBoxMessages`), as is the history's
    (`conversationMessages`).
  - The question box is one element across the two views: the pane's slots are the top row, the greeting or the
    answers, the box, then the suggestions, and only the slots around the box change. On the welcome the greeting's
    and the suggestions' slots share the free height, so the group sits centred; in a conversation the suggestions'
    slot eases to none over `duration.fast` (at once under reduced motion), so the box glides down under the answers.
    A pressed suggestion leaves with the welcome, so focus moves to the answers' region.
  - The welcome, the answers and the docked box share one centred column, at most 75rem wide, so questions, cards
    and tables share one width; a wider or longer table scrolls inside its own area.
  - The layout is responsive CSS (`chat-page-css.ts`, the lengths in `chat-layout.ts`, each threshold computed from
    them), in three tiers picked by the page row's width (a container query, since the host's frame sets the room the
    page gets): from 57.5rem the open panel sits beside the chat pane, as the user left it, with at least 3rem either
    side of the column, the column at most 75rem; from 40rem only the panel's rail fits, and the column shrinks to
    30rem; below 40rem, and on any window under 30rem high, neither shows: the side space is 1rem, the column takes
    the pane, the "Chat history" button sits first in the pane's top row (on the welcome too, in a top row of its
    own), and the conversation header puts its summary on a line of its own, so nothing scrolls sideways at 320px
    (WCAG 1.4.10). The side space is one custom property, `--chat-gutter`, set per tier, so nothing is padded twice.
    Below 40rem wide or 30rem tall the design system's full-height rules switch off too, and the whole page scrolls.
    The page pads its own sides and top and bottom: the host gives a micro-frontend the full area with no padding.
- Values (#349): every value is shown, sorted and laid out by its kind, its unit when it has one, else its type
  (`valueKindOf`: currency, decimal, integer, date, timestamp or text), through one registry each, so no view branches
  on a column's type (AGENTS.md 0.0):
  - Shown (`VALUE_RENDERERS`, `value-renderers.tsx`): a number in `<data>` with the value as sent, a date or a time in
    `<time>` with it as `datetime`, text in a `<span>`; each names its kind in `data-value-type`. The table's cells,
    the card's measures, a sent Form's values and a row's history all show values through it. A missing value is the
    plain mark "-", with no `aria-label`.
  - Text (`VALUE_TEXT`, `format-value.ts`): an amount in the surface's currency (its own unit otherwise); a
    `timestamp` as the reader's local date and time (#325); a `date` as a medium local date (a year and month as the
    month and year), built from its parts so it never moves a day across time zones; decimals and integers as sent,
    since the wire keeps them as exact text. Anything that does not parse shows as sent. A table's filter matches this
    text, so what it finds is what is shown.
  - Sorted (`VALUE_COMPARATORS`, `value-comparators.ts`): amounts and decimals exactly from their digits, integers as
    numbers at any size, dates as their `YYYY-MM-DD` text, timestamps by instant (so mixed offsets sort by time, #344)
    and text by the reader's locale. A missing value, or one its kind cannot read, sorts last in both directions.
  - Laid out (`TABLE_COLUMN_HINTS`, `table-column-hints.ts`): numbers align at their end, and every kind but text keeps
    to one line (the design system's `Table` `numeric` and `nowrap`), so a long text column wraps instead of crushing
    a date or an amount.
  - A card (#348) whose values are not a record shows its error in its place, as a table does. A summary with a value
    for none of its measures (an ungrouped total over no rows) says "No rows matched your question." once instead of
    a "-" per measure; otherwise a measure with no value shows "-". A card that binds no `asOf` shows the answer's.

## Layout and style rules

The chat tab follows these rules (the chat layout, #325), which the owner approved on 2026-11-28: one synthesis of a
Claude design canvas and a Gemini layout drawing, less what the demo does not support. The plan and its review are in
[325-layout-rules](../../../../docs/issues/262-batch-0-demo-blockers/reviews/325-layout-rules/01-claude.md); the
numbers are the plan's, where 13a and 21 were added in review. Rules 22 to 24, and the changes to 1, 3, 9, 10, 14 and
16 to 19, are Batch 1's (#353, the owner's decisions of 2026-11-30; plan and review in
[353-batch-1-chat-demo-polish](../../../../docs/issues/353-batch-1-chat-demo-polish/plan.md)). Sizes are design
tokens, so each design-system option sets its own: `space.3` is 12px in ours and 16px in the template.

Whole page:

- (1) Spacing between elements is a multiple of `space.2`, but `space.3` between the items of a list (the history's
  conversations, the suggested questions); `space.1` only inside small controls. Borders are 1px `theme.border`.
- (2) Every clickable control is at least 44 x 44px (the design system's `Button` is at least 44px tall, and its
  `iconOnly` buttons are 44 x 44).
- (3) The conversation, the welcome and the question box share one centred column, at most 75rem wide (the owner,
  Batch 1 Q3), at least 30rem beside the panel or its rail (`COLUMN_REM` in `chat-layout.ts`). Nothing leaves it: a
  wide or long table scrolls inside its own area (rule 21).
- (22) The layout follows the page row's width in three tiers (Batch 1, #353), every length a named rem in
  `chat-layout.ts`: from 57.5rem (the panel's first width and the chat pane's least) the panel beside the chat, the
  side space at least 3rem; from 40rem (the rail and the pane's least) only the rail; below that, and on a window
  under 30rem high, neither, the side space 1rem and the "Chat history" button first in the pane's top row. The
  user's open or closed choice never changes with width, and the open panel never grows past the row less the chat
  pane's least.
- (23) The answers' region and an overflowing answer block show their focus ring (`focus.width`, `theme.focus`, inside
  their edge) on keyboard focus only (`:focus-visible`), never on a click.
- (4) The history panel's bar and the conversation header have one height (the design system's `BAR_HEIGHT`: a 44px
  control with `space.3` above and below), so their bottom borders form one line.
- (21) Anything wider or taller than the space it is given scrolls inside that space; the page never widens. Text
  wraps first (the question and text-response blocks break long words); a title that must stay on one line ends in
  an ellipsis (the conversation header, the Recent Conversations entries). Where it applies:
  - the question, text-response and A2UI blocks each scroll inside themselves, so a wide Card value, a Form or long
    unbroken text stays in its block;
  - a table scrolls in its own area (the design system's `Table`): on the plain surface with a border, at most 60% of
    the window's height and never under 12rem, its header row sticky, and a row reached by the arrow keys stops
    below that header;
  - the question box's text area, past 8 lines;
  - the history list, inside the panel;
  - the conversation, in its region under the header.

Host header (`host-app`, `src/views/frame.tsx`; see its
[README](../../../../apps/web/ui/host/app/README.md#design-system-and-layout)):

- (5) The account menu stays at the top right, with the same space above, below and to the right of the avatar, name
  and caret. Its button fills the header's height and touches the window's top and right edges, so the design
  system's `MenuButton` draws its focus ring inside it.

History panel (the design system's `CollapsiblePanel`):

- (6) It starts 21.5rem wide (it was 17.5rem) and still resizes, from 13.75rem to 33rem (`HISTORY_PANEL` in
  `chat-layout.ts`).
- (7) The bar holds the toggle, then "+ New Chat" filling the rest of the line (the panel's `action`); the icon and
  the text are centred with a `space.2` gap.
- (8) Hidden, the rail shows the toggle and under it an icon-only "+" New Chat button, both 44 x 44 and centred.
- (9) The bar's bottom border is the divider above "Recent Conversations", with `space.3` between them; it is an h2
  at `font.size.lg`, medium weight, in `theme.text`.
- (10) Each conversation is its own raised block (`radius.md` corners, `space.2` by `space.3` padding, `space.3`
  apart; the design system's vertical `NavList`), its title left aligned on one line with an ellipsis, and under it,
  muted and smaller, when the conversation was started.
- (11) The open conversation has an accent tint, an accent border and medium weight, not an underline, so it is not
  shown by colour alone; hover lightens a block; the trash button still shows on hover or focus.

Conversation:

- (12) Each question is a raised block at the column's end, at most 70% of its width, its text left aligned inside,
  `space.3` padding, `2 x radius.md` corners with a `radius.sm` bottom-end corner. A line break typed with
  Shift+Enter is kept.
- (13) Each A2UI answer is a raised block the column's full width: `space.4` padding, `radius.md` corners, its
  components inside (`AnswerBlock` in `ChatPage.tsx`). A table in it scrolls inside its own area (rule 21). The block
  is a group named "Answer" (a group, not a region, so many answers do not repeat a landmark); while its content
  overflows it is also a tab stop, so a keyboard can scroll it, and once the content fits it is not (`useOverflow`,
  `features/layout/use-overflow.ts`, which checks again when the block's size or content changes).
- (13a) A text response is any part of a turn made of words rather than components: the page's own (the progress
  line, the stale notice with Refresh, a failure) and the agent's own reply when it has no A2UI component. Each is
  aligned to the column's start, at most 85% of its width, wraps, and sits in a raised block (`space.3` padding,
  `radius.md` corners); a failure is its `Alert`, a box of its own, with the same alignment and cap.
  `TextResponse` (`features/turns/TextResponse.tsx`, with the block's style, `TEXT_BLOCK`) is the one place text
  responses are laid out. The agent's own text reply does not reach the page yet: the turn contract carries only an
  answer's A2UI messages, and the catalog has no text component (agent text replies, #339).
- (14) A turn's blocks are `space.4` apart, in this order: question, text responses, A2UI answer, then when the
  service recorded the turn (muted, `font.size.sm`, at the column's end, outside the A2UI block, so it never reads as
  an answer's "Data as of"). A saved turn with nothing to show is its question block and its time.
- (15) Every table shows its count, such as "1-4 of 4 records" ("1-1 of 1 record" for one), plus "(filtered from
  N)" while its filter hides rows; Previous page and Next page show only when there is more than one page (the design
  system's `Table`; `DataTableView` hands it the rows before the filter).

Question box (`features/turns/QuestionBox.tsx`):

- (16) One raised frame, `2 x radius.md` corners, a 1px border, `space.2` padding.
- (17) No visible label (Batch 1 Q4): the placeholder "Your question" says what the field takes, in
  `theme.text-muted` at full opacity (at least 4.5:1), and the same words name the field (the design system's
  `TextArea` with `hideLabel`).
- (18) The text area is bare (the design system's `TextArea` with `bare`, `space.2` by `space.3` inner padding): it
  wraps, grows to 8 lines, then scrolls; Enter sends, Shift+Enter adds a line, and Enter sends nothing while a turn
  runs.
- (19) Ask sits in the same frame, beside the text at the row's bottom end, `space.2` from it, so it stays by the last
  line as the text grows.
- (20) One muted line under the box: "Answers can be wrong. Check important figures."
- (24) The box is one element on the welcome and in a conversation; moving between them it glides over
  `duration.fast`, at once when the reader asks for reduced motion.

Left out, since the demo has no such feature: a logo, chat search and its shortcut, primary navigation, date groups,
settings, a model picker, share, an overflow menu, per-answer actions, code blocks, attachments, tools, voice, and
stop.

## Tests

- Unit: `pnpm nx run chat-page:unit` (`src/tests/`, `src/features/*/tests/`): `ChatPage.unit.tsx`; in `a2ui`,
  `DataTableView`, `action-context`, `format-value` (generated dates and times, a date keeping its day west of UTC),
  `form-errors`, `messages` (nested descriptors, each aggregate's measure label from its template, elements placed
  by `formatMessageParts`), `read-surface`, `value-comparators` (exact decimals and large integers, dates, timestamps
  at mixed offsets by instant, missing and unreadable values last both ways) and `view-rows`; `action-client`;
  `conversation-client` and `conversation-path`; `history-client`; `session-fetch` (the credentials added and the
  caller's other options kept, a `401` calls `onUnauthorized` once, any other status does not); `prompt-issue`,
  `sse-parser` and `turn-client`.
- Functional, in real Chromium: `pnpm nx run chat-page:functional`:
  - `tests/functional/form-view.test.tsx` (#222): the generic Form on a generated action: a control per field and
    exactly a value set's values, labels from props or an app's messages, every field refusal and the date rule before
    sending, what is sent under each key, cancel at once or after confirming, the service's refusals, a failed send, a
    `409`, and the submitted and cancelled views, read-only, each sent value shown by its kind and an amount in the
    surface's currency over its field's own unit (#243). They are functional, not unit, because the unit runner is
    Node with no DOM.
  - `tests/functional/value-renderers.test.tsx` (#349, #348): over generated columns of every kind, each value in an
    element naming its kind with the text the filter matches, a number's or a time's value as sent for machines, a
    missing value as the plain "-" with no `aria-label`, each table column's `numeric` and `nowrap` from
    `TABLE_COLUMN_HINTS` on its header and cells, the card's single empty-state line, its "-" beside values, its
    fallback `asOf` and its error for values that are not a record, and a row's history showing values in the same
    elements.
  - `tests/functional/chat-page.test.tsx`: the page end to end on generated surfaces. Its "trace correlation (SC-008,
    browser hop)" tests check that the `traceparent` sent on `POST /turns` and `POST /actions` equals the relayed
    span's, the body hash header equals the SHA-256 of the body sent, every relayed body passes `tracePayload`, no
    relayed body holds the prompt or the typed value, and a failed relay post shows no alert. Its session tests
    (spec 014 T010) check that a `401` from the conversation list calls `onUnauthorized` once and shows the list's
    failure, and that every request the page sends (list, open, row history, Refresh, turn, action, delete) carries
    `credentials: 'same-origin'`. The layout tests (#325) check the one h1, the history panel hiding to its rail and
    showing again, each trash button's dialog, Keep it and Delete with where focus goes, the trash disabled during a
    turn, and the page's own side padding. Since the layout and style rules they also check: the bar holds the
    toggle and New Chat, and its bottom border lines up with the conversation header's; the question block ends at
    the column's end and keeps a typed line break; an answered turn's A2UI block spans the column, and a prompt-only
    turn has none; a stale turn's notice and a failed turn's Alert start at the column's start, at most 85% of its
    width; Enter sends, Shift+Enter does not, and Enter during a turn sends nothing; the box shows no label, its
    placeholder and name are "Your question", Ask sits beside the text at the frame's bottom end, and the disclaimer
    shows; the tables' counts; and an answer whose Card holds a 300-character unbroken value leaves the page with no
    sideways scroll while its A2UI block scrolls and is focusable (axe finds no `scrollable-region-focusable`), where
    an answer that fits is not focusable. Since Batch 1 (#353), with every width computed from `chat-layout.ts`: the
    tests that use the panel run in the top tier (`onFullHeightWindow`); the top tier shows the panel beside the pane
    and the column at its widest, centred, with at least the wide side space; the rail tier shows only the rail, whose
    button opens the drawer, which Escape or picking a conversation closes, focus back on the button; below it, the
    "Chat history" button opens the drawer from the welcome and stays the same element in the conversation's header,
    focus returning to it; at 320px nothing scrolls sideways, the side space is the narrow one and the header's summary
    takes its own line; a short window shows the button and no panel; in the drawer a trash button keeps it open, Keep
    it returning focus to the button and Delete moving it to the drawer's New Chat; "Recent Conversations" is
    `font.size.lg`; each history link keeps its exact name and reads its start time as its description; each turn,
    a failed one too, shows its time; a pressed suggestion moves focus to the answers, with the box the same element;
    and the answers' focus ring shows for the keyboard only.
  - `tests/functional/use-overflow.test.tsx`: `useOverflow` is false for content that fits, true once a child grows
    wider, and false again when it shrinks.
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
  - The plain-words message for `daily_limit_reached`, the chat service's refusal at the daily model-call cap: Built
    (#164). Diagram: `turn-client.ts` above (the request failures). Row: "Model cost cap for the public demo" in
    [9. Performance and cost](../../../../docs/competencies.md#9-performance-and-cost).
  - The demo layout's chat page: one h1, the collapsible history panel with a trash button per conversation and its
    confirm, one centred column, and dates and times in the reader's locale; then the full-height chat: the
    resizable history panel and the chat area each scrolling on their own, the welcome with the person's first name
    and the app's suggested questions, the one-line conversation header, and the docked question box: Built on this
    branch, #325 (Batch 0, #262). Diagram: `ChatPage.tsx`, `Welcome.tsx`, `ConversationHeader.tsx`,
    `QuestionBox.tsx` and `me-client.ts` above. Row: "Demo layout" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - The chat tab's [layout and style rules](#layout-and-style-rules): New Chat in the history panel's bar and on its
    rail, each conversation, question, text response and A2UI answer a raised block of its own (`AnswerBlock`,
    `TextResponse`), every table's count with page buttons only past one page, the question box as one rounded box
    whose text area grows to 8 lines (Enter sends, Shift+Enter adds a line), and overflow scrolling inside its own
    space, the A2UI block a tab stop only while it overflows (`useOverflow`): Built on this branch, #325 (Batch 0,
    #262). Diagram: `ChatPage.tsx`, `chat-layout.ts`, `QuestionBox.tsx`, `TextResponse.tsx`, `use-overflow.ts` and
    the design-system nodes above. Row: "Demo layout" in [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - The responsive chat layout (rules 22 to 24): three tiers by the page row's width (container queries over named
    rem lengths), the history as a drawer with the page's "Chat history" button where the row has no room for the
    panel, one 75rem column, the question box as one frame with Ask beside the text and one element across the welcome
    and a conversation, the history's and the turns' times, "Recent Conversations", and a keyboard-only focus ring:
    Built on this branch, #350 (Batch 1, #353), 12-1 until it merges. Diagram: `chat-layout.ts`, `chat-page-css.ts`,
    `HistoryButton.tsx`, `HistoryList.tsx`, `ConversationHeader.tsx` and `QuestionBox.tsx` above. Row: "Demo layout"
    in [2. Frontend](../../../../docs/competencies.md#2-frontend).
  - Values by kind through registries, no branch on a column's type: `VALUE_RENDERERS` (semantic `<data>` and
    `<time>`), `VALUE_COMPARATORS` (timestamps by instant) and `TABLE_COLUMN_HINTS`, shared by the table, the card, a
    sent Form (its amounts in the surface's currency, #243) and a row's history; the card's empty state and its error
    for malformed values (#348); measure labels nested from their column's label (#328 Part 1, the page's part): Built
    on this branch, #349 (Batch 1, #353), 12-1 until it merges. Diagram: `value-renderers.tsx`, `format-value.ts`,
    `value-comparators.ts` and `table-column-hints.ts` above. Rows: "Generic results rendering (presentational table)"
    and "Generic metadata-driven Form" in [2. Frontend](../../../../docs/competencies.md#2-frontend).
- Planned:
  - Login as a predefined demo user (Amazon Cognito), live: the host's sign-in, which signs out on the page's `401`
    signal (spec 014 Phase 4), then the demo deploy: 12-1, #93. Diagram: `session-fetch.ts` above. Row: the same name
    in [8. Security](../../../../docs/competencies.md#8-security).
  - One turn's trace seen in CloudWatch Transaction Search: 12-1, after the merge deploys spec 012 Phase 7. Diagram:
    the browser-to-SQL trace. Row: "OpenTelemetry traces from browser to chat API to model and SQL, in X-Ray/CloudWatch"
    in [7. Observability](../../../../docs/competencies.md#7-observability).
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
  - Agent text replies: the agent's own reply when an answer has no A2UI component, shown as a text response through
    `TextResponse` (rule 13a): Later, #339. Diagram: `TextResponse.tsx` above. Row: "Demo layout" in
    [2. Frontend](../../../../docs/competencies.md#2-frontend), which names it.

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
- **Daily model-call cap:** see the glossary; past it, a question is refused until the next day.
- **Message descriptor, `formatMessage` stand-in, published action, action rule, form state, generated fixture:** see
  [docs/glossary.md](../../../../docs/glossary.md). **react-intl:** the React library for formatjs's message
  formatting, whose shape the stand-in copies.
- **Binding:** a component property that points into the surface's data model (`{ path }`).
- **Collapsible panel, landmark, full-height layout, window splitter, reflow (WCAG 1.4.10):** see
  [docs/glossary.md](../../../../docs/glossary.md). **Docked:** fixed at the bottom of the chat area while the
  answers above it scroll.
- **Rail, raised surface, pager, bare field, sticky header, focus ring, tab stop, A2UI answer, text response:** see
  [docs/glossary.md](../../../../docs/glossary.md). **Bar:** the history panel's top row, holding its toggle and New
  Chat. **Accent:** the design system's highlight colour (`theme.accent`); a **tint** is a little of it mixed into a
  background.
- **Token names (`space.2`, `radius.md`, `font.size.md`, `theme.surface-raised`):** design tokens for a spacing step,
  a corner radius, a text size and a colour; `2 x radius.md` is twice that radius.
- **Avatar, caret:** in the host's account menu button, the circle with the person's initials and the small arrow
  that shows the button opens a menu.
- **Group (ARIA `group` role):** a named set of related parts that is not a landmark, so it can repeat on a page.
  **axe, `scrollable-region-focusable`:** axe is the automated accessibility checker; that rule of its fails a
  scrolling area a keyboard cannot reach.
- **rem:** a CSS length in multiples of the reader's root font size, so the widths follow their font size.
  **Ellipsis:** "…" at the end of text cut to fit one line.
- **Container query:** a CSS rule that applies when a named ancestor (here the page row) is narrower or wider than a
  length; unlike a media query it measures the room the page actually gets inside the host's frame. **Tier:** one of
  the page's three layouts, picked by the page row's width. **Drawer:** the history panel opened over the chat as a
  modal dialog from the starting edge, for a row with no room for it. **Side space (`--chat-gutter`):** the space
  either side of the chat column; a **custom property** is a CSS variable a rule sets and others read with `var()`.
- **Placeholder:** the hint text an empty field shows. **`:focus-visible`:** the CSS state of an element focused in a
  way that should show where focus is (the keyboard), and not after a mouse click. **Reduced motion
  (`prefers-reduced-motion`):** the reader's setting asking pages to drop movement; the box then moves at once.
- **UTC:** Coordinated Universal Time, the zone a bare date string such as `2026-11-22` is read in by `new Date`.
  **Offset:** how far a written time is ahead of or behind UTC (`-05:00`); **instant:** the one moment a timestamp
  names, whatever offset it is written in, so `2026-11-29T23:30:00-05:00` is after `2026-11-30T01:00:00Z`.
- **Value kind:** what a value is for showing, sorting and laying out: its unit when it has one (an amount in a
  currency), else its column type. **Registry (of kinds):** a lookup with one entry per kind, which the views read
  instead of branching on a type (AGENTS.md 0.0): `VALUE_RENDERERS` (how a value is shown), `VALUE_TEXT` (its text),
  `VALUE_COMPARATORS` (how two values order) and `TABLE_COLUMN_HINTS` (a column's alignment and wrapping).
  **Comparator:** a function saying which of two values comes first.
- **`<data>`, `<time>`:** HTML elements that show a value's text and keep its machine-readable form alongside it
  (`value`, `datetime`). **`data-value-type`:** the attribute naming a shown value's kind, for a stylesheet.
- **Empty summary card:** a card whose summary had no rows to total, so it has a value for none of its measures.
- **Nested descriptor:** a message descriptor given as another's value, such as a column's label inside a measure's
  "Total {column}", formatted first.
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
  **Design token:** see [docs/glossary.md](../../../../docs/glossary.md).
- **Base path:** the address the host mounts the app under (`/capstone/chat`); the page's own addresses start with it.
- **Span, trace, `traceparent` (W3C Trace Context), OAC, Lambda Function URL, CloudFront:** see
  [docs/glossary.md](../../../../docs/glossary.md).
- **OpenTelemetry, X-Ray, Transaction Search (CloudWatch's trace search):** see
  [docs/glossary.md](../../../../docs/glossary.md). **E2e (end-to-end) test:** a test that drives the built apps and
  services from outside, as a user does.
- **`session.id`, body hash (`x-amz-content-sha256`), relay, shared singleton:** see the
  [web-shared-telemetry README](../../shared/telemetry/README.md#terms).
