# runtime-agnostic-shared-model-contracts

The provider-neutral model contracts: the `ModelClient` interface, its message, tool-definition, tool-call, request
and response types, and the four `Model*Error` classes, with the provider contracts (`ServedModel`,
`ProviderAdapter`, ADR 0088, ADR 0110). Every provider adapter in `platform-shared-ai-providers` implements it
(Ollama, Bedrock, the Claude API), `platform-shared-ai` picks one, and `platform-chat-app` calls it.

- **Project type:** It is a contracts library (`scope:shared`, `type:contracts`, `runtime:agnostic`) whose only
  dependencies are two other contracts and utility libraries (`runtime-agnostic-shared-config` for `Env`,
  `runtime-agnostic-shared-secret-contracts` for `SecretSource`) and the published package `@jrb-capstone/ai-models`
  (for `LanguageModel`), so the shared adapters can import it without pulling in chat or A2UI contracts (spec 012 research R1; `specs/012-agent-chat-mcp/reviews/g4-model-client-scope/02-claude.md`
  (private `capstone-governance-logs` archive)).

Spec 012 Phase 2 (T008a) moved the types and errors here from `libs/ollama/src/{client,errors}.ts` (since #272 the
`ollama` provider in `platform-shared-ai-providers`) and extended them for tool calls. Contract:
[`specs/012-agent-chat-mcp/contracts/ollama-lib.md`](../../../../specs/012-agent-chat-mcp/contracts/ollama-lib.md).

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/4a5a3ff0-8c5c-4750-88bb-ae635ceb910c)

```mermaid
flowchart LR
  chat["platform-chat-app<br/>(src/cli.ts)"] -->|"AI_PROVIDER, AI_MODEL"| ai["platform-shared-ai<br/>selectAi, createAi"]
  ai -->|"ProviderAdapter: models, configure, createClient"| providers["platform-shared-ai-providers<br/>ollama, bedrock, claude-api"]
  providers -->|"imports the models it serves"| models["@jrb-capstone/ai-models<br/>LanguageModel"]
  providers -->|"implements; a ServedModel per model"| contract["runtime-agnostic-shared-model-contracts<br/>ModelClient.chat(ChatRequest): ChatResponse<br/>ServedModel"]
  contract -->|"ServedModel.model"| models
  loop["agent loop<br/>(platform-chat-app src/agent/run-turn.ts)"] -->|"model.client.chat"| contract
  providers -->|"ollama, @aws-sdk/client-bedrock-runtime,<br/>@anthropic-ai/sdk"| servers[("Ollama, Amazon Bedrock,<br/>the Claude API")]
  contract -->|"a provider's failures, mapped to"| errors["ModelConfigError, ModelUnavailableError,<br/>ModelResponseError, ModelTimeoutError<br/>(src/model-errors.ts)"]
```

- The chat service hands the provider registry to `platform-shared-ai`, which picks a provider by `AI_PROVIDER`
  and one of the models it lists by `AI_MODEL`. `AI_MODEL=fake-model` on the `ollama` provider is `tools-test-e2e`'s
  `fake-ollama`, so no test double ships in the app. The agent loop sees only `ModelClient`.

---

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
| `ServedModel` | `src/provider-adapter.ts` | a model as one provider serves it: the `LanguageModel` from `@jrb-capstone/ai-models` (`model`) and the provider's own `id` for it (ADR 0110) |
| `ProviderAdapter` | `src/provider-adapter.ts` | one outside model service: `models` (keyed by the `AI_MODEL` value) and `configure(env)`, its setup or every settings error |
| `ProviderSetup` | `src/provider-adapter.ts` | a provider's checked settings: `createClient(context)` |
| `ProviderClientContext` | `src/provider-adapter.ts` | what the AI library hands a provider: the `model`, `timeoutMs`, and the `secrets` source |

An adapter's own errors stay inside it; callers see only these four.

```ts
import type { ModelClient } from 'runtime-agnostic-shared-model-contracts';

// Phase 1 of a turn: tools, no format
const { content, toolCalls } = await model.chat({ messages, tools });
```

---

## Settings

None.

---

## How to run and test

```bash
pnpm nx run runtime-agnostic-shared-model-contracts:lint
pnpm nx run runtime-agnostic-shared-model-contracts:typecheck
pnpm nx run runtime-agnostic-shared-model-contracts:typecheck-unit
pnpm nx run runtime-agnostic-shared-model-contracts:unit     # src/tests/model-errors.unit.ts
```

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: "How it fits together" above and the
[architecture overview](../../../../docs/competencies.md#architecture-overview-c4-container-level).

- **Decisions:**
  [ADR 0076](../../../../docs/adrs/records/agent-chat-and-ai/0076-one-model-client-with-ollama-and-bedrock-adapters.md)
  (one model client with Ollama and Bedrock adapters)

### Implemented

- **[Amazon Bedrock as a second model provider behind ModelClient](../../../../docs/competencies.md#amazon-bedrock-as-a-second-model-provider-behind-modelclient):**
  - the provider-neutral `ModelClient` with tool calls, which the Ollama adapter implements (spec 012): the interface
    part of the item. Diagram: "How it fits together" above.
  - Amazon Bedrock behind the same contract: the Converse adapter (since #272 the `bedrock` provider) and the chat
    service's choice of it (since #272 `AI_PROVIDER=bedrock`), spec 012 (#221), tested against a stand-in server.
    Diagram: "How it fits together" above.
- **[One AI library: providers declare their models; Claude API on the demo](../../../../docs/competencies.md#one-ai-library-providers-declare-their-models-claude-api-on-the-demo):**
  - the provider contracts (`ServedModel`, `ProviderAdapter`) behind provider-then-model selection (#272,
    [ADR 0088](../../../../docs/adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md)), over the
    language models of `@jrb-capstone/ai-models` (#55,
    [ADR 0110](../../../../docs/adrs/records/agent-chat-and-ai/0110-shared-ai-models-package-and-language-model-contract.md)).
    Diagram: "How it fits together" above.
  - the AI library and the provider adapters on these contracts, the Claude API among them (#272). Diagram: "How it
    fits together" above.

### Planned

- **[Amazon Bedrock as a second model provider behind ModelClient](../../../../docs/competencies.md#amazon-bedrock-as-a-second-model-provider-behind-modelclient):**
  a live Bedrock reply through `ModelClient`: waits on AWS account verification, then the owner runs
  `platform-shared-ai-providers`' live check (#164). Diagram: "How it fits together" above.
- **[Model token or cost cap (in place of calls)](../../../../docs/competencies.md#model-token-or-cost-cap-in-place-of-calls):** token counts in
  `ChatResponse` from each provider adapter, a follow-up to #164
  ([ADR 0093](../../../../docs/adrs/records/agent-chat-and-ai/0093-daily-model-call-cap.md)). Diagram: "How it fits
  together" above.

---

## Terms

- **`ModelClient`:** the provider-neutral interface (`chat(request)`) implemented by every provider adapter
  (`claude-api`, `bedrock`, `ollama`).

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and
[agent chat architecture](../../../../docs/architecture/agent-chat.md#terms).
