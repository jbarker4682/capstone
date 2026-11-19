# ollama-lib

A client for one model on one Ollama server (spec 011; tool calls in spec 012). It wraps the official `ollama`
package for a single, non-streamed chat call and implements `ModelClient` from
`runtime-agnostic-shared-model-contracts`: it returns the reply's text and the tool calls the model asks for. It
holds no prompt, catalog, or A2UI logic, and no `ollama` type appears in its interface. It is an adapter
(`type:adapters`, `runtime:node`). `platform-chat-app` builds it in `createModel` (`src/model.ts`) when
`MODEL_PROVIDER` is `ollama`, or `fake` (pointed at `fake-ollama`), and its agent loop calls it in every turn
(`src/agent/run-turn.ts`).

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/3e2e1641-d7a4-45da-9e20-85de4b2ee777/diagrams/5ed056b2-1fd0-490d-baa6-022e0e877f7e/version/v0.1/edit)

```mermaid
flowchart LR
  caller(["caller"]) --> create["createModelClient<br/>(client.ts)"]
  create -->|"host is not a URL"| configError["ModelConfigError<br/>(model-contracts)"]
  create --> chat["ModelClient.chat(request)"]
  chat -->|"format with tools, or tool parameters Ollama cannot take"| configError
  chat -->|"stream false, think false, temperature 0, tools or format"| client["Ollama client with our fetch<br/>(ollama package)"]
  client -->|"fetch with timeout and caller signal"| server[("Ollama server")]
  chat -->|"content, toolCalls with new ids"| caller
  chat -->|"failure"| errors["ModelTimeoutError / ModelResponseError /<br/>ModelUnavailableError (model-contracts)"]
```

## Exports

| Export | Purpose |
|---|---|
| `createModelClient({ host, model, timeoutMs? })` | checks `host` with `new URL()` and returns a `ModelClient`; `timeoutMs` defaults to 120000 |
| `OllamaClientConfig` | the `createModelClient` argument: `ModelClientConfig` plus `host` |

`ModelClient`, its message, request, response and tool types, and the four `Model*Error` classes are in
`runtime-agnostic-shared-model-contracts`; import them from there.

Each `chat` call is a `chat <model>` client span (through `platform-shared-tracing`), a child of the caller's span,
with the OpenTelemetry generative AI attributes `gen_ai.operation.name: chat`, `gen_ai.provider.name: ollama` and
`gen_ai.request.model`, and no prompt, tool argument, tool result or reply text. A failure sets `ERROR` and
`error.type` to the error's class (spec 013 FR-017).

Every request sends `stream: false`, `think: false`, and `options: { temperature: 0 }`. The `ollama` client's
non-streamed `chat` takes no signal, so the timeout and the caller's signal ride on the `fetch` it is given.

## Tool calls

| `ModelClient` side | Ollama side |
|---|---|
| `ToolDefinition` `{ name, description, parameters }` | a function tool `{ type: 'function', function: { name, description, parameters } }` |
| an assistant message's `toolCalls` | `tool_calls: [{ function: { name, arguments } }]`; `arguments` must be an object |
| `{ role: 'tool', toolName, content }` | `{ role: 'tool', tool_name, content }`; Ollama has no tool-call id, so a result is matched to its call by order and name |
| `ChatResponse.toolCalls` | the reply's `message.tool_calls`, each given an id from `randomUUID()`, since Ollama sends none |

Refused before any request, with `ModelConfigError`:

- `format` and `tools` in one request (`setting` `format`): a turn's tool phase and its answer phase are separate
  calls (ADR 0041).
- a tool whose `parameters` fall outside the JSON Schema shape Ollama declares (`setting` `tools`): `type` a string,
  `required` a list of strings, and each property only `type`, `description` and `enum`.
- a tool call whose `arguments` are not an object (`setting` `messages`).

A reply without `message.content`, or with a tool call that has no name, is a `ModelResponseError` with `status` 200.

```ts
import { createModelClient } from 'ollama-lib';

const model = createModelClient({ host: 'http://localhost:11434', model: 'qwen3.6:27b' });

// Rejects with ModelTimeoutError, ModelResponseError, or ModelUnavailableError
const { content, toolCalls } = await model.chat({ messages: [{ role: 'user', content: 'Hello' }] });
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
  mocked. It covers the request, the tool mapping both ways, each refusal, and each error.
- `src/tests/fake-ollama.unit.ts` runs the client against `tools-test-e2e`'s `fake-ollama`, so the client and the
  fake server used in e2e runs agree on the wire format.

- The span tests register an in-memory provider from `tools-observability` (`captureSpans`).

Contract: [`specs/012-agent-chat-mcp/contracts/ollama-lib.md`](../../specs/012-agent-chat-mcp/contracts/ollama-lib.md)
(written in spec 011, revised in spec 012 for tool calls and the Bedrock adapter).

## Competencies

Rows in [docs/competencies.md](../../docs/competencies.md); diagrams: the one above, the contract and its two adapters
in [runtime-agnostic-shared-model-contracts](../runtime-agnostic/shared/model-contracts/README.md#how-it-fits-together),
and the overview in docs/competencies.md; decisions: tracing,
[ADR 0063](../../docs/adr/0063-tracing-manual-spans-and-browser-relay.md); the model client,
[ADR 0076](../../docs/adr/0076-one-model-client-with-ollama-and-bedrock-adapters.md); `gen_ai` attributes,
[ADR 0079](../../docs/adr/0079-browser-web-vitals-and-gen-ai-spans.md).

- Implemented:
  - Local model adapter: Built. Diagram: the one above. Row: the same name in
    [11. AI systems](../../docs/competencies.md#11-ai-systems).
  - A client span per model call: Built. Diagram: the browser-to-SQL trace in the
    [web-shared-telemetry README](../web/shared/telemetry/README.md#how-it-fits-together) (the chat model span). Row:
    "Manual OpenTelemetry spans (HTTP server, SQL, model) and a SigV4-signed OTLP exporter for X-Ray, no collector" in
    [7. Observability](../../docs/competencies.md#7-observability).
  - Implements the provider-neutral `ModelClient`, tool calls included (spec 012 Phase 2, T009), and the chat
    service's agent loop calls it in every turn (T014); `platform-shared-bedrock` implements the same contract (T029,
    T030), so the chat service picks either with `MODEL_PROVIDER`: part of the Bedrock row, 12-1. Diagram: the
    contract and its two adapters. Row: "Amazon Bedrock as a second model provider behind ModelClient; Ollama stays
    for local runs" in [11. AI systems](../../docs/competencies.md#11-ai-systems).
- Planned: nothing open for this project. The Bedrock row stays 12-1 until a live Bedrock call (#164).

## Terms

- **Span, span kind, semantic conventions:** see [docs/glossary.md](../../docs/glossary.md).
- **Ollama:** a program that runs AI models on the developer's own machine, with an HTTP API; `ollama` is its
  official JavaScript package.
- **`ModelClient`:** the provider-neutral model interface in `runtime-agnostic-shared-model-contracts`:
  `chat(request)` returns one reply's text and tool calls. This library is its Ollama adapter.
- **Converse API, Amazon Bedrock:** Bedrock is AWS's hosted AI models behind one API, and Converse its one request
  shape for a chat; `platform-shared-bedrock` is the other `ModelClient` adapter. See
  [docs/glossary.md](../../docs/glossary.md).
- **`fake-ollama`:** `tools-test-e2e`'s stand-in Ollama server, which answers from a replies file.
- **`gen_ai` attributes, OpenTelemetry, OTLP, SigV4, X-Ray, ADR:** see [docs/glossary.md](../../docs/glossary.md).
- **Tool call:** the model asking to run one of the tools it was given, with arguments.
- **JSON Schema:** a standard JSON description of what a JSON value may hold.
- **Provider-neutral:** names nothing from Ollama or Bedrock.
- **A2UI:** the format in which the model describes UI for the chat page to render.
