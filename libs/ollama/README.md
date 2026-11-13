# ollama-lib

A client for one model on one Ollama server (spec 011). It wraps the official `ollama` package for a single,
non-streamed chat call and returns the reply's text. It holds no prompt, catalog, or A2UI logic, and no `ollama` type
appears in its interface: callers see only the types and errors below. It is an adapter (`type:adapters`,
`runtime:node`). `platform-chat-app` lists it as a dependency; nothing calls it yet (spec 012 adds the model calls).

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/3e2e1641-d7a4-45da-9e20-85de4b2ee777/diagrams/5ed056b2-1fd0-490d-baa6-022e0e877f7e/version/v0.1/edit)

```mermaid
flowchart LR
  caller(["caller"]) --> create["createModelClient<br/>(client.ts)"]
  create -->|"host is not a URL"| configError["ModelConfigError<br/>(errors.ts)"]
  create --> chat["ModelClient.chat(request)"]
  chat -->|"stream false, think false, temperature 0, format"| client["Ollama client with our fetch<br/>(ollama package)"]
  client -->|"fetch with timeout and caller signal"| server[("Ollama server")]
  chat -->|"message.content"| caller
  chat -->|"failure"| errors["ModelTimeoutError / ModelResponseError /<br/>ModelUnavailableError (errors.ts)"]
```

## Exports

| Export | Purpose |
|---|---|
| `createModelClient({ host, model, timeoutMs? })` | checks `host` with `new URL()` and returns a `ModelClient`; `timeoutMs` defaults to 120000 |
| `ModelClient` | `chat({ messages, format?, signal? })` returns one reply's text (`message.content`) |
| `ChatMessage` | `{ role: 'system' \| 'user' \| 'assistant', content }` |
| `ChatRequest` | `messages`; `format`, a JSON Schema that constrains the reply; `signal`, to cancel |
| `ModelClientConfig` | the `createModelClient` argument |
| `ModelConfigError` | invalid setting, found before any request; `setting` names it (`host`) |
| `ModelUnavailableError` | the server could not be reached (connection refused, DNS failure) |
| `ModelResponseError` | a non-2xx answer (`status` is its HTTP status), or a body without `message.content` (`status` 200) |
| `ModelTimeoutError` | no reply within `timeoutMs`, or the caller's `signal` aborted |

Each `chat` call is a `chat <model>` client span (through `platform-shared-tracing`), a child of the caller's span,
with the OpenTelemetry generative AI attributes `gen_ai.operation.name: chat`, `gen_ai.provider.name: ollama` and
`gen_ai.request.model`, and no prompt or reply text. A failure sets `ERROR` and `error.type` to the error's class
(spec 013 FR-017).

Every request sends `stream: false`, `think: false`, and `options: { temperature: 0 }`. The `ollama` client's
non-streamed `chat` takes no signal, so the timeout and the caller's signal ride on the `fetch` it is given.

```ts
import { createModelClient } from 'ollama-lib';

const model = createModelClient({ host: 'http://localhost:11434', model: 'qwen3.6:27b' });

// Rejects with ModelTimeoutError, ModelResponseError, or ModelUnavailableError
const text = await model.chat({ messages: [{ role: 'user', content: 'Hello' }] });
```

## Settings

None from the environment. The caller passes `host`, `model`, and `timeoutMs` to `createModelClient`.

## Tests

```bash
pnpm nx run ollama-lib:lint
pnpm nx run ollama-lib:typecheck
pnpm nx run ollama-lib:typecheck-unit
pnpm nx run ollama-lib:unit
```

- `src/tests/client.unit.ts` runs a `node:http` server in the test: no Ollama needed, and the `ollama` client is not
  mocked.
- `src/tests/fake-ollama.unit.ts` runs the client against `tools-test-e2e`'s `fake-ollama`, so the client and the
  fake server used in e2e runs agree on the wire format.

- The span tests register an in-memory provider from `tools-observability` (`captureSpans`).

Contract: [`specs/012-agent-chat-mcp/contracts/ollama-lib.md`](../../specs/012-agent-chat-mcp/contracts/ollama-lib.md)
(written in spec 011, kept as a spec 012 draft).

## Competencies

Rows in [docs/competencies.md](../../docs/competencies.md); diagrams: the one above and the overview in that file;
tracing decision: [ADR 0063](../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md).

- Implemented:
  - Local model adapter: Built.
  - A client span per model call: Built.
- Planned:
  - Amazon Bedrock as a second provider behind `ModelClient`: 12-1, spec 012.

## Terms

- **Span, span kind, semantic conventions:** see [docs/glossary.md](../../docs/glossary.md).
