# 0076. One model client interface, with an Ollama adapter and an Amazon Bedrock Converse adapter

- Status: Accepted (2026-11-19: built in spec 012, Phases 2 and 7)
- Date: 2026-11-13
- Source: spec 012 research R1 (`specs/012-agent-chat-mcp/research.md` 17-34); FR-024, FR-025;
  `contracts/ollama-lib.md`; task T001 (Phase 1, #213) checked `outputConfig.textFormat`; built in Phase 2
  (`aeaccce`, the interface and the Ollama adapter) and Phase 7 (`d19b979` to `d1b02f5`, the Bedrock adapter and
  `MODEL_PROVIDER=bedrock`); the Bedrock grant and its default in
  [ADR 0068](../cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) item 6
- Amended by [0081](0081-pluggable-by-injection.md): item 4's branched `MODEL_PROVIDER` setting gives way to an
  injected configuration object per model path (#272); and by [0088](0088-ai-library-providers-and-models.md): the
  adapters move into `platform-shared-ai-providers`, chosen by `AI_PROVIDER` then `AI_MODEL`.

## Terms

- **Amazon Bedrock, Converse API, adaptive thinking, structured output, agent loop, A2UI, span, span kind, semantic
  conventions (OpenTelemetry):** see the [glossary](../../../glossary.md).
- **Ollama:** the local model server development runs models on; `ollama-lib` is its adapter.
- **Adapter:** a library that implements our interface over one vendor's API, so no other code imports that vendor's
  SDK (software development kit, its client library).
- **Port:** the interface the application depends on, which adapters implement.
- **`gen_ai` attributes:** OpenTelemetry's standard names for a model call (`gen_ai.provider.name`, token counts).
- **Scope tag:** the `scope:*` tag that says which projects may import a project (ADR 0026).

## Context

Spec 011's chat called Ollama only, and `ModelClient` lived in `ollama-lib` beside the Ollama code (research R1 19).
Spec 012 runs the same agent loop locally on Ollama and on AWS on Claude Haiku 5.5 through Bedrock (ADR 0068 item 1),
adds tool calls and `role: 'tool'` messages, and needs two kinds of request: tools with no format, then a format with
no tools ([ADR 0041](0041-mcp-tools-through-an-agent-host.md)). Provider details must stay out of the agent loop, and
A2UI and the HTTP schemas out of the adapters (research R1 19, Principle V).

## Decision

1. **One interface in a contracts library.** `ModelClient`, `ChatMessage`, `ChatRequest`, `ChatResponse`,
   `ToolDefinition`, `ToolCall` and the four `Model*Error` classes are in `runtime-agnostic-shared-model-contracts`
   (`scope:shared type:contracts runtime:agnostic`). `chat({ messages, tools?, format?, signal? })` returns one
   non-streamed reply: its text and the tool calls it asks for
   (`libs/runtime-agnostic/shared/model-contracts/src/model-client.ts` 29-45). Both adapters refuse `format` with
   `tools` (`libs/ollama/src/client.ts` 122, `libs/platform/shared/bedrock/src/create-bedrock-model-client.ts` 153).
2. **Two adapters**, each keeping its SDK's types inside:
   - `ollama-lib`'s `createModelClient` on the `ollama` package, temperature 0 and `think: false` (`client.ts` 105,
     124-132);
   - `platform-shared-bedrock`'s `createBedrockModelClient` on `@aws-sdk/client-bedrock-runtime` 3.1166.0
     (`pnpm-workspace.yaml` 26) and `ConverseCommand`: tools as `toolConfig`, tool results in a user message,
     temperature 0, a 4096-token reply limit by default, and a `format` as `outputConfig.textFormat` with type
     `json_schema` (`create-bedrock-model-client.ts` 86-103, 125, 155-166). T001 found that field in this SDK version
     (#213).
3. **Thinking off for chat turns.** Thinking is a Claude field, so the Bedrock adapter only offers `disableThinking`;
   the chat service sets it, since `ChatMessage` cannot carry a thinking block and Claude refuses a replayed turn whose
   thinking block is missing or changed (`create-bedrock-model-client.ts` 37-41, 165;
   `apps/platform/chat/app/src/model.ts` 18-21).
4. **The provider is a setting.** `MODEL_PROVIDER` is `ollama`, `bedrock` or `fake`
   (`apps/platform/chat/app/src/config.ts` 120-127); `fake` is the Ollama adapter pointed at `tools-test-e2e`'s
   fake-ollama, so no test double ships in the app (`model.ts` 13-16); `bedrock` needs `BEDROCK_MODEL_ID`
   (`config.ts` 130-132). On AWS the grant to call Bedrock is off by default (ADR 0068 item 6).
5. **One client span per call, with no text.** Each call is a `client` span `chat <model>` with
   `gen_ai.operation.name`, `gen_ai.provider.name` and `gen_ai.request.model`, and no prompt, tool argument or reply
   text (`client.ts` 112-117; `create-bedrock-model-client.ts` 143-148, 183-187). The spans are in
   [ADR 0079](../observability/0079-browser-web-vitals-and-gen-ai-spans.md).

## Consequences

- The agent loop and the eval runner depend only on `ModelClient`; another provider is one adapter and one
  `MODEL_PROVIDER` value.
- No tokens are streamed, so a turn's event stream shows phases, not text
  ([ADR 0075](0075-chat-turns-stream-as-server-sent-events.md)).
- The Bedrock adapter is tested against a local stand-in (`endpoint`, `create-bedrock-model-client.ts` 31-32). No live
  Bedrock call has run: model access waits on AWS verifying the account, and the deploy grant is off.
- Research R1 25 named the Bedrock provider `bedrock`; the build uses `aws.bedrock`, as the OpenTelemetry conventions
  require (`create-bedrock-model-client.ts` 143-147).

## Alternatives considered

From research R1 20 (where the interface lives):

- **Re-tagging `runtime-agnostic-chat-contracts` to `scope:shared`:** breaks the path-to-scope rule (AGENTS.md
  section 1) and exposes the A2UI and HTTP schemas to the adapters.
- **Keeping `ModelClient` in `ollama-lib`, imported by the Bedrock adapter:** couples Bedrock to the Ollama SDK.
- **The port inside `scope:chat`:** forces provider-specific mapping into `platform-chat-app`.

From research R1 30-34 (how to call Bedrock):

- **Raw `fetch` with `@smithy/signature-v4`:** no new client package, but hand-kept Converse wire types, error
  parsing, and retry and throttling backoff.
- **`InvokeModelCommand` per model family:** model-specific parameters, but ties the app to one vendor's request and
  reply shape.
- **Vercel AI SDK (`@ai-sdk/amazon-bedrock`):** one provider wrapper, but a third-party layer between us and the AWS
  SDK and our spans.
- **Re-implementing Bedrock Runtime's retry, credentials and wire types:** duplicates the SDK for no benefit.

From `tasks.md` T029: **an adapter-internal tool fallback for the plan phase**, not needed once T001 found
`outputConfig.textFormat`.
