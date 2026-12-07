# 0075. Chat turns stream as server-sent events: friendly progress, a heartbeat, and one final event

- Status: Accepted (2026-11-19: built in spec 012, Phases 2 and 3)
- Date: 2026-11-13
- Source: spec 012 research R3 (`specs/012-agent-chat-mcp/research.md` 49-57); FR-002, FR-017 and clarification Q3
  (`spec.md` 21, 168, 187); `contracts/http-api.md` 24 and 37-41; built in Phase 2 (`aeaccce`, the event schemas)
  and Phase 3 (`43fbb52`, the stream and the page's reader)

## Terms

- **SSE (server-sent events), heartbeat, A2UI, Lambda Function URL, CloudFront:** see the
  [glossary](../../../glossary.md).
- **Event (SSE):** one named message in the stream: an `event:` line, one `data:` line of JSON, and a blank line.
- **Comment line (SSE):** a line that starts with `:`; a reader skips it, so it keeps a connection busy without being
  an event.
- **Idle timeout:** how long a gateway waits for the next byte before it closes a connection.
- **Terminal status:** how a turn ended: `answered`, `refused`, `failed`, `timed_out` or `aborted`.
- **`RESPONSE_STREAM`:** a Function URL mode that sends a response as it is written, not all at the end
  ([ADR 0068](../cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) Terms).
- **`EventSource`:** the browser's built-in SSE reader, which can only send a `GET`.

## Context

A turn makes several model and tool calls and may run up to `MODEL_TIMEOUT_MS` (120 s by default). The user must see
that it is working (FR-002) without seeing tool names, arguments or validation errors (Q3), and only validated A2UI
may reach the browser (FR-017). On AWS the chat API is a Function URL behind CloudFront
([ADR 0062](../cloud-and-delivery/0062-aws-demo-hosting.md) item 2), and CloudFront's default 30 s idle timeout would drop a long model call
(research R3 56).

## Decision

1. **`POST /turns` answers with an event stream** once the request passes its checks: `200`,
   `text/event-stream; charset=utf-8`, `cache-control: no-cache` (`apps/platform/chat/app/src/api/sse.ts` 7-10). A
   refused prompt (`400 invalid_prompt`), an unknown conversation (`404 not_found`) and a refused rate
   (`429 rate_limit_exceeded`) get plain JSON before any stream (`turns.ts` 105-127; `cli.ts` 72-73).
2. **Three events, defined as schemas** in `runtime-agnostic-chat-contracts` (`src/events.ts` 7-20); the service
   parses the final event before it writes it (`turns.ts` 185-186), and the page checks every event:
   - `progress` with `phase` `thinking`, `querying_data` or `validating_view`, written as the agent loop moves
     (`turns.ts` 150);
   - `answer`, the conversation and the turn with its validated A2UI messages;
   - `error`, the conversation and a turn that ended `failed`, `timed_out`, `refused` or `aborted`.
3. **One final event, after the commit.** The turn and all its rows are written in one transaction, then exactly one
   `answer` or `error` event is written and the stream ends (`turns.ts` 165-187). What the page shows is what a
   reopened conversation reads.
4. **A heartbeat**: `: ping` every 15 s (`HEARTBEAT_MS`) while the turn runs, stopped when the loop ends (`sse.ts`
   3-4, 17-23; `turns.ts` 135, 159).
5. **A client that leaves aborts the turn.** The response's `close` aborts the signal every model and tool call gets;
   the turn is still recorded, as `aborted`, and no event is written. The turn's own deadline ends it as `timed_out`
   (`turns.ts` 130-134, 149, 166, 172).
6. **The page reads the stream with `fetch`** and its own parser, since `EventSource` can only `GET`; the parser skips
   comment lines, and any event that fails its schema ends the turn as an invalid response
   (`libs/web/pages/chat/src/features/turns/sse-parser.ts` 12-17, `turn-client.ts` 48-71, 92-95).
7. **On AWS** the chat Function URL uses `RESPONSE_STREAM` (`tools/infra/src/demo-stack.ts` 350).

## Consequences

- The user sees friendly phases while a turn runs, and nothing internal reaches the browser.
- The answer arrives whole: `ModelClient` returns one non-streamed reply
  ([ADR 0076](0076-one-model-client-with-ollama-and-bedrock-adapters.md)), so the stream carries phases, not text.
- The page needs its own small parser in place of `EventSource`.
- The stack is synthesized and unit-tested, not deployed, so streaming through CloudFront and Lambda is not yet checked
  live. Research R3 57 expects a write failing on the next `: ping` to show a client that left; at the latest the
  turn's deadline ends it.

## Alternatives considered

None recorded in research R3.
