# runtime-agnostic-shared-model-contracts

The provider-neutral model contracts: the `ModelClient` interface, its message, tool-definition, tool-call, request
and response types, and the four `Model*Error` classes. Every model adapter implements it (`ollama-lib`, and
`platform-shared-bedrock` since T029), and `platform-chat-app` calls it. It is a contracts library (`scope:shared`,
`type:contracts`, `runtime:agnostic`) with no runtime dependencies, so the shared adapters can import it without
pulling in chat or A2UI contracts (spec 012 research R1; reviews/g4-model-client-scope/02-claude.md).

Spec 012 Phase 2 (T008a) moved the types and errors here from `libs/ollama/src/{client,errors}.ts` and extended them
for tool calls. Contract: [`specs/012-agent-chat-mcp/contracts/ollama-lib.md`](../../../../specs/012-agent-chat-mcp/contracts/ollama-lib.md).

## How it fits together

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/3e2e1641-d7a4-45da-9e20-85de4b2ee777/diagrams/4a5a3ff0-8c5c-4750-88bb-ae635ceb910c/version/v0.1/edit)

```mermaid
flowchart LR
  chat["platform-chat-app<br/>createModel (src/model.ts)"] -->|"MODEL_PROVIDER ollama or fake"| ollama["ollama-lib<br/>createModelClient({ host, model, timeoutMs })"]
  chat -->|"MODEL_PROVIDER bedrock"| bedrock["platform-shared-bedrock<br/>createBedrockModelClient({ model, timeoutMs, disableThinking })"]
  ollama -->|"implements"| contract["runtime-agnostic-shared-model-contracts<br/>ModelClient.chat(ChatRequest): ChatResponse"]
  bedrock -->|"implements"| contract
  loop["agent loop<br/>(platform-chat-app src/agent/run-turn.ts)"] -->|"model.client.chat"| contract
  ollama -->|"chat, stream false<br/>(ollama package)"| oserver[("Ollama server")]
  bedrock -->|"ConverseCommand<br/>(@aws-sdk/client-bedrock-runtime)"| bserver[("Amazon Bedrock<br/>Converse API")]
  contract -->|"a provider's failures, mapped to"| errors["ModelConfigError, ModelUnavailableError,<br/>ModelResponseError, ModelTimeoutError<br/>(src/model-errors.ts)"]
```

- The chat service picks one adapter on first use from `MODEL_PROVIDER` (`src/model.ts`): `fake` is the Ollama
  adapter pointed at `tools-test-e2e`'s `fake-ollama`, so no test double ships in the app. The agent loop sees only
  `ModelClient`.

## Exports

| Export | File | Purpose |
|---|---|---|
| `ModelClient` | `src/model-client.ts` | `chat(request)`: one non-streamed reply, its text and the tool calls it asks for |
| `ModelClientConfig` | `src/model-client.ts` | `model` (e.g. `qwen3.6:27b`) and `timeoutMs` (default 120000); each adapter adds its own settings |
| `ChatRequest` | `src/model-client.ts` | `messages`; `tools`, the tools the model may call; `format`, a JSON Schema that constrains the reply, never sent with `tools`; `signal`, to cancel |
| `ChatResponse` | `src/model-client.ts` | `content`, the reply's text, and `toolCalls` (empty when there are none) |
| `ChatMessage` | `src/model-client.ts` | `{ role: 'system' \| 'user', content }`; `{ role: 'assistant', content, toolCalls? }`; `{ role: 'tool', toolCallId, toolName, content }`, a tool's result sent back to the model |
| `ToolDefinition` | `src/model-client.ts` | `name`, `description`, and `parameters`, a JSON Schema for the tool's arguments |
| `ToolCall` | `src/model-client.ts` | `id`, `name`, and `arguments` (`unknown`: the agent host checks them against the tool's schema before the tool runs) |
| `ModelConfigError` | `src/model-errors.ts` | an invalid setting or request, found before any call; `setting` names it |
| `ModelUnavailableError` | `src/model-errors.ts` | the model server could not be reached (connection refused, DNS failure) |
| `ModelResponseError` | `src/model-errors.ts` | a non-2xx answer (`status` is its HTTP status), or a body the adapter cannot read (`status` 200) |
| `ModelTimeoutError` | `src/model-errors.ts` | no reply within `timeoutMs`, or the caller's `signal` aborted |

An adapter's own errors stay inside it; callers see only these four.

```ts
import type { ModelClient } from 'runtime-agnostic-shared-model-contracts';

// Phase 1 of a turn: tools, no format
const { content, toolCalls } = await model.chat({ messages, tools });
```

## Settings

None.

## How to run and test

```bash
pnpm nx run runtime-agnostic-shared-model-contracts:lint
pnpm nx run runtime-agnostic-shared-model-contracts:typecheck
pnpm nx run runtime-agnostic-shared-model-contracts:typecheck-unit
pnpm nx run runtime-agnostic-shared-model-contracts:unit     # src/tests/model-errors.unit.ts
```

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md). Diagrams: "How it fits together" above and the
overview in that file; decision:
[ADR 0076](../../../../docs/adr/0076-one-model-client-with-ollama-and-bedrock-adapters.md) (one model client with
Ollama and Bedrock adapters).

- Implemented:
  - The provider-neutral `ModelClient` with tool calls, which `ollama-lib` implements (spec 012 Phase 2, T008a): the
    interface part of the Bedrock row, 12-1. Diagram: "How it fits together" above. Row: "Amazon Bedrock as a second
    model provider behind ModelClient; Ollama stays for local runs" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems).
  - Amazon Bedrock behind the same contract: the Converse adapter in `platform-shared-bedrock` (T029) and the chat
    service's choice of it with `MODEL_PROVIDER=bedrock` (T030), spec 012 Phase 7 (#221): 12-1, tested against a
    stand-in server, with no live Bedrock call yet. Diagram: "How it fits together" above. Row: "Amazon Bedrock as a
    second model provider behind ModelClient; Ollama stays for local runs" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems).
- Planned:
  - A live Bedrock reply through `ModelClient`: waits on AWS account verification, then the owner runs
    `platform-shared-bedrock`'s live check: 12-1, #164. Diagram: "How it fits together" above. Row: "Amazon Bedrock as
    a second model provider behind ModelClient; Ollama stays for local runs" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems).

## Terms

- **`ModelClient`:** this library's interface for one model: `chat(request)` sends the messages (and the tools the
  model may call) and returns one reply's text and tool calls. Each provider has an adapter that implements it.
- **Ollama:** a program that runs AI models on the developer's own machine; `ollama-lib` is its adapter.
- **Converse API, Amazon Bedrock:** Bedrock is AWS's hosted AI models behind one API; Converse is its one request
  shape for a chat with any of them; `platform-shared-bedrock` is its adapter. See
  [docs/glossary.md](../../../../docs/glossary.md).
- **Adapter:** a library that turns one provider's API into a shared interface, here `ModelClient`.
- **`fake-ollama`:** `tools-test-e2e`'s stand-in model server, which answers from a replies file.
- **ADR (architecture decision record):** see [docs/glossary.md](../../../../docs/glossary.md).
- **Contracts library:** a project that holds only shared types and plain error classes, with no provider SDK.
- **Provider-neutral:** names nothing from Ollama or Bedrock.
- **Tool call:** the model asking to run one of the tools it was given, with arguments.
- **JSON Schema:** a standard JSON description of what a JSON value may hold.
- **Agent host:** the service that runs the model's tool calls for it, here `platform-chat-app`.
- **A2UI:** the format in which the model describes UI for the chat page to render.
- **DNS:** the service that turns a host name into an address.
