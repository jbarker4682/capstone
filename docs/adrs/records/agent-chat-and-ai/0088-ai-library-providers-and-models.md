# 0088. One AI library, provider adapters that declare their models, and provider-then-model selection

- Status: Accepted
- Date: 2026-11-23
- Source: issue #272 (the Claude API as the chat service's fallback model provider); the owner's design corrections
  of 2026-11-22 and 2026-11-23; the agreed Claude and Gemini exchange
  `specs/014-demo-login/issues/272-claude-api-model-provider/reviews/ai-providers-and-secrets/` (`08-gemini.md`,
  `14-gemini.md`, `17-gemini.md`); plans `.agents/plans/issue-272-claude-api-model-provider/1-*.md` to `6-*.md`;
  amends [ADR 0081](0081-pluggable-by-injection.md) item 5 and [ADR 0076](0076-one-model-client-with-ollama-and-bedrock-adapters.md)

## Terms

- **Model:** a trained model and the rules that hold for it on every provider (for example Claude Haiku 5.5: thinking
  off, no sampling settings), as a `ModelSpec`. A model module holds no protocol or endpoint.
- **Provider:** the outside service a model is reached through: the Claude API, Amazon Bedrock, Ollama. A **provider
  adapter** is our code for one provider: its endpoint, sign-in, model ids, protocol conversion, SDK call, error
  mapping and settings, as a `ProviderAdapter`.
- **Harness:** the agent loop that drives a model: in the chat service our own turn loop (`runTurn`); in
  `tools/review` also the Claude Code CLI. See the [glossary](../../../glossary.md).
- **AI library:** `platform-shared-ai`, the plumbing that picks a provider and a model; it names no provider or
  model.
- **Composition module, option registry, selection key, strategy pattern, core plumbing:** see the
  [glossary](../../../glossary.md) (Workspace and workflow).
- **SDK (software development kit):** a vendor's own client package for its API.
- **Span:** one timed step of a trace; see the [glossary](../../../glossary.md) (Observability).
- **Secret source:** the one injected interface secrets are read through; see
  [ADR 0089](../security-and-auth/0089-secrets-off-the-file-system.md).

## Context

ADR 0081 item 5 set AI integrations as one selection key per full path, service provider -> harness -> model, with
API versions in the key (`anthropic/messages-api@2026-10-21/claude-haiku-5-5`). Building #272 on it put a path file
per combination and the model and harness details into `platform-chat-app`. The owner rejected that design
(2026-11-22 and 2026-11-23):

- the chat app holds no model or harness implementation;
- no project per model, harness or provider, and nothing scattered;
- a plumbing-only AI library holds the one interface, the registry mechanism and the contracts;
- the provider is picked first, then the model; a provider declares the models it serves and imports their modules;
- models and providers are separate modules;
- a key with the SDK version in it is wrong; "provider" and "target" are the same thing.

Claude Haiku 5.5 is the same model on the Claude API and on Bedrock, so its rules belong to one model module that
both provider adapters import. The chat service's harness is its own turn loop, not a provider.

## Decision

1. **Contracts.** `runtime-agnostic-shared-model-contracts` holds `ModelClient`, `ChatRequest`, `ChatResponse`, the
   model errors, `ModelSpec`, `ProviderAdapter` and `ProviderClientContext`.
2. **Model modules.** `runtime-agnostic-shared-ai-models` (`type:contracts`) holds one folder per model
   (`claude-haiku-5-5`, `qwen-3-6`, `fake-model`), each a protocol-free `ModelSpec`.
3. **Provider adapters.** `platform-shared-ai-providers` (`type:adapters`) holds one folder per provider
   (`ollama`, `bedrock` on the Converse API, `claude-api` on the Messages API through `@anthropic-ai/sdk`). Each
   adapter declares its settings, its secrets by name, and a `models` table of the model modules it serves with its
   own id for each. Its `src/index.ts` is the composition module: the `providers` registry, whose keys are the
   allowed `AI_PROVIDER` values. It replaces `ollama-lib`, `platform-shared-bedrock` and `platform-shared-anthropic`.
4. **The AI library.** `platform-shared-ai` (`type:application`) exports `selectAi(env, providers)` and
   `createAi(choice, { secrets, timeoutMs })`. `selectAi` reads `AI_PROVIDER`, picks that adapter, then reads
   `AI_MODEL` and checks it against that adapter's `models`, with the adapter's own settings; an unknown key is
   refused with the allowed keys listed. It needs nothing at run time, so a process reports its errors with its
   other settings' errors, all at once at start. `createAi` hands the secret source and the timeout to the chosen
   adapter's client. Each call runs in one `gen_ai` span ([ADR 0079](../observability/0079-browser-web-vitals-and-gen-ai-spans.md)),
   which stays in the provider adapter: only the adapter reads its provider's reply, so it adds what that reply
   gives, the token usage and finish reason where the provider returns them (Bedrock and the Claude API; the Ollama
   adapter sets neither yet) (the owner's choice, 2026-11-23).
5. **Selection is two keys, provider then model** (amends ADR 0081 item 5). A provider's adapter folder carries a
   version only when its API changes often or breakingly; keys carry no SDK or API version. Only models a provider
   lists can be chosen with it, so no untested combination is reachable.
6. **The chat app holds one registration line.** `platform-chat-app` passes `providers` to `selectAi` and its
   secret source to `createAi`, and calls the returned client; it names no provider or model.
7. **Stored data names, never lists.** `chat.agent_steps.provider` and `model` are non-empty text; the closed
   `MODEL_PROVIDERS` list and its database check go (migration `0003`).
8. **The fake model is a model, not a provider.** End-to-end tests run `AI_PROVIDER=ollama`, `AI_MODEL=fake-model`
   against the fake Ollama server; the steps record `ollama` and `fake-model`.
9. **The Claude API is the demo's model provider** while Bedrock's quotas are zero (#272): the chat Lambda runs
   `AI_PROVIDER=claude-api`, `AI_MODEL=claude-haiku-5-5`, its key read through the secret source.

## Consequences

- A new model is a folder in `ai-models` and a line in each provider's `models` table that serves it; a new provider
  is a folder in `ai-providers` and one registry entry. Generic code, the chat app and stored data do not change.
- `AGENTS.md` 0.0 and constitution Principle VII (2.9.0) state the provider-then-model rule. Spec 014's critique
  recorded an earlier constitution, so its next phase needs a new `/review-critique` round, owner-started.
- `tools/review` keeps its own seats (ADR 0081 item 9); it moves to the same shape only through its own Backlog issue.
- Bedrock stays on Converse; Bedrock's Messages API endpoint (`bedrock-mantle`) was considered and left for later.

## Alternatives considered

- **One key per full path (ADR 0081 item 5):** puts versions and harnesses in keys and multiplies files per
  combination; rejected by the owner.
- **One project per model, provider or harness:** many tiny projects for a handful of options; rejected by the owner.
- **Model first, then provider:** a model does not know which providers serve it, and a provider owns its model ids.
- **Model and harness code in the chat app:** the consumer would hold option details; rejected by the owner.
- **Bedrock through its Messages API (`AnthropicBedrockMantle`):** one protocol for both Claude providers, but a new
  endpoint, IAM action and quota for the demo week; kept for later.
