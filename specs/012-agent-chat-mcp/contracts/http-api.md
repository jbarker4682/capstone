> **Draft carried from spec 011, 2026-10-30 (#90).** Unchanged from spec 011's contract; revised when spec 012 starts
> (research R14–R20 replace the answer plan with MCP tools and a presentation plan).

# Contract: platform-chat-app HTTP API

JSON over HTTP; request and response bodies are defined as zod schemas in `runtime-agnostic-chat-contracts` and
validated on both sides. Every response carries `x-request-id`. The browser reaches these paths on the host's
origin under `/api/chat` (for example `/api/chat/conversations`); a gateway route strips the prefix, so the app
serves the paths below as written and has no CORS ([research.md](../research.md) R6).
All data is scoped to the owner (`OWNER_ID`, FR-016); another owner's id is answered as not found.

| Method and path | Body | Success | Errors |
|---|---|---|---|
| `GET /health` | | `200 { status: "ok" }` (generated) | |
| `GET /conversations` | | `200 { conversations: ConversationSummary[] }`, most recent first | |
| `GET /conversations/{id}` | | `200 { conversation: ConversationSummary, turns: TurnView[] }`, with `outdated` checked (FR-007a) | `404 not_found` |
| `DELETE /conversations/{id}` | | `204` | `404 not_found` |
| `POST /turns` | `{ conversationId?: uuid, prompt: string }` | `200 { conversation: ConversationSummary, turn: TurnView }`; creates the conversation when `conversationId` is absent | `400 invalid_prompt`, `404 not_found` |
| `POST /turns/{id}/refresh` | | `200 { turn: TurnView }` (no model call) | `404 not_found` |
| `POST /actions` | `{ action: A2uiAction }` | `200 { messages: A2uiServerMessage[] }` (data updates for the surface) | `400 invalid_input { fieldErrors }`, `404 not_found` |

A model failure is not an HTTP error: `POST /turns` returns `200` with a turn whose `status` is `failed` or
`timed_out` and no messages, so the page shows it in place (FR-009). Database or unexpected errors return
`500 { error: "internal" }` with no detail; the log line carries the reason and request id (FR-020).

## Shapes

```ts
interface ConversationSummary { id: string; title: string; createdAt: string; lastActivityAt: string }

interface TurnView {
  id: string;                 // also the A2UI surfaceId
  prompt: string;
  status: 'answered' | 'failed' | 'timed_out';
  messages: A2uiServerMessage[]; // newest turn_data; empty unless answered
  asOf: string | null;        // time the data is from
  outdated: boolean;          // only set by GET /conversations/{id}
  createdAt: string;
}

interface ErrorBody { error: 'invalid_prompt' | 'invalid_input' | 'not_found' | 'internal'; fieldErrors?: Record<string, string> }
```

`A2uiServerMessage` and `A2uiAction` are in [a2ui-catalog.md](./a2ui-catalog.md).

## Limits

`PROMPT_MAX_LENGTH` (default 2000) before any model call (FR-019); `TABLE_ROW_LIMIT` (default 200) rows per table,
with the total count in the card or table footer; request bodies over 64 KiB are refused with `413`.
