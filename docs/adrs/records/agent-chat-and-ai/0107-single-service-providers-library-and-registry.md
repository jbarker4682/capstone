# 0107. One service-providers library, with a base service provider and a service provider registry

- Status: Accepted
- Date: 2026-12-16
- Source: Batch G (#19) and issue #45 (owner, 2026-12-16); amends
  [ADR 0076](0076-one-model-client-with-ollama-and-bedrock-adapters.md) and
  [ADR 0088](0088-ai-library-providers-and-models.md)

## Context

- [ADR 0088](0088-ai-library-providers-and-models.md) split AI integration across four projects:
  `runtime-agnostic-shared-model-contracts` (`ModelClient`, its message, tool and error types, `ModelSpec`,
  `ProviderAdapter`), `runtime-agnostic-shared-ai-models` (one `ModelSpec` per model), `platform-shared-ai-providers`
  (one adapter per provider and the `providers` registry) and `platform-shared-ai` (`selectAi` and `createAi`).
- About 820 lines in all, about 600 of them in `platform-shared-ai-providers`. Their one consumer outside the four,
  `platform-chat-app` (a Node service), depended on three of them, and a new model touched two projects (a folder in
  `ai-models` and a line in each serving provider's `models` table).
- `AGENTS.md` 0.0a (minimalism) asks for the fewest projects that solve the problem without coupling unrelated code.
  All four hold one concern: reaching a language model through an outside service.
- The names spoke of a "model client" and "tools" where the code holds a service provider's client and the
  capabilities an agent may invoke.

## Decision

1. **One library.** `libs/platform/shared/ai-providers` is moved with `git mv` to
   `libs/platform/shared/service-providers` (`platform-shared-service-providers`, `scope:shared`, `type:adapters`,
   `runtime:node`), and `runtime-agnostic-shared-model-contracts`, `runtime-agnostic-shared-ai-models` and
   `platform-shared-ai` are deleted; their code moves into it.
2. **Domain model.**
   - `LanguageModel`: a model's provider-agnostic traits (`name`, `isThinkingDisabled`), one module per model in
     `src/language-models/` (`CLAUDE_HAIKU_5_5`, `QWEN_3_6`, `FAKE_MODEL`).
   - `ServiceProviderClient`: `chat(ClientRequest): Promise<ClientResponse>`, with its `languageModel` and
     `providerModelKey`, the provider's own wire id for the model, which `chat.agent_steps.model` stores.
   - `ServiceProvider`: an `id` (the `AI_PROVIDER` key, stored in `chat.agent_steps.provider`) and a `client`.
   - `BaseClientOptions`: `secrets` (the injected secret source) and an optional `timeoutInMs`; each provider extends
     it with its own options.
   - `BaseServiceProvider<TClientOptions>`: the abstract base of every provider, which creates its `client` on first
     use and caches it; `BedrockServiceProvider`, `ClaudeApiServiceProvider` and `OllamaServiceProvider` each
     implement `createClient`.
   - `SERVICE_PROVIDER_FACTORIES` (`src/index.ts`, the composition module): one `ServiceProviderFactory` per
     `AI_PROVIDER` value. A factory checks `AI_MODEL` against its provider's `*_SUPPORTED_MODELS` table and its own
     settings, and returns every error at once or a `build(options)` that makes the `ServiceProvider`.
   - `ServiceProviderRegistry`: a static singleton with `register(provider)` and `findById(id)`; `platform-chat-app`
     registers the provider it built when it starts serving.
3. **Renames.**

   | Before | After |
   |---|---|
   | `ModelClient` | `ServiceProviderClient` |
   | `ChatMessage`, `ChatRequest`, `ChatResponse` | `ClientMessage`, `ClientRequest`, `ClientResponse` |
   | `ToolDefinition`, `ToolCall` | `AgentInvocationType`, `AgentInvocationRequest` |
   | `ModelConfigError`, `ModelTimeoutError`, `ModelUnavailableError`, `ModelResponseError` | `ServiceProviderConfigError`, `ServiceProviderTimeoutError`, `ServiceProviderUnavailableError`, `ServiceProviderResponseError` |
   | `ModelSpec` (`disableThinking`) | `LanguageModel` (`isThinkingDisabled`) |
   | `ProviderAdapter`, its `models` table of `ProviderModel`, and the `providers` registry | `ServiceProviderFactory`, the `*_SUPPORTED_MODELS` tables, and `SERVICE_PROVIDER_FACTORIES` |
   | `selectAi`, `createAi`, `AiChoice`, `Ai` (`platform-shared-ai`) | a `ServiceProviderFactory` and its `build`, and `ServiceProvider` |
   | `Ai.provider`, `Ai.model` | `ServiceProvider.id`, `ServiceProviderClient.providerModelKey` |
   | `timeoutMs` | `timeoutInMs` |

4. **Unchanged.** Provider-then-model selection by `AI_PROVIDER` and `AI_MODEL` (ADR 0088 item 5), the provider and
   model keys, the stored `chat.agent_steps` values, and the stored turn failure reasons `model_unavailable` and
   `model_error`.

## Consequences

- A new provider is a folder under `src/providers/` and one `SERVICE_PROVIDER_FACTORIES` entry; a new model is a
  module in `src/language-models/` and a line in each `*_SUPPORTED_MODELS` table that serves it. Both stay in one
  project.
- The provider-neutral contracts are no longer a `runtime:agnostic` library: a browser or runtime-agnostic project
  that needs them later needs them split out again.
- `platform-chat-app` imports one AI project; it picks the factory by `AI_PROVIDER` from `SERVICE_PROVIDER_FACTORIES`
  and names no provider or model.
- ADR 0076's and ADR 0088's text keeps the old project and type names; this record maps them.

## Alternatives considered

- **Keep the four projects:** each holds part of one concern, the chat service depends on three of them, and a new
  model touches two; rejected under `AGENTS.md` 0.0a.
- **Create a brand-new project and delete all four:** the same result, but Git history would not follow the
  largest project's files; `git mv` of `platform-shared-ai-providers` keeps it.

Shared repository terms are defined in the [glossary](../../../glossary.md).
